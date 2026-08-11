import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transaction } from '../transaction.entity';
import { TransactionStatus } from '../transaction-status.enum';
import { TransactionType } from '../transaction-type.enum';
import { formatMinorUnitsToDecimal } from '../../common/money/money';

export class TransactionResponseDto {
  @ApiProperty({ format: 'uuid' })
  id: string;

  @ApiProperty({ format: 'uuid' })
  walletId: string;

  @ApiProperty({ enum: TransactionType })
  type: TransactionType;

  @ApiProperty({
    enum: TransactionStatus,
    description: 'FAILED entries record a rejected attempt; they never moved money.',
  })
  status: TransactionStatus;

  @ApiProperty({ example: 'PKR' })
  currency: string;

  @ApiProperty({ example: '1500.50' })
  amount: string;

  @ApiProperty({ example: '10000.00' })
  balanceBefore: string;

  @ApiProperty({ example: '11500.50', description: 'Equals balanceBefore for FAILED entries' })
  balanceAfter: string;

  @ApiProperty({ example: 'PAYOUT-2026-08-11-0001' })
  referenceId: string;

  @ApiPropertyOptional({ nullable: true, example: 'Weekly driver payout' })
  description: string | null;

  @ApiPropertyOptional({ nullable: true, example: 'INSUFFICIENT_FUNDS' })
  failureReason: string | null;

  @ApiProperty({ format: 'date-time' })
  createdAt: Date;

  @ApiPropertyOptional({
    description:
      'True when this response replays an earlier transaction with the same referenceId ' +
      'instead of performing a new one.',
  })
  idempotentReplay?: boolean;

  /**
   * @param currency taken from the owning wallet, because the ledger row stores
   *        only minor units and the exponent depends on the currency.
   */
  static fromEntity(
    transaction: Transaction,
    currency: string,
    idempotentReplay?: boolean,
  ): TransactionResponseDto {
    return {
      id: transaction.id,
      walletId: transaction.walletId,
      type: transaction.type,
      status: transaction.status,
      currency,
      amount: formatMinorUnitsToDecimal(transaction.amountMinor, currency),
      balanceBefore: formatMinorUnitsToDecimal(transaction.balanceBeforeMinor, currency),
      balanceAfter: formatMinorUnitsToDecimal(transaction.balanceAfterMinor, currency),
      referenceId: transaction.referenceId,
      description: transaction.description,
      failureReason: transaction.failureReason,
      createdAt: transaction.createdAt,
      ...(idempotentReplay ? { idempotentReplay: true } : {}),
    };
  }
}
