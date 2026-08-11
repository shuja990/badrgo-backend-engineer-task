import { HttpException, HttpStatus } from '@nestjs/common';

/**
 * Machine-readable failure codes.
 *
 * The frontend branches on `code`, never on the human-readable message, so
 * wording can be improved without breaking a client. They are also stored on
 * failed transactions as the failure reason.
 */
export enum LedgerErrorCode {
  INSUFFICIENT_FUNDS = 'INSUFFICIENT_FUNDS',
  WALLET_NOT_ACTIVE = 'WALLET_NOT_ACTIVE',
}

interface LedgerErrorBody {
  statusCode: number;
  code: LedgerErrorCode;
  message: string;
  transactionId?: string;
  /** True when this error is a replay of a previously recorded failure. */
  idempotentReplay?: boolean;
}

/**
 * Base for rejected money movements.
 *
 * 422 rather than 400: the request was well-formed and understood, it was the
 * business rule that refused it. A client should not retry it unchanged, and
 * distinguishing this from a validation error matters to the UI.
 */
export class LedgerRejectionException extends HttpException {
  constructor(code: LedgerErrorCode, message: string, transactionId?: string, replay = false) {
    const body: LedgerErrorBody = {
      statusCode: HttpStatus.UNPROCESSABLE_ENTITY,
      code,
      message,
      ...(transactionId ? { transactionId } : {}),
      ...(replay ? { idempotentReplay: true } : {}),
    };
    super(body, HttpStatus.UNPROCESSABLE_ENTITY);
  }
}

export class InsufficientFundsException extends LedgerRejectionException {
  constructor(
    available: string,
    requested: string,
    currency: string,
    transactionId?: string,
    replay = false,
  ) {
    super(
      LedgerErrorCode.INSUFFICIENT_FUNDS,
      `Insufficient funds: balance is ${available} ${currency} but ${requested} ${currency} was requested`,
      transactionId,
      replay,
    );
  }
}

export class WalletNotActiveException extends LedgerRejectionException {
  constructor(status: string, transactionId?: string, replay = false) {
    super(
      LedgerErrorCode.WALLET_NOT_ACTIVE,
      `Wallet is ${status}; only ACTIVE wallets can be credited or debited`,
      transactionId,
      replay,
    );
  }
}
