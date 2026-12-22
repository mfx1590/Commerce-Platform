/**
 * #1040 review: a refused page must not still act on the wider list. While a filter can't be used (a bad value,
 * or the same filter twice), the RENDERED page offers the refusal and Clear filters only: no export, search, bulk,
 * page-size or paging control, because each of those would act on the list WITHOUT that filter. The same pages
 * with good filters show their controls, so the absence is the refusal's doing and not the fixture's.
 */
import { render, screen } from '@testing-library/react';
import type { ReactNode } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { principals } from './fixtures/principals';

vi.mock('server-only', () => ({}));
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }));
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn(), back: vi.fn(), replace: vi.fn() }),
  usePathname: () => '/s/list',
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock('@/components/shell/section-guard', () => ({
  HqSectionGuard: ({ children }: { children: ReactNode }) => children,
  StoreSectionGuard: ({ children }: { children: ReactNode }) => children,
}));
vi.mock('@/lib/principal', () => ({
  loadPrincipal: async () => ({ ok: true, status: 200, data: principals.owner }),
}));

const EMPTY = { ok: true as const, status: 200, data: { page: 1, limit: 20, total: 0, items: [] } };
const api = vi.hoisted(() => ({
  listProducts: vi.fn(),
  listCategories: vi.fn(),
  listCustomers: vi.fn(),
  listCustomerGroups: vi.fn(),
  listPriceLists: vi.fn(),
  listOrders: vi.fn(),
  getStore: vi.fn(),
  listInventoryLevels: vi.fn(),
  listStockItems: vi.fn(),
  listWarehouses: vi.fn(),
  listPickLists: vi.fn(),
  listStores: vi.fn(),
  listCycleCounts: vi.fn(),
}));
vi.mock('@/lib/api/admin', () => api);
const marketing = vi.hoisted(() => ({ listCampaigns: vi.fn(), listFeeds: vi.fn() }));
vi.mock('@/app/(store)/[storeId]/marketing/_api', () => marketing);
const accounting = vi.hoisted(() => ({
  listLegalEntityBooks: vi.fn(),
  getTrialBalance: vi.fn(),
  listJournalLines: vi.fn(),
  listPayouts: vi.fn(),
  getPayout: vi.fn(),
  listParkedEvents: vi.fn(),
  getErpSyncStatus: vi.fn(),
}));
vi.mock('@/lib/api/accounting', () => accounting);

const STORE = '00000000-0000-4000-8000-000000000031';
const WAREHOUSE = '50000000-0000-4000-8000-000000000001';
const ENTITY = '00000000-0000-4000-8000-000000000011';

const CatalogPage = (await import('@/app/(store)/[storeId]/catalog/page')).default;
const CustomersPage = (await import('@/app/(store)/[storeId]/customers/page')).default;
const OrdersPage = (await import('@/app/(store)/[storeId]/orders/page')).default;
const CampaignsPage = (await import('@/app/(store)/[storeId]/marketing/campaigns/page')).default;
const FeedsPage = (await import('@/app/(store)/[storeId]/marketing/feeds/page')).default;
const InventoryPage = (await import('@/app/(store)/[storeId]/inventory/page')).default;
const PickListsPage = (await import('@/app/(store)/[storeId]/orders/pick-lists/page')).default;
const WarehousePage = (await import('@/app/(hq)/warehouse/page')).default;
const FinancePage = (await import('@/app/(hq)/finance/page')).default;
const { searchOrdersAction } = await import('@/app/actions/search-lists');
const { isValidFilter } = await import('@/lib/table/filter-rules');

type Search = Record<string, string | string[]>;
type StorePage = (props: {
  params: Promise<{ storeId: string }>;
  searchParams: Promise<Search>;
}) => Promise<ReactNode>;

const storePage = async (Page: unknown, search: Search) =>
  render(
    await (Page as StorePage)({
      params: Promise.resolve({ storeId: STORE }),
      searchParams: Promise.resolve(search),
    }),
  );
const hqPage = async (Page: unknown, search: Search) =>
  render(
    await (Page as (p: { searchParams: Promise<Search> }) => Promise<ReactNode>)({
      searchParams: Promise.resolve(search),
    }),
  );

/** What a page offers that acts on its list. */
function listControls() {
  return {
    export: screen.queryAllByRole('button', { name: /export/i }).length,
    search: screen.queryAllByRole('searchbox').length + screen.queryAllByRole('textbox').length,
    bulk: screen.queryAllByRole('checkbox').length,
    pageSize: screen.queryAllByRole('navigation', { name: /rows per page|page size/i }).length,
    pages: screen.queryAllByRole('navigation', { name: /^pages?$|pagination/i }).length,
  };
}

/** The refusal, naming `names`, with Clear filters as the only way on, and none of the list's controls. */
function onlyTheRefusal(names: string) {
  const heading = screen.getByRole('heading', { name: "These filters can't be used" });
  expect(heading).toBeInTheDocument();
  expect(screen.getByText(new RegExp(`the ${names} filters? can't be used`))).toBeInTheDocument();
  expect(screen.getByRole('link', { name: 'Clear filters' })).toBeInTheDocument();
  expect(listControls()).toEqual({ export: 0, search: 0, bulk: 0, pageSize: 0, pages: 0 });
}

beforeEach(() => {
  vi.clearAllMocks();
  for (const fn of [...Object.values(api), ...Object.values(marketing)])
    fn.mockResolvedValue(EMPTY);
  api.getStore.mockResolvedValue({ ok: true, status: 200, data: { default_locale: 'en-GB' } });
  api.listWarehouses.mockResolvedValue({
    ok: true,
    status: 200,
    data: { page: 1, limit: 100, total: 1, items: [{ id: WAREHOUSE, code: 'w1', name: 'Main' }] },
  });
  accounting.listLegalEntityBooks.mockResolvedValue({
    ok: true,
    status: 200,
    data: {
      items: [
        {
          legal_entity_id: ENTITY,
          code: 'le-a',
          name: 'Brand A B.V.',
          reporting_currency: 'EUR',
          currencies: ['EUR'],
          entries: 1,
          unposted_entries: 0,
          first_entry_date: '2026-10-01',
          last_entry_date: '2026-10-28',
          odoo_company_id: 1,
        },
      ],
    },
  });
  accounting.listJournalLines.mockResolvedValue({
    ok: true,
    status: 200,
    data: { items: [], page: 1, limit: 50, total: 0 },
  });
  accounting.listPayouts.mockResolvedValue({
    ok: true,
    status: 200,
    data: { items: [], page: 1, limit: 50, total: 0 },
  });
});

describe('a refused list page offers Clear filters and nothing that acts on the list', () => {
  it.each([
    ['catalog', CatalogPage, { status: 'deleted' }, 'status', api.listProducts],
    ['customers', CustomersPage, { group_id: 'vip' }, 'group id', api.listCustomers],
    ['orders', OrdersPage, { status: 'shipped' }, 'status', api.listOrders],
    ['campaigns', CampaignsPage, { type: 'billboard' }, 'type', marketing.listCampaigns],
    ['feeds', FeedsPage, { channel: 'myspace' }, 'channel', marketing.listFeeds],
    ['inventory', InventoryPage, { warehouse_id: 'main' }, 'warehouse id', api.listInventoryLevels],
    [
      'inventory',
      InventoryPage,
      { below_available: 'few' },
      'below available',
      api.listInventoryLevels,
    ],
    ['pick lists', PickListsPage, { status: 'shipped' }, 'status', api.listPickLists],
    ['pick lists', PickListsPage, { warehouse_id: 'main' }, 'warehouse id', api.listPickLists],
  ] as const)('%s with %j', async (_name, Page, search, names, list) => {
    await storePage(Page, search);
    expect(list).not.toHaveBeenCalled();
    onlyTheRefusal(names);
  });

  it('the same pages with good filters do show their controls (the test can see them)', async () => {
    await storePage(OrdersPage, { status: 'confirmed' });
    expect(api.listOrders).toHaveBeenCalled();
    expect(listControls().export).toBeGreaterThan(0);
  });

  it('the warehouse: no page size and no export while a store filter is refused', async () => {
    await hqPage(WarehousePage, { store_id: 'nope' });
    expect(api.listStockItems).not.toHaveBeenCalled();
    expect(screen.queryAllByRole('button', { name: /export/i })).toHaveLength(0);
    expect(screen.queryByRole('navigation', { name: 'Rows per page' })).toBeNull();
    expect(screen.getByText(/the store id filter can't be used/)).toBeInTheDocument();
  });

  it('the warehouse with a good filter keeps both', async () => {
    await hqPage(WarehousePage, { sku: 'TEE' });
    expect(api.listStockItems).toHaveBeenCalled();
    expect(screen.getByRole('navigation', { name: 'Rows per page' })).toBeInTheDocument();
    expect(screen.getAllByRole('button', { name: /export/i }).length).toBeGreaterThan(0);
  });
});

describe('a filter given twice is named, never dropped and never narrowed to one', () => {
  it.each([
    ['catalog', CatalogPage, { status: ['draft', 'published'] }, 'status', api.listProducts],
    ['customers', CustomersPage, { group_id: [STORE, STORE] }, 'group id', api.listCustomers],
    ['orders', OrdersPage, { status: ['confirmed', 'cancelled'] }, 'status', api.listOrders],
    ['campaigns', CampaignsPage, { type: ['email', 'sms'] }, 'type', marketing.listCampaigns],
    ['feeds', FeedsPage, { status: ['active', 'paused'] }, 'status', marketing.listFeeds],
    ['inventory', InventoryPage, { sku: ['A', 'B'] }, 'sku', api.listInventoryLevels],
    ['pick lists', PickListsPage, { status: ['pending', 'packed'] }, 'status', api.listPickLists],
  ] as const)('%s with %j', async (_name, Page, search, names, list) => {
    await storePage(Page, search as unknown as Search);
    expect(list).not.toHaveBeenCalled();
    onlyTheRefusal(names);
  });

  it('the warehouse names a repeated store filter instead of reading every store', async () => {
    await hqPage(WarehousePage, { store_id: [STORE, STORE] });
    expect(api.listStockItems).not.toHaveBeenCalled();
    expect(screen.getByText(/the store id filter can't be used/)).toBeInTheDocument();
  });

  it('the POST search names a list value and a non-string value', async () => {
    const twice = await searchOrdersAction(STORE, 'jane', {
      filters: { status: ['confirmed', 'cancelled'] },
    } as never);
    const number = await searchOrdersAction(STORE, 'jane', {
      filters: { customer_id: 7 },
    } as never);
    expect(api.listOrders).not.toHaveBeenCalled();
    expect(twice).toMatchObject({ status: 'error', formError: expect.stringContaining('status') });
    expect(number).toMatchObject({
      status: 'error',
      formError: expect.stringContaining('customer id'),
    });
  });
});

describe('HQ Finance: a bad or repeated filter is named and nothing is read', () => {
  it.each([
    [{ tab: 'journal', journal: 'petty-cash' }, 'journal'],
    [{ tab: 'journal', from: '2026-02-30' }, 'from'],
    [{ tab: 'journal', journal: ['sales', 'tax'] }, 'journal'],
    [{ tab: 'payouts', status: 'lost' }, 'status'],
    [{ tab: 'payouts', provider: ['stripe', 'adyen'] }, 'provider'],
  ] as const)('%j', async (search, names) => {
    await hqPage(FinancePage, { entity: ENTITY, ...search } as unknown as Search);
    expect(accounting.listJournalLines).not.toHaveBeenCalled();
    expect(accounting.listPayouts).not.toHaveBeenCalled();
    onlyTheRefusal(names);
  });

  it('good filters still read', async () => {
    await hqPage(FinancePage, { entity: ENTITY, tab: 'journal', journal: 'sales' });
    expect(accounting.listJournalLines).toHaveBeenCalled();
    expect(screen.queryByRole('heading', { name: "These filters can't be used" })).toBeNull();
  });
});

describe('dates are calendar days', () => {
  it.each([
    ['date-time', '2026-02-30T10:00:00Z', false],
    ['date-time', '2028-02-29T10:00:00Z', true],
    ['date-time', '2026-13-01T10:00:00Z', false],
    ['date', '2026-02-30', false],
    ['date', '2026-02-28', true],
    ['date', '2026-2-28', false],
    ['integer', '12', true],
    ['integer', '1.5', false],
    ['integer', '-3', true],
  ] as const)('%s %s → %s', (kind, value, valid) => {
    expect(isValidFilter({ kind } as never, value)).toBe(valid);
  });

  it('within the refusal, Clear filters goes back to the bare list', async () => {
    await storePage(OrdersPage, { placed_from: '2026-02-30T00:00:00Z' });
    expect(api.listOrders).not.toHaveBeenCalled();
    expect(screen.getByRole('link', { name: 'Clear filters' })).toHaveAttribute('href', '?');
  });
});
