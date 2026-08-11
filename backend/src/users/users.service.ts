import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { CreateUserDto } from './dto/create-user.dto';
import { User } from './user.entity';
import { UserStatus } from './user-status.enum';
import { getViolatedConstraint, isUniqueViolation } from '../common/database/postgres-error';
import { PaginatedResult, buildPaginatedResult } from '../common/dto/paginated-result.dto';

/**
 * User lifecycle operations.
 *
 * All business rules live here rather than in the controller, so the same
 * behaviour applies no matter what calls it — HTTP today, a queue consumer or
 * the seed script tomorrow.
 */
@Injectable()
export class UsersService {
  constructor(
    @InjectRepository(User)
    private readonly userRepository: Repository<User>,
  ) {}

  async create(createUserDto: CreateUserDto): Promise<User> {
    const user = this.userRepository.create({
      ...createUserDto,
      status: createUserDto.status ?? UserStatus.ACTIVE,
    });

    try {
      return await this.userRepository.save(user);
    } catch (error) {
      // Checking uniqueness with a SELECT before inserting would still race:
      // two simultaneous signups can both see "no existing user" and both
      // insert. The unique index is the real guard; this turns its error into
      // a message that tells the caller which field actually collided.
      if (isUniqueViolation(error)) {
        const constraint = getViolatedConstraint(error);
        if (constraint === 'idx_users_email') {
          throw new ConflictException(`A user with email ${createUserDto.email} already exists`);
        }
        if (constraint === 'idx_users_phone') {
          throw new ConflictException(`A user with phone ${createUserDto.phone} already exists`);
        }
        throw new ConflictException('A user with these details already exists');
      }
      throw error;
    }
  }

  async findAll(page: number, limit: number): Promise<PaginatedResult<User>> {
    const [users, total] = await this.userRepository.findAndCount({
      order: { createdAt: 'DESC' },
      skip: (page - 1) * limit,
      take: limit,
    });

    return buildPaginatedResult(users, total, page, limit);
  }

  /** Loads a user or throws 404. Used by the wallets module before opening a wallet. */
  async findByIdOrFail(id: string): Promise<User> {
    const user = await this.userRepository.findOne({ where: { id } });
    if (!user) {
      throw new NotFoundException(`User ${id} was not found`);
    }
    return user;
  }
}
