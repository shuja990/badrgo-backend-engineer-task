import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsOptional, IsString, Length, Matches, MaxLength } from 'class-validator';

/**
 * Fields shared by credit and debit requests.
 *
 * Both operations take exactly the same input; only the direction differs, and
 * that is decided by the route rather than by a field in the body — so a caller
 * cannot accidentally send `type: "CREDIT"` to the debit endpoint.
 */
export class LedgerOperationDto {
  @ApiProperty({
    example: '1500.50',
    description:
      'Amount as a decimal string, always positive. Sent as a string rather than a JSON ' +
      'number so it cannot be parsed into a lossy floating-point value in transit.',
  })
  @IsString({ message: 'amount must be a decimal string, for example "1500.50"' })
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @Matches(/^\d+(\.\d{1,4})?$/, {
    message: 'amount must be a positive decimal such as "1500.50", with at most 4 decimal places',
  })
  amount: string;

  @ApiProperty({
    example: 'PAYOUT-2026-08-11-0001',
    description:
      'Caller-supplied idempotency key, unique across all transactions. Replaying the same ' +
      'referenceId returns the original outcome instead of moving money a second time.',
    minLength: 6,
    maxLength: 100,
  })
  @IsString()
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @Length(6, 100, { message: 'referenceId must be between 6 and 100 characters' })
  @Matches(/^[A-Za-z0-9._:-]+$/, {
    message: 'referenceId may contain letters, digits, dot, underscore, colon and hyphen only',
  })
  referenceId: string;

  @ApiPropertyOptional({ example: 'Weekly driver payout', maxLength: 255 })
  @IsOptional()
  @IsString()
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @MaxLength(255)
  description?: string;
}
