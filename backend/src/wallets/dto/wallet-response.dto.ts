import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Wallet } from '../wallet.entity';
import { WalletStatus } from '../wallet-status.enum';
import { formatMinorUnitsToDecimal } from '../../common/money/money';

class WalletOwnerDto {
  @ApiProperty({ format: 'uuid' })
  id: string;

  @ApiProperty({ example: 'Ayesha Khan' })
  name: string;

  @ApiProperty({ example: 'ayesha.khan@example.com' })
  email: string;
}

export class WalletResponseDto {
  @ApiProperty({ format: 'uuid' })
  id: string;

  @ApiProperty({ format: 'uuid' })
  userId: string;

  @ApiProperty({ example: 'PKR' })
  currency: string;

  /**
   * Sent as a decimal string, never a JSON number.
   *
   * JSON numbers are IEEE-754 doubles in every mainstream parser, so a large
   * balance could lose precision purely by crossing the wire. A string arrives
   * on the client exactly as it left the database.
   */
  @ApiProperty({ example: '15250.75', description: 'Balance as an exact decimal string' })
  balance: string;

  @ApiProperty({ enum: WalletStatus })
  status: WalletStatus;

  @ApiProperty({ format: 'date-time' })
  createdAt: Date;

  @ApiProperty({ format: 'date-time' })
  updatedAt: Date;

  @ApiPropertyOptional({ type: WalletOwnerDto, description: 'Present when the owner was loaded' })
  owner?: WalletOwnerDto;

  static fromEntity(wallet: Wallet): WalletResponseDto {
    return {
      id: wallet.id,
      userId: wallet.userId,
      currency: wallet.currency,
      balance: formatMinorUnitsToDecimal(wallet.balanceMinor, wallet.currency),
      status: wallet.status,
      createdAt: wallet.createdAt,
      updatedAt: wallet.updatedAt,
      owner: wallet.user
        ? { id: wallet.user.id, name: wallet.user.name, email: wallet.user.email }
        : undefined,
    };
  }
}
