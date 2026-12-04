'use client';

import type { ColumnDef } from '@tanstack/react-table';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { Badge } from '@/components/ui/badge';
import { BulkAction } from '@/components/table/bulk-action';
import { DataTable } from '@/components/table/data-table';
import { bulkSetPromotionStatusAction } from '@/app/actions/bulk-promotions';
import { isRowSelected, type Selection } from '@/lib/table/selection';
import type { AdminError } from '@/lib/api/admin-client';
import type { PromotionRow } from '@/lib/promotions/projection';
import type { TableQuery } from '@/lib/table/query-state';
import {
  PROMOTIONS_SORTABLE_COLUMNS,
  PROMOTIONS_TABLE_DEFAULTS,
  promotionTone,
} from './promotions-table.config';

function formatDate(value: string | null): string {
  if (value === null) return '—';
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? value : date.toISOString().slice(0, 10);
}

/** The promotions list: `PromotionRow` projections with the value already described per type. */
export function PromotionsTable({
  storeId,
  rows,
  total,
  query,
  canManage = false,
  emptyState,
  error,
}: {
  storeId: string;
  rows: readonly PromotionRow[];
  total: number;
  query: TableQuery;
  /** Whether this reader may enable or disable in bulk (`store_admin`, as `updatePromotion` is). */
  canManage?: boolean;
  emptyState?: ReactNode;
  error?: { status: number; error: AdminError } | undefined;
}) {
  /**
   * How many of the ticked rows are drafts, for the confirmation.
   *
   * Only the rows on this page are knowable here: with "all matching" the server resolves the
   * selection, so the dialog says "some may be drafts" rather than inventing a number. Enabling a
   * draft publishes it, which is what a merchant means — but they should be told it happened.
   */
  const draftsAmong = (selection: Selection): number =>
    rows.filter((row) => row.status === 'draft' && isRowSelected(selection, row.id)).length;
  const draftNote = (selection: Selection): string => {
    if (selection.mode === 'all-matching') return ' Any drafts among them are published too.';
    const drafts = draftsAmong(selection);
    if (drafts === 0) return '';
    return drafts === 1
      ? ' One of them is a draft and will be published.'
      : ` ${drafts} of them are drafts and will be published.`;
  };
  const columns: ColumnDef<PromotionRow, unknown>[] = [
    {
      id: 'name',
      header: 'Name',
      accessorKey: 'name',
      cell: ({ row }) => (
        <Link
          href={`/${storeId}/promotions/${row.original.id}`}
          className="text-accent hover:underline"
        >
          {row.original.name}
        </Link>
      ),
    },
    {
      id: 'code',
      header: 'Code',
      accessorKey: 'code',
      cell: ({ row }) =>
        row.original.code === null ? (
          <span className="text-muted">automatic</span>
        ) : (
          <span className="font-mono text-xs">{row.original.code}</span>
        ),
    },
    {
      id: 'value',
      header: 'Value',
      cell: ({ row }) => (
        <span>
          {row.original.value_label}
          <span className="text-muted text-xs"> · {row.original.type.replaceAll('_', ' ')}</span>
        </span>
      ),
    },
    {
      id: 'status',
      header: 'Status',
      accessorKey: 'status',
      cell: ({ row }) => (
        <Badge tone={promotionTone(row.original.status)}>{row.original.status}</Badge>
      ),
    },
    {
      id: 'starts_at',
      header: 'Schedule',
      accessorKey: 'starts_at',
      cell: ({ row }) => (
        <span className="text-muted font-mono text-xs">
          {formatDate(row.original.starts_at)} → {formatDate(row.original.ends_at)}
        </span>
      ),
    },
    {
      id: 'usage',
      header: 'Uses',
      cell: ({ row }) => (
        <span className="font-mono">
          {row.original.usage_count}
          {row.original.usage_limit === null ? '' : ` / ${row.original.usage_limit}`}
        </span>
      ),
    },
    {
      id: 'flags',
      header: 'Combines',
      cell: ({ row }) =>
        row.original.exclusive ? (
          <Badge tone="warning">exclusive</Badge>
        ) : row.original.stackable ? (
          <Badge tone="accent">stackable</Badge>
        ) : (
          <span className="text-muted">—</span>
        ),
    },
  ];

  return (
    <DataTable<PromotionRow>
      columns={columns}
      rows={rows}
      total={total}
      query={query}
      defaults={PROMOTIONS_TABLE_DEFAULTS}
      getRowId={(promotion) => promotion.id}
      caption="Promotions"
      sortableColumns={PROMOTIONS_SORTABLE_COLUMNS}
      emptyState={emptyState}
      error={error}
      {...(canManage
        ? {
            bulkActions: (selection, { clear }) => (
              <>
                <BulkAction
                  label="Enable"
                  noun={{ one: 'promotion', many: 'promotions' }}
                  selection={selection}
                  filters={query.filters}
                  run={(sent) => bulkSetPromotionStatusAction(storeId, 'active', sent)}
                  onClose={clear}
                  question={(_, words) =>
                    `Enable ${words}? Each starts discounting in the store as soon as it is saved.${draftNote(
                      selection,
                    )} Promotions already active are skipped, and one whose dates have passed is reported as not discounting.`
                  }
                />
                <BulkAction
                  label="Disable…"
                  noun={{ one: 'promotion', many: 'promotions' }}
                  selection={selection}
                  filters={query.filters}
                  run={(sent) => bulkSetPromotionStatusAction(storeId, 'disabled', sent)}
                  onClose={clear}
                  // Typed count: this takes a discount away from baskets that already have it.
                  destructive
                  question={(_, words) =>
                    `Disable ${words}? A shopper with one in their basket loses it at the next price calculation. Promotions already disabled are skipped.`
                  }
                />
              </>
            ),
          }
        : {})}
    />
  );
}
