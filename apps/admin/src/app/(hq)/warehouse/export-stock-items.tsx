'use client';

import { ExportCsvButton } from '@/components/table/export-csv';
import { exportStockItemsCsvAction } from '@/app/actions/export-warehouse';

/**
 * "Export CSV" for the stock-item list.
 *
 * A thin client wrapper, and it has to be one: `ExportCsvButton` takes a `run` **closure** over the
 * current filters, and a closure cannot cross the server/client boundary. So the server page hands
 * over the filters as a plain object and the closure is made here. The gate lives inside the action
 * (the warehouse HQ section), which is where it has to be anyway.
 */
export function ExportStockItemsButton({ filters }: { filters: Record<string, string> }) {
  return <ExportCsvButton what="stock-items" run={() => exportStockItemsCsvAction(filters)} />;
}
