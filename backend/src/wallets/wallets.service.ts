import {
  ConflictException,
  Injectable,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { CreateWalletDto } from './dto/create-wallet.dto';
import { WalletQueryDto } from './dto/wallet-query.dto';
import { Wallet } from './wallet.entity';
import { WalletStatus } from './wallet-status.enum';
import { UsersService } from '../users/users.service';
import { UserStatus } from '../users/user-status.enum';
import { isUniqueViolation } from '../common/database/postgres-error';
import { PaginatedResult, buildPaginatedResult } from '../common/dto/paginated-result.dto';

/**
 * Wallet lifecycle: opening wallets and reading them.
 *
 * Balance *changes* deliberately do not live here — they belong to
 * LedgerService, which is the only component permitted to modify
 * `balance_minor`. Keeping the read/write split explicit means there is one
 * place to audit when asking "what can change a balance?".
 */
@Injectable()
export class WalletsService {
  constructor(
    @InjectRepository(Wallet)
    private readonly walletRepository: Repository<Wallet>,
    private readonly usersService: UsersService,
  ) {}

  async create(createWalletDto: CreateWalletDto): Promise<Wallet> {
    // Throws 404 if the user does not exist, so a typo in userId is not
    // silently turned into an orphaned wallet.
    const user = await this.usersService.findByIdOrFail(createWalletDto.userId);

    if (user.status !== UserStatus.ACTIVE) {
      throw new UnprocessableEntityException(
        `Cannot open a wallet for user ${user.id} because their status is ${user.status}`,
      );
    }

    const wallet = this.walletRepository.create({
      userId: createWalletDto.userId,
      currency: createWalletDto.currency,
      // Wallets always open empty. Money only enters through the ledger.
      balanceMinor: '0',
      status: WalletStatus.ACTIVE,
    });

    try {
      const saved = await this.walletRepository.save(wallet);
      return await this.findByIdOrFail(saved.id);
    } catch (error) {
      if (isUniqueViolation(error, 'uq_wallets_user_currency')) {
        throw new ConflictException(
          `User ${createWalletDto.userId} already has a ${createWalletDto.currency} wallet`,
        );
      }
      throw error;
    }
  }

  async findAll(query: WalletQueryDto): Promise<PaginatedResult<Wallet>> {
    const [wallets, total] = await this.walletRepository.findAndCount({
      where: {
        ...(query.userId ? { userId: query.userId } : {}),
        ...(query.status ? { status: query.status } : {}),
        ...(query.currency ? { currency: query.currency } : {}),
      },
      relations: { user: true },
      order: { createdAt: 'DESC' },
      skip: (query.page - 1) * query.limit,
      take: query.limit,
    });

    return buildPaginatedResult(wallets, total, query.page, query.limit);
  }

  async findByIdOrFail(id: string): Promise<Wallet> {
    const wallet = await this.walletRepository.findOne({
      where: { id },
      relations: { user: true },
    });

    if (!wallet) {
      throw new NotFoundException(`Wallet ${id} was not found`);
    }

    return wallet;
  }
}
