import { ApiProperty } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsIn, IsString, IsUUID, Length } from 'class-validator';
import { SUPPORTED_CURRENCIES } from '../../common/money/money';

export class CreateWalletDto {
  @ApiProperty({ format: 'uuid', description: 'Owner of the wallet' })
  @IsUUID('4', { message: 'userId must be a valid UUID' })
  userId: string;

  @ApiProperty({
    example: 'PKR',
    enum: SUPPORTED_CURRENCIES,
    description: 'ISO-4217 code. Fixed for the lifetime of the wallet.',
  })
  @IsString()
  @Transform(({ value }) => (typeof value === 'string' ? value.trim().toUpperCase() : value))
  @Length(3, 3, { message: 'currency must be a 3-letter ISO-4217 code' })
  @IsIn(SUPPORTED_CURRENCIES, {
    message: `currency must be one of: ${SUPPORTED_CURRENCIES.join(', ')}`,
  })
  currency: string;
}

/**
 * There is deliberately no `initialBalance` field.
 *
 * Every unit of money in the system must arrive through a credit transaction,
 * so the ledger always explains the balance. Allowing a wallet to be created
 * with a starting balance would create money with no matching entry and break
 * the invariant that balance equals the sum of its completed transactions.
 */
