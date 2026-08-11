import { LedgerOperationDto } from './ledger-operation.dto';

/** Request body for POST /wallets/:id/debit. */
export class DebitWalletDto extends LedgerOperationDto {}
