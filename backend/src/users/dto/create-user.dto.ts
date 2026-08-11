import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsEmail, IsEnum, IsOptional, IsString, Length, Matches } from 'class-validator';
import { UserStatus } from '../user-status.enum';

export class CreateUserDto {
  @ApiProperty({ example: 'Ayesha Khan', minLength: 2, maxLength: 120 })
  @IsString()
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @Length(2, 120, { message: 'name must be between 2 and 120 characters' })
  name: string;

  @ApiProperty({
    example: '+923001234567',
    description: 'E.164 format. Stored normalised so the same number cannot register twice.',
  })
  @IsString()
  @Transform(({ value }) => (typeof value === 'string' ? value.replace(/[\s-]/g, '') : value))
  @Matches(/^\+?[1-9]\d{7,14}$/, {
    message: 'phone must be a valid international number, for example +923001234567',
  })
  phone: string;

  @ApiProperty({ example: 'ayesha.khan@example.com' })
  @IsEmail({}, { message: 'email must be a valid email address' })
  @Transform(({ value }) => (typeof value === 'string' ? value.trim().toLowerCase() : value))
  @Length(3, 255)
  email: string;

  @ApiPropertyOptional({
    enum: UserStatus,
    default: UserStatus.ACTIVE,
    description: 'Defaults to ACTIVE. Only ACTIVE users may transact.',
  })
  @IsOptional()
  @IsEnum(UserStatus, { message: `status must be one of: ${Object.values(UserStatus).join(', ')}` })
  status?: UserStatus;
}
