/**
 * Lifecycle state of a platform user (driver, courier or customer).
 *
 * Only ACTIVE users may have wallets credited or debited; the other states
 * exist so operations staff can stop money movement without deleting records,
 * which would break the audit trail.
 */
export enum UserStatus {
  ACTIVE = 'ACTIVE',
  INACTIVE = 'INACTIVE',
  SUSPENDED = 'SUSPENDED',
}
