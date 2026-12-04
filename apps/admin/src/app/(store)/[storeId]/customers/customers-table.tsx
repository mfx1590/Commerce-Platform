'use client';

import type { ColumnDef } from '@tanstack/react-table';
import Link from 'next/link';
import { useState, type ReactNode } from 'react';
import { Badge } from '@/components/ui/badge';
import { BulkAction } from '@/components/table/bulk-action';
import { DataTable } from '@/components/table/data-table';
import { bulkAssignCustomerGroupAction } from '@/app/actions/bulk-customers';
import type { FilterNames } from '@/lib/table/bulk';
import { useTermSearch } from '@/components/table/use-term-search';
import { searchCustomersAction } from '@/app/actions/search-lists';
import type { AdminError } from '@/lib/api/admin-client';
import type { CustomerRow } from '@/lib/customers/projection';
import type { TableQuery } from '@/lib/table/query-state';
import {
  CUSTOMERS_SORTABLE_COLUMNS,
  CUSTOMERS_TABLE_DEFAULTS,
  customerTone,
  displayName,
} from './customers-table.config';

/** The picker's value for "take them out of their group" — never the empty default. */
const REMOVE = 'remove';

function formatDate(value: string): string {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? value : date.toISOString().slice(0, 10);
}

/**
 * The customers list. Rows are personal data: this component receives `CustomerRow` projections
 * — exactly the columns it renders, the consent already summarised, no phone, no identity id, no
 * raw consent (`src/lib/customers/projection.ts`) — renders them as text, and never logs or
 * forwards them anywhere. The full `Customer` does not typecheck as a row.
 *
 * #946: the "Email or name" search is POST-backed (`searchCustomersAction`). The typed term never enters
 * the URL, so a customer's email does not land in browser history; the rows shown while searching are the
 * action's answer. The group filter, page size and sort stay in the URL as before.
 */
export function CustomersTable({
  storeId,
  rows,
  total,
  query,
  groupNames = {},
  canAssignGroup = false,
  groupsWithPriceList = [],
  emptyState,
  error,
}: {
  storeId: string;
  rows: readonly CustomerRow[];
  total: number;
  query: TableQuery;
  /** Group id → name, resolved on the server. Names are not personal data; ids alone are useless. */
  groupNames?: Readonly<Record<string, string>>;
  /**
   * Whether this reader may assign a group IN BULK — `store_admin`, deliberately stricter than the
   * `support` that `updateCustomer` needs for one customer (the manager's decision, 12-04: a group
   * selects price lists and promotions, so 500 customers at once is a pricing decision). When this
   * is false the bulk bar says so instead of hiding, because "why can I do it on the detail page
   * but not here" is a worse experience than being told.
   */
  canAssignGroup?: boolean;
  /** Groups a price list is scoped to, so the confirmation can say prices will change. */
  groupsWithPriceList?: readonly string[];
  emptyState?: ReactNode;
  error?: { status: number; error: AdminError } | undefined;
}) {
  /**
   * `''` is **nothing chosen**, not "no group" (#999 review). The picker used to default to the
   * removal, so one mis-click could take 500 customers out of their group — and their price list
   * with it. Removal is now its own explicit option, and the action does not appear until either
   * a group or the removal has been picked.
   */
  const [groupId, setGroupId] = useState('');
  const chosen = groupId !== '';
  const removing = groupId === REMOVE;
  const groupOptions = Object.entries(groupNames).sort(([, a], [, b]) => a.localeCompare(b));
  const chosenName = removing ? 'no group' : (groupNames[groupId] ?? 'the group you picked');
  const pricesChange = chosen && !removing && groupsWithPriceList.includes(groupId);
  const filterNames: FilterNames = {
    q: { label: 'Search' },
    group_id: { label: 'Group', value: (id) => groupNames[id] ?? id },
  };
  const search = useTermSearch<CustomerRow>({
    query,
    run: (term, request) => searchCustomersAction(storeId, term, request),
  });
  const columns: ColumnDef<CustomerRow, unknown>[] = [
    {
      id: 'email',
      header: 'Email',
      accessorKey: 'email',
      cell: ({ row }) => (
        <Link
          href={`/${storeId}/customers/${row.original.id}`}
          className="text-accent break-all hover:underline"
        >
          {row.original.email}
        </Link>
      ),
    },
    {
      id: 'last_name',
      header: 'Name',
      accessorKey: 'last_name',
      cell: ({ row }) => displayName(row.original),
    },
    {
      id: 'status',
      header: 'Status',
      cell: ({ row }) => (
        <Badge tone={customerTone(row.original.status)}>{row.original.status}</Badge>
      ),
    },
    {
      id: 'consent',
      header: 'Consent',
      cell: ({ row }) => <span className="text-muted">{row.original.consent_summary}</span>,
    },
    {
      id: 'group',
      header: 'Group',
      cell: ({ row }) => {
        const id = row.original.customer_group_id;
        if (id === null) return <span className="text-muted">—</span>;
        const name = Object.hasOwn(groupNames, id) ? groupNames[id] : undefined;
        // A group the picker could not name (a failed read, or one removed since) keeps its id
        // rather than reading as "no group".
        return name === undefined ? (
          <span className="text-muted font-mono text-xs">{id.slice(0, 8)}…</span>
        ) : (
          <span>{name}</span>
        );
      },
    },
    {
      id: 'created_at',
      header: 'Since',
      accessorKey: 'created_at',
      cell: ({ row }) => <span className="text-muted">{formatDate(row.original.created_at)}</span>,
    },
  ];

  return (
    <DataTable<CustomerRow>
      columns={columns}
      rows={search.rows ?? rows}
      total={search.total ?? total}
      query={search.query}
      defaults={CUSTOMERS_TABLE_DEFAULTS}
      getRowId={(customer) => customer.id}
      caption="Customers"
      sortableColumns={CUSTOMERS_SORTABLE_COLUMNS}
      searchKey="q"
      searchPlaceholder="Email or name"
      termSearch={search.control}
      emptyState={emptyState}
      bulkActions={(selection, { clear }) =>
        canAssignGroup ? (
          <div className="flex flex-wrap items-center gap-2">
            <label className="flex items-center gap-2 text-sm">
              Group
              <select
                aria-label="Group to assign"
                className="border-line bg-surface rounded-md border px-2 py-1 text-sm"
                value={groupId}
                onChange={(event) => setGroupId(event.currentTarget.value)}
              >
                <option value="">choose a group…</option>
                {groupOptions.map(([id, name]) => (
                  <option key={id} value={id}>
                    {name}
                  </option>
                ))}
                <option value={REMOVE}>no group (remove them from theirs)</option>
              </select>
            </label>
            {!chosen ? (
              <p className="text-muted text-sm">
                Choose a group first, or choose to remove them from theirs.
              </p>
            ) : (
              <BulkAction
                label="Assign group…"
                noun={{ one: 'customer', many: 'customers' }}
                selection={selection}
                /*
                 * `search.query.filters`, NOT the page's own: while a term search is active the
                 * rows on screen come from `searchCustomersAction`, and `search.query` is the
                 * URL's filters plus the in-memory `q` — which use-term-search documents as being
                 * for exactly this ("hands to bulk actions and exports"). Sending the outer
                 * filters would make "all matching" resolve every customer matching the GROUP
                 * filter while the reader looks at a searched subset. `q` is already in
                 * CUSTOMER_FILTER_KEYS, so the server re-runs the same search.
                 */
                filters={search.query.filters}
                filterNames={filterNames}
                run={(sent) =>
                  bulkAssignCustomerGroupAction(storeId, removing ? null : groupId, sent)
                }
                onClose={clear}
                // The count has to be typed: this rewrites customer records, and a group decides
                // which price lists and promotions apply to them.
                destructive
                question={(_, words) =>
                  `Assign ${words} to ${chosenName}?${
                    pricesChange
                      ? ' That group has a price list, so what these customers pay changes.'
                      : ''
                  }${
                    removing ? ' They keep any price list that is not scoped to a group.' : ''
                  } Customers already in that group are skipped, and an erased customer has no group.`
                }
              />
            )}
          </div>
        ) : (
          <p className="text-muted text-sm">
            Bulk assignment needs store admin, because a group decides which price lists and
            promotions apply. You can still change one customer’s group on their own page.
          </p>
        )
      }
      error={search.control.term === null ? error : search.error}
    />
  );
}
