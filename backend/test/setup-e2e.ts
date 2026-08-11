import { config as loadEnvFile } from 'dotenv';

// Load the developer's .env, then redirect the connection to the test database.
// These assignments happen before Nest boots, and dotenv does not overwrite
// variables that already exist, so the test database always wins.
loadEnvFile();

process.env.NODE_ENV = 'test';
process.env.DATABASE_NAME = process.env.TEST_DATABASE_NAME ?? 'badrgo_test';

// The test database is created empty, so the suite applies migrations on boot.
process.env.DATABASE_RUN_MIGRATIONS_ON_BOOT = 'true';
