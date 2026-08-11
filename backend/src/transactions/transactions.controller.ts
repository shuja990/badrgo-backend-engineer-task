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
  ApiCreatedResponse,
  ApiNotFoundResponse,
  ApiOperation,
  ApiParam,
  ApiTags,
  ApiUnprocessableEntityResponse,
} from '@nestjs/swagger';
import { CreditWalletDto } from './dto/credit-wallet.dto';
import { DebitWalletDto } from './dto/debit-wallet.dto';
import { TransactionQueryDto } from './dto/transaction-query.dto';
import { TransactionResponseDto } from './dto/transaction-response.dto';
import { LedgerResult, LedgerService } from './ledger.service';
import { TransactionsService } from './transactions.service';
import { ApiPaginatedResponse } from '../common/decorators/api-paginated-response.decorator';
import { PaginatedResult } from '../common/dto/paginated-result.dto';

/**
 * Money movement and statements for a wallet.
 *
 * Mounted under the wallet path because transactions only exist in the context
 * of a wallet, while wallet lifecycle itself stays in WalletsController. The
 * controller holds no rules: it validates input, calls one service method and
 * maps the result to a response DTO.
 */
@ApiTags('Transactions')
@Controller('wallets/:walletId')
export class TransactionsController {
  constructor(
    private readonly ledgerService: LedgerService,
    private readonly transactionsService: TransactionsService,
  ) {}

  @Post('credit')
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({
    summary: 'Credit a wallet',
    description:
      'Adds money to the wallet. Replaying a referenceId returns the original transaction with ' +
      'idempotentReplay set, and never credits twice.',
  })
  @ApiParam({ name: 'walletId', format: 'uuid' })
  @ApiCreatedResponse({ type: TransactionResponseDto })
  @ApiNotFoundResponse({ description: 'No wallet with this id' })
  @ApiUnprocessableEntityResponse({ description: 'Wallet is not ACTIVE' })
  async credit(
    @Param('walletId', new ParseUUIDPipe({ version: '4' })) walletId: string,
    @Body() creditWalletDto: CreditWalletDto,
  ): Promise<TransactionResponseDto> {
    const result = await this.ledgerService.credit(walletId, creditWalletDto);
    return this.toResponse(result);
  }

  @Post('debit')
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({
    summary: 'Debit a wallet',
    description:
      'Removes money from the wallet. Refused with 422 if the balance is insufficient; the ' +
      'rejected attempt is still recorded as a FAILED transaction for the audit trail.',
  })
  @ApiParam({ name: 'walletId', format: 'uuid' })
  @ApiCreatedResponse({ type: TransactionResponseDto })
  @ApiNotFoundResponse({ description: 'No wallet with this id' })
  @ApiUnprocessableEntityResponse({ description: 'Insufficient funds, or wallet is not ACTIVE' })
  async debit(
    @Param('walletId', new ParseUUIDPipe({ version: '4' })) walletId: string,
    @Body() debitWalletDto: DebitWalletDto,
  ): Promise<TransactionResponseDto> {
    const result = await this.ledgerService.debit(walletId, debitWalletDto);
    return this.toResponse(result);
  }

  @Get('transactions')
  @ApiOperation({
    summary: 'List a wallet’s transactions, newest first',
    description:
      'Filterable by type, status and date range. Use status=FAILED to review ' +
      'rejected attempts.',
  })
  @ApiParam({ name: 'walletId', format: 'uuid' })
  @ApiPaginatedResponse(TransactionResponseDto, 'Paginated transactions')
  @ApiNotFoundResponse({ description: 'No wallet with this id' })
  async findForWallet(
    @Param('walletId', new ParseUUIDPipe({ version: '4' })) walletId: string,
    @Query() query: TransactionQueryDto,
  ): Promise<PaginatedResult<TransactionResponseDto>> {
    const result = await this.transactionsService.findForWallet(walletId, query);
    return {
      data: result.data.map((transaction) =>
        TransactionResponseDto.fromEntity(transaction, result.wallet.currency),
      ),
      meta: result.meta,
    };
  }

  private toResponse(result: LedgerResult): TransactionResponseDto {
    return TransactionResponseDto.fromEntity(
      result.transaction,
      result.wallet.currency,
      result.idempotentReplay,
    );
  }
}
