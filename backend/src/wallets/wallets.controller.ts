import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
} from '@nestjs/common';
import {
  ApiConflictResponse,
  ApiCreatedResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiParam,
  ApiTags,
  ApiUnprocessableEntityResponse,
} from '@nestjs/swagger';
import { CreateWalletDto } from './dto/create-wallet.dto';
import { WalletQueryDto } from './dto/wallet-query.dto';
import { WalletResponseDto } from './dto/wallet-response.dto';
import { WalletsService } from './wallets.service';
import { ApiPaginatedResponse } from '../common/decorators/api-paginated-response.decorator';
import { PaginatedResult } from '../common/dto/paginated-result.dto';

@ApiTags('Wallets')
@Controller('wallets')
export class WalletsController {
  constructor(private readonly walletsService: WalletsService) {}

  @Post()
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({
    summary: 'Open a wallet for a user',
    description:
      'Wallets always open with a zero balance; money enters only through credit transactions.',
  })
  @ApiCreatedResponse({ type: WalletResponseDto })
  @ApiNotFoundResponse({ description: 'The specified user does not exist' })
  @ApiConflictResponse({ description: 'The user already has a wallet in this currency' })
  @ApiUnprocessableEntityResponse({ description: 'The user is not ACTIVE' })
  async create(@Body() createWalletDto: CreateWalletDto): Promise<WalletResponseDto> {
    const wallet = await this.walletsService.create(createWalletDto);
    return WalletResponseDto.fromEntity(wallet);
  }

  @Get()
  @ApiOperation({
    summary: 'List wallets',
    description:
      'Supporting endpoint for the operations UI: powers the wallet list and the wallet picker.',
  })
  @ApiPaginatedResponse(WalletResponseDto, 'Paginated wallets')
  async findAll(@Query() query: WalletQueryDto): Promise<PaginatedResult<WalletResponseDto>> {
    const result = await this.walletsService.findAll(query);
    return { data: result.data.map(WalletResponseDto.fromEntity), meta: result.meta };
  }

  @Get(':id')
  @ApiOperation({ summary: 'Get a wallet with its current balance and owner' })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiOkResponse({ type: WalletResponseDto })
  @ApiNotFoundResponse({ description: 'No wallet with this id' })
  async findOne(
    @Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
  ): Promise<WalletResponseDto> {
    const wallet = await this.walletsService.findByIdOrFail(id);
    return WalletResponseDto.fromEntity(wallet);
  }
}
