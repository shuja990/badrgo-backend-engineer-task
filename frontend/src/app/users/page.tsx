'use client';

import Link from 'next/link';
import { useState } from 'react';
import { PageHeader } from '@/components/layout/AppShell';
import { EmptyState, ErrorState, LoadingState } from '@/components/states/States';
import { CreateUserForm } from '@/components/users/CreateUserForm';
import { Card } from '@/components/ui/Card';
import { DataTable, TableCell } from '@/components/ui/DataTable';
import { Pagination } from '@/components/ui/Pagination';
import { useUsers } from '@/hooks/useUsers';
import { formatDateTime } from '@/lib/format';

export default function UsersPage() {
  const [page, setPage] = useState(1);
  const usersQuery = useUsers(page);

  return (
    <>
      <PageHeader
        title="Users"
        description="Platform users who can hold wallets. Phone and email must be unique."
      />

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <div className="lg:col-span-1">
          <Card title="Create user">
            <CreateUserForm />
          </Card>
        </div>

        <div className="lg:col-span-2">
          <Card
            title="All users"
            description={
              usersQuery.data ? `${usersQuery.data.meta.total} registered` : 'Newest first'
            }
          >
            {usersQuery.isPending ? (
              <LoadingState label="Loading users…" />
            ) : usersQuery.isError ? (
              <ErrorState error={usersQuery.error} onRetry={() => void usersQuery.refetch()} />
            ) : usersQuery.data.data.length === 0 ? (
              <EmptyState
                title="No users yet"
                description="Create the first user with the form on the left."
              />
            ) : (
              <>
                <DataTable
                  caption="Registered users"
                  headers={[
                    { label: 'Name' },
                    { label: 'Contact' },
                    { label: 'Status' },
                    { label: 'Created' },
                    { label: '' },
                  ]}
                >
                  {usersQuery.data.data.map((user) => (
                    <tr key={user.id} className="hover:bg-surface-muted">
                      <TableCell>
                        <span className="font-medium text-content">{user.name}</span>
                      </TableCell>
                      <TableCell>
                        <span className="block text-content">{user.email}</span>
                        <span className="block text-xs text-content-muted">{user.phone}</span>
                      </TableCell>
                      <TableCell>
                        <span className="text-xs font-medium text-content-muted">
                          {user.status}
                        </span>
                      </TableCell>
                      <TableCell>
                        <span className="text-sm text-content-muted">
                          {formatDateTime(user.createdAt)}
                        </span>
                      </TableCell>
                      <TableCell align="right">
                        <Link
                          href={`/wallets?userId=${user.id}`}
                          className="text-sm font-medium text-brand hover:text-brand-hover"
                        >
                          Wallets
                        </Link>
                      </TableCell>
                    </tr>
                  ))}
                </DataTable>
                <Pagination meta={usersQuery.data.meta} onPageChange={setPage} />
              </>
            )}
          </Card>
        </div>
      </div>
    </>
  );
}
