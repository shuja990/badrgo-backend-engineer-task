import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Initial schema: users, wallets and the immutable transaction ledger.
 *
 * Written by hand rather than generated so every constraint is deliberate and
 * reviewable. The database — not just the application — enforces the two rules
 * that would be fatal if broken:
 *
 *   1. `chk_wallets_balance_non_negative` makes a negative balance impossible
 *      to persist, even if a future code change forgets the funds check.
 *   2. `uq_transactions_reference_id` makes double-processing of the same
 *      referenceId impossible, even under concurrent duplicate requests.
 *
 * Application-level checks give good error messages; these constraints are the
 * guarantee. Both layers are intentional.
 */
export class InitialSchema1786406400000 implements MigrationInterface {
  name = 'InitialSchema1786406400000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TYPE "users_status_enum" AS ENUM ('ACTIVE', 'INACTIVE', 'SUSPENDED')
    `);
    await queryRunner.query(`
      CREATE TYPE "wallets_status_enum" AS ENUM ('ACTIVE', 'FROZEN', 'CLOSED')
    `);
    await queryRunner.query(`
      CREATE TYPE "transactions_type_enum" AS ENUM ('CREDIT', 'DEBIT')
    `);
    await queryRunner.query(`
      CREATE TYPE "transactions_status_enum" AS ENUM ('COMPLETED', 'FAILED')
    `);

    await queryRunner.query(`
      CREATE TABLE "users" (
        "id"         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        "name"       varchar(120) NOT NULL,
        "phone"      varchar(20)  NOT NULL,
        "email"      varchar(255) NOT NULL,
        "status"     "users_status_enum" NOT NULL DEFAULT 'ACTIVE',
        "created_at" timestamptz  NOT NULL DEFAULT now(),
        "updated_at" timestamptz  NOT NULL DEFAULT now()
      )
    `);
    await queryRunner.query(`CREATE UNIQUE INDEX "idx_users_phone" ON "users" ("phone")`);
    await queryRunner.query(`CREATE UNIQUE INDEX "idx_users_email" ON "users" ("email")`);

    await queryRunner.query(`
      CREATE TABLE "wallets" (
        "id"            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        "user_id"       uuid   NOT NULL REFERENCES "users" ("id") ON DELETE RESTRICT,
        "currency"      char(3) NOT NULL,
        "balance_minor" bigint NOT NULL DEFAULT 0,
        "status"        "wallets_status_enum" NOT NULL DEFAULT 'ACTIVE',
        "created_at"    timestamptz NOT NULL DEFAULT now(),
        "updated_at"    timestamptz NOT NULL DEFAULT now(),
        -- The hard floor on balances. A bug in application code cannot write
        -- a negative balance past this constraint; the transaction aborts.
        CONSTRAINT "chk_wallets_balance_non_negative" CHECK ("balance_minor" >= 0),
        -- One wallet per user per currency keeps "the driver's PKR wallet"
        -- unambiguous, which matters when operations staff credit a payout.
        CONSTRAINT "uq_wallets_user_currency" UNIQUE ("user_id", "currency")
      )
    `);
    await queryRunner.query(`CREATE INDEX "idx_wallets_user_id" ON "wallets" ("user_id")`);

    await queryRunner.query(`
      CREATE TABLE "transactions" (
        "id"                   uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        "wallet_id"            uuid   NOT NULL REFERENCES "wallets" ("id") ON DELETE RESTRICT,
        "type"                 "transactions_type_enum"   NOT NULL,
        "status"               "transactions_status_enum" NOT NULL,
        "amount_minor"         bigint NOT NULL,
        "balance_before_minor" bigint NOT NULL,
        "balance_after_minor"  bigint NOT NULL,
        "reference_id"         varchar(100) NOT NULL,
        "description"          varchar(255),
        "failure_reason"       varchar(255),
        "created_at"           timestamptz NOT NULL DEFAULT now(),
        -- Direction is carried by "type"; the amount itself is always positive.
        CONSTRAINT "chk_transactions_amount_positive" CHECK ("amount_minor" > 0),
        -- A failed attempt must not claim to have moved money.
        CONSTRAINT "chk_transactions_failed_balance_unchanged" CHECK (
          "status" <> 'FAILED' OR "balance_before_minor" = "balance_after_minor"
        ),
        -- Every failure is explainable; every success has nothing to explain.
        CONSTRAINT "chk_transactions_failure_reason_presence" CHECK (
          ("status" = 'FAILED'    AND "failure_reason" IS NOT NULL) OR
          ("status" = 'COMPLETED' AND "failure_reason" IS NULL)
        )
      )
    `);

    // The idempotency guarantee. Covers FAILED rows too, so retrying a rejected
    // debit replays the rejection rather than succeeding once funds arrive.
    await queryRunner.query(`
      CREATE UNIQUE INDEX "uq_transactions_reference_id" ON "transactions" ("reference_id")
    `);
    // Serves the wallet statement query: newest entries for one wallet.
    await queryRunner.query(`
      CREATE INDEX "idx_transactions_wallet_created"
        ON "transactions" ("wallet_id", "created_at" DESC)
    `);
    // Serves the daily summary report, which scans by date across all wallets.
    await queryRunner.query(`
      CREATE INDEX "idx_transactions_created_at" ON "transactions" ("created_at")
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE IF EXISTS "transactions"`);
    await queryRunner.query(`DROP TABLE IF EXISTS "wallets"`);
    await queryRunner.query(`DROP TABLE IF EXISTS "users"`);
    await queryRunner.query(`DROP TYPE IF EXISTS "transactions_status_enum"`);
    await queryRunner.query(`DROP TYPE IF EXISTS "transactions_type_enum"`);
    await queryRunner.query(`DROP TYPE IF EXISTS "wallets_status_enum"`);
    await queryRunner.query(`DROP TYPE IF EXISTS "users_status_enum"`);
  }
}
