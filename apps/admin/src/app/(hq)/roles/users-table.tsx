'use client';

import type { ColumnDef } from '@tanstack/react-table';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import type { ReactNode } from 'react';
import { Badge } from '@/components/ui/badge';
import { DataTable } from '@/components/table/data-table';
import { useTermSearch } from '@/components/table/use-term-search';
import { searchStaffUsersAction } from '@/app/actions/search-lists';
import type { AdminError } from '@/lib/api/admin-client';
import type { StaffUserRow } from '@/lib/roles/user-row';
import type { TableQuery } from '@/lib/table/query-state';
import {
  USERS_KEEP_PARAMS,
  USERS_SORTABLE_COLUMNS,
  USERS_TABLE_DEFAULTS,
  USER_URL_FILTER_KEYS,
} from './users-table.config';

function formatTime(value: string | null): string {
  if (value === null) return 'never';
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? value : date.toISOString().replace('T', ' ').slice(0, 16);
}

/**
 * The staff-user list (#870 item 2): the shared table, so it has search, a page size and sorting —
 * it had none of those, not even paging.
 *
 * Two things the #1009 review required:
 *
 * - The search is **POST-backed** (`useTermSearch` + `searchStaffUsersAction`). A staff display
 *   name or email typed into a list is the same personal data as a customer's (#946), so it travels
 *   in the action's body; `searchKey` alone would have written it into the address.
 * - "Manage" keeps the **whole current table query** (`keepParams` carries `?user=` the other way).
 *   Opening somebody from page 3 and coming back to page 1 is losing the operator's place.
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
  const params = useSearchParams();
  const search = useTermSearch<StaffUserRow>({
    query,
    run: (term, request) => searchStaffUsersAction(term, request),
  });

  /**
   * The person's panel, keeping the list exactly as it is. The term is NOT in the URL and cannot
   * be: this is a `Link`, so the browser navigates and the search box resets — the page says so.
   */
  const manageHref = (id: string): string => {
    const next = new URLSearchParams(params.toString());
    next.set('user', id);
    return `/roles?${next.toString()}`;
  };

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
          href={manageHref(row.original.id)}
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
      rows={search.rows ?? rows}
      total={search.total ?? total}
      query={search.query}
      defaults={USERS_TABLE_DEFAULTS}
      getRowId={(user) => user.id}
      caption="Staff users"
      sortableColumns={USERS_SORTABLE_COLUMNS}
      searchKey="q"
      searchPlaceholder="Name or email"
      termSearch={search.control}
      filterKeys={USER_URL_FILTER_KEYS}
      keepParams={USERS_KEEP_PARAMS}
      emptyState={emptyState}
      error={search.control.term === null ? error : search.error}
    />
  );
}
