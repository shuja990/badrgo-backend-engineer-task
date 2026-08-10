import * as Joi from 'joi';

/**
 * Environment contract for the API.
 *
 * The application refuses to boot when a required variable is missing or
 * malformed. Failing at startup is deliberate: a wallet service that starts
 * with a half-configured database connection would surface the problem later
 * as a runtime error in the middle of a money operation.
 */
export const envValidationSchema = Joi.object({
  NODE_ENV: Joi.string().valid('development', 'test', 'production').default('development'),
  PORT: Joi.number().port().default(4000),

  DATABASE_HOST: Joi.string().required(),
  DATABASE_PORT: Joi.number().port().default(5432),
  DATABASE_USER: Joi.string().required(),
  DATABASE_PASSWORD: Joi.string().allow('').required(),
  DATABASE_NAME: Joi.string().required(),

  // Migrations are run explicitly (never `synchronize`) so schema changes are
  // reviewable in version control. This flag only controls whether the API
  // applies pending migrations on boot, which is convenient inside Docker.
  DATABASE_RUN_MIGRATIONS_ON_BOOT: Joi.boolean().default(false),

  // Comma-separated list of browser origins allowed to call the API.
  CORS_ORIGINS: Joi.string().default('http://localhost:3000'),
});
