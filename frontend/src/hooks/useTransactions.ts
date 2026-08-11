'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { apiClient, buildQueryString } from '@/lib/api-client';
import { walletsQueryKeys } from './useWallets';
import type { LedgerOperationInput, Paginated, Transaction } from '@/lib/types';

export const transactionsQueryKeys = {
  all: ['transactions'] as const,
  forWallet: (walletId: string, filters: TransactionFilters) =>
    ['transactions', walletId, filters] as const,
};

export interface TransactionFilters {
  page?: number;
  limit?: number;
  type?: string;
  status?: string;
  from?: string;
  to?: string;
}

export function useWalletTransactions(walletId: string, filters: TransactionFilters = {}) {
  const { page = 1, limit = 20, type, status, from, to } = filters;

  return useQuery({
    queryKey: transactionsQueryKeys.forWallet(walletId, { page, limit, type, status, from, to }),
    queryFn: () =>
      apiClient.get<Paginated<Transaction>>(
        `/wallets/${walletId}/transactions${buildQueryString({ page, limit, type, status, from, to })}`,
      ),
    enabled: Boolean(walletId),
  });
}

export type LedgerOperation = 'credit' | 'debit';

/**
 * Performs a credit or debit against a wallet.
 *
 * On success every view of this wallet's money is invalidated — the balance,
 * the statement and the reports — so no screen can keep showing a stale figure
 * after money has moved. The balance shown always comes from the API, never
 * from arithmetic done here.
 */
export function useLedgerOperation(walletId: string, operation: LedgerOperation) {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (input: LedgerOperationInput) =>
      apiClient.post<Transaction>(`/wallets/${walletId}/${operation}`, input),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: walletsQueryKeys.all });
      void queryClient.invalidateQueries({ queryKey: transactionsQueryKeys.all });
      void queryClient.invalidateQueries({ queryKey: ['reports'] });
    },
  });
}
