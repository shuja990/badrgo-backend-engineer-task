import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  OneToMany,
  PrimaryGeneratedColumn,
  Unique,
  UpdateDateColumn,
} from 'typeorm';
import { WalletStatus } from './wallet-status.enum';
import { User } from '../users/user.entity';
import { Transaction } from '../transactions/transaction.entity';

@Entity({ name: 'wallets' })
@Unique('uq_wallets_user_currency', ['userId', 'currency'])
export class Wallet {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Index('idx_wallets_user_id')
  @Column({ name: 'user_id', type: 'uuid' })
  userId: string;

  /** ISO-4217 code, uppercase. A wallet's currency is fixed for its lifetime. */
  @Column({ name: 'currency', type: 'char', length: 3 })
  currency: string;

  /**
   * Balance in minor units (e.g. paisa for PKR, cents for USD) as a BIGINT.
   *
   * Money is never stored or computed as a floating-point number: 0.1 + 0.2
   * is not 0.3 in IEEE-754, and repeated rounding on a ledger compounds into
   * real discrepancies. Integers make every arithmetic operation exact.
   *
   * The pg driver returns BIGINT as a string to avoid silent precision loss
   * beyond Number.MAX_SAFE_INTEGER, so the TypeScript type is string and all
   * arithmetic happens in BigInt via the Money helper.
   */
  @Column({ name: 'balance_minor', type: 'bigint', default: 0 })
  balanceMinor: string;

  @Column({ name: 'status', type: 'enum', enum: WalletStatus, default: WalletStatus.ACTIVE })
  status: WalletStatus;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
  updatedAt: Date;

  @ManyToOne(() => User, (user) => user.wallets, { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'user_id' })
  user: User;

  @OneToMany(() => Transaction, (transaction) => transaction.wallet)
  transactions: Transaction[];
}
