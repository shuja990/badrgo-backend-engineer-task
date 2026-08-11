'use client';

import { useState, type FormEvent } from 'react';
import { Alert } from '@/components/ui/Alert';
import { Button } from '@/components/ui/Button';
import { SelectField } from '@/components/ui/Field';
import { useCreateWallet } from '@/hooks/useWallets';
import { useUsers } from '@/hooks/useUsers';
import { ApiError } from '@/lib/api-client';

/** Currencies the API accepts. Kept short; the API rejects anything else. */
const CURRENCY_OPTIONS = ['PKR', 'USD', 'AED', 'SAR', 'GBP', 'EUR'];

export function CreateWalletForm() {
  const [userId, setUserId] = useState('');
  const [currency, setCurrency] = useState('PKR');
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const [validationError, setValidationError] = useState<string | undefined>(undefined);

  // A large deployment would need a searchable picker; for an operations tool
  // of this size a single page of users is enough and keeps the form simple.
  const usersQuery = useUsers(1, 100);
  const createWallet = useCreateWallet();

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSuccessMessage(null);

    if (!userId) {
      setValidationError('Choose the user who will own this wallet.');
      return;
    }
    setValidationError(undefined);

    try {
      const wallet = await createWallet.mutateAsync({ userId, currency });
      setSuccessMessage(`${wallet.currency} wallet opened with a zero balance.`);
      setUserId('');
    } catch {
      // Rendered from the mutation's error state below.
    }
  }

  const users = usersQuery.data?.data ?? [];

  return (
    <form onSubmit={handleSubmit} noValidate className="flex flex-col gap-4">
      <SelectField
        id="wallet-user"
        label="Owner"
        value={userId}
        onChange={(event) => {
          setUserId(event.target.value);
          setValidationError(undefined);
        }}
        error={validationError}
        disabled={usersQuery.isPending || users.length === 0}
      >
        <option value="">
          {usersQuery.isPending
            ? 'Loading users…'
            : users.length === 0
              ? 'No users yet — create one first'
              : 'Select a user'}
        </option>
        {users.map((user) => (
          <option key={user.id} value={user.id}>
            {user.name} · {user.email}
          </option>
        ))}
      </SelectField>

      <SelectField
        id="wallet-currency"
        label="Currency"
        value={currency}
        onChange={(event) => setCurrency(event.target.value)}
        hint="Fixed for the life of the wallet. One wallet per user per currency."
      >
        {CURRENCY_OPTIONS.map((currencyOption) => (
          <option key={currencyOption} value={currencyOption}>
            {currencyOption}
          </option>
        ))}
      </SelectField>

      {createWallet.error && (
        <Alert
          tone="error"
          title={
            createWallet.error instanceof ApiError && createWallet.error.code === 'CONFLICT'
              ? 'Wallet already exists'
              : 'Could not open the wallet'
          }
        >
          <p>{createWallet.error.message}</p>
        </Alert>
      )}

      {successMessage && <Alert tone="success" title={successMessage} />}

      <div>
        <Button type="submit" isLoading={createWallet.isPending} disabled={users.length === 0}>
          {createWallet.isPending ? 'Opening…' : 'Open wallet'}
        </Button>
      </div>
    </form>
  );
}
