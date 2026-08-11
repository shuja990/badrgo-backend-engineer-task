'use client';

import Link from 'next/link';
import { useState } from 'react';
import { PageHeader } from '@/components/layout/AppShell';
import { EmptyState, ErrorState, LoadingState } from '@/components/states/States';
import { Card } from '@/components/ui/Card';
import { DataTable, TableCell } from '@/components/ui/DataTable';
import { StatCard } from '@/components/ui/StatCard';
import { useDailySummary, useOverview } from '@/hooks/useReports';
import { formatAmount, formatDate, formatMoney } from '@/lib/format';

/** How many recent days the dashboard previews before linking to full reports. */
const RECENT_DAYS_SHOWN = 7;

export default function DashboardPage() {
  // Undefined means "let the API choose the busiest currency", so the dashboard
  // shows something meaningful before the operator picks anything.
  const [currency, setCurrency] = useState<string | undefined>(undefined);

  const overviewQuery = useOverview(currency);
  const dailySummaryQuery = useDailySummary({ currency });

  if (overviewQuery.isPending) {
    return <LoadingState label="Loading dashboard…" />;
  }

  if (overviewQuery.isError) {
    return <ErrorState error={overviewQuery.error} onRetry={() => void overviewQuery.refetch()} />;
  }

  const overview = overviewQuery.data;
  const recentDays = dailySummaryQuery.data?.days.slice(0, RECENT_DAYS_SHOWN) ?? [];

  return (
    <>
      <PageHeader
        title="Dashboard"
        description="Wallet balances and money movement across the platform."
        actions={
          overview.availableCurrencies.length > 0 && (
            <label className="flex items-center gap-2 text-sm text-content-muted">
              Currency
              <select
                value={currency ?? overview.currency}
                onChange={(event) => setCurrency(event.target.value)}
                className="rounded-lg border border-border-strong bg-surface px-3 py-1.5 text-sm text-content focus:outline-none focus-visible:ring-2 focus-visible:ring-brand"
              >
                {overview.availableCurrencies.map((availableCurrency) => (
                  <option key={availableCurrency} value={availableCurrency}>
                    {availableCurrency}
                  </option>
                ))}
              </select>
            </label>
          )
        }
      />

      {/*
        Monetary totals are shown for one currency at a time. Adding PKR to USD
        would produce a number that looks authoritative and means nothing, so
        the operator switches currency instead.
      */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-5">
        <StatCard
          label="Total wallets"
          value={String(overview.totalWallets)}
          hint={`${overview.activeWallets} active · ${overview.currency}`}
        />
        <StatCard
          label="Total balance"
          value={formatMoney(overview.totalBalance, overview.currency)}
          hint="Held across all wallets"
        />
        <StatCard
          label="Total credits"
          value={formatMoney(overview.totalCredits, overview.currency)}
          hint="All completed credits"
          tone="credit"
        />
        <StatCard
          label="Total debits"
          value={formatMoney(overview.totalDebits, overview.currency)}
          hint="All completed debits"
          tone="debit"
        />
        <StatCard
          label="Transactions"
          value={String(overview.transactionCount)}
          hint={`${overview.failedCount} rejected attempt${overview.failedCount === 1 ? '' : 's'}`}
        />
      </div>

      <div className="mt-8">
        <Card
          title="Recent activity"
          description={`Last ${RECENT_DAYS_SHOWN} days with transactions, in ${overview.currency}.`}
          actions={
            <Link
              href="/reports"
              className="text-sm font-medium text-brand hover:text-brand-hover"
            >
              View full report →
            </Link>
          }
        >
          {dailySummaryQuery.isPending ? (
            <LoadingState label="Loading recent activity…" />
          ) : dailySummaryQuery.isError ? (
            <ErrorState
              error={dailySummaryQuery.error}
              onRetry={() => void dailySummaryQuery.refetch()}
            />
          ) : recentDays.length === 0 ? (
            <EmptyState
              title="No transactions yet"
              description="Credit a wallet to see activity appear here."
            />
          ) : (
            <DataTable
              caption="Daily credits, debits and activity"
              headers={[
                { label: 'Date' },
                { label: 'Credits', align: 'right' },
                { label: 'Debits', align: 'right' },
                { label: 'Net', align: 'right' },
                { label: 'Transactions', align: 'right' },
                { label: 'Active wallets', align: 'right' },
              ]}
            >
              {recentDays.map((day) => (
                <tr key={day.date} className="hover:bg-surface-muted">
                  <TableCell>{formatDate(day.date)}</TableCell>
                  <TableCell align="right" className="tabular text-credit">
                    {formatAmount(day.totalCredits)}
                  </TableCell>
                  <TableCell align="right" className="tabular text-debit">
                    {formatAmount(day.totalDebits)}
                  </TableCell>
                  <TableCell align="right" className="tabular font-medium">
                    {formatAmount(day.netChange)}
                  </TableCell>
                  <TableCell align="right" className="tabular">
                    {day.transactionCount}
                  </TableCell>
                  <TableCell align="right" className="tabular">
                    {day.activeWallets}
                  </TableCell>
                </tr>
              ))}
            </DataTable>
          )}
        </Card>
      </div>
    </>
  );
}
