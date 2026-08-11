import { ApiProperty } from '@nestjs/swagger';
import { User } from '../user.entity';
import { UserStatus } from '../user-status.enum';

/**
 * The API's public shape for a user.
 *
 * Entities are never returned directly: doing so would leak whatever columns
 * happen to exist and would couple the HTTP contract to the database schema,
 * so a column rename would silently become a breaking API change.
 */
export class UserResponseDto {
  @ApiProperty({ format: 'uuid' })
  id: string;

  @ApiProperty({ example: 'Ayesha Khan' })
  name: string;

  @ApiProperty({ example: '+923001234567' })
  phone: string;

  @ApiProperty({ example: 'ayesha.khan@example.com' })
  email: string;

  @ApiProperty({ enum: UserStatus })
  status: UserStatus;

  @ApiProperty({ format: 'date-time' })
  createdAt: Date;

  @ApiProperty({ format: 'date-time' })
  updatedAt: Date;

  static fromEntity(user: User): UserResponseDto {
    return {
      id: user.id,
      name: user.name,
      phone: user.phone,
      email: user.email,
      status: user.status,
      createdAt: user.createdAt,
      updatedAt: user.updatedAt,
    };
  }
}
