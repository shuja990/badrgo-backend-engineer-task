import { INestApplication } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { DataSource } from 'typeorm';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { configureApp } from '../src/common/configure-app';

/**
 * End-to-end tests against a real PostgreSQL database.
 *
 * These exist because the guarantees that matter most cannot be proven with
 * mocks. A mocked repository will happily pretend to take a row lock; only a
 * real database can show that ten simultaneous debits serialise correctly and
 * that the unique index stops a duplicate referenceId under true concurrency.
 *
 * Requires a reachable PostgreSQL and the `badrgo_test` database to exist:
 *   createdb badrgo_test   (or: CREATE DATABASE badrgo_test;)
 *   npm run test:e2e
 */
describe('Wallet ledger (e2e)', () => {
  let app: INestApplication;
  let dataSource: DataSource;
  let server: ReturnType<INestApplication['getHttpServer']>;

  beforeAll(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = configureApp(moduleFixture.createNestApplication());
    await app.init();

    dataSource = app.get(DataSource);
    server = app.getHttpServer();
  });

  afterAll(async () => {
    await app?.close();
  });

  beforeEach(async () => {
    // Truncate rather than drop: the schema and its constraints are exactly
    // what is under test, so they must survive between cases.
    await dataSource.query('TRUNCATE TABLE transactions, wallets, users RESTART IDENTITY CASCADE');
  });

  /** Creates a user with a PKR wallet and returns the wallet id. */
  async function createWallet(): Promise<string> {
    const unique = Date.now() + Math.floor(Math.random() * 1000);

    const userResponse = await request(server)
      .post('/users')
      .send({
        name: 'Ledger Test User',
        phone: `+92300${String(unique).slice(-7)}`,
        email: `ledger-${unique}@example.com`,
      })
      .expect(201);

    const walletResponse = await request(server)
      .post('/wallets')
      .send({ userId: userResponse.body.id, currency: 'PKR' })
      .expect(201);

    return walletResponse.body.id;
  }

  /**
   * Deliberately not `async`: returning supertest's chainable Test (rather than
   * a plain Promise) keeps `.expect(201)` available at the call sites.
   */
  function creditWallet(walletId: string, amount: string, referenceId: string) {
    return request(server).post(`/wallets/${walletId}/credit`).send({ amount, referenceId });
  }

  async function getBalance(walletId: string): Promise<string> {
    const response = await request(server).get(`/wallets/${walletId}`).expect(200);
    return response.body.balance;
  }

  describe('credit', () => {
    it('adds money and records the balance either side of the move', async () => {
      const walletId = await createWallet();

      const response = await creditWallet(walletId, '1500.50', 'E2E-CREDIT-0001').expect(201);

      expect(response.body).toMatchObject({
        type: 'CREDIT',
        status: 'COMPLETED',
        amount: '1500.50',
        balanceBefore: '0.00',
        balanceAfter: '1500.50',
      });
      expect(await getBalance(walletId)).toBe('1500.50');
    });
  });

  describe('debit', () => {
    it('removes money when funds are sufficient', async () => {
      const walletId = await createWallet();
      await creditWallet(walletId, '1000.00', 'E2E-CREDIT-0002').expect(201);

      const response = await request(server)
        .post(`/wallets/${walletId}/debit`)
        .send({ amount: '250.25', referenceId: 'E2E-DEBIT-0001' })
        .expect(201);

      expect(response.body).toMatchObject({
        type: 'DEBIT',
        status: 'COMPLETED',
        balanceBefore: '1000.00',
        balanceAfter: '749.75',
      });
      expect(await getBalance(walletId)).toBe('749.75');
    });

    it('refuses to overdraw and records the rejected attempt', async () => {
      const walletId = await createWallet();
      await creditWallet(walletId, '100.00', 'E2E-CREDIT-0003').expect(201);

      const response = await request(server)
        .post(`/wallets/${walletId}/debit`)
        .send({ amount: '100.01', referenceId: 'E2E-DEBIT-OVERDRAW' })
        .expect(422);

      expect(response.body.code).toBe('INSUFFICIENT_FUNDS');
      expect(await getBalance(walletId)).toBe('100.00');

      const failed = await request(server)
        .get(`/wallets/${walletId}/transactions?status=FAILED`)
        .expect(200);

      expect(failed.body.meta.total).toBe(1);
      expect(failed.body.data[0]).toMatchObject({
        status: 'FAILED',
        failureReason: 'INSUFFICIENT_FUNDS',
        // A failed attempt must not claim to have moved money.
        balanceBefore: '100.00',
        balanceAfter: '100.00',
      });
    });
  });

  describe('idempotency', () => {
    it('processes a repeated referenceId only once', async () => {
      const walletId = await createWallet();

      const first = await creditWallet(walletId, '500.00', 'E2E-DUPLICATE-0001').expect(201);
      const second = await creditWallet(walletId, '500.00', 'E2E-DUPLICATE-0001').expect(201);

      expect(second.body.id).toBe(first.body.id);
      expect(second.body.idempotentReplay).toBe(true);
      expect(await getBalance(walletId)).toBe('500.00');

      const transactions = await request(server)
        .get(`/wallets/${walletId}/transactions`)
        .expect(200);
      expect(transactions.body.meta.total).toBe(1);
    });

    it('keeps exactly one transaction when duplicates arrive simultaneously', async () => {
      const walletId = await createWallet();

      // No await between the calls: all five are in flight at once, so they
      // race on the unique index rather than being caught by the pre-check.
      const responses = await Promise.all(
        Array.from({ length: 5 }, () => creditWallet(walletId, '200.00', 'E2E-RACE-DUP-0001')),
      );

      responses.forEach((response) => expect(response.status).toBe(201));

      const distinctIds = new Set(responses.map((response) => response.body.id));
      expect(distinctIds.size).toBe(1);
      expect(await getBalance(walletId)).toBe('200.00');
    });
  });

  describe('concurrency', () => {
    it('serialises simultaneous debits and never lets the balance go negative', async () => {
      const walletId = await createWallet();
      await creditWallet(walletId, '50.00', 'E2E-CONCURRENT-SEED').expect(201);

      // Ten debits of 10.00 against a balance of 50.00, all in flight together.
      // Without the row lock, several would read the same balance, each decide
      // there are enough funds, and the balance would end up negative.
      const responses = await Promise.all(
        Array.from({ length: 10 }, (_, index) =>
          request(server)
            .post(`/wallets/${walletId}/debit`)
            .send({ amount: '10.00', referenceId: `E2E-CONCURRENT-${index}` }),
        ),
      );

      const succeeded = responses.filter((response) => response.status === 201);
      const refused = responses.filter((response) => response.status === 422);

      expect(succeeded).toHaveLength(5);
      expect(refused).toHaveLength(5);
      refused.forEach((response) => expect(response.body.code).toBe('INSUFFICIENT_FUNDS'));

      expect(await getBalance(walletId)).toBe('0.00');

      // The strongest check: no row anywhere ever went below zero.
      const [{ min_balance: minimumBalance }] = await dataSource.query(
        'SELECT MIN(balance_after_minor)::text AS min_balance FROM transactions',
      );
      expect(BigInt(minimumBalance)).toBeGreaterThanOrEqual(0n);
    });

    it('keeps the ledger reconciled with the wallet balance', async () => {
      const walletId = await createWallet();
      await creditWallet(walletId, '900.00', 'E2E-RECONCILE-CREDIT-1').expect(201);
      await creditWallet(walletId, '100.50', 'E2E-RECONCILE-CREDIT-2').expect(201);
      await request(server)
        .post(`/wallets/${walletId}/debit`)
        .send({ amount: '250.25', referenceId: 'E2E-RECONCILE-DEBIT-1' })
        .expect(201);

      // Independent derivation: replay the ledger and compare with the stored
      // balance. If these ever disagree, one of them is lying.
      const [totals] = await dataSource.query(
        `
        SELECT COALESCE(SUM(
                 CASE WHEN type = 'CREDIT' THEN amount_minor ELSE -amount_minor END
               ), 0)::text AS net_minor
        FROM transactions
        WHERE wallet_id = $1 AND status = 'COMPLETED'
        `,
        [walletId],
      );
      const [wallet] = await dataSource.query(
        'SELECT balance_minor::text AS balance_minor FROM wallets WHERE id = $1',
        [walletId],
      );

      expect(wallet.balance_minor).toBe(totals.net_minor);
      expect(await getBalance(walletId)).toBe('750.25');
    });
  });
});
