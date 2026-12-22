'use server';

import { listStockItems } from '@/lib/api/admin';
import type { AdminComponents } from '@/lib/api/admin-client';
import type { ActionResult } from '@/lib/forms/action-result';
import { exportHqList, type CsvExport } from '@/lib/table/export-server';
import {
  STOCK_ITEM_CSV_HEADER,
  STOCK_ITEM_FILTER_KEYS,
  STOCK_ITEM_FILTER_RULES,
} from '@/app/(hq)/warehouse/stock-items.config';

type StockItem = AdminComponents['StockItem'];

/**
 * "Export CSV" of HQ › Warehouse's current stock-item list (#870 item 2).
 *
 * This list may be exported where the staff and customer lists may not: a stock item is a sku, a
 * name and quantities on a shelf — no personal data, no money. The **warehouse section's own gate
 * is checked before anything is read**, because a server action is a public POST endpoint and is
 * reachable without the page that renders the button.
 */
export async function exportStockItemsCsvAction(
  filters: Record<string, string>,
): Promise<ActionResult<CsvExport>> {
  return exportHqList<StockItem>({
    sectionId: 'warehouse',
    filters,
    filterKeys: STOCK_ITEM_FILTER_KEYS,
    filterRules: STOCK_ITEM_FILTER_RULES,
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
