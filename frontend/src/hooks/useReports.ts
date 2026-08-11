'use client';

import { useQuery } from '@tanstack/react-query';
import { apiClient, buildQueryString } from '@/lib/api-client';
import type { DailySummary, Overview } from '@/lib/types';

export const reportsQueryKeys = {
  all: ['reports'] as const,
  overview: (currency?: string) => ['reports', 'overview', currency ?? 'default'] as const,
  dailySummary: (filters: DailySummaryFilters) => ['reports', 'daily-summary', filters] as const,
};

export interface DailySummaryFilters {
  currency?: string;
  from?: string;
  to?: string;
}

export function useOverview(currency?: string) {
  return useQuery({
    queryKey: reportsQueryKeys.overview(currency),
    queryFn: () => apiClient.get<Overview>(`/reports/overview${buildQueryString({ currency })}`),
  });
}

export function useDailySummary(filters: DailySummaryFilters = {}) {
  return useQuery({
    queryKey: reportsQueryKeys.dailySummary(filters),
    queryFn: () =>
      apiClient.get<DailySummary>(`/reports/daily-summary${buildQueryString({ ...filters })}`),
  });
}
