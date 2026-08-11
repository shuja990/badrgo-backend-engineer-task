import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { And, LessThan, MoreThanOrEqual, Repository } from 'typeorm';
import { Transaction } from './transaction.entity';
import { TransactionQueryDto } from './dto/transaction-query.dto';
import { WalletsService } from '../wallets/wallets.service';
import { Wallet } from '../wallets/wallet.entity';
import { PaginatedResult, buildPaginatedResult } from '../common/dto/paginated-result.dto';
import { toTimestampRange } from '../common/date-range';

/**
 * Read-side queries over the ledger.
 *
 * Kept separate from LedgerService so that "what can change a balance?" has a
 * single, small answer. Nothing in this file writes.
 */
@Injectable()
export class TransactionsService {
  constructor(
    @InjectRepository(Transaction)
    private readonly transactionRepository: Repository<Transaction>,
    private readonly walletsService: WalletsService,
  ) {}

  /**
   * Statement for one wallet, newest first.
   *
   * The wallet is loaded first so an unknown id returns 404 rather than an
   * empty list, which would look like "this wallet has no transactions".
   */
  async findForWallet(
    walletId: string,
    query: TransactionQueryDto,
  ): Promise<PaginatedResult<Transaction> & { wallet: Wallet }> {
    const wallet = await this.walletsService.findByIdOrFail(walletId);
    const { start, end } = toTimestampRange(query.from, query.to);

    const [transactions, total] = await this.transactionRepository.findAndCount({
      where: {
        walletId,
        ...(query.type ? { type: query.type } : {}),
        ...(query.status ? { status: query.status } : {}),
        // Half-open range: >= start and < end. `end` is already the start of the
        // day after the requested one, so BETWEEN would wrongly include a
        // transaction stamped exactly at midnight of the following day.
        ...(start && end
          ? { createdAt: And(MoreThanOrEqual(start), LessThan(end)) }
          : start
            ? { createdAt: MoreThanOrEqual(start) }
            : end
              ? { createdAt: LessThan(end) }
              : {}),
      },
      order: { createdAt: 'DESC' },
      skip: (query.page - 1) * query.limit,
      take: query.limit,
    });

    return { ...buildPaginatedResult(transactions, total, query.page, query.limit), wallet };
  }
}
