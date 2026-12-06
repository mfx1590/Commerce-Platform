'use client';

import type { ColumnDef } from '@tanstack/react-table';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { Badge } from '@/components/ui/badge';
import { DataTable } from '@/components/table/data-table';
import type { AdminError } from '@/lib/api/admin-client';
import type { TableQuery } from '@/lib/table/query-state';
import {
  USERS_KEEP_PARAMS,
  USERS_SORTABLE_COLUMNS,
  USERS_TABLE_DEFAULTS,
} from './users-table.config';

/**
 * One row as this table renders it — the columns the staff list already showed, and nothing more.
 *
 * The email is on screen because an operator managing roles needs to tell two people apart, and it
 * is **the reason this table has no CSV**: a download of every staff email is a bulk extraction of
 * personal data, which is the same rule the customers list follows. `test/roles-screens.test.tsx`
 * pins that there is no export control anywhere on the page.
 */
export interface StaffUserRow {
  id: string;
  display_name: string;
  email: string;
  status: string;
  last_login_at: string | null;
  /** Resolved on the server: a service account is read-only here. */
  service: boolean;
}

function formatTime(value: string | null): string {
  if (value === null) return 'never';
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? value : date.toISOString().replace('T', ' ').slice(0, 16);
}

/**
 * The staff-user list (#870 item 2): the shared table, so it has the search the operation offers,
 * a page size and sorting — it had none of those, not even paging.
 *
 * `keepParams` carries `?user=`, the person selected below, across every navigation the table
 * makes. Without it this list could not use the shared table at all.
 */
export function StaffUsersTable({
  rows,
  total,
  query,
  selected,
  emptyState,
  error,
}: {
  rows: readonly StaffUserRow[];
  total: number;
  query: TableQuery;
  /** The person the panel below is showing, so the row can say so. */
  selected?: string | null;
  emptyState?: ReactNode;
  error?: { status: number; error: AdminError } | undefined;
}) {
  const columns: ColumnDef<StaffUserRow, unknown>[] = [
    {
      id: 'display_name',
      header: 'Name',
      accessorKey: 'display_name',
      cell: ({ row }) => (
        <span className="font-medium">
          {row.original.display_name}
          {row.original.service && (
            <Badge className="ml-2" tone="neutral">
              service account
            </Badge>
          )}
        </span>
      ),
    },
    {
      id: 'email',
      header: 'Email',
      accessorKey: 'email',
      cell: ({ row }) => <span className="font-mono text-xs">{row.original.email}</span>,
    },
    {
      id: 'status',
      header: 'Status',
      accessorKey: 'status',
      cell: ({ row }) => (
        <Badge tone={row.original.status === 'active' ? 'success' : 'warning'}>
          {row.original.status}
        </Badge>
      ),
    },
    {
      id: 'last_login_at',
      header: 'Last sign-in',
      accessorKey: 'last_login_at',
      cell: ({ row }) => (
        <span className="text-muted text-xs">{formatTime(row.original.last_login_at)}</span>
      ),
    },
    {
      id: 'manage',
      header: '',
      enableSorting: false,
      cell: ({ row }) => (
        <Link
          href={`/roles?user=${row.original.id}`}
          className="text-accent text-sm hover:underline"
          aria-label={
            row.original.service
              ? `View ${row.original.display_name}`
              : `Manage ${row.original.display_name}`
          }
          aria-current={row.original.id === selected ? 'true' : undefined}
        >
          {row.original.service ? 'View' : 'Manage'}
        </Link>
      ),
    },
  ];

  return (
    <DataTable<StaffUserRow>
      columns={columns}
      rows={rows}
      total={total}
      query={query}
      defaults={USERS_TABLE_DEFAULTS}
      getRowId={(user) => user.id}
      caption="Staff users"
      sortableColumns={USERS_SORTABLE_COLUMNS}
      searchKey="q"
      searchPlaceholder="Name or email"
      keepParams={USERS_KEEP_PARAMS}
      emptyState={emptyState}
      error={error}
    />
  );
}
