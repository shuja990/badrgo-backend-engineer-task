import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
} from 'typeorm';
import { TransactionStatus } from './transaction-status.enum';
import { TransactionType } from './transaction-type.enum';
import { Wallet } from '../wallets/wallet.entity';

/**
 * An immutable ledger entry.
 *
 * There is deliberately no `updatedAt` column: a transaction records something
 * that happened at a point in time. Corrections are made by writing a new
 * reversing entry, never by editing history — that is what makes the ledger
 * auditable and lets balanceBefore/balanceAfter be trusted.
 */
@Entity({ name: 'transactions' })
@Index('idx_transactions_wallet_created', ['walletId', 'createdAt'])
@Index('idx_transactions_created_at', ['createdAt'])
export class Transaction {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ name: 'wallet_id', type: 'uuid' })
  walletId: string;

  @Column({ name: 'type', type: 'enum', enum: TransactionType })
  type: TransactionType;

  /**
   * COMPLETED entries moved money. FAILED entries did not, and always have
   * balanceBefore === balanceAfter — they exist so rejected attempts are
   * visible to operations staff and so an idempotent retry replays the
   * original rejection instead of succeeding on the second try.
   */
  @Column({ name: 'status', type: 'enum', enum: TransactionStatus })
  status: TransactionStatus;

  /** Always positive; direction is carried by `type`, not by the sign. */
  @Column({ name: 'amount_minor', type: 'bigint' })
  amountMinor: string;

  @Column({ name: 'balance_before_minor', type: 'bigint' })
  balanceBeforeMinor: string;

  @Column({ name: 'balance_after_minor', type: 'bigint' })
  balanceAfterMinor: string;

  /**
   * Caller-supplied idempotency key, unique across the whole table.
   *
   * The unique constraint is the actual guarantee that the same referenceId
   * cannot move money twice: even if two identical requests run concurrently
   * and both pass the application-level check, PostgreSQL lets exactly one
   * INSERT succeed and the loser is converted into a replay of the winner.
   */
  @Index('uq_transactions_reference_id', { unique: true })
  @Column({ name: 'reference_id', type: 'varchar', length: 100 })
  referenceId: string;

  @Column({ name: 'description', type: 'varchar', length: 255, nullable: true })
  description: string | null;

  /** Human-readable reason, populated only for FAILED entries. */
  @Column({ name: 'failure_reason', type: 'varchar', length: 255, nullable: true })
  failureReason: string | null;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt: Date;

  @ManyToOne(() => Wallet, (wallet) => wallet.transactions, { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'wallet_id' })
  wallet: Wallet;
}
