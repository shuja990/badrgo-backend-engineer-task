/**
 * Lifecycle state of a wallet.
 *
 * FROZEN blocks both credits and debits while preserving the balance — used
 * during fraud review. CLOSED is terminal and only permitted at zero balance,
 * so money can never be stranded in an unreachable wallet.
 */
export enum WalletStatus {
  ACTIVE = 'ACTIVE',
  FROZEN = 'FROZEN',
  CLOSED = 'CLOSED',
}
