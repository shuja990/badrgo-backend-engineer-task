'use client';

import { useState, type FormEvent } from 'react';
import { Alert } from '@/components/ui/Alert';
import { Button } from '@/components/ui/Button';
import { TextField } from '@/components/ui/Field';
import { useLedgerOperation, type LedgerOperation } from '@/hooks/useTransactions';
import { ApiError } from '@/lib/api-client';
import { formatMoney, suggestReferenceId } from '@/lib/format';
import type { Transaction, Wallet } from '@/lib/types';

interface LedgerOperationFormProps {
  wallet: Wallet;
  operation: LedgerOperation;
}

const OPERATION_COPY: Record<LedgerOperation, { verb: string; referencePrefix: string }> = {
  credit: { verb: 'Credit', referencePrefix: 'TOPUP' },
  debit: { verb: 'Debit', referencePrefix: 'PAYOUT' },
};

/**
 * Turns an API failure into wording that tells the operator what to do next.
 *
 * Branching on `code` rather than on the message means the backend can reword
 * its messages without silently breaking this mapping.
 */
function describeError(error: unknown, operation: LedgerOperation): string {
  if (!(error instanceof ApiError)) {
    return 'Something went wrong. The operation was not performed.';
  }

  switch (error.code) {
    case 'INSUFFICIENT_FUNDS':
      return 'The wallet does not hold enough money for this debit. Nothing was deducted, and the attempt is recorded below as a failed transaction.';
    case 'WALLET_NOT_ACTIVE':
      return 'This wallet is not active, so money cannot be moved in or out of it.';
    case 'VALIDATION_ERROR':
      return 'Check the highlighted fields and try again.';
    case 'NETWORK_ERROR':
      return `The API could not be reached, so the ${operation} was not performed.`;
    default:
      return error.message;
  }
}

export function LedgerOperationForm({ wallet, operation }: LedgerOperationFormProps) {
  const { verb, referencePrefix } = OPERATION_COPY[operation];

  const [amount, setAmount] = useState('');
  const [referenceId, setReferenceId] = useState(() => suggestReferenceId(referencePrefix));
  const [description, setDescription] = useState('');
  const [amountError, setAmountError] = useState<string | undefined>(undefined);
  const [result, setResult] = useState<Transaction | null>(null);

  const ledgerOperation = useLedgerOperation(wallet.id, operation);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setResult(null);

    // Shape check only. Whether the amount exceeds the balance is decided by
    // the API under a row lock — checking it here would be a guess based on a
    // balance that may already be out of date.
    if (!/^\d+(\.\d{1,4})?$/.test(amount.trim())) {
      setAmountError('Enter a positive amount such as 1500.50.');
      return;
    }
    setAmountError(undefined);

    try {
      const transaction = await ledgerOperation.mutateAsync({
        amount: amount.trim(),
        referenceId: referenceId.trim(),
        description: description.trim() || undefined,
      });

      setResult(transaction);
      setAmount('');
      setDescription('');
      // A used reference must not be reused, so suggest a fresh one.
      setReferenceId(suggestReferenceId(referencePrefix));
    } catch {
      // Rendered from the mutation's error state below.
    }
  }

  return (
    <form onSubmit={handleSubmit} noValidate className="flex flex-col gap-4">
      <TextField
        id={`${operation}-amount`}
        label={`Amount (${wallet.currency})`}
        inputMode="decimal"
        value={amount}
        onChange={(event) => {
          setAmount(event.target.value);
          setAmountError(undefined);
        }}
        placeholder="1500.50"
        error={amountError}
      />

      <TextField
        id={`${operation}-reference`}
        label="Reference ID"
        value={referenceId}
        onChange={(event) => setReferenceId(event.target.value)}
        hint="Idempotency key. Sending the same reference twice never moves money twice."
      />

      <TextField
        id={`${operation}-description`}
        label="Description (optional)"
        value={description}
        onChange={(event) => setDescription(event.target.value)}
        placeholder={operation === 'credit' ? 'Weekly earnings' : 'Withdrawal to bank'}
      />

      {ledgerOperation.error && (
        <Alert tone="error" title={`${verb} was refused`}>
          <p>{describeError(ledgerOperation.error, operation)}</p>
        </Alert>
      )}

      {result && (
        <Alert
          tone="success"
          title={
            result.idempotentReplay
              ? 'Already processed — no money moved'
              : `${verb} of ${formatMoney(result.amount, result.currency)} completed`
          }
        >
          <p>
            {result.idempotentReplay
              ? 'That reference ID had already been used, so the original transaction was returned instead of performing it again.'
              : `Balance moved from ${formatMoney(result.balanceBefore, result.currency)} to ${formatMoney(result.balanceAfter, result.currency)}.`}
          </p>
        </Alert>
      )}

      <div>
        <Button
          type="submit"
          variant={operation === 'credit' ? 'credit' : 'debit'}
          isLoading={ledgerOperation.isPending}
          disabled={wallet.status !== 'ACTIVE'}
        >
          {ledgerOperation.isPending ? `${verb}ing…` : `${verb} wallet`}
        </Button>
        {wallet.status !== 'ACTIVE' && (
          <p className="mt-2 text-sm text-content-muted">
            Disabled because this wallet is {wallet.status}.
          </p>
        )}
      </div>
    </form>
  );
}
