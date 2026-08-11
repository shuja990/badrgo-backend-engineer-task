'use client';

import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { Suspense, useState } from 'react';
import { PageHeader } from '@/components/layout/AppShell';
import { EmptyState, ErrorState, LoadingState } from '@/components/states/States';
import { CreateWalletForm } from '@/components/wallets/CreateWalletForm';
import { WalletStatusBadge } from '@/components/ui/Badge';
import { Card } from '@/components/ui/Card';
import { DataTable, TableCell } from '@/components/ui/DataTable';
import { Pagination } from '@/components/ui/Pagination';
import { useWallets } from '@/hooks/useWallets';
import { formatAmount } from '@/lib/format';

function WalletsView() {
  const searchParams = useSearchParams();
  // Set when arriving from the users page via "Wallets".
  const userIdFilter = searchParams.get('userId') ?? undefined;

  const [page, setPage] = useState(1);
  const walletsQuery = useWallets({ page, userId: userIdFilter });

  return (
    <>
      <PageHeader
        title="Wallets"
        description={
          userIdFilter
            ? 'Showing wallets for one user.'
            : 'Every wallet on the platform, with its current balance.'
        }
        actions={
          userIdFilter && (
            <Link
              href="/wallets"
              className="text-sm font-medium text-brand hover:text-brand-hover"
            >
              Clear filter
            </Link>
          )
        }
      />

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <div className="lg:col-span-1">
          <Card title="Open a wallet">
            <CreateWalletForm />
          </Card>
        </div>

        <div className="lg:col-span-2">
          <Card
            title="All wallets"
            description={
              walletsQuery.data ? `${walletsQuery.data.meta.total} wallets` : 'Newest first'
            }
          >
            {walletsQuery.isPending ? (
              <LoadingState label="Loading wallets…" />
            ) : walletsQuery.isError ? (
              <ErrorState error={walletsQuery.error} onRetry={() => void walletsQuery.refetch()} />
            ) : walletsQuery.data.data.length === 0 ? (
              <EmptyState
                title={userIdFilter ? 'This user has no wallets' : 'No wallets yet'}
                description="Open a wallet with the form on the left. Wallets always start at zero."
              />
            ) : (
              <>
                <DataTable
                  caption="Wallets and balances"
                  headers={[
                    { label: 'Owner' },
                    { label: 'Currency' },
                    { label: 'Balance', align: 'right' },
                    { label: 'Status' },
                    { label: '', align: 'right' },
                  ]}
                >
                  {walletsQuery.data.data.map((wallet) => (
                    <tr key={wallet.id} className="hover:bg-surface-muted">
                      <TableCell>
                        <span className="font-medium text-content">
                          {wallet.owner?.name ?? 'Unknown'}
                        </span>
                        <span className="block text-xs text-content-muted">
                          {wallet.owner?.email}
                        </span>
                      </TableCell>
                      <TableCell>{wallet.currency}</TableCell>
                      <TableCell align="right" className="tabular font-medium">
                        {formatAmount(wallet.balance)}
                      </TableCell>
                      <TableCell>
                        <WalletStatusBadge status={wallet.status} />
                      </TableCell>
                      <TableCell align="right">
                        <Link
                          href={`/wallets/${wallet.id}`}
                          className="text-sm font-medium text-brand hover:text-brand-hover"
                        >
                          Open →
                        </Link>
                      </TableCell>
                    </tr>
                  ))}
                </DataTable>
                <Pagination meta={walletsQuery.data.meta} onPageChange={setPage} />
              </>
            )}
          </Card>
        </div>
      </div>
    </>
  );
}

export default function WalletsPage() {
  // useSearchParams needs a Suspense boundary so the rest of the page can be
  // prerendered without waiting for the request-time query string.
  return (
    <Suspense fallback={<LoadingState label="Loading wallets…" />}>
      <WalletsView />
    </Suspense>
  );
}
