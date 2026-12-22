import Link from 'next/link';
import { checkFilters, invalidFiltersFailure } from '@/lib/table/filter-rules';
import { ScrollRegion } from '@/components/ui/scroll-region';
import { HqSectionGuard } from '@/components/shell/section-guard';
import { InvalidFiltersPanel, RequestErrorPanel } from '@/components/states/state-panel';
import { Badge } from '@/components/ui/badge';
import { Card, CardBody, CardHeader } from '@/components/ui/card';
import { listCycleCounts, listStockItems, listStores, listWarehouses } from '@/lib/api/admin';
import type { AdminComponents } from '@/lib/api/admin-client';
import { loadPrincipal } from '@/lib/principal';
import {
  CYCLE_COUNT_STATUSES,
  formatDelta,
  mappingStores,
  olderOpenCounts,
  RESERVATION_STATUSES,
  warehouseAccess,
} from '@/lib/warehouse';
import { ExportStockItemsButton } from './export-stock-items';
import {
  CYCLE_COUNT_FILTER_RULES,
  STOCK_MOVEMENT_FILTER_RULES,
  STOCK_RESERVATION_FILTER_RULES,
} from './stock-items.config';
import { StockItemDetail, type DetailView } from './stock-item-detail';
import {
  STOCK_ITEM_DEFAULT_LIMIT,
  STOCK_ITEM_FILTER_RULES,
  STOCK_ITEM_PAGE_SIZES,
} from './stock-items.config';
import {
  ApproveButton,
  PoolVariantForm,
  ReconcileButton,
  RecordCountForm,
  StockMovementForm,
  type VariantChoice,
} from './warehouse-forms';

export const dynamic = 'force-dynamic';

type StockItem = AdminComponents['StockItem'];
type CycleCount = AdminComponents['CycleCount'];

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const LIMIT = 25;

type Params = Record<string, string | string[] | undefined>;

function param(raw: Params, key: string): string {
  const value = raw[key];
  return typeof value === 'string' ? value : '';
}

function uuidParam(raw: Params, key: string): string {
  const value = param(raw, key);
  return UUID.test(value) ? value : '';
}

function pageParam(raw: Params): number {
  const page = Number.parseInt(param(raw, 'page'), 10);
  return Number.isFinite(page) && page > 0 ? page : 1;
}

/**
 * The stock-item list's page size (#870 item 2), clamped to what the list offers: anything else in
 * the URL — a typo, a hand-raised 5000 — falls back to the default rather than being forwarded to
 * the API, which caps `limit` at 100 and would answer 400.
 */
function limitParam(raw: Params): number {
  const limit = Number.parseInt(param(raw, 'limit'), 10);
  return (STOCK_ITEM_PAGE_SIZES as readonly number[]).includes(limit)
    ? limit
    : STOCK_ITEM_DEFAULT_LIMIT;
}

function formatTime(value: string | null): string {
  return value === null ? '—' : value.replace('T', ' ').slice(0, 16);
}

function href(base: Record<string, string>, extra: Record<string, string | number>): string {
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries({ ...base, ...extra })) {
    if (value !== '' && value !== undefined) query.set(key, String(value));
  }
  return `/warehouse?${query.toString()}`;
}

function Pager({
  page,
  total,
  base,
  limit = LIMIT,
}: {
  page: number;
  total: number;
  base: Record<string, string>;
  /** The stock-item list lets the operator choose; cycle counts are fixed at `LIMIT`. */
  limit?: number;
}) {
  const pages = Math.max(1, Math.ceil(total / limit));
  if (pages <= 1) return null;
  return (
    <nav aria-label="Pages" className="flex items-center gap-3 pt-3 text-sm">
      {page > 1 && <Link href={href(base, { page: page - 1 })}>Previous</Link>}
      <span className="text-muted">
        Page {page} of {pages}
      </span>
      {page < pages && <Link href={href(base, { page: page + 1 })}>Next</Link>}
    </nav>
  );
}

/**
 * Rows per page, as links rather than a `<select>` inside the filter form: one click applies it,
 * where a select in that form would have needed Apply as well. Page 1 again, because page 7 of
 * 25-row pages is not page 7 of 100-row pages.
 */
function PageSize({ limit, base }: { limit: number; base: Record<string, string> }) {
  return (
    <nav aria-label="Rows per page" className="text-muted flex items-center gap-2 text-sm">
      <span className="text-xs">Rows</span>
      {STOCK_ITEM_PAGE_SIZES.map((size) =>
        size === limit ? (
          <span key={size} aria-current="true" className="text-fg font-semibold">
            {size}
          </span>
        ) : (
          <Link
            key={size}
            href={href(base, { limit: size, page: 1 })}
            className="text-accent hover:underline"
          >
            {size}
          </Link>
        ),
      )}
    </nav>
  );
}

const STATUS_TONE = { recorded: 'neutral', flagged: 'warning', applied: 'success' } as const;

/**
 * HQ · Warehouse (#468): the shared stock pool (stock items, the variants per store that map each,
 * the pool numbers per warehouse, "pool this variant onto this item") and cycle counts (record,
 * reconcile, approve). Every mutation is re-checked server-side before the API
 * (`src/app/actions/warehouse.ts`); the section guard and the buttons are a convenience.
 * An item's ledger and reservations open under the list (`?item=&view=`, the #469 reads).
 */
export default async function WarehousePage({ searchParams }: { searchParams: Promise<Params> }) {
  const raw = await searchParams;
  const tab = param(raw, 'tab') === 'counts' ? 'counts' : 'items';

  // The principal first: nobody the section guard refuses reaches a single warehouse read with
  // their token (the guard asks for the same `operations` on hq as `warehouseAccess`).
  const principal = await loadPrincipal();
  const access = principal.ok
    ? warehouseAccess(principal.data)
    : { canReadStockItems: false, canOperate: false };
  if (!access.canOperate) {
    return (
      <HqSectionGuard id="warehouse">
        <></>
      </HqSectionGuard>
    );
  }
  const [stores, warehouses] = await Promise.all([listStores({ limit: 100 }), listWarehouses()]);
  const storeLabel = new Map(
    stores.ok ? stores.data.items.map((store) => [store.id, store.name] as const) : [],
  );
  const warehouseLabel = new Map(
    warehouses.ok
      ? warehouses.data.items.map(
          (w) => [w.id, `${w.name}${w.is_active ? '' : ' (inactive)'}`] as const,
        )
      : [],
  );
  const activeWarehouses = warehouses.ok
    ? warehouses.data.items.filter((w) => w.is_active).map((w) => ({ value: w.id, label: w.name }))
    : [];
  const brand = (storeId: string) => storeLabel.get(storeId) ?? storeId;
  const warehouseName = (id: string) => warehouseLabel.get(id) ?? id;

  // Sections are awaited here, not nested as async components: one async boundary per page.
  const body =
    tab === 'items'
      ? await StockItems({
          raw,
          canOperate: access.canOperate,
          brand,
          warehouseName,
          storeOptions: stores.ok ? stores.data.items.map((s) => ({ id: s.id, name: s.name })) : [],
          warehouseOptions: activeWarehouses,
        })
      : await CycleCounts({
          raw,
          canOperate: access.canOperate,
          warehouseName,
          warehouseOptions: activeWarehouses,
        });

  return (
    <HqSectionGuard id="warehouse">
      <div className="space-y-6">
        <nav aria-label="Warehouse sections" className="flex gap-4 text-sm">
          <Link
            href="/warehouse"
            aria-current={tab === 'items' ? 'page' : undefined}
            className={tab === 'items' ? 'font-semibold' : 'text-accent hover:underline'}
          >
            Stock items
          </Link>
          <Link
            href="/warehouse?tab=counts"
            aria-current={tab === 'counts' ? 'page' : undefined}
            className={tab === 'counts' ? 'font-semibold' : 'text-accent hover:underline'}
          >
            Cycle counts
          </Link>
        </nav>
        {body}
      </div>
    </HqSectionGuard>
  );
}

// ---------------------------------------------------------------------------- stock items

async function StockItems({
  raw,
  canOperate,
  brand,
  warehouseName,
  storeOptions,
  warehouseOptions,
}: {
  raw: Params;
  canOperate: boolean;
  brand: (storeId: string) => string;
  warehouseName: (id: string) => string;
  storeOptions: { id: string; name: string }[];
  /** Active warehouses: where stock can be moved. */
  warehouseOptions: { value: string; label: string }[];
}) {
  // Checked against the operation's types (`STOCK_ITEM_FILTER_RULES`). A store id that is not one used to be
  // dropped, which listed every store's items under a filter the reader thought was on: now nothing is read
  // and the filter is named (#870 item 2).
  const checked = checkFilters(
    // The raw values, arrays included: a repeated filter is named, not turned into nothing (#1040 review).
    { sku: raw['sku'], store_id: raw['store_id'], shared: raw['shared'] },
    STOCK_ITEM_FILTER_RULES,
  );
  // The item panel's own filters are checked with the list's (#1040 re-review): a bad warehouse there listed
  // every warehouse's movements. Only when a panel is asked for: without one they are not used.
  const panelAsked = param(raw, 'view') === 'movements' || param(raw, 'view') === 'reservations';
  const panel = !panelAsked
    ? { filters: {} as Record<string, string>, invalid: [] as string[] }
    : param(raw, 'view') === 'movements'
      ? checkFilters({ warehouse_id: raw['warehouse_id'] }, STOCK_MOVEMENT_FILTER_RULES)
      : checkFilters(
          { warehouse_id: raw['warehouse_id'], status: raw['status'] },
          STOCK_RESERVATION_FILTER_RULES,
        );
  const refused = [...checked.invalid, ...panel.invalid];
  // Refused: the refusal and Clear filters, before ANY read, and none of the list's or the panel's links
  // (which dropped the refused filter and so pointed at the wider list).
  if (refused.length > 0)
    return <RefusedSection title="Stock items" invalid={refused} tab="items" />;
  const sku = checked.filters['sku'] ?? '';
  const storeId = checked.filters['store_id'] ?? '';
  const shared = checked.filters['shared'] === 'true';
  const page = pageParam(raw);
  const limit = limitParam(raw);
  /*
   * The three filters the operation takes, built once: the list reads them, and the CSV export is
   * handed the same object so the file is the list on screen and nothing wider.
   */
  const filters: Record<string, string> = {
    ...(sku === '' ? {} : { sku }),
    ...(storeId === '' ? {} : { store_id: storeId }),
    ...(shared ? { shared: 'true' } : {}),
  };
  const result = await listStockItems({ ...filters, page, limit });
  const items: StockItem[] = result.ok ? result.data.items : [];

  // One item's ledger or reservations, opened from its row (`?item=&view=`; `dpage` pages it).
  const detailItem = uuidParam(raw, 'item');
  const viewParam = param(raw, 'view');
  const view: DetailView | null =
    detailItem !== '' && (viewParam === 'movements' || viewParam === 'reservations')
      ? viewParam
      : null;
  const reservationStatus =
    RESERVATION_STATUSES.find((s) => s === panel.filters['status']) ?? ('open' as const);
  const panelWarehouse = panel.filters['warehouse_id'] ?? '';
  const listBase = {
    sku,
    store_id: storeId,
    shared: shared ? 'true' : '',
    page: String(page),
    limit: String(limit),
  };
  const detailBase = {
    ...listBase,
    item: detailItem,
    view: view ?? '',
    warehouse_id: panelWarehouse,
    ...(view === 'reservations' ? { status: reservationStatus } : {}),
  };
  const detail =
    view === null
      ? null
      : await StockItemDetail({
          stockItemId: detailItem,
          item: items.find((i) => i.id === detailItem),
          view,
          warehouseId: panelWarehouse,
          status: reservationStatus,
          page: Math.max(1, Number.parseInt(param(raw, 'dpage'), 10) || 1),
          brand,
          warehouseName,
          hrefFor: (extra) => href(detailBase, extra),
        });
  const detailHref = (itemId: string, v: DetailView) => href(listBase, { item: itemId, view: v });
  const listQuery = href(listBase, {}).slice('/warehouse?'.length);

  const choicesFor = (item: StockItem): VariantChoice[] =>
    items
      .filter((other) => other.id !== item.id)
      .flatMap((other) =>
        other.variants.map((v) => ({
          variantId: v.variant_id,
          sku: v.sku,
          storeLabel: brand(v.store_id),
        })),
      );

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader
          title="Stock items"
          description="One shelf per item and warehouse. Variants of several brands can sell from the same item; the numbers are the pool's, never a sum per brand."
        />
        <CardBody className="space-y-4">
          <form
            method="get"
            action="/warehouse"
            className="flex flex-wrap items-end gap-3 text-sm"
            aria-label="Filter stock items"
          >
            <label className="flex flex-col gap-1">
              <span className="text-muted text-xs">SKU contains</span>
              <input
                name="sku"
                defaultValue={sku}
                className="border-line rounded-md border px-2 py-1"
              />
            </label>
            <label className="flex flex-col gap-1">
              <span className="text-muted text-xs">Mapped by store</span>
              <select
                name="store_id"
                defaultValue={storeId}
                className="border-line rounded-md border px-2 py-1"
              >
                <option value="">Any store</option>
                {storeOptions.map((store) => (
                  <option key={store.id} value={store.id}>
                    {store.name}
                  </option>
                ))}
              </select>
            </label>
            <label className="flex items-center gap-2">
              <input type="checkbox" name="shared" value="true" defaultChecked={shared} />
              <span>Shared by more than one store</span>
            </label>
            <button type="submit" className="text-accent hover:underline">
              Apply
            </button>
            {/*
              The page size rides along as a hidden field so Apply keeps it; changing it is a link
              of its own (`PageSize`). `item` / `view` / `dpage` / `status` deliberately do NOT:
              a narrowed list may no longer hold the item whose ledger was open, so Apply closes
              the panel rather than leaving it open over rows that are gone.
            */}
            <input type="hidden" name="limit" value={String(limit)} />
          </form>

          {/* While a filter is refused, no page size and no export: both would act on the wider list (#1040 review). */}
          {checked.invalid.length > 0 ? null : (
            <div className="flex flex-wrap items-end justify-between gap-3">
              <PageSize limit={limit} base={listBase} />
              {/*
              No PII and no money in these columns, so this list may be taken away as a file where
              the staff and customer lists may not. The gate is inside the action.
            */}
              <ExportStockItemsButton filters={filters} />
            </div>
          )}

          {!result.ok ? (
            <RequestErrorPanel status={result.status} error={result.error} />
          ) : items.length === 0 ? (
            <p className="text-muted text-sm">No stock items match.</p>
          ) : (
            <ul className="divide-line divide-y" aria-label="Stock items">
              {items.map((item) => {
                const brands = mappingStores(item).map(brand);
                return (
                  <li
                    key={item.id}
                    className="space-y-2 py-3"
                    aria-label={`Stock item ${item.sku}`}
                  >
                    <div className="flex flex-wrap items-center gap-3">
                      <span className="font-mono text-sm font-medium">{item.sku}</span>
                      <span>{item.name}</span>
                      {brands.length > 1 && (
                        <Badge tone="accent">Shared with {brands.length} brands</Badge>
                      )}
                      {item.barcode !== null && (
                        <span className="text-muted text-xs">barcode {item.barcode}</span>
                      )}
                    </div>
                    <div className="grid gap-3 md:grid-cols-2">
                      <table className="text-sm" aria-label={`Variants mapping ${item.sku}`}>
                        <thead className="text-muted text-left text-xs">
                          <tr>
                            <th className="py-1">Brand</th>
                            <th>Variant SKU</th>
                          </tr>
                        </thead>
                        <tbody>
                          {item.variants.length === 0 ? (
                            <tr>
                              <td colSpan={2} className="text-muted py-1">
                                No variant maps this item.
                              </td>
                            </tr>
                          ) : (
                            item.variants.map((v) => (
                              <tr key={v.variant_id}>
                                <td className="py-0.5">{brand(v.store_id)}</td>
                                <td className="font-mono text-xs">{v.sku}</td>
                              </tr>
                            ))
                          )}
                        </tbody>
                      </table>
                      <table className="text-sm" aria-label={`Pool levels of ${item.sku}`}>
                        <thead className="text-muted text-left text-xs">
                          <tr>
                            <th className="py-1">Warehouse</th>
                            <th>On hand</th>
                            <th>Reserved (all brands)</th>
                            <th>Incoming</th>
                            <th>Available</th>
                          </tr>
                        </thead>
                        <tbody>
                          {item.levels.length === 0 ? (
                            <tr>
                              <td colSpan={5} className="text-muted py-1">
                                Not stocked in any warehouse.
                              </td>
                            </tr>
                          ) : (
                            item.levels.map((level) => (
                              <tr key={level.warehouse_id}>
                                <td className="py-0.5">{warehouseName(level.warehouse_id)}</td>
                                <td>{level.on_hand}</td>
                                <td>{level.reserved}</td>
                                <td>{level.incoming}</td>
                                <td>{level.available}</td>
                              </tr>
                            ))
                          )}
                        </tbody>
                      </table>
                    </div>
                    <div className="flex gap-4 text-sm">
                      <Link
                        href={detailHref(item.id, 'movements')}
                        className="text-accent hover:underline"
                        aria-label={`Movements of ${item.sku}`}
                      >
                        Movements
                      </Link>
                      <Link
                        href={detailHref(item.id, 'reservations')}
                        className="text-accent hover:underline"
                        aria-label={`Reservations of ${item.sku}`}
                      >
                        Reservations
                      </Link>
                    </div>
                    {canOperate && (
                      <Link
                        href={`/warehouse?tab=counts&count_sku=${encodeURIComponent(item.sku)}&count_item=${item.id}`}
                        className="text-accent text-sm hover:underline"
                        aria-label={`Record a count of ${item.sku}`}
                      >
                        Record a count
                      </Link>
                    )}
                    {canOperate &&
                      (item.variants.length > 0 ? (
                        <StockMovementForm
                          stockItemId={item.id}
                          sku={item.sku}
                          levels={item.levels}
                          warehouses={warehouseOptions}
                          listQuery={listQuery}
                        />
                      ) : (
                        <p className="text-muted text-xs">
                          No variant maps this item, and the Admin API moves stock by variant: pool
                          a variant onto it to receive, adjust or transfer its stock.
                        </p>
                      ))}
                    {canOperate && (
                      <PoolVariantForm
                        stockItemId={item.id}
                        itemSku={item.sku}
                        itemBrands={brands}
                        choices={choicesFor(item)}
                      />
                    )}
                  </li>
                );
              })}
            </ul>
          )}
          {result.ok && (
            <Pager
              page={page}
              total={result.data.total}
              limit={limit}
              base={{ sku, store_id: storeId, shared: shared ? 'true' : '', limit: String(limit) }}
            />
          )}
        </CardBody>
      </Card>
      {detail}
    </div>
  );
}

/** A section whose filters can't be used: the refusal, with Clear filters back to the same tab. */
function RefusedSection({
  title,
  invalid,
  tab,
}: {
  title: string;
  invalid: string[];
  tab: 'items' | 'counts';
}) {
  return (
    <Card>
      <CardHeader title={title} />
      <CardBody>
        <InvalidFiltersPanel
          error={invalidFiltersFailure(invalid).error}
          clearHref={tab === 'counts' ? '/warehouse?tab=counts' : '/warehouse'}
        />
      </CardBody>
    </Card>
  );
}

// ---------------------------------------------------------------------------- cycle counts

async function CycleCounts({
  raw,
  canOperate,
  warehouseName,
  warehouseOptions,
}: {
  raw: Params;
  canOperate: boolean;
  warehouseName: (id: string) => string;
  warehouseOptions: { value: string; label: string }[];
}) {
  // Checked against `listCycleCounts`' types (#1040 re-review): a bad or repeated value used to be dropped,
  // which listed every warehouse's counts. Now the refusal is all there is, before any read.
  const checked = checkFilters(
    {
      warehouse_id: raw['warehouse_id'],
      stock_item_id: raw['stock_item_id'],
      status: raw['status'],
    },
    CYCLE_COUNT_FILTER_RULES,
  );
  if (checked.invalid.length > 0) {
    return <RefusedSection title="Cycle counts" invalid={checked.invalid} tab="counts" />;
  }
  const warehouseId = checked.filters['warehouse_id'] ?? '';
  const stockItemId = checked.filters['stock_item_id'] ?? '';
  const status = checked.filters['status'] ?? '';
  const page = pageParam(raw);
  // The count form's item list (#823): the first 100 items by SKU, unless searched — a store
  // onboarded later sells items past the first 100, which a fixed list never offered.
  const countSku = param(raw, 'count_sku');
  const countItem = uuidParam(raw, 'count_item');

  const [result, items] = await Promise.all([
    listCycleCounts({
      ...(warehouseId === '' ? {} : { warehouse_id: warehouseId }),
      ...(stockItemId === '' ? {} : { stock_item_id: stockItemId }),
      ...(status === '' ? {} : { status }),
      page,
      limit: LIMIT,
    }),
    listStockItems({ limit: 100, ...(countSku === '' ? {} : { sku: countSku }) }),
  ]);
  const stockItems: StockItem[] = items.ok ? items.data.items : [];
  // Capped only when the API says there are more than it sent (its `total`), never inferred from 100.
  const itemsTotal = items.ok ? items.data.total : 0;
  const capped = items.ok && itemsTotal > items.data.items.length;
  const stockOptions = stockItems.map((item) => ({
    value: item.id,
    label: `${item.sku} — ${item.name}`,
  }));
  const onHandNow = (count: CycleCount): number | null =>
    stockItems
      .find((item) => item.id === count.stock_item_id)
      ?.levels.find((level) => level.warehouse_id === count.warehouse_id)?.on_hand ?? null;
  const counts: CycleCount[] = result.ok ? result.data.items : [];
  const older = olderOpenCounts(counts);

  return (
    <div className="space-y-6">
      {canOperate && (
        <Card>
          <CardHeader
            title="Record a count"
            description="Writes the count down; stock changes only when it is reconciled."
          />
          <CardBody className="space-y-4">
            <form
              method="get"
              action="/warehouse"
              role="search"
              aria-label="Find the item to count"
              className="flex flex-wrap items-end gap-2"
            >
              <input type="hidden" name="tab" value="counts" />
              <label className="flex flex-col gap-1 text-sm">
                <span>Find the item by SKU</span>
                <input
                  name="count_sku"
                  defaultValue={countSku}
                  placeholder="e.g. LINENTEA"
                  className="border-line bg-surface h-9 w-56 rounded-md border px-3 text-sm"
                />
              </label>
              <button type="submit" className="text-accent text-sm hover:underline">
                Find
              </button>
              {items.ok && (countSku !== '' || capped) && (
                <p className="text-muted basis-full text-xs">
                  {countSku === ''
                    ? `The list below shows the first ${stockOptions.length} of ${itemsTotal} items by SKU; search to find any other.`
                    : stockOptions.length === 0
                      ? `No stock item’s SKU contains “${countSku}”.`
                      : capped
                        ? `Items whose SKU contains “${countSku}”: the first ${stockOptions.length} of ${itemsTotal}; narrow the search.`
                        : `Items whose SKU contains “${countSku}” (${stockOptions.length}).`}
                </p>
              )}
            </form>
            {items.ok ? (
              <RecordCountForm
                key={`${countSku}:${countItem}`}
                warehouses={warehouseOptions}
                stockItems={stockOptions}
                defaultStockItemId={countItem}
              />
            ) : (
              // A failed item read is an error, not "no match": nothing to count until it answers.
              <RequestErrorPanel status={items.status} error={items.error} />
            )}
          </CardBody>
        </Card>
      )}
      <Card>
        <CardHeader
          title="Cycle counts"
          description="Newest first. The delta is measured against on-hand as of the count, so a count reconciled the next morning is still right."
        />
        <CardBody className="space-y-4">
          <p className="text-sm" role="note">
            When a shelf has several open counts, reconcile the <strong>newest</strong>: the older
            ones then answer “superseded” and stay as records.
          </p>
          <form
            method="get"
            action="/warehouse"
            className="flex flex-wrap items-end gap-3 text-sm"
            aria-label="Filter cycle counts"
          >
            <input type="hidden" name="tab" value="counts" />
            <label className="flex flex-col gap-1">
              <span className="text-muted text-xs">Warehouse</span>
              <select
                name="warehouse_id"
                defaultValue={warehouseId}
                className="border-line rounded-md border px-2 py-1"
              >
                <option value="">Any warehouse</option>
                {warehouseOptions.map((w) => (
                  <option key={w.value} value={w.value}>
                    {w.label}
                  </option>
                ))}
              </select>
            </label>
            <label className="flex flex-col gap-1">
              <span className="text-muted text-xs">Stock item</span>
              <select
                name="stock_item_id"
                defaultValue={stockItemId}
                className="border-line rounded-md border px-2 py-1"
              >
                <option value="">Any item</option>
                {stockOptions.map((s) => (
                  <option key={s.value} value={s.value}>
                    {s.label}
                  </option>
                ))}
              </select>
            </label>
            <label className="flex flex-col gap-1">
              <span className="text-muted text-xs">Status</span>
              <select
                name="status"
                defaultValue={status}
                className="border-line rounded-md border px-2 py-1"
              >
                <option value="">Any status</option>
                {CYCLE_COUNT_STATUSES.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
            </label>
            <button type="submit" className="text-accent hover:underline">
              Apply
            </button>
          </form>

          {!result.ok ? (
            <RequestErrorPanel status={result.status} error={result.error} />
          ) : counts.length === 0 ? (
            <p className="text-muted text-sm">No counts match.</p>
          ) : (
            <ScrollRegion label="Cycle counts">
              <table className="w-full text-sm" aria-label="Cycle counts">
                <thead className="text-muted text-left text-xs">
                  <tr>
                    <th className="py-1">SKU</th>
                    <th>Warehouse</th>
                    <th>Counted</th>
                    <th>Counted by</th>
                    <th>Counted at</th>
                    <th>Status</th>
                    <th>On hand as of count</th>
                    <th>Delta</th>
                    <th>Approved</th>
                    <th />
                  </tr>
                </thead>
                <tbody className="divide-line divide-y">
                  {counts.map((count) => (
                    <tr
                      key={count.id}
                      aria-label={`Count of ${count.sku} at ${formatTime(count.counted_at)}`}
                    >
                      <td className="py-2 font-mono text-xs">{count.sku}</td>
                      <td>{warehouseName(count.warehouse_id)}</td>
                      <td>{count.counted_quantity}</td>
                      <td className="text-xs">
                        {count.counted_by === null ? (
                          'WMS'
                        ) : (
                          <span className="font-mono">{count.counted_by.slice(0, 8)}</span>
                        )}
                      </td>
                      <td className="text-muted text-xs">{formatTime(count.counted_at)}</td>
                      <td className="space-x-1">
                        <Badge tone={STATUS_TONE[count.status]}>{count.status}</Badge>
                        {older.has(count.id) && <Badge tone="neutral">older count</Badge>}
                      </td>
                      <td>{count.on_hand_as_of_count ?? '—'}</td>
                      <td>{formatDelta(count.delta)}</td>
                      <td className="text-muted text-xs">
                        {count.approved_at === null ? '—' : formatTime(count.approved_at)}
                      </td>
                      <td className="text-right">
                        {canOperate && count.status === 'recorded' && (
                          <ReconcileButton cycleCountId={count.id} sku={count.sku} />
                        )}
                        {canOperate && count.status === 'flagged' && (
                          <ApproveButton
                            cycleCountId={count.id}
                            sku={count.sku}
                            flaggedDelta={count.delta}
                            onHandNow={onHandNow(count)}
                          />
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </ScrollRegion>
          )}
          {result.ok && (
            <Pager
              page={page}
              total={result.data.total}
              base={{
                tab: 'counts',
                warehouse_id: warehouseId,
                stock_item_id: stockItemId,
                status,
              }}
            />
          )}
        </CardBody>
      </Card>
    </div>
  );
}
