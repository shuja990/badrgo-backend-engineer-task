import type { TransactionStatus, TransactionType, WalletStatus } from '@/lib/types';

const BASE_CLASSES =
  'inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium ring-1 ring-inset';

const WALLET_STATUS_CLASSES: Record<WalletStatus, string> = {
  ACTIVE: 'bg-success-subtle text-success ring-success/20',
  FROZEN: 'bg-debit-subtle text-debit ring-debit/20',
  CLOSED: 'bg-surface-sunken text-content-muted ring-border-strong',
};

export function WalletStatusBadge({ status }: { status: WalletStatus }) {
  return <span className={`${BASE_CLASSES} ${WALLET_STATUS_CLASSES[status]}`}>{status}</span>;
}

const TRANSACTION_TYPE_CLASSES: Record<TransactionType, string> = {
  CREDIT: 'bg-credit-subtle text-credit ring-credit/20',
  DEBIT: 'bg-debit-subtle text-debit ring-debit/20',
};

export function TransactionTypeBadge({ type }: { type: TransactionType }) {
  return <span className={`${BASE_CLASSES} ${TRANSACTION_TYPE_CLASSES[type]}`}>{type}</span>;
}

const TRANSACTION_STATUS_CLASSES: Record<TransactionStatus, string> = {
  COMPLETED: 'bg-success-subtle text-success ring-success/20',
  FAILED: 'bg-danger-subtle text-danger ring-danger/20',
};

export function TransactionStatusBadge({ status }: { status: TransactionStatus }) {
  return <span className={`${BASE_CLASSES} ${TRANSACTION_STATUS_CLASSES[status]}`}>{status}</span>;
}
