import { ApiProperty } from '@nestjs/swagger';

/**
 * Headline figures for the dashboard.
 *
 * Every monetary field is scoped to a single currency; `availableCurrencies`
 * lets the UI offer a switch rather than summing incompatible units.
 */
export class OverviewResponseDto {
  @ApiProperty({ example: 'PKR' })
  currency: string;

  @ApiProperty({ example: 7, description: 'Wallets held in this currency' })
  totalWallets: number;

  @ApiProperty({ example: 6 })
  activeWallets: number;

  @ApiProperty({ example: 5, description: 'Registered users, all currencies' })
  totalUsers: number;

  @ApiProperty({ example: '182500.75', description: 'Sum of all wallet balances in this currency' })
  totalBalance: string;

  @ApiProperty({ example: '240000.00', description: 'All completed credits' })
  totalCredits: string;

  @ApiProperty({ example: '57499.25', description: 'All completed debits' })
  totalDebits: string;

  @ApiProperty({ example: 128, description: 'Completed transactions' })
  transactionCount: number;

  @ApiProperty({ example: 9, description: 'Rejected attempts' })
  failedCount: number;

  @ApiProperty({ type: [String], example: ['PKR', 'USD'] })
  availableCurrencies: string[];
}
