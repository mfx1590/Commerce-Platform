import { flag, text, uuid, type FilterRules } from '@/lib/table/filter-rules';
/** Plain module (no `'use client'`) — imported by the server page, the client control and the action. */

/**
 * `listStockItems` takes these three and a page — and **no `sort`** (Admin API), which is why the
 * list offers no ordering rather than inventing one the operation cannot honour.
 *
 * The export sends back exactly these keys, so a crafted request cannot widen it.
 */
export const STOCK_ITEM_FILTER_KEYS = ['sku', 'store_id', 'shared'] as const;

/** What each filter may hold: `listStockItems`' parameter types (`test/list-params-drift.test.ts`). */
export const STOCK_ITEM_FILTER_RULES: FilterRules = {
  sku: text(),
  store_id: uuid(),
  shared: flag(),
};

/** The page sizes the list offers; the contract's cap is 100. */
export const STOCK_ITEM_PAGE_SIZES = [25, 50, 100] as const;

export const STOCK_ITEM_DEFAULT_LIMIT = 25;

/**
 * The CSV's columns (#870 item 2).
 *
 * **No personal data and no money**: a stock item is a sku, a name, a barcode and counts of things
 * on a shelf. `on_hand` and `reserved` are summed across the item's warehouse rows, which is a
 * count of objects and not an amount in a currency — the one sum this codebase does not have to be
 * careful about.
 */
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
