/**
 * Sort and filter checks on every path into a list (#870 item 2): the page, the POST search, bulk "all matching"
 * and the CSV export. A sort the operation doesn't take falls back to the default. A filter value that breaks its
 * contract type is named and NOTHING is read, on each path separately: dropping it would widen the result, and a
 * bulk action or a file would then act on rows the person never chose.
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
  archiveProduct: vi.fn(),
  cancelOrder: vi.fn(),
  getOrder: vi.fn(),
  updateCustomer: vi.fn(),
  getCustomer: vi.fn(),
}));
vi.mock('@/lib/api/admin', () => api);
const marketing = vi.hoisted(() => ({ listCampaigns: vi.fn(), listFeeds: vi.fn() }));
vi.mock('@/app/(store)/[storeId]/marketing/_api', () => marketing);

const STORE = '00000000-0000-4000-8000-000000000031';
const GROUP = '40000000-0000-4000-8000-000000000001';

const CatalogPage = (await import('@/app/(store)/[storeId]/catalog/page')).default;
const CustomersPage = (await import('@/app/(store)/[storeId]/customers/page')).default;
const OrdersPage = (await import('@/app/(store)/[storeId]/orders/page')).default;
const CampaignsPage = (await import('@/app/(store)/[storeId]/marketing/campaigns/page')).default;
const FeedsPage = (await import('@/app/(store)/[storeId]/marketing/feeds/page')).default;
const { searchCustomersAction, searchOrdersAction } = await import('@/app/actions/search-lists');
const { bulkArchiveProductsAction } = await import('@/app/actions/bulk-catalog');
const { bulkCancelOrdersAction } = await import('@/app/actions/bulk-orders');
const { bulkAssignCustomerGroupAction } = await import('@/app/actions/bulk-customers');
const { exportOrdersCsvAction, exportProductsCsvAction } =
  await import('@/app/actions/export-lists');
const { checkFilters, isValidFilter } = await import('@/lib/table/filter-rules');
const { parseTableQuery } = await import('@/lib/table/query-state');

beforeEach(() => {
  vi.clearAllMocks();
  for (const fn of [...Object.values(api), ...Object.values(marketing)])
    fn.mockResolvedValue(EMPTY);
  api.getStore.mockResolvedValue({ ok: true, status: 200, data: { default_locale: 'en-GB' } });
});

const page = async (Page: typeof CatalogPage, search: Record<string, string>) =>
  render(
    await Page({
      params: Promise.resolve({ storeId: STORE }),
      searchParams: Promise.resolve(search),
    }),
  );
const refusedOnScreen = (names: string) => {
  expect(screen.getByRole('heading', { name: "These filters can't be used" })).toBeInTheDocument();
  expect(screen.getByText(new RegExp(`the ${names} filters? can't be used`))).toBeInTheDocument();
  expect(screen.getByRole('link', { name: 'Clear filters' })).toBeInTheDocument();
};
const all = (filters: Record<string, string>) => ({
  mode: 'all-matching' as const,
  excluded: [],
  total: 3,
  filters,
});
const request = (filters: Record<string, string>, sort: string | null = null) => ({
  page: 1,
  limit: 20,
  sort,
  order: 'desc' as const,
  filters,
});

describe('the rules', () => {
  it.each([
    ['uuid', GROUP, true],
    ['uuid', 'not-a-uuid', false],
    ['uuid', `${GROUP}x`, false],
    ['date-time', '2026-11-01T00:00:00.000Z', true],
    ['date-time', '2026-11-01T00:00:00+09:00', true],
    ['date-time', '2026-11-01', false],
    ['date-time', '2026-13-45T00:00:00Z', false],
    ['boolean', 'true', true],
    ['boolean', 'yes', false],
  ] as const)('%s: %s → %s', (kind, value, ok) => {
    expect(isValidFilter({ kind } as never, value)).toBe(ok);
  });

  it('an enum takes its values only, and text takes anything short enough', () => {
    expect(isValidFilter({ kind: 'enum', values: ['a'] }, 'a')).toBe(true);
    expect(isValidFilter({ kind: 'enum', values: ['a'] }, 'A')).toBe(false);
    expect(isValidFilter({ kind: 'text' }, 'any thing')).toBe(true);
    expect(isValidFilter({ kind: 'text' }, 'x'.repeat(201))).toBe(false);
  });

  it('only the list’s own keys are looked at; an empty value is no filter; prototype names are no rule', () => {
    expect(
      checkFilters(
        { status: '', category_id: 'x', other: 'y', __proto__: 'z', toString: 'w' },
        { status: { kind: 'text' }, category_id: { kind: 'uuid' } },
      ),
    ).toEqual({ filters: {}, invalid: ['category_id'] });
  });

  it('a sort the operation does not take falls back to the default, silently', () => {
    const query = parseTableQuery(
      new URLSearchParams('sort=evil&order=asc'),
      [],
      { sort: 'created_at', order: 'desc' },
      ['created_at', 'name'],
      {},
    );
    expect(query).toMatchObject({ sort: 'created_at', order: 'asc', invalidFilters: [] });
  });
});

describe('the page reads nothing and names the filter', () => {
  it.each([
    ['catalog', CatalogPage, { status: 'deleted' }, 'status', api.listProducts],
    ['catalog', CatalogPage, { category_id: 'kitchen' }, 'category id', api.listProducts],
    ['customers', CustomersPage, { group_id: 'vip' }, 'group id', api.listCustomers],
    ['orders', OrdersPage, { status: 'shipped' }, 'status', api.listOrders],
    ['orders', OrdersPage, { customer_id: 'jane@example.test' }, 'customer id', api.listOrders],
    ['orders', OrdersPage, { placed_from: '2026-11-01' }, 'placed from', api.listOrders],
    ['campaigns', CampaignsPage, { type: 'billboard' }, 'type', marketing.listCampaigns],
    ['feeds', FeedsPage, { channel: 'myspace' }, 'channel', marketing.listFeeds],
  ] as const)('%s with %j', async (_name, Page, search, names, list) => {
    await page(Page as typeof CatalogPage, search);
    expect(list).not.toHaveBeenCalled();
    refusedOnScreen(names);
  });

  it('two bad filters are both named', async () => {
    await page(OrdersPage, { status: 'shipped', placed_to: 'tomorrow' });
    refusedOnScreen('status, placed to');
  });

  it('good filters, and a bad sort, still read: the sort falls back to the default', async () => {
    await page(OrdersPage, {
      status: 'confirmed',
      customer_id: GROUP,
      placed_from: '2026-11-01T00:00:00.000Z',
      sort: 'evil',
    });
    expect(api.listOrders).toHaveBeenCalledWith(
      STORE,
      expect.objectContaining({ status: 'confirmed', customer_id: GROUP, sort: 'placed_at' }),
    );
  });
});

describe('the POST search refuses the same filters, and sorts only by what the operation takes', () => {
  it('orders', async () => {
    const result = await searchOrdersAction(STORE, 'jane', request({ status: 'shipped' }));
    expect(result).toMatchObject({ status: 'error', formError: expect.stringContaining('status') });
    expect(api.listOrders).not.toHaveBeenCalled();
  });

  it('customers', async () => {
    const result = await searchCustomersAction(STORE, 'jane', request({ group_id: 'vip' }));
    expect(result).toMatchObject({
      status: 'error',
      formError: expect.stringContaining('group id'),
    });
    expect(api.listCustomers).not.toHaveBeenCalled();
  });

  it('a sort from the request body that the operation does not take falls back', async () => {
    await searchOrdersAction(STORE, 'jane', request({}, 'evil'));
    expect(api.listOrders).toHaveBeenCalledWith(
      STORE,
      expect.objectContaining({ sort: 'placed_at' }),
    );
    await searchCustomersAction(STORE, 'jane', request({}, 'evil'));
    expect(api.listCustomers).toHaveBeenCalledWith(
      STORE,
      expect.objectContaining({ sort: 'created_at' }),
    );
  });
});

describe('bulk "all matching" refuses the same filters before any read', () => {
  it('archive products', async () => {
    const result = await bulkArchiveProductsAction(STORE, all({ category_id: 'kitchen' }));
    expect(result).toMatchObject({
      status: 'error',
      formError: expect.stringContaining('category id'),
    });
    expect(api.listProducts).not.toHaveBeenCalled();
    expect(api.archiveProduct).not.toHaveBeenCalled();
  });

  it('cancel orders', async () => {
    const result = await bulkCancelOrdersAction(
      STORE,
      all({ placed_from: 'yesterday' }),
      'duplicate',
    );
    expect(result).toMatchObject({
      status: 'error',
      formError: expect.stringContaining('placed from'),
    });
    expect(api.listOrders).not.toHaveBeenCalled();
    expect(api.cancelOrder).not.toHaveBeenCalled();
  });

  it('assign a customer group', async () => {
    api.listCustomerGroups.mockResolvedValue({
      ok: true,
      status: 200,
      data: { page: 1, limit: 20, total: 1, items: [{ id: GROUP, name: 'Wholesale' }] },
    });
    const result = await bulkAssignCustomerGroupAction(STORE, GROUP, all({ group_id: 'vip' }));
    expect(result).toMatchObject({
      status: 'error',
      formError: expect.stringContaining('group id'),
    });
    expect(api.listCustomers).not.toHaveBeenCalled();
    expect(api.updateCustomer).not.toHaveBeenCalled();
  });

  it('ticked rows carry no filters, and are not refused for them', async () => {
    api.getOrder.mockResolvedValue({
      ok: false,
      status: 404,
      error: { code: 'x', message: 'gone' },
    });
    const result = await bulkCancelOrdersAction(
      STORE,
      { mode: 'rows', ids: ['50000000-0000-4000-8000-000000000001'] },
      'duplicate',
    );
    expect(result.status).toBe('success');
  });
});

describe('the CSV export refuses the same filters before any read', () => {
  it('products', async () => {
    const result = await exportProductsCsvAction(
      STORE,
      { status: 'deleted' },
      { sort: null, order: 'desc' },
    );
    expect(result).toMatchObject({ status: 'error', formError: expect.stringContaining('status') });
    expect(api.listProducts).not.toHaveBeenCalled();
  });

  it('orders', async () => {
    const result = await exportOrdersCsvAction(
      STORE,
      { customer_id: 'jane' },
      { sort: null, order: 'desc' },
    );
    expect(result).toMatchObject({
      status: 'error',
      formError: expect.stringContaining('customer id'),
    });
    expect(api.listOrders).not.toHaveBeenCalled();
  });
});
