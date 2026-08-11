'use client';

import { useState } from 'react';
import { PageHeader } from '@/components/layout/AppShell';
import { EmptyState, ErrorState, LoadingState } from '@/components/states/States';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { DataTable, TableCell } from '@/components/ui/DataTable';
import { SelectField, TextField } from '@/components/ui/Field';
import { StatCard } from '@/components/ui/StatCard';
import { useDailySummary } from '@/hooks/useReports';
import { formatAmount, formatDate, formatMoney } from '@/lib/format';

/** Returns an ISO date string (YYYY-MM-DD) for an offset from today. */
function isoDateDaysAgo(days: number): string {
  const date = new Date();
  date.setDate(date.getDate() - days);
  return date.toISOString().slice(0, 10);
}

interface ReportFilters {
  from: string;
  to: string;
  currency: string;
}

const DEFAULT_FILTERS: ReportFilters = {
  from: isoDateDaysAgo(29),
  to: isoDateDaysAgo(0),
  currency: '',
};

/*
 * Period totals are deliberately NOT computed here.
 *
 * The number of minor-unit digits varies by currency, so summing the formatted
 * daily strings in the browser would mean reimplementing that rule and getting
 * three-decimal currencies such as KWD wrong. The API returns `totals` for the
 * requested period and this page renders them, so there is exactly one place
 * that adds money up.
 */

export default function ReportsPage() {
  const [draftFilters, setDraftFilters] = useState<ReportFilters>(DEFAULT_FILTERS);
  const [appliedFilters, setAppliedFilters] = useState<ReportFilters>(DEFAULT_FILTERS);

  const dailySummaryQuery = useDailySummary({
    from: appliedFilters.from,
    to: appliedFilters.to,
    currency: appliedFilters.currency || undefined,
  });

  const days = dailySummaryQuery.data?.days ?? [];
  const totals = dailySummaryQuery.data?.totals;
  const currency = dailySummaryQuery.data?.currency ?? '';

  return (
    <>
      <PageHeader
        title="Daily summary"
        description="Credits, debits and wallet activity grouped by UTC calendar day."
      />

      <Card title="Filters" className="mb-6">
        <form
          onSubmit={(event) => {
            event.preventDefault();
            setAppliedFilters(draftFilters);
          }}
          className="flex flex-wrap items-end gap-4"
        >
          <TextField
            id="report-from"
            label="From"
            type="date"
            value={draftFilters.from}
            max={draftFilters.to}
            onChange={(event) =>
              setDraftFilters((current) => ({ ...current, from: event.target.value }))
            }
          />
          <TextField
            id="report-to"
            label="To"
            type="date"
            value={draftFilters.to}
            min={draftFilters.from}
            onChange={(event) =>
              setDraftFilters((current) => ({ ...current, to: event.target.value }))
            }
          />
          <SelectField
            id="report-currency"
            label="Currency"
            value={draftFilters.currency}
            onChange={(event) =>
              setDraftFilters((current) => ({ ...current, currency: event.target.value }))
            }
          >
            <option value="">Busiest currency</option>
            {(dailySummaryQuery.data?.availableCurrencies ?? []).map((availableCurrency) => (
              <option key={availableCurrency} value={availableCurrency}>
                {availableCurrency}
              </option>
            ))}
          </SelectField>

          <div className="flex gap-2">
            <Button type="submit">Apply</Button>
            <Button
              type="button"
              variant="secondary"
              onClick={() => {
                setDraftFilters(DEFAULT_FILTERS);
                setAppliedFilters(DEFAULT_FILTERS);
              }}
            >
              Reset
            </Button>
          </div>
        </form>
      </Card>

      {dailySummaryQuery.isPending ? (
        <LoadingState label="Loading report…" />
      ) : dailySummaryQuery.isError ? (
        <ErrorState
          error={dailySummaryQuery.error}
          onRetry={() => void dailySummaryQuery.refetch()}
        />
      ) : (
        <>
          {totals && (
            <div className="mb-6 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <StatCard
                label="Credits in period"
                value={formatMoney(totals.totalCredits, currency)}
                tone="credit"
              />
              <StatCard
                label="Debits in period"
                value={formatMoney(totals.totalDebits, currency)}
                tone="debit"
              />
              <StatCard label="Net change" value={formatMoney(totals.netChange, currency)} />
              <StatCard
                label="Transactions"
                value={String(totals.transactionCount)}
                hint={`${days.length} day${days.length === 1 ? '' : 's'} with activity · ${totals.failedCount} rejected`}
              />
            </div>
          )}

          <Card
            title="By day"
            description={`${appliedFilters.from} to ${appliedFilters.to}, in ${currency}. Newest first.`}
          >
            {days.length === 0 ? (
              <EmptyState
                title="No activity in this period"
                description="Try widening the date range, or choose a different currency."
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
                  { label: 'Failed', align: 'right' },
                  { label: 'Active wallets', align: 'right' },
                ]}
              >
                {days.map((day) => (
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
                    <TableCell
                      align="right"
                      className={`tabular ${day.failedCount > 0 ? 'text-danger' : 'text-content-muted'}`}
                    >
                      {day.failedCount}
                    </TableCell>
                    <TableCell align="right" className="tabular">
                      {day.activeWallets}
                    </TableCell>
                  </tr>
                ))}
              </DataTable>
            )}
          </Card>
        </>
      )}
    </>
  );
}
