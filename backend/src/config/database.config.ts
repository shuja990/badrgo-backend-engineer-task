import { DataSourceOptions } from 'typeorm';
import { join } from 'path';

/**
 * Builds TypeORM connection options from environment variables.
 *
 * Shared by the Nest module (runtime) and `data-source.ts` (CLI migrations)
 * so both always agree on host, credentials and migration location.
 */
export function buildDatabaseOptions(env: NodeJS.ProcessEnv): DataSourceOptions {
  return {
    type: 'postgres',
    host: env.DATABASE_HOST,
    port: Number(env.DATABASE_PORT ?? 5432),
    username: env.DATABASE_USER,
    password: env.DATABASE_PASSWORD,
    database: env.DATABASE_NAME,

    // Entities and migrations are resolved from source in development and from
    // the compiled output in production; the glob covers both extensions.
    entities: [join(__dirname, '..', '**', '*.entity.{ts,js}')],
    migrations: [join(__dirname, '..', 'database', 'migrations', '*.{ts,js}')],

    // Never true. Schema changes go through reviewed migration files, because
    // an auto-synchronised schema can silently drop a column holding balances.
    synchronize: false,

    logging: env.NODE_ENV === 'development' ? ['error', 'warn', 'migration'] : ['error'],
  };
}
