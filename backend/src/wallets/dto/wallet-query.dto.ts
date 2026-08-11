import { ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsEnum, IsOptional, IsUUID, Length } from 'class-validator';
import { PaginationQueryDto } from '../../common/dto/pagination-query.dto';
import { WalletStatus } from '../wallet-status.enum';

export class WalletQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional({ format: 'uuid', description: 'Only wallets belonging to this user' })
  @IsOptional()
  @IsUUID('4', { message: 'userId must be a valid UUID' })
  userId?: string;

  @ApiPropertyOptional({ enum: WalletStatus })
  @IsOptional()
  @IsEnum(WalletStatus, {
    message: `status must be one of: ${Object.values(WalletStatus).join(', ')}`,
  })
  status?: WalletStatus;

  @ApiPropertyOptional({ example: 'PKR' })
  @IsOptional()
  @Transform(({ value }) => (typeof value === 'string' ? value.trim().toUpperCase() : value))
  @Length(3, 3, { message: 'currency must be a 3-letter ISO-4217 code' })
  currency?: string;
}
