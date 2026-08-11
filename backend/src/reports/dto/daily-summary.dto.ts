import { ApiProperty } from '@nestjs/swagger';

export class DailySummaryRowDto {
  @ApiProperty({ example: '2026-08-11', description: 'Calendar date in UTC' })
  date: string;

  @ApiProperty({ example: 'PKR' })
  currency: string;

  @ApiProperty({ example: '45000.00', description: 'Sum of completed credits that day' })
  totalCredits: string;

  @ApiProperty({ example: '12750.50', description: 'Sum of completed debits that day' })
  totalDebits: string;

  @ApiProperty({ example: '32249.50', description: 'totalCredits minus totalDebits' })
  netChange: string;

  @ApiProperty({ example: 37, description: 'Completed transactions that day' })
  transactionCount: number;

  @ApiProperty({ example: 3, description: 'Rejected attempts that day' })
  failedCount: number;

  @ApiProperty({ example: 12, description: 'Distinct wallets that transacted that day' })
  activeWallets: number;
}

export class DailySummaryResponseDto {
  @ApiProperty({ example: 'PKR' })
  currency: string;

  @ApiProperty({ example: '2026-07-13' })
  from: string;

  @ApiProperty({ example: '2026-08-11' })
  to: string;

  @ApiProperty({ type: [DailySummaryRowDto], description: 'Newest day first' })
  days: DailySummaryRowDto[];

  @ApiProperty({
    type: [String],
    example: ['PKR', 'USD'],
    description: 'Currencies that currently have wallets, for the UI filter',
  })
  availableCurrencies: string[];
}
