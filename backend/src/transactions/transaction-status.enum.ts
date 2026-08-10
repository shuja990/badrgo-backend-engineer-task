/**
 * Outcome of an attempted money movement.
 *
 * Rejected attempts are stored as FAILED rather than discarded: operations
 * teams need to see that a driver tried to withdraw more than their balance,
 * and an idempotent retry of the same referenceId must replay the original
 * outcome instead of succeeding the second time.
 */
export enum TransactionStatus {
  COMPLETED = 'COMPLETED',
  FAILED = 'FAILED',
}
