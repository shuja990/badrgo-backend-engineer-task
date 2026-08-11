import { ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsISO8601, IsOptional, Length } from 'class-validator';

/**
 * Filters shared by the reporting endpoints.
 *
 * `currency` is a filter rather than a grouping because monetary totals are
 * only meaningful within one currency — adding PKR to USD produces a number
 * that means nothing. When omitted, the service picks the currency with the
 * most wallets so the dashboard has a sensible default.
 */
export class ReportQueryDto {
  @ApiPropertyOptional({
    example: 'PKR',
    description: 'Defaults to the most-used currency in the system',
  })
  @IsOptional()
  @Transform(({ value }) => (typeof value === 'string' ? value.trim().toUpperCase() : value))
  @Length(3, 3, { message: 'currency must be a 3-letter ISO-4217 code' })
  currency?: string;

  @ApiPropertyOptional({ example: '2026-08-01', description: 'Inclusive start date (ISO 8601)' })
  @IsOptional()
  @IsISO8601({}, { message: 'from must be an ISO 8601 date, for example 2026-08-01' })
  from?: string;

  @ApiPropertyOptional({ example: '2026-08-11', description: 'Inclusive end date (ISO 8601)' })
  @IsOptional()
  @IsISO8601({}, { message: 'to must be an ISO 8601 date, for example 2026-08-11' })
  to?: string;
}
