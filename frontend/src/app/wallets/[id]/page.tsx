'use client';

import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useState } from 'react';
import { PageHeader } from '@/components/layout/AppShell';
import { EmptyState, ErrorState, LoadingState } from '@/components/states/States';
import { LedgerOperationForm } from '@/components/wallets/LedgerOperationForm';
import {
  TransactionStatusBadge,
  TransactionTypeBadge,
  WalletStatusBadge,
} from '@/components/ui/Badge';
import { Card } from '@/components/ui/Card';
import { DataTable, TableCell } from '@/components/ui/DataTable';
import { Pagination } from '@/components/ui/Pagination';
import { useWalletTransactions } from '@/hooks/useTransactions';
import { useWallet } from '@/hooks/useWallets';
import { describeFailureReason, formatAmount, formatDateTime } from '@/lib/format';

/** Statement views the operator can switch between. */
const STATEMENT_FILTERS = [
  { id: 'all', label: 'All', status: undefined, type: undefined },
  { id: 'credits', label: 'Credits', status: 'COMPLETED', type: 'CREDIT' },
  { id: 'debits', label: 'Debits', status: 'COMPLETED', type: 'DEBIT' },
  // Rejected attempts are recorded, not discarded, so operations staff can see
  // that someone tried to withdraw more than they had.
  { id: 'failed', label: 'Failed attempts', status: 'FAILED', type: undefined },
] as const;

type StatementFilterId = (typeof STATEMENT_FILTERS)[number]['id'];

export default function WalletDetailPage() {
  const params = useParams<{ id: string }>();
  const walletId = params.id;

  const [activeFilterId, setActiveFilterId] = useState<StatementFilterId>('all');
  const [page, setPage] = useState(1);

  const activeFilter = STATEMENT_FILTERS.find((filter) => filter.id === activeFilterId)!;

  const walletQuery = useWallet(walletId);
  const transactionsQuery = useWalletTransactions(walletId, {
    page,
    status: activeFilter.status,
    type: activeFilter.type,
  });

  if (walletQuery.isPending) {
    return <LoadingState label="Loading wallet…" />;
  }

  if (walletQuery.isError) {
    return (
      <>
        <ErrorState error={walletQuery.error} onRetry={() => void walletQuery.refetch()} />
        <div className="text-center">
          <Link href="/wallets" className="text-sm font-medium text-brand hover:text-brand-hover">
            ← Back to wallets
          </Link>
        </div>
      </>
    );
  }

  const wallet = walletQuery.data;

  return (
    <>
      <PageHeader
        title={wallet.owner?.name ?? 'Wallet'}
        description={wallet.owner?.email}
        actions={
          <Link href="/wallets" className="text-sm font-medium text-brand hover:text-brand-hover">
            ← All wallets
          </Link>
        }
      />

      {/* The balance shown is always the API's figure, never recomputed here. */}
      <div className="mb-6 rounded-xl border border-border-subtle bg-surface p-6 shadow-sm">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="text-xs font-medium uppercase tracking-wide text-content-muted">
              Current balance
            </p>
            <p className="tabular mt-1 text-3xl font-semibold text-content">
              {formatAmount(wallet.balance)}{' '}
              <span className="text-lg font-medium text-content-muted">{wallet.currency}</span>
            </p>
          </div>
          <div className="flex flex-col items-start gap-2 sm:items-end">
            <WalletStatusBadge status={wallet.status} />
            <p className="font-mono text-xs text-content-muted">{wallet.id}</p>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <Card title="Credit wallet" description="Add money to this wallet.">
          <LedgerOperationForm wallet={wallet} operation="credit" />
        </Card>
        <Card title="Debit wallet" description="Take money out of this wallet.">
          <LedgerOperationForm wallet={wallet} operation="debit" />
        </Card>
      </div>

      <div className="mt-6">
        <Card
          title="Transactions"
          description={
            transactionsQuery.data
              ? `${transactionsQuery.data.meta.total} matching this filter`
              : 'Newest first'
          }
          actions={
            <div role="group" aria-label="Filter transactions" className="flex flex-wrap gap-1">
              {STATEMENT_FILTERS.map((filter) => (
                <button
                  key={filter.id}
                  type="button"
                  aria-pressed={filter.id === activeFilterId}
                  onClick={() => {
                    setActiveFilterId(filter.id);
                    setPage(1);
                  }}
                  className={`rounded-lg px-3 py-1.5 text-sm font-medium transition-colors ${
                    filter.id === activeFilterId
                      ? 'bg-brand-subtle text-brand'
                      : 'text-content-muted hover:bg-surface-sunken hover:text-content'
                  }`}
                >
                  {filter.label}
                </button>
              ))}
            </div>
          }
        >
          {transactionsQuery.isPending ? (
            <LoadingState label="Loading transactions…" />
          ) : transactionsQuery.isError ? (
            <ErrorState
              error={transactionsQuery.error}
              onRetry={() => void transactionsQuery.refetch()}
            />
          ) : transactionsQuery.data.data.length === 0 ? (
            <EmptyState
              title={
                activeFilterId === 'failed'
                  ? 'No failed attempts'
                  : 'No transactions for this filter'
              }
              description={
                activeFilterId === 'failed'
                  ? 'Refused credits and debits will be listed here.'
                  : 'Use the credit form above to add the first transaction.'
              }
            />
          ) : (
            <>
              <DataTable
                caption="Wallet transactions"
                headers={[
                  { label: 'Date' },
                  { label: 'Type' },
                  { label: 'Status' },
                  { label: 'Amount', align: 'right' },
                  { label: 'Balance before', align: 'right' },
                  { label: 'Balance after', align: 'right' },
                  { label: 'Reference' },
                ]}
              >
                {transactionsQuery.data.data.map((transaction) => (
                  <tr
                    key={transaction.id}
                    className={
                      transaction.status === 'FAILED'
                        ? 'bg-danger-subtle/40 hover:bg-danger-subtle'
                        : 'hover:bg-surface-muted'
                    }
                  >
                    <TableCell>
                      <span className="text-sm text-content-muted">
                        {formatDateTime(transaction.createdAt)}
                      </span>
                    </TableCell>
                    <TableCell>
                      <TransactionTypeBadge type={transaction.type} />
                    </TableCell>
                    <TableCell>
                      <TransactionStatusBadge status={transaction.status} />
                      {transaction.failureReason && (
                        <span className="mt-1 block text-xs text-danger">
                          {describeFailureReason(transaction.failureReason)}
                        </span>
                      )}
                    </TableCell>
                    <TableCell
                      align="right"
                      className={`tabular font-medium ${
                        transaction.status === 'FAILED'
                          ? 'text-content-muted line-through'
                          : transaction.type === 'CREDIT'
                            ? 'text-credit'
                            : 'text-debit'
                      }`}
                    >
                      {transaction.type === 'CREDIT' ? '+' : '−'}
                      {formatAmount(transaction.amount)}
                    </TableCell>
                    <TableCell align="right" className="tabular text-content-muted">
                      {formatAmount(transaction.balanceBefore)}
                    </TableCell>
                    <TableCell align="right" className="tabular">
                      {formatAmount(transaction.balanceAfter)}
                    </TableCell>
                    <TableCell>
                      <span className="font-mono text-xs text-content-muted">
                        {transaction.referenceId}
                      </span>
                      {transaction.description && (
                        <span className="mt-0.5 block text-xs text-content-muted">
                          {transaction.description}
                        </span>
                      )}
                    </TableCell>
                  </tr>
                ))}
              </DataTable>
              <Pagination meta={transactionsQuery.data.meta} onPageChange={setPage} />
            </>
          )}
        </Card>
      </div>
    </>
  );
}
