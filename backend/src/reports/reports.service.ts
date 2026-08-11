import { Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import {
  DailySummaryResponseDto,
  DailySummaryRowDto,
  DailySummaryTotalsDto,
} from './dto/daily-summary.dto';
import { OverviewResponseDto } from './dto/overview.dto';
import { ReportQueryDto } from './dto/report-query.dto';
import { formatMinorUnitsToDecimal } from '../common/money/money';

/** Days of history returned when the caller does not specify a range. */
const DEFAULT_REPORT_WINDOW_DAYS = 30;

/** Shape returned by the daily aggregation query, before formatting. */
interface DailySummaryRow {
  date: string;
  currency: string;
  total_credits_minor: string;
  total_debits_minor: string;
  transaction_count: string;
  failed_count: string;
  active_wallets: string;
}

/**
 * Aggregate reporting over the ledger.
 *
 * Aggregation is done in SQL rather than by loading rows into Node and summing
 * them: the database is where the data already lives, it can use the
 * created_at index, and the amount of memory used stays constant as the ledger
 * grows to millions of rows.
 *
 * All grouping is by UTC calendar day so a report does not change meaning
 * depending on which machine renders it.
 */
@Injectable()
export class ReportsService {
  constructor(@InjectDataSource() private readonly dataSource: DataSource) {}

  async getDailySummary(query: ReportQueryDto): Promise<DailySummaryResponseDto> {
    const availableCurrencies = await this.getAvailableCurrencies();
    const currency = await this.resolveCurrency(query.currency, availableCurrencies);
    const { from, to } = this.resolveDateRange(query);

    const rows: DailySummaryRow[] = await this.dataSource.query(
      `
      SELECT
        (transaction.created_at AT TIME ZONE 'UTC')::date::text        AS date,
        wallet.currency                                                AS currency,
        COALESCE(SUM(transaction.amount_minor)
          FILTER (WHERE transaction.type = 'CREDIT'
                    AND transaction.status = 'COMPLETED'), 0)::text    AS total_credits_minor,
        COALESCE(SUM(transaction.amount_minor)
          FILTER (WHERE transaction.type = 'DEBIT'
                    AND transaction.status = 'COMPLETED'), 0)::text    AS total_debits_minor,
        COUNT(*) FILTER (WHERE transaction.status = 'COMPLETED')::text AS transaction_count,
        COUNT(*) FILTER (WHERE transaction.status = 'FAILED')::text    AS failed_count,
        COUNT(DISTINCT transaction.wallet_id)::text                    AS active_wallets
      FROM transactions transaction
      JOIN wallets wallet ON wallet.id = transaction.wallet_id
      WHERE wallet.currency = $1
        AND transaction.created_at >= $2
        AND transaction.created_at < $3
      GROUP BY 1, 2
      ORDER BY 1 DESC
      `,
      [currency, from, this.exclusiveEnd(to)],
    );

    return {
      currency,
      from: this.toDateString(from),
      to: this.toDateString(to),
      days: rows.map((row) => this.toDailySummaryRow(row, currency)),
      totals: this.sumPeriod(rows, currency),
      availableCurrencies,
    };
  }

  /**
   * Adds up the period in BigInt minor units.
   *
   * Done here rather than in each client because the number of minor-unit
   * digits depends on the currency; a client summing the formatted daily
   * strings would have to duplicate that rule and would get three-decimal
   * currencies such as KWD wrong.
   */
  private sumPeriod(rows: DailySummaryRow[], currency: string): DailySummaryTotalsDto {
    const totals = rows.reduce(
      (accumulator, row) => ({
        credits: accumulator.credits + BigInt(row.total_credits_minor),
        debits: accumulator.debits + BigInt(row.total_debits_minor),
        transactionCount: accumulator.transactionCount + Number(row.transaction_count),
        failedCount: accumulator.failedCount + Number(row.failed_count),
      }),
      { credits: 0n, debits: 0n, transactionCount: 0, failedCount: 0 },
    );

    return {
      totalCredits: formatMinorUnitsToDecimal(totals.credits, currency),
      totalDebits: formatMinorUnitsToDecimal(totals.debits, currency),
      netChange: formatMinorUnitsToDecimal(totals.credits - totals.debits, currency),
      transactionCount: totals.transactionCount,
      failedCount: totals.failedCount,
    };
  }

  async getOverview(query: ReportQueryDto): Promise<OverviewResponseDto> {
    const availableCurrencies = await this.getAvailableCurrencies();
    const currency = await this.resolveCurrency(query.currency, availableCurrencies);

    // Optional window; the dashboard normally asks for all time.
    const hasRange = Boolean(query.from || query.to);
    const { from, to } = this.resolveDateRange(query);

    const [walletTotals] = await this.dataSource.query(
      `
      SELECT
        COUNT(*)::text                                              AS wallet_count,
        COUNT(*) FILTER (WHERE status = 'ACTIVE')::text             AS active_wallet_count,
        COALESCE(SUM(balance_minor), 0)::text                       AS total_balance_minor
      FROM wallets
      WHERE currency = $1
      `,
      [currency],
    );

    const [transactionTotals] = await this.dataSource.query(
      `
      SELECT
        COALESCE(SUM(transaction.amount_minor)
          FILTER (WHERE transaction.type = 'CREDIT'
                    AND transaction.status = 'COMPLETED'), 0)::text    AS total_credits_minor,
        COALESCE(SUM(transaction.amount_minor)
          FILTER (WHERE transaction.type = 'DEBIT'
                    AND transaction.status = 'COMPLETED'), 0)::text    AS total_debits_minor,
        COUNT(*) FILTER (WHERE transaction.status = 'COMPLETED')::text AS transaction_count,
        COUNT(*) FILTER (WHERE transaction.status = 'FAILED')::text    AS failed_count
      FROM transactions transaction
      JOIN wallets wallet ON wallet.id = transaction.wallet_id
      WHERE wallet.currency = $1
        AND ($2::timestamptz IS NULL OR transaction.created_at >= $2)
        AND ($3::timestamptz IS NULL OR transaction.created_at < $3)
      `,
      [currency, hasRange ? from : null, hasRange ? this.exclusiveEnd(to) : null],
    );

    const [userTotals] = await this.dataSource.query(
      `SELECT COUNT(*)::text AS user_count FROM users`,
    );

    return {
      currency,
      totalWallets: Number(walletTotals.wallet_count),
      activeWallets: Number(walletTotals.active_wallet_count),
      totalUsers: Number(userTotals.user_count),
      totalBalance: formatMinorUnitsToDecimal(walletTotals.total_balance_minor, currency),
      totalCredits: formatMinorUnitsToDecimal(transactionTotals.total_credits_minor, currency),
      totalDebits: formatMinorUnitsToDecimal(transactionTotals.total_debits_minor, currency),
      transactionCount: Number(transactionTotals.transaction_count),
      failedCount: Number(transactionTotals.failed_count),
      availableCurrencies,
    };
  }

  private toDailySummaryRow(row: DailySummaryRow, currency: string): DailySummaryRowDto {
    const credits = BigInt(row.total_credits_minor);
    const debits = BigInt(row.total_debits_minor);

    return {
      date: row.date,
      currency: row.currency,
      totalCredits: formatMinorUnitsToDecimal(credits, currency),
      totalDebits: formatMinorUnitsToDecimal(debits, currency),
      // Computed in BigInt, not by subtracting two formatted strings.
      netChange: formatMinorUnitsToDecimal(credits - debits, currency),
      transactionCount: Number(row.transaction_count),
      failedCount: Number(row.failed_count),
      activeWallets: Number(row.active_wallets),
    };
  }

  private async getAvailableCurrencies(): Promise<string[]> {
    const rows: { currency: string }[] = await this.dataSource.query(
      `SELECT DISTINCT TRIM(currency) AS currency FROM wallets ORDER BY currency`,
    );
    return rows.map((row) => row.currency);
  }

  /**
   * Picks the currency to report on: the caller's choice, otherwise the one
   * with the most wallets, otherwise PKR so an empty system still renders.
   */
  private async resolveCurrency(
    requested: string | undefined,
    available: string[],
  ): Promise<string> {
    if (requested) {
      return requested;
    }

    const [row] = await this.dataSource.query(
      `SELECT TRIM(currency) AS currency FROM wallets GROUP BY currency ORDER BY COUNT(*) DESC LIMIT 1`,
    );

    return row?.currency ?? available[0] ?? 'PKR';
  }

  private resolveDateRange(query: ReportQueryDto): { from: Date; to: Date } {
    const to = query.to ? new Date(query.to) : new Date();
    const from = query.from
      ? new Date(query.from)
      : new Date(to.getTime() - DEFAULT_REPORT_WINDOW_DAYS * 24 * 60 * 60 * 1000);

    // Floor the lower bound to midnight UTC so a range that defaults from "now"
    // still includes everything that happened earlier on its first day.
    from.setUTCHours(0, 0, 0, 0);

    return { from, to };
  }

  /** `to` is an inclusive calendar day, so the SQL bound is the next midnight. */
  private exclusiveEnd(to: Date): Date {
    const end = new Date(to);
    end.setUTCHours(0, 0, 0, 0);
    end.setUTCDate(end.getUTCDate() + 1);
    return end;
  }

  private toDateString(date: Date): string {
    return date.toISOString().slice(0, 10);
  }
}
