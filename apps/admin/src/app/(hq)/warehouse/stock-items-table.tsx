'use client';

import type { ColumnDef } from '@tanstack/react-table';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import type { ReactNode } from 'react';
import { Badge } from '@/components/ui/badge';
import { DataTable } from '@/components/table/data-table';
import { ExportCsvButton } from '@/components/table/export-csv';
import { SelectFilter } from '@/components/table/url-filters';
import { exportStockItemsCsvAction } from '@/app/actions/export-warehouse';
import type { AdminError } from '@/lib/api/admin-client';
import type { TableQuery } from '@/lib/table/query-state';
import {
  STOCK_ITEMS_KEEP_PARAMS,
  STOCK_ITEMS_SORTABLE_COLUMNS,
  STOCK_ITEMS_TABLE_DEFAULTS,
} from './stock-items-table.config';

/**
 * One stock item as the list renders it. Quantities are counts of things on a shelf — no money, no
 * personal data — which is why this list may be exported and the staff list may not.
 */
export interface StockItemRow {
  id: string;
  sku: string;
  name: string;
  barcode: string | null;
  /** How many store variants map this pool row, and which brands they belong to. */
  variants: number;
  brands: readonly string[];
  warehouses: number;
  on_hand: number;
  reserved: number;
}

/**
 * HQ › Warehouse's stock items (#870 item 2): the shared table, so the three filters the operation
 * takes are controls rather than a hand-rolled form, and there is a page size where there was only
 * a Previous/Next pair.
 *
 * **The nested variants table is gone from the row.** The shared table is flat, and the manager's
 * decision was a Variants **count** that links to the item's own panel — where the mapping was
 * always shown in full. A row that quietly held a second table was also the thing that made this
 * list impossible to scan.
 *
 * `keepParams` carries the open panel (`item`, `view`, `dpage`, `status`) across paging and every
 * filter change: narrowing by store must not close a ledger somebody is reading.
 */
export function StockItemsTable({
  rows,
  total,
  query,
  storeOptions,
  emptyState,
  error,
}: {
  rows: readonly StockItemRow[];
  total: number;
  query: TableQuery;
  storeOptions: readonly { value: string; label: string }[];
  emptyState?: ReactNode;
  error?: { status: number; error: AdminError } | undefined;
}) {
  const params = useSearchParams();

  /** The item's panel, keeping everything the reader already had in the URL. */
  const detailHref = (id: string, view: 'movements' | 'reservations'): string => {
    const next = new URLSearchParams(params.toString());
    next.set('item', id);
    next.set('view', view);
    // A different item starts its panel at page one rather than inheriting the last one's.
    next.delete('dpage');
    return `/warehouse?${next.toString()}`;
  };

  const columns: ColumnDef<StockItemRow, unknown>[] = [
    {
      id: 'sku',
      header: 'SKU',
      accessorKey: 'sku',
      cell: ({ row }) => <span className="font-mono text-sm font-medium">{row.original.sku}</span>,
    },
    {
      id: 'name',
      header: 'Name',
      accessorKey: 'name',
      cell: ({ row }) => (
        <span className="flex flex-wrap items-center gap-2">
          {row.original.name}
          {row.original.brands.length > 1 && (
            <Badge tone="accent">Shared with {row.original.brands.length} brands</Badge>
          )}
          {row.original.barcode !== null && (
            <span className="text-muted text-xs">barcode {row.original.barcode}</span>
          )}
        </span>
      ),
    },
    {
      id: 'variants',
      header: 'Variants',
      enableSorting: false,
      cell: ({ row }) =>
        row.original.variants === 0 ? (
          <span className="text-muted text-sm">none mapped</span>
        ) : (
          <Link
            href={detailHref(row.original.id, 'movements')}
            className="text-accent text-sm hover:underline"
            aria-label={`${row.original.variants} variants of ${row.original.sku}`}
          >
            {row.original.variants}
          </Link>
        ),
    },
    {
      id: 'on_hand',
      header: 'On hand',
      accessorKey: 'on_hand',
      enableSorting: false,
      cell: ({ row }) => (
        <span className="font-mono text-sm">
          {row.original.on_hand}
          {row.original.reserved > 0 && (
            <span className="text-muted ml-2 text-xs">{row.original.reserved} reserved</span>
          )}
        </span>
      ),
    },
    {
      id: 'warehouses',
      header: 'Warehouses',
      enableSorting: false,
      cell: ({ row }) => <span className="text-muted text-sm">{row.original.warehouses}</span>,
    },
    {
      id: 'open',
      header: '',
      enableSorting: false,
      cell: ({ row }) => (
        <span className="flex justify-end gap-3">
          <Link
            href={detailHref(row.original.id, 'movements')}
            className="text-accent text-sm hover:underline"
            aria-label={`Movements of ${row.original.sku}`}
          >
            Movements
          </Link>
          <Link
            href={detailHref(row.original.id, 'reservations')}
            className="text-accent text-sm hover:underline"
            aria-label={`Reservations of ${row.original.sku}`}
          >
            Reservations
          </Link>
        </span>
      ),
    },
  ];

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-end gap-3">
        <SelectFilter
          query={query}
          defaults={STOCK_ITEMS_TABLE_DEFAULTS}
          keepParams={STOCK_ITEMS_KEEP_PARAMS}
          filterKey="store_id"
          label="Brand"
          anyLabel="Any brand"
          options={storeOptions}
        />
        <SelectFilter
          query={query}
          defaults={STOCK_ITEMS_TABLE_DEFAULTS}
          keepParams={STOCK_ITEMS_KEEP_PARAMS}
          filterKey="shared"
          label="Sharing"
          anyLabel="Any item"
          options={[{ value: 'true', label: 'Shared by more than one brand' }]}
        />
        {/*
          The export lives here, not on the server page: its `run` is a closure over the current
          filters, and a closure cannot cross the server/client boundary. The gate is inside the
          action (the warehouse HQ section), which is where it has to be anyway — a server action
          is reachable without the page.
        */}
        <ExportCsvButton what="stock items" run={() => exportStockItemsCsvAction(query.filters)} />
      </div>
      <DataTable<StockItemRow>
        columns={columns}
        rows={rows}
        total={total}
        query={query}
        defaults={STOCK_ITEMS_TABLE_DEFAULTS}
        getRowId={(item) => item.id}
        caption="Stock items"
        sortableColumns={STOCK_ITEMS_SORTABLE_COLUMNS}
        searchKey="sku"
        searchPlaceholder="SKU contains"
        keepParams={STOCK_ITEMS_KEEP_PARAMS}
        emptyState={emptyState}
        error={error}
      />
    </div>
  );
}
