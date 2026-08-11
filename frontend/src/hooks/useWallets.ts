'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { apiClient, buildQueryString } from '@/lib/api-client';
import type { CreateWalletInput, Paginated, Wallet } from '@/lib/types';

export const walletsQueryKeys = {
  all: ['wallets'] as const,
  list: (filters: WalletListFilters) => ['wallets', 'list', filters] as const,
  detail: (walletId: string) => ['wallets', 'detail', walletId] as const,
};

export interface WalletListFilters {
  page?: number;
  limit?: number;
  userId?: string;
  status?: string;
  currency?: string;
}

export function useWallets(filters: WalletListFilters = {}) {
  const { page = 1, limit = 20, userId, status, currency } = filters;

  return useQuery({
    queryKey: walletsQueryKeys.list({ page, limit, userId, status, currency }),
    queryFn: () =>
      apiClient.get<Paginated<Wallet>>(
        `/wallets${buildQueryString({ page, limit, userId, status, currency })}`,
      ),
  });
}

export function useWallet(walletId: string) {
  return useQuery({
    queryKey: walletsQueryKeys.detail(walletId),
    queryFn: () => apiClient.get<Wallet>(`/wallets/${walletId}`),
    enabled: Boolean(walletId),
  });
}

export function useCreateWallet() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (input: CreateWalletInput) => apiClient.post<Wallet>('/wallets', input),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: walletsQueryKeys.all });
      void queryClient.invalidateQueries({ queryKey: ['reports'] });
    },
  });
}
