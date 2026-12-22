import Link from 'next/link';
import { StoreSectionGuard } from '@/components/shell/section-guard';
import { RequestErrorPanel } from '@/components/states/state-panel';
import { Card, CardBody, CardHeader } from '@/components/ui/card';
import { listInventoryLevels, listStockItems, listWarehouses } from '@/lib/api/admin';
import { loadPrincipal } from '@/lib/principal';
import { shortWarehouseLabel, warehouseAccess } from '@/lib/warehouse';
import { InvalidFiltersPanel } from '@/components/states/state-panel';
import { checkFilters, invalidFiltersFailure, readUnlessInvalid } from '@/lib/table/filter-rules';
import { INVENTORY_FILTER_RULES, INVENTORY_SORTS } from './inventory.config';
import { InventoryTable } from './inventory-table';

export const dynamic = 'force-dynamic';

const LIMIT = 50;

type Params = Record<string, string | string[] | undefined>;

function param(raw: Params, key: string): string {
  const value = raw[key];
  return typeof value === 'string' ? value : '';
}

/**
 * Store · Inventory (#468): one row per (variant, warehouse), carrying the POOL row's numbers. Two
 * variants that share a stock item show the same numbers — never summed. The "shared with N brands"
 * badge needs `listStockItems` (viewer on organization:hq), so only HQ principals see it; a store
 * admin sees the stock item id. Warehouse names need `listWarehouses` (also viewer on hq): a store
 * admin sees the row's `warehouse_code` instead. Stock is corrected in HQ · Warehouse (cycle counts and
 * stock movements, #870), not here: a principal who may work there gets a "Ledger" link per row.
 */
export default async function InventoryPage({
  params,
  searchParams,
}: {
  params: Promise<{ storeId: string }>;
  searchParams: Promise<Params>;
}) {
  const { storeId } = await params;
  const raw = await searchParams;
  // Checked against `listInventoryLevels`' types, repeated values included. A bad one used to be dropped, which
  // listed every warehouse under a filter the reader thought was on: now it is named and nothing is read (#1040).
  const checked = checkFilters(
    { sku: raw['sku'], warehouse_id: raw['warehouse_id'], below_available: raw['below_available'] },
    INVENTORY_FILTER_RULES,
  );
  const sku = checked.filters['sku'] ?? '';
  const warehouseId = checked.filters['warehouse_id'] ?? '';
  const below = checked.filters['below_available'] ?? '';
  const sortParam = param(raw, 'sort');
  // A sort the operation does not take falls back: a sort can't widen anything.
  const sort = (INVENTORY_SORTS as readonly string[]).includes(sortParam) ? sortParam : 'sku';
  const page = Math.max(1, Number.parseInt(param(raw, 'page'), 10) || 1);

  const principal = await loadPrincipal();
  const hq = principal.ok && warehouseAccess(principal.data).canReadStockItems;
  // The warehouse section asks for `operations` on hq; anyone else would follow a link to a refusal.
  const canOpenLedger = principal.ok && warehouseAccess(principal.data).canOperate;

  const [levels, warehouses, shared] = await Promise.all([
    readUnlessInvalid({ invalidFilters: checked.invalid }, () =>
      listInventoryLevels({
        store_id: storeId,
        ...(sku === '' ? {} : { sku }),
        ...(warehouseId === '' ? {} : { warehouse_id: warehouseId }),
        ...(below === '' ? {} : { below_available: below }),
        sort,
        page,
        limit: LIMIT,
      }),
    ),
    // Both are viewer on organization:hq: a store principal's token never calls them.
    hq ? listWarehouses() : Promise.resolve(null),
    hq ? listStockItems({ store_id: storeId, shared: 'true', limit: 100 }) : Promise.resolve(null),
  ]);

  // Names come from listWarehouses (HQ only); every row carries its warehouse's code (Admin API
  // 0.4.17, #475), so a store principal sees the code, and the filter offers its rows' warehouses.
  // Only a filtered warehouse with no rows on this page has neither: its short id.
  const named: Record<string, string> =
    warehouses !== null && warehouses.ok
      ? Object.fromEntries(warehouses.data.items.map((w) => [w.id, w.name]))
      : {};
  const warehouseNames: Record<string, string> = { ...named };
  for (const level of levels.ok ? levels.data.items : []) {
    warehouseNames[level.warehouse_id] ??= level.warehouse_code;
  }
  if (warehouseId !== '') warehouseNames[warehouseId] ??= shortWarehouseLabel(warehouseId);
  // Stock item id → number of brands mapping it; only shared items are listed (shared=true).
  const sharedBrands: Record<string, number> | null =
    shared === null || !shared.ok
      ? null
      : Object.fromEntries(
          shared.data.items.map((item) => [
            item.id,
            new Set(item.variants.map((v) => v.store_id)).size,
          ]),
        );
  const total = levels.ok ? levels.data.total : 0;
  const pages = Math.max(1, Math.ceil(total / LIMIT));
  const pageHref = (to: number) => {
    const query = new URLSearchParams({
      sku,
      warehouse_id: warehouseId,
      below_available: below,
      sort,
    });
    for (const [key, value] of [...query.entries()]) if (value === '') query.delete(key);
    query.set('page', String(to));
    return `?${query.toString()}`;
  };

  return (
    <StoreSectionGuard storeId={storeId} id="inventory">
      <Card>
        <CardHeader
          title="Inventory"
          description="Stock per variant and warehouse. A variant that shares a stock item with another brand shows the shared shelf's numbers."
        />
        <CardBody className="space-y-4">
          {/* A refused filter: only the refusal and Clear filters, no paging over the wider list (#1040). */}
          {checked.invalid.length > 0 ? (
            <InvalidFiltersPanel error={invalidFiltersFailure(checked.invalid).error} />
          ) : (
            <>
              <form
                method="get"
                className="flex flex-wrap items-end gap-3 text-sm"
                aria-label="Filter inventory"
              >
                <label className="flex flex-col gap-1">
                  <span className="text-muted text-xs">SKU</span>
                  <input
                    name="sku"
                    defaultValue={sku}
                    className="border-line rounded-md border px-2 py-1"
                  />
                </label>
                <label className="flex flex-col gap-1">
                  <span className="text-muted text-xs">Warehouse</span>
                  <select
                    name="warehouse_id"
                    defaultValue={warehouseId}
                    className="border-line rounded-md border px-2 py-1"
                  >
                    <option value="">Any warehouse</option>
                    {Object.entries(warehouseNames).map(([id, name]) => (
                      <option key={id} value={id}>
                        {name}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="flex flex-col gap-1">
                  <span className="text-muted text-xs">Available below</span>
                  <input
                    name="below_available"
                    inputMode="numeric"
                    defaultValue={below}
                    className="border-line w-24 rounded-md border px-2 py-1"
                  />
                </label>
                <label className="flex flex-col gap-1">
                  <span className="text-muted text-xs">Sort by</span>
                  <select
                    name="sort"
                    defaultValue={sort}
                    className="border-line rounded-md border px-2 py-1"
                  >
                    <option value="sku">SKU</option>
                    <option value="available">Available</option>
                    <option value="on_hand">On hand</option>
                  </select>
                </label>
                <button type="submit" className="text-accent hover:underline">
                  Apply
                </button>
              </form>
              {!levels.ok ? (
                <RequestErrorPanel status={levels.status} error={levels.error} />
              ) : (
                <InventoryTable
                  rows={levels.data.items}
                  warehouseNames={warehouseNames}
                  sharedBrands={sharedBrands}
                  ledgerLinks={canOpenLedger}
                />
              )}
              {pages > 1 && (
                <nav aria-label="Pages" className="flex items-center gap-3 text-sm">
                  {page > 1 && <Link href={pageHref(page - 1)}>Previous</Link>}
                  <span className="text-muted">
                    Page {page} of {pages}
                  </span>
                  {page < pages && <Link href={pageHref(page + 1)}>Next</Link>}
                </nav>
              )}
            </>
          )}
        </CardBody>
      </Card>
    </StoreSectionGuard>
  );
}
