/**
 * Helpers for reacting to specific PostgreSQL error codes.
 *
 * Matching on the numeric SQLSTATE rather than on message text keeps the
 * behaviour stable across PostgreSQL versions and locales — an error message
 * is translated and reworded between releases, the code is not.
 */

/** unique_violation — a UNIQUE index or constraint rejected the row. */
export const PG_UNIQUE_VIOLATION = '23505';

/** check_violation — a CHECK constraint rejected the row. */
export const PG_CHECK_VIOLATION = '23514';

interface PostgresDriverError {
  code?: string;
  constraint?: string;
  driverError?: { code?: string; constraint?: string };
}

function extractDriverError(error: unknown): PostgresDriverError | null {
  if (typeof error !== 'object' || error === null) {
    return null;
  }
  // TypeORM wraps driver errors in QueryFailedError but keeps the original
  // available both directly on the instance and under `driverError`.
  const candidate = error as PostgresDriverError;
  return candidate.driverError ?? candidate;
}

export function getPostgresErrorCode(error: unknown): string | undefined {
  return extractDriverError(error)?.code;
}

export function getViolatedConstraint(error: unknown): string | undefined {
  return extractDriverError(error)?.constraint;
}

export function isUniqueViolation(error: unknown, constraintName?: string): boolean {
  if (getPostgresErrorCode(error) !== PG_UNIQUE_VIOLATION) {
    return false;
  }
  return constraintName ? getViolatedConstraint(error) === constraintName : true;
}
