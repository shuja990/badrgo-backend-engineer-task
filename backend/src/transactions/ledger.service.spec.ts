import { NotFoundException } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { getDataSourceToken } from '@nestjs/typeorm';
import { LedgerService } from './ledger.service';
import { Transaction } from './transaction.entity';
import { TransactionStatus } from './transaction-status.enum';
import { TransactionType } from './transaction-type.enum';
import { InsufficientFundsException, WalletNotActiveException } from './ledger.exceptions';
import { Wallet } from '../wallets/wallet.entity';
import { WalletStatus } from '../wallets/wallet-status.enum';

/**
 * Unit tests for the ledger rules.
 *
 * The database is mocked here so each rule can be checked in isolation and the
 * assertions stay about behaviour rather than SQL. The one guarantee that
 * cannot honestly be tested this way is row-level locking — a mock will happily
 * pretend to lock — so concurrency is proven separately in
 * `test/wallet-ledger.e2e-spec.ts` against a real PostgreSQL instance.
 */
describe('LedgerService', () => {
  let ledgerService: LedgerService;
  let entityManager: {
    findOne: jest.Mock;
    create: jest.Mock;
    save: jest.Mock;
  };
  let transactionRepository: { findOne: jest.Mock };
  let dataSource: { transaction: jest.Mock; getRepository: jest.Mock };

  /** A PKR wallet holding 100.00 (10 000 paisa) unless overridden. */
  function buildWallet(overrides: Partial<Wallet> = {}): Wallet {
    return {
      id: '3f1d2c4e-5a6b-4c8d-9e0f-112233445566',
      userId: '9a8b7c6d-5e4f-4a3b-8c2d-665544332211',
      currency: 'PKR',
      balanceMinor: '10000',
      status: WalletStatus.ACTIVE,
      createdAt: new Date('2026-08-01T00:00:00Z'),
      updatedAt: new Date('2026-08-01T00:00:00Z'),
      ...overrides,
    } as Wallet;
  }

  function buildStoredTransaction(overrides: Partial<Transaction> = {}): Transaction {
    return {
      id: 'aa11bb22-cc33-4d44-8e55-ff6677889900',
      walletId: '3f1d2c4e-5a6b-4c8d-9e0f-112233445566',
      type: TransactionType.CREDIT,
      status: TransactionStatus.COMPLETED,
      amountMinor: '5000',
      balanceBeforeMinor: '10000',
      balanceAfterMinor: '15000',
      referenceId: 'TOPUP-0001',
      description: null,
      failureReason: null,
      createdAt: new Date('2026-08-10T10:00:00Z'),
      wallet: buildWallet(),
      ...overrides,
    } as Transaction;
  }

  beforeEach(async () => {
    entityManager = {
      findOne: jest.fn(),
      create: jest.fn((_entity: unknown, data: Record<string, unknown>) => ({ ...data })),
      save: jest.fn(async (targetOrEntity: unknown, maybeEntity?: unknown) => {
        const entity = (maybeEntity ?? targetOrEntity) as Record<string, unknown>;
        return { id: entity.id ?? 'generated-transaction-id', ...entity };
      }),
    };

    transactionRepository = { findOne: jest.fn().mockResolvedValue(null) };

    dataSource = {
      // Runs the callback immediately, as a real transaction would.
      transaction: jest.fn(async (callback: (manager: unknown) => unknown) =>
        callback(entityManager),
      ),
      getRepository: jest.fn(() => transactionRepository),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [LedgerService, { provide: getDataSourceToken(), useValue: dataSource }],
    }).compile();

    ledgerService = module.get<LedgerService>(LedgerService);
  });

  describe('credit', () => {
    it('increases the balance and records the balance either side of the move', async () => {
      entityManager.findOne.mockResolvedValue(buildWallet());

      const result = await ledgerService.credit('3f1d2c4e-5a6b-4c8d-9e0f-112233445566', {
        amount: '50.00',
        referenceId: 'TOPUP-0001',
        description: 'Driver top-up',
      });

      expect(result.transaction.status).toBe(TransactionStatus.COMPLETED);
      expect(result.transaction.type).toBe(TransactionType.CREDIT);
      expect(result.transaction.amountMinor).toBe('5000');
      expect(result.transaction.balanceBeforeMinor).toBe('10000');
      expect(result.transaction.balanceAfterMinor).toBe('15000');
      expect(result.wallet.balanceMinor).toBe('15000');
      expect(result.idempotentReplay).toBe(false);
    });

    it('takes a pessimistic write lock on the wallet row before reading the balance', async () => {
      entityManager.findOne.mockResolvedValue(buildWallet());

      await ledgerService.credit('3f1d2c4e-5a6b-4c8d-9e0f-112233445566', {
        amount: '10.00',
        referenceId: 'TOPUP-0002',
      });

      // This is the difference between a safe check-then-act and a race.
      expect(entityManager.findOne).toHaveBeenCalledWith(
        Wallet,
        expect.objectContaining({ lock: { mode: 'pessimistic_write' } }),
      );
    });
  });

  describe('debit', () => {
    it('decreases the balance when funds are sufficient', async () => {
      entityManager.findOne.mockResolvedValue(buildWallet());

      const result = await ledgerService.debit('3f1d2c4e-5a6b-4c8d-9e0f-112233445566', {
        amount: '30.00',
        referenceId: 'PAYOUT-0001',
      });

      expect(result.transaction.type).toBe(TransactionType.DEBIT);
      expect(result.transaction.balanceBeforeMinor).toBe('10000');
      expect(result.transaction.balanceAfterMinor).toBe('7000');
      expect(result.wallet.balanceMinor).toBe('7000');
    });

    it('refuses a debit larger than the balance and never lets it go negative', async () => {
      entityManager.findOne.mockResolvedValue(buildWallet({ balanceMinor: '1000' }));

      await expect(
        ledgerService.debit('3f1d2c4e-5a6b-4c8d-9e0f-112233445566', {
          amount: '50.00',
          referenceId: 'PAYOUT-0002',
        }),
      ).rejects.toThrow(InsufficientFundsException);

      const savedTransaction = entityManager.save.mock.calls[0][0];
      expect(savedTransaction.status).toBe(TransactionStatus.FAILED);
      expect(savedTransaction.failureReason).toBe('INSUFFICIENT_FUNDS');
      // A failed attempt must not claim to have moved money.
      expect(savedTransaction.balanceBeforeMinor).toBe('1000');
      expect(savedTransaction.balanceAfterMinor).toBe('1000');
      // Exactly one save: the audit record. The wallet was never written.
      expect(entityManager.save).toHaveBeenCalledTimes(1);
    });

    it('allows a debit that lands exactly on zero', async () => {
      entityManager.findOne.mockResolvedValue(buildWallet({ balanceMinor: '5000' }));

      const result = await ledgerService.debit('3f1d2c4e-5a6b-4c8d-9e0f-112233445566', {
        amount: '50.00',
        referenceId: 'PAYOUT-0003',
      });

      expect(result.transaction.balanceAfterMinor).toBe('0');
      expect(result.wallet.balanceMinor).toBe('0');
    });

    it('records and refuses movement on a wallet that is not ACTIVE', async () => {
      entityManager.findOne.mockResolvedValue(buildWallet({ status: WalletStatus.FROZEN }));

      await expect(
        ledgerService.debit('3f1d2c4e-5a6b-4c8d-9e0f-112233445566', {
          amount: '10.00',
          referenceId: 'PAYOUT-0004',
        }),
      ).rejects.toThrow(WalletNotActiveException);

      expect(entityManager.save.mock.calls[0][0].failureReason).toBe('WALLET_NOT_ACTIVE');
    });

    it('raises 404 for an unknown wallet without recording anything', async () => {
      entityManager.findOne.mockResolvedValue(null);

      await expect(
        ledgerService.debit('11111111-1111-4111-8111-111111111111', {
          amount: '10.00',
          referenceId: 'PAYOUT-0005',
        }),
      ).rejects.toThrow(NotFoundException);

      expect(entityManager.save).not.toHaveBeenCalled();
    });
  });

  describe('idempotency by referenceId', () => {
    it('replays the original transaction instead of moving money twice', async () => {
      const original = buildStoredTransaction();
      transactionRepository.findOne.mockResolvedValue(original);

      const result = await ledgerService.credit('3f1d2c4e-5a6b-4c8d-9e0f-112233445566', {
        amount: '50.00',
        referenceId: 'TOPUP-0001',
      });

      expect(result.transaction.id).toBe(original.id);
      expect(result.idempotentReplay).toBe(true);
      // The decisive assertion: no database transaction was opened at all,
      // so no balance could have changed.
      expect(dataSource.transaction).not.toHaveBeenCalled();
    });

    it('replays the original rejection when the first attempt failed', async () => {
      transactionRepository.findOne.mockResolvedValue(
        buildStoredTransaction({
          type: TransactionType.DEBIT,
          status: TransactionStatus.FAILED,
          amountMinor: '50000',
          balanceBeforeMinor: '1000',
          balanceAfterMinor: '1000',
          failureReason: 'INSUFFICIENT_FUNDS',
          wallet: buildWallet({ balanceMinor: '1000' }),
        }),
      );

      // Same key in, same answer out — even after unrelated funds arrive.
      await expect(
        ledgerService.debit('3f1d2c4e-5a6b-4c8d-9e0f-112233445566', {
          amount: '500.00',
          referenceId: 'PAYOUT-FAILED-0001',
        }),
      ).rejects.toMatchObject({
        response: { code: 'INSUFFICIENT_FUNDS', idempotentReplay: true },
      });

      expect(dataSource.transaction).not.toHaveBeenCalled();
    });

    it('replays the winner when two identical requests race past the first check', async () => {
      // Both requests see "not processed yet"...
      transactionRepository.findOne.mockResolvedValueOnce(null);

      // ...then this one loses the race on the unique index.
      const uniqueViolation = Object.assign(new Error('duplicate key value'), {
        code: '23505',
        constraint: 'uq_transactions_reference_id',
      });
      dataSource.transaction.mockRejectedValueOnce(uniqueViolation);

      // By the time the violation is raised, the winner has committed.
      const winner = buildStoredTransaction({ referenceId: 'RACE-0001' });
      transactionRepository.findOne.mockResolvedValueOnce(winner);

      const result = await ledgerService.credit('3f1d2c4e-5a6b-4c8d-9e0f-112233445566', {
        amount: '50.00',
        referenceId: 'RACE-0001',
      });

      expect(result.transaction.id).toBe(winner.id);
      expect(result.idempotentReplay).toBe(true);
    });
  });

  describe('amount handling', () => {
    it('rejects an amount with more decimal places than the currency supports', async () => {
      entityManager.findOne.mockResolvedValue(buildWallet());

      await expect(
        ledgerService.credit('3f1d2c4e-5a6b-4c8d-9e0f-112233445566', {
          amount: '10.005',
          referenceId: 'TOPUP-0003',
        }),
      ).rejects.toThrow(/decimal places/);

      // A malformed request is not a failed credit; nothing is recorded.
      expect(entityManager.save).not.toHaveBeenCalled();
    });

    it('handles balances beyond Number.MAX_SAFE_INTEGER without precision loss', async () => {
      entityManager.findOne.mockResolvedValue(buildWallet({ balanceMinor: '9007199254740993' }));

      const result = await ledgerService.credit('3f1d2c4e-5a6b-4c8d-9e0f-112233445566', {
        amount: '0.01',
        referenceId: 'TOPUP-0004',
      });

      // As a JS number, 9007199254740993 is not representable at all: it parses
      // to ...992, and adding 1 leaves it at ...992 — the credit vanishes
      // silently. BigInt gives the correct ...994.
      expect(result.transaction.balanceAfterMinor).toBe('9007199254740994');
    });
  });
});
