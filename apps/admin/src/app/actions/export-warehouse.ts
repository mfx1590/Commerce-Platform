'use server';

import { listStockItems } from '@/lib/api/admin';
import type { AdminComponents } from '@/lib/api/admin-client';
import type { ActionResult } from '@/lib/forms/action-result';
import { exportHqList, type CsvExport } from '@/lib/table/export-server';
import {
  STOCK_ITEM_CSV_HEADER,
  STOCK_ITEM_FILTER_KEYS,
} from '@/app/(hq)/warehouse/stock-items-table.config';

type StockItem = AdminComponents['StockItem'];

/**
 * "Export CSV" of HQ › Warehouse's current stock-item list (#870 item 2).
 *
 * This list may be exported where the staff list may not: a stock item is a sku, a name and
 * quantities on a shelf — no personal data, no money. The warehouse section's own gate is checked
 * before anything is read, because a server action is reachable without the page that renders it.
 *
 * The totals are summed across the item's warehouse rows, which is a count of things and not an
 * amount in a currency — the one sum this codebase does not have to be careful about.
 */
export async function exportStockItemsCsvAction(
  filters: Record<string, string>,
): Promise<ActionResult<CsvExport>> {
  return exportHqList<StockItem>({
    sectionId: 'warehouse',
    filters,
    filterKeys: STOCK_ITEM_FILTER_KEYS,
    listPage: (query) => listStockItems(query),
    header: STOCK_ITEM_CSV_HEADER,
    toRow: (item) => [
      item.id,
      item.sku,
      item.name,
      item.barcode,
      item.variants.length,
      item.levels.length,
      item.levels.reduce((total, level) => total + level.on_hand, 0),
      item.levels.reduce((total, level) => total + level.reserved, 0),
    ],
  });
}
