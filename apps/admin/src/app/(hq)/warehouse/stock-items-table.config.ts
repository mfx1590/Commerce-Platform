import type { TableQueryDefaults } from '@/lib/table/query-state';

/** Plain module (no `'use client'`) — imported by the server page as well as the client table. */

/**
 * `listStockItems` takes these three and a page, and **no `sort`** — so the table offers no sort
 * buttons rather than inventing an order the operation cannot honour.
 */
export const STOCK_ITEM_FILTER_KEYS = ['sku', 'store_id', 'shared'] as const;

/** Nothing sortable: the operation has no `sort` parameter (Admin API). */
export const STOCK_ITEMS_SORTABLE_COLUMNS: readonly string[] = [];

export const STOCK_ITEMS_TABLE_DEFAULTS: TableQueryDefaults = { limit: 25 };

/**
 * The page's own parameters, carried across everything the table and the filters do.
 *
 * A row opens one item's ledger or reservations **in place** (`?item=&view=`), with its own paging
 * (`dpage`) and, for reservations, its own status (`status`). All four belong to that panel, not to
 * the list, so the table must carry them: narrowing by store or turning the page must not close a
 * ledger somebody is reading (#870 item 2).
 *
 * None of them is a filter key, so none is ever sent to `listStockItems`.
 */
export const STOCK_ITEMS_KEEP_PARAMS = ['item', 'view', 'dpage', 'status'] as const;

/** The CSV's columns. No PII: a stock item is a sku, a name and quantities. */
export const STOCK_ITEM_CSV_HEADER = [
  'id',
  'sku',
  'name',
  'barcode',
  'variants',
  'warehouses',
  'on_hand',
  'reserved',
] as const;
