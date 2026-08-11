'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { apiClient, buildQueryString } from '@/lib/api-client';
import type { CreateUserInput, Paginated, User } from '@/lib/types';

/**
 * Query keys are defined next to the hooks that use them so an invalidation
 * cannot silently miss a cache entry after a rename.
 */
export const usersQueryKeys = {
  all: ['users'] as const,
  list: (page: number, limit: number) => ['users', 'list', page, limit] as const,
};

export function useUsers(page = 1, limit = 20) {
  return useQuery({
    queryKey: usersQueryKeys.list(page, limit),
    queryFn: () =>
      apiClient.get<Paginated<User>>(`/users${buildQueryString({ page, limit })}`),
  });
}

export function useCreateUser() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (input: CreateUserInput) => apiClient.post<User>('/users', input),
    onSuccess: () => {
      // The new user must appear in the list and in the dashboard's user count.
      void queryClient.invalidateQueries({ queryKey: usersQueryKeys.all });
      void queryClient.invalidateQueries({ queryKey: ['reports'] });
    },
  });
}
