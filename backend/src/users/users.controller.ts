import { Body, Controller, Get, HttpCode, HttpStatus, Post, Query } from '@nestjs/common';
import { ApiConflictResponse, ApiCreatedResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import { CreateUserDto } from './dto/create-user.dto';
import { UserResponseDto } from './dto/user-response.dto';
import { UsersService } from './users.service';
import { ApiPaginatedResponse } from '../common/decorators/api-paginated-response.decorator';
import { PaginationQueryDto } from '../common/dto/pagination-query.dto';
import { PaginatedResult } from '../common/dto/paginated-result.dto';

/**
 * HTTP surface for users.
 *
 * The controller only translates between HTTP and the service layer: validate
 * input via DTOs, call one service method, map entities to response DTOs.
 * It contains no rules about what makes a user valid.
 */
@ApiTags('Users')
@Controller('users')
export class UsersController {
  constructor(private readonly usersService: UsersService) {}

  @Post()
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({ summary: 'Create a user' })
  @ApiCreatedResponse({ type: UserResponseDto })
  @ApiConflictResponse({ description: 'Email or phone already belongs to another user' })
  async create(@Body() createUserDto: CreateUserDto): Promise<UserResponseDto> {
    const user = await this.usersService.create(createUserDto);
    return UserResponseDto.fromEntity(user);
  }

  @Get()
  @ApiOperation({ summary: 'List users, newest first' })
  @ApiPaginatedResponse(UserResponseDto, 'Paginated users')
  async findAll(
    @Query() paginationQuery: PaginationQueryDto,
  ): Promise<PaginatedResult<UserResponseDto>> {
    const result = await this.usersService.findAll(paginationQuery.page, paginationQuery.limit);
    return { data: result.data.map(UserResponseDto.fromEntity), meta: result.meta };
  }
}
