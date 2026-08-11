import { NestFactory } from '@nestjs/core';
import { DataSource } from 'typeorm';
import { AppModule } from '../../app.module';
import { LedgerService } from '../../transactions/ledger.service';
import { UsersService } from '../../users/users.service';
import { WalletsService } from '../../wallets/wallets.service';
import { WalletStatus } from '../../wallets/wallet-status.enum';
import { formatMinorUnitsToDecimal } from '../../common/money/money';

/**
 * Development seed data.
 *
 * Money is moved through LedgerService rather than inserted with raw SQL, so
 * seeded data obeys exactly the same rules as production traffic: balances
 * reconcile against the ledger, and every row has a real balanceBefore and
 * balanceAfter. Duplicating the balance arithmetic here would let the seed
 * drift away from the real implementation and hide bugs.
 *
 * Run with: npm run seed
 */

const DAYS_OF_HISTORY = 10;

interface SeedUser {
  name: string;
  phone: string;
  email: string;
  currencies: string[];
}

const SEED_USERS: SeedUser[] = [
  {
    name: 'Ayesha Khan',
    phone: '+923001110001',
    email: 'ayesha.khan@example.com',
    currencies: ['PKR', 'USD'],
  },
  {
    name: 'Bilal Ahmed',
    phone: '+923001110002',
    email: 'bilal.ahmed@example.com',
    currencies: ['PKR'],
  },
  {
    name: 'Fatima Noor',
    phone: '+923001110003',
    email: 'fatima.noor@example.com',
    currencies: ['PKR'],
  },
  {
    name: 'Hamza Sheikh',
    phone: '+923001110004',
    email: 'hamza.sheikh@example.com',
    currencies: ['PKR'],
  },
  {
    name: 'Zainab Malik',
    phone: '+923001110005',
    email: 'zainab.malik@example.com',
    currencies: ['PKR'],
  },
  {
    name: 'Usman Tariq',
    phone: '+923001110006',
    email: 'usman.tariq@example.com',
    currencies: ['PKR'],
  },
];

async function seed(): Promise<void> {
  if (process.env.NODE_ENV === 'production') {
    throw new Error('Refusing to seed: NODE_ENV is production and seeding truncates all tables');
  }

  const applicationContext = await NestFactory.createApplicationContext(AppModule, {
    logger: ['error', 'warn'],
  });

  const dataSource = applicationContext.get(DataSource);
  const usersService = applicationContext.get(UsersService);
  const walletsService = applicationContext.get(WalletsService);
  const ledgerService = applicationContext.get(LedgerService);

  try {
    console.log('Clearing existing data...');
    await dataSource.query('TRUNCATE TABLE transactions, wallets, users RESTART IDENTITY CASCADE');

    console.log('Creating users and wallets...');
    const walletIds: { id: string; currency: string }[] = [];

    for (const seedUser of SEED_USERS) {
      const user = await usersService.create({
        name: seedUser.name,
        phone: seedUser.phone,
        email: seedUser.email,
      });

      for (const currency of seedUser.currencies) {
        const wallet = await walletsService.create({ userId: user.id, currency });
        walletIds.push({ id: wallet.id, currency });
      }
    }

    console.log(`Creating ${DAYS_OF_HISTORY} days of transaction history...`);
    let completedCount = 0;
    let failedCount = 0;

    // Oldest day first so each wallet has funds before anything is debited.
    for (let daysAgo = DAYS_OF_HISTORY - 1; daysAgo >= 0; daysAgo -= 1) {
      const referencesForDay: string[] = [];

      for (const [walletIndex, wallet] of walletIds.entries()) {
        // Deterministic amounts: a rerun of the seed produces the same numbers,
        // so screenshots and manual test steps stay valid.
        const creditMinor = BigInt(120_000 + walletIndex * 13_750 + daysAgo * 4_500);
        const creditReference = `SEED-CREDIT-D${daysAgo}-W${walletIndex}`;

        await ledgerService.credit(wallet.id, {
          amount: formatMinorUnitsToDecimal(creditMinor, wallet.currency),
          referenceId: creditReference,
          description: 'Ride earnings settlement',
        });
        referencesForDay.push(creditReference);
        completedCount += 1;

        // Roughly two thirds of wallets also pay out each day.
        if ((walletIndex + daysAgo) % 3 !== 0) {
          const debitMinor = creditMinor / 3n;
          const debitReference = `SEED-DEBIT-D${daysAgo}-W${walletIndex}`;

          await ledgerService.debit(wallet.id, {
            amount: formatMinorUnitsToDecimal(debitMinor, wallet.currency),
            referenceId: debitReference,
            description: 'Withdrawal to bank account',
          });
          referencesForDay.push(debitReference);
          completedCount += 1;
        }
      }

      // One rejected attempt every few days, so the failed-attempts view and
      // the reports have realistic data to show.
      if (daysAgo % 4 === 0) {
        const overdraftReference = `SEED-FAILED-D${daysAgo}`;
        try {
          await ledgerService.debit(walletIds[0].id, {
            amount: '9999999.00',
            referenceId: overdraftReference,
            description: 'Attempted withdrawal above balance',
          });
        } catch {
          // Expected: the ledger refuses it and records a FAILED row.
          referencesForDay.push(overdraftReference);
          failedCount += 1;
        }
      }

      await backdateTransactions(dataSource, referencesForDay, daysAgo);
    }

    // One frozen wallet so the UI has a non-ACTIVE state to display. Set
    // directly because there is no "freeze wallet" endpoint in this scope.
    const lastWallet = walletIds[walletIds.length - 1];
    await dataSource.query('UPDATE wallets SET status = $1 WHERE id = $2', [
      WalletStatus.FROZEN,
      lastWallet.id,
    ]);

    const [summary] = await dataSource.query(`
      SELECT
        (SELECT COUNT(*) FROM users)::text        AS users,
        (SELECT COUNT(*) FROM wallets)::text      AS wallets,
        (SELECT COUNT(*) FROM transactions)::text AS transactions
    `);

    console.log('\nSeed complete:');
    console.log(`  users        : ${summary.users}`);
    console.log(`  wallets      : ${summary.wallets} (1 frozen, to exercise the UI state)`);
    console.log(
      `  transactions : ${summary.transactions} (${completedCount} completed, ${failedCount} failed)`,
    );
    console.log(`  history      : ${DAYS_OF_HISTORY} days`);
  } finally {
    await applicationContext.close();
  }
}

/**
 * Moves a day's transactions into the past.
 *
 * The ledger always stamps `created_at` with the current time, which is correct
 * — a ledger entry records when something actually happened. Backdating is a
 * seed-only concern so the daily report has more than one day of history, and
 * is the single place in this codebase that rewrites a ledger row.
 */
async function backdateTransactions(
  dataSource: DataSource,
  referenceIds: string[],
  daysAgo: number,
): Promise<void> {
  if (referenceIds.length === 0) {
    return;
  }

  await dataSource.query(
    `UPDATE transactions
        SET created_at = now() - ($1 || ' days')::interval
      WHERE reference_id = ANY($2::varchar[])`,
    [daysAgo, referenceIds],
  );
}

seed()
  .then(() => process.exit(0))
  .catch((error) => {
    console.error('Seed failed:', error);
    process.exit(1);
  });
