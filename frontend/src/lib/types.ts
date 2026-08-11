/**
 * Types mirroring the API's response DTOs.
 *
 * Every monetary field is a string, exactly as the API sends it. They are never
 * converted to `number` anywhere in this app: the backend keeps balances as
 * integer minor units precisely to avoid floating-point error, and parsing them
 * into a JavaScript number on the client would reintroduce it at the last step.
 */

export type UserStatus = 'ACTIVE' | 'INACTIVE' | 'SUSPENDED';
export type WalletStatus = 'ACTIVE' | 'FROZEN' | 'CLOSED';
export type TransactionType = 'CREDIT' | 'DEBIT';
export type TransactionStatus = 'COMPLETED' | 'FAILED';

export interface User {
  id: string;
  name: string;
  phone: string;
  email: string;
  status: UserStatus;
  createdAt: string;
  updatedAt: string;
}

export interface Wallet {
  id: string;
  userId: string;
  currency: string;
  /** Exact decimal string, e.g. "15250.75". */
  balance: string;
  status: WalletStatus;
  createdAt: string;
  updatedAt: string;
  owner?: {
    id: string;
    name: string;
    email: string;
  };
}

export interface Transaction {
  id: string;
  walletId: string;
  type: TransactionType;
  status: TransactionStatus;
  currency: string;
  amount: string;
  balanceBefore: string;
  balanceAfter: string;
  referenceId: string;
  description: string | null;
  failureReason: string | null;
  createdAt: string;
  idempotentReplay?: boolean;
}

export interface PaginationMeta {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
}

export interface Paginated<T> {
  data: T[];
  meta: PaginationMeta;
}

export interface Overview {
  currency: string;
  totalWallets: number;
  activeWallets: number;
  totalUsers: number;
  totalBalance: string;
  totalCredits: string;
  totalDebits: string;
  transactionCount: number;
  failedCount: number;
  availableCurrencies: string[];
}

export interface DailySummaryRow {
  date: string;
  currency: string;
  totalCredits: string;
  totalDebits: string;
  netChange: string;
  transactionCount: number;
  failedCount: number;
  activeWallets: number;
}

export interface DailySummaryTotals {
  totalCredits: string;
  totalDebits: string;
  netChange: string;
  transactionCount: number;
  failedCount: number;
}

export interface DailySummary {
  currency: string;
  from: string;
  to: string;
  days: DailySummaryRow[];
  /** Period totals computed by the API, so no client re-derives them. */
  totals: DailySummaryTotals;
  availableCurrencies: string[];
}

export interface CreateUserInput {
  name: string;
  phone: string;
  email: string;
}

export interface CreateWalletInput {
  userId: string;
  currency: string;
}

export interface LedgerOperationInput {
  amount: string;
  referenceId: string;
  description?: string;
}
