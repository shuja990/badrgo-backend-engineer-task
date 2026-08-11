import { Injectable, Logger, NotFoundException } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource, EntityManager } from 'typeorm';
import { LedgerOperationDto } from './dto/ledger-operation.dto';
import { Transaction } from './transaction.entity';
import { TransactionStatus } from './transaction-status.enum';
import { TransactionType } from './transaction-type.enum';
import {
  InsufficientFundsException,
  LedgerErrorCode,
  WalletNotActiveException,
} from './ledger.exceptions';
import { Wallet } from '../wallets/wallet.entity';
import { WalletStatus } from '../wallets/wallet-status.enum';
import { isUniqueViolation } from '../common/database/postgres-error';
import { formatMinorUnitsToDecimal, parseDecimalToMinorUnits } from '../common/money/money';

/** What a successful (or replayed) ledger operation returns to the caller. */
export interface LedgerResult {
  transaction: Transaction;
  wallet: Wallet;
  /** True when the referenceId had already been processed and this is a replay. */
  idempotentReplay: boolean;
}

/**
 * The only component in the system permitted to change a wallet balance.
 *
 * Credit and debit are the same routine with the sign flipped, so the two can
 * never drift apart in their handling of locking, idempotency or the audit
 * trail. Everything else — controllers, reports, the seed script — reads
 * balances but goes through here to change them.
 *
 * Three guarantees are implemented here, each also backed by a database
 * constraint so that a future bug in this file still cannot corrupt money:
 *
 *   1. Idempotency — the same referenceId is processed at most once.
 *   2. No negative balances — a debit beyond the balance is recorded and refused.
 *   3. Concurrency safety — simultaneous operations on one wallet are serialised
 *      by a row-level lock, so they queue instead of racing.
 */
@Injectable()
export class LedgerService {
  private readonly logger = new Logger(LedgerService.name);

  constructor(@InjectDataSource() private readonly dataSource: DataSource) {}

  async credit(walletId: string, dto: LedgerOperationDto): Promise<LedgerResult> {
    return this.applyTransaction(walletId, TransactionType.CREDIT, dto);
  }

  async debit(walletId: string, dto: LedgerOperationDto): Promise<LedgerResult> {
    return this.applyTransaction(walletId, TransactionType.DEBIT, dto);
  }

  /**
   * Applies one money movement atomically.
   *
   * Sequence, and why it is in this order:
   *
   *   a. Look up the referenceId first. The overwhelmingly common duplicate is
   *      a client retry seconds or minutes later, and answering it with a plain
   *      SELECT avoids opening a transaction and taking a lock at all.
   *
   *   b. Open a database transaction and take a pessimistic write lock on the
   *      wallet row (SELECT ... FOR UPDATE). Everything after this point — the
   *      balance read, the funds check, the write — happens while no other
   *      request can touch this wallet. This is what makes the check-then-act
   *      sequence safe; without the lock two debits could both read the same
   *      balance, both decide there are enough funds, and both subtract.
   *
   *   c. Insert the ledger entry, then update the balance. If the unique index
   *      on reference_id rejects the insert, the whole transaction rolls back
   *      and the balance is untouched.
   *
   * Business rejections (insufficient funds, frozen wallet) deliberately do NOT
   * throw inside the transaction: they are recorded as FAILED rows and must be
   * committed, so the error is raised after the transaction closes.
   */
  private async applyTransaction(
    walletId: string,
    type: TransactionType,
    dto: LedgerOperationDto,
  ): Promise<LedgerResult> {
    // (a) Fast path for a retry that arrives after the original finished.
    const alreadyProcessed = await this.findExistingByReferenceId(dto.referenceId);
    if (alreadyProcessed) {
      return this.replayOutcome(alreadyProcessed.transaction, alreadyProcessed.wallet);
    }

    try {
      const outcome = await this.dataSource.transaction(async (manager) =>
        this.executeWithinTransaction(manager, walletId, type, dto),
      );

      if (outcome.transaction.status === TransactionStatus.FAILED) {
        // Committed as an audit record, then reported to the caller as an error.
        this.throwForFailedTransaction(outcome.transaction, outcome.wallet, false);
      }

      return { ...outcome, idempotentReplay: false };
    } catch (error) {
      // (c) Two identical requests can both pass step (a) and reach the insert.
      // PostgreSQL lets exactly one win; the loser lands here. By the time the
      // unique violation is raised the winner has necessarily committed, so
      // re-reading always finds the authoritative outcome to replay.
      if (isUniqueViolation(error, 'uq_transactions_reference_id')) {
        this.logger.warn(
          `Concurrent duplicate referenceId ${dto.referenceId}; replaying the original outcome`,
        );
        const winner = await this.findExistingByReferenceId(dto.referenceId);
        if (winner) {
          return this.replayOutcome(winner.transaction, winner.wallet);
        }
      }
      throw error;
    }
  }

  private async executeWithinTransaction(
    manager: EntityManager,
    walletId: string,
    type: TransactionType,
    dto: LedgerOperationDto,
  ): Promise<Omit<LedgerResult, 'idempotentReplay'>> {
    // (b) SELECT ... FOR UPDATE. Any concurrent operation on this wallet blocks
    // here until this transaction commits or rolls back.
    // Relations are intentionally not loaded: PostgreSQL cannot apply FOR UPDATE
    // across the nullable side of an outer join.
    const wallet = await manager.findOne(Wallet, {
      where: { id: walletId },
      lock: { mode: 'pessimistic_write' },
    });

    if (!wallet) {
      // Thrown inside the transaction on purpose: with no wallet row there is
      // no valid foreign key, so a FAILED record cannot be written either.
      throw new NotFoundException(`Wallet ${walletId} was not found`);
    }

    // Parsing needs the wallet's currency to know the minor-unit exponent.
    // A malformed amount rolls the transaction back without recording anything:
    // a bad request is not a failed debit, it is a request that never happened.
    const amountMinor = parseDecimalToMinorUnits(dto.amount, wallet.currency);
    const balanceBeforeMinor = BigInt(wallet.balanceMinor);

    if (wallet.status !== WalletStatus.ACTIVE) {
      return this.recordFailure(
        manager,
        wallet,
        type,
        dto,
        amountMinor,
        balanceBeforeMinor,
        LedgerErrorCode.WALLET_NOT_ACTIVE,
      );
    }

    const balanceAfterMinor =
      type === TransactionType.CREDIT
        ? balanceBeforeMinor + amountMinor
        : balanceBeforeMinor - amountMinor;

    // The rule that must never break. The database CHECK constraint enforces it
    // too, but refusing here produces a useful message instead of a 500.
    if (balanceAfterMinor < 0n) {
      return this.recordFailure(
        manager,
        wallet,
        type,
        dto,
        amountMinor,
        balanceBeforeMinor,
        LedgerErrorCode.INSUFFICIENT_FUNDS,
      );
    }

    const transaction = await manager.save(
      manager.create(Transaction, {
        walletId: wallet.id,
        type,
        status: TransactionStatus.COMPLETED,
        amountMinor: amountMinor.toString(),
        balanceBeforeMinor: balanceBeforeMinor.toString(),
        balanceAfterMinor: balanceAfterMinor.toString(),
        referenceId: dto.referenceId,
        description: dto.description ?? null,
        failureReason: null,
      }),
    );

    wallet.balanceMinor = balanceAfterMinor.toString();
    const updatedWallet = await manager.save(Wallet, wallet);

    return { transaction, wallet: updatedWallet };
  }

  /**
   * Persists a rejected attempt.
   *
   * Rejections are recorded rather than discarded for two reasons: operations
   * staff need to see that a driver tried to withdraw more than their balance,
   * and the referenceId must stay consumed so a retry replays the rejection
   * instead of succeeding once unrelated funds arrive.
   */
  private async recordFailure(
    manager: EntityManager,
    wallet: Wallet,
    type: TransactionType,
    dto: LedgerOperationDto,
    amountMinor: bigint,
    balanceBeforeMinor: bigint,
    reason: LedgerErrorCode,
  ): Promise<Omit<LedgerResult, 'idempotentReplay'>> {
    const transaction = await manager.save(
      manager.create(Transaction, {
        walletId: wallet.id,
        type,
        status: TransactionStatus.FAILED,
        amountMinor: amountMinor.toString(),
        // Identical before and after: a failed attempt moved nothing.
        balanceBeforeMinor: balanceBeforeMinor.toString(),
        balanceAfterMinor: balanceBeforeMinor.toString(),
        referenceId: dto.referenceId,
        description: dto.description ?? null,
        failureReason: reason,
      }),
    );

    return { transaction, wallet };
  }

  /** Loads a previously processed transaction together with its wallet. */
  private async findExistingByReferenceId(
    referenceId: string,
  ): Promise<{ transaction: Transaction; wallet: Wallet } | null> {
    const transaction = await this.dataSource.getRepository(Transaction).findOne({
      where: { referenceId },
      relations: { wallet: true },
    });

    if (!transaction) {
      return null;
    }

    return { transaction, wallet: transaction.wallet };
  }

  /**
   * Returns the stored outcome for an already-processed referenceId.
   *
   * A replayed success returns the original transaction; a replayed failure
   * raises the original error again. Same key in, same answer out — which is
   * what idempotency means, and it is why a client that retries after a
   * timeout can never be charged twice.
   */
  private replayOutcome(transaction: Transaction, wallet: Wallet): LedgerResult {
    if (transaction.status === TransactionStatus.FAILED) {
      this.throwForFailedTransaction(transaction, wallet, true);
    }
    return { transaction, wallet, idempotentReplay: true };
  }

  private throwForFailedTransaction(
    transaction: Transaction,
    wallet: Wallet,
    isReplay: boolean,
  ): never {
    const currency = wallet.currency;

    if (transaction.failureReason === LedgerErrorCode.WALLET_NOT_ACTIVE) {
      throw new WalletNotActiveException(wallet.status, transaction.id, isReplay);
    }

    throw new InsufficientFundsException(
      formatMinorUnitsToDecimal(transaction.balanceBeforeMinor, currency),
      formatMinorUnitsToDecimal(transaction.amountMinor, currency),
      currency,
      transaction.id,
      isReplay,
    );
  }
}
