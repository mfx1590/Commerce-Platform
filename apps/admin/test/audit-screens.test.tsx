/**
 * The history screens (#870 wave 1 item 3): what `loadActivity` asks the API for, and what the
 * panels render.
 *
 * Beyond "it renders": a refused `listUsers` leaves the history standing with the actor unnamed
 * (actor names need `owner` on `organization:hq`, which a store admin does not have), a calendar
 * day becomes the whole day in the API call, and the CSV link carries the filters on screen.
 */
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { principals, type PrincipalKey } from './fixtures/principals';

vi.mock('server-only', () => ({}));
const nav = vi.hoisted(() => ({ replace: vi.fn(), search: 'tz=UTC' }));
const router = vi.hoisted(() => ({
  push: vi.fn(),
  refresh: vi.fn(),
  back: vi.fn(),
  replace: nav.replace,
}));
vi.mock('next/navigation', () => ({
  useRouter: () => router,
  usePathname: () => '/audit',
  useSearchParams: () => new URLSearchParams(nav.search),
}));
vi.mock('@/components/shell/section-guard', () => ({
  HqSectionGuard: ({ children }: { children: ReactNode }) => children ?? 'refused',
  StoreSectionGuard: ({ children }: { children: ReactNode }) => children,
}));

const SERVICE = '00000000-0000-4000-8000-0000000000ff';
vi.mock('@/lib/roles', () => ({ isServiceAccount: (id: string) => id === SERVICE }));

const api = vi.hoisted(() => ({
  listAuditLog: vi.fn(),
  listUsers: vi.fn(),
  listStores: vi.fn(),
}));
vi.mock('@/lib/api/admin', () => api);
// An owner: `loadActivity` looks staff names up only for one (#964; the non-owner case is in
// test/activity-staff-lookup.test.tsx).
const principalOf = vi.hoisted(() => ({ current: 'owner', failure: null as number | null }));
vi.mock('@/lib/principal', () => ({
  loadPrincipal: async () =>
    principalOf.failure !== null
      ? { ok: false, status: principalOf.failure, error: { code: 'x', message: 'x' } }
      : {
          ok: true,
          status: 200,
          data: principals[principalOf.current as PrincipalKey],
        },
}));

const { ActivityPanel, OrderActivityPanel, loadActivity, loadOrderPaymentActivity, activityPage } =
  await (async () => {
    const panel = await import('@/components/audit/activity-panel');
    const order = await import('@/components/audit/order-activity-panel');
    const load = await import('@/lib/audit/load');
    return { ...panel, ...order, ...load };
  })();
const AuditPage = (await import('@/app/(hq)/audit/page')).default;
const { ExportButton } = await import('@/app/(hq)/audit/export-button');
const { ZoneField } = await import('@/app/(hq)/audit/zone-field');

const STORE = '00000000-0000-4000-8000-000000000031';
const PRODUCT = '30000000-0000-4000-8000-000000000201';
const ADA = '00000000-0000-4000-8000-000000000044';

const ok = <T,>(data: T) => ({ ok: true as const, status: 200, data });
const fail = (status: number) => ({
  ok: false as const,
  status,
  error: { code: 'forbidden', message: 'Forbidden' },
});

const user = (id: string, name: string) => ({
  id,
  email: `${name.toLowerCase().replace(' ', '.')}@example.test`,
  display_name: name,
  status: 'active' as const,
  last_login_at: null,
});

const auditEntry = (over: Record<string, unknown> = {}) => ({
  id: '90000000-0000-4000-8000-000000000001',
  store_id: STORE,
  actor_id: ADA,
  actor_type: 'staff',
  action: 'product.update',
  entity_type: 'product',
  entity_id: PRODUCT,
  before: { title: 'Classic T' },
  after: { title: 'Classic Tee' },
  request_id: 'req_abc',
  created_at: '2026-11-13T12:00:00.000Z',
  ...over,
});

const pageOf = <T,>(items: T[], total = items.length) => ok({ page: 1, limit: 20, total, items });

beforeEach(() => {
  vi.clearAllMocks();
  principalOf.current = 'owner';
  principalOf.failure = null;
  nav.search = 'tz=UTC';
  api.listStores.mockResolvedValue(pageOf([{ id: STORE, name: 'Brand A', code: 'brand-a' }]));
  api.listUsers.mockResolvedValue(pageOf([user(ADA, 'Ada Lovelace'), user(SERVICE, 'CI bot')]));
});

describe('loadActivity asks for this entity only', () => {
  it('sends the store, the entity and the page, and nothing else', async () => {
    api.listAuditLog.mockResolvedValue(pageOf([auditEntry()]));
    const activity = await loadActivity({
      storeId: STORE,
      entityType: 'product',
      entityId: PRODUCT,
      page: 2,
    });

    expect(api.listAuditLog).toHaveBeenCalledWith({
      store_id: STORE,
      entity_type: 'product',
      entity_id: PRODUCT,
      page: 2,
      limit: 20,
    });
    expect(activity.rows[0]?.actor).toEqual({ name: 'Ada Lovelace', kind: 'staff' });
  });

  it('a refused listUsers leaves the history standing, with the actor unnamed', async () => {
    // `listUsers` is `owner on organization:hq`; a store admin reading a product is refused there.
    api.listUsers.mockResolvedValue(fail(403));
    api.listAuditLog.mockResolvedValue(pageOf([auditEntry()]));

    const activity = await loadActivity({
      storeId: STORE,
      entityType: 'product',
      entityId: PRODUCT,
    });

    expect(activity.error).toBeUndefined();
    expect(activity.rows[0]?.actor).toEqual({
      name: 'Unknown staff (00000000)',
      kind: 'unknown',
    });
  });

  it('a refused audit read becomes an error the panel can show, not an empty list', async () => {
    api.listAuditLog.mockResolvedValue(fail(403));
    const activity = await loadActivity({
      storeId: STORE,
      entityType: 'product',
      entityId: PRODUCT,
    });
    expect(activity.error?.status).toBe(403);
    expect(activity.rows).toEqual([]);
  });

  it('reads `?activity=` defensively', () => {
    expect(activityPage(undefined)).toBe(1);
    expect(activityPage('0')).toBe(1);
    expect(activityPage('abc')).toBe(1);
    expect(activityPage(['2'])).toBe(1);
    expect(activityPage('3')).toBe(3);
  });
});

describe('the entity Activity panel', () => {
  const activityOf = async (entry = auditEntry(), total?: number, page = 1) => {
    api.listAuditLog.mockResolvedValue(pageOf([entry], total));
    return loadActivity({ storeId: STORE, entityType: 'product', entityId: PRODUCT, page });
  };

  it('names the person, the change and the field', async () => {
    render(<ActivityPanel activity={await activityOf()} entityType="product" basePath="/base" />);
    const table = screen.getByRole('table', { name: /activity on this product/i });
    expect(within(table).getByText('Ada Lovelace')).toBeTruthy();
    expect(within(table).getByText('updated · title')).toBeTruthy();
    expect(within(table).getByText('Classic Tee')).toBeTruthy();
  });

  it('labels a service account, and withholds a value nobody reviewed', async () => {
    const activity = await activityOf(
      auditEntry({
        actor_id: SERVICE,
        before: { internal_note: 'old' },
        after: { internal_note: 'new' },
      }),
    );
    render(<ActivityPanel activity={activity} entityType="product" basePath="/base" />);

    expect(screen.getByText('service account')).toBeTruthy();
    expect(screen.getByText(/changed — value not shown/)).toBeTruthy();
    expect(screen.queryByText('new')).toBeNull();
  });

  it('says nothing has happened rather than showing an empty table', () => {
    render(
      <ActivityPanel
        activity={{ rows: [], total: 0, page: 1 }}
        entityType="promotion"
        basePath="/base"
      />,
    );
    expect(screen.getByText(/Nothing recorded for this promotion yet/)).toBeTruthy();
    // #896 review: it must not promise that EVERY change to the entity lands here.
    expect(screen.queryByText(/every/i)).toBeNull();
    expect(screen.queryByRole('table')).toBeNull();
  });

  it('shows the refusal rather than an empty, reassuring panel', () => {
    render(
      <ActivityPanel
        activity={{
          rows: [],
          total: 0,
          page: 1,
          error: { status: 403, error: { code: 'forbidden', message: 'Forbidden' } },
        }}
        entityType="product"
        basePath="/base"
      />,
    );
    expect(screen.getByText(/Admin API returned 403/)).toBeTruthy();
  });

  it('offers the older page only when there is one', async () => {
    render(
      <ActivityPanel
        activity={await activityOf(auditEntry(), 45, 2)}
        entityType="product"
        basePath="/base"
      />,
    );
    expect(screen.getByRole('link', { name: /Older/ }).getAttribute('href')).toBe(
      '/base?activity=3',
    );
    expect(screen.getByRole('link', { name: /Newer/ }).getAttribute('href')).toBe(
      '/base?activity=1',
    );
  });
});

describe("the order's payment activity", () => {
  it('reads the payments, because an order has no audit rows of its own', async () => {
    api.listAuditLog.mockResolvedValue(
      pageOf([
        auditEntry({
          entity_type: 'payment',
          entity_id: 'p1',
          action: 'payment.capture',
          before: { status: 'authorized' },
          after: { status: 'captured' },
        }),
      ]),
    );

    const activity = await loadOrderPaymentActivity(STORE, ['p1']);
    render(<OrderActivityPanel activity={activity} hasPayments />);

    expect(api.listAuditLog).toHaveBeenCalledWith({
      store_id: STORE,
      entity_type: 'payment',
      entity_id: 'p1',
      limit: 20,
    });
    const table = screen.getByRole('table', { name: /payment activity on this order/i });
    // `payments/capture.ts` writes "ids and amounts only", so the transition itself is shown.
    expect(within(table).getByText('captured · status')).toBeTruthy();
    expect(within(table).getByText('captured')).toBeTruthy();
  });

  it('merges the payments of one order newest-first', async () => {
    api.listAuditLog
      .mockResolvedValueOnce(
        pageOf([auditEntry({ id: 'older', created_at: '2026-11-01T00:00:00.000Z' })]),
      )
      .mockResolvedValueOnce(
        pageOf([auditEntry({ id: 'newer', created_at: '2026-11-12T00:00:00.000Z' })]),
      );
    const activity = await loadOrderPaymentActivity(STORE, ['p1', 'p2']);
    expect(activity.rows.map((row) => row.id)).toEqual(['newer', 'older']);
  });

  it('an order with no payment says so instead of calling the API at all', async () => {
    const activity = await loadOrderPaymentActivity(STORE, []);
    render(<OrderActivityPanel activity={activity} hasPayments={false} />);
    expect(api.listAuditLog).not.toHaveBeenCalled();
    expect(screen.getByText(/No payment on this order yet/)).toBeTruthy();
  });
});

describe("the order's own Activity (#921)", () => {
  it('asks for the order, not its payments, and reads a cancellation without its reason', async () => {
    api.listAuditLog.mockResolvedValue(
      pageOf([
        auditEntry({
          entity_type: 'order',
          entity_id: 'o1',
          action: 'order.cancel',
          before: { status: 'confirmed' },
          after: {
            status: 'cancelled',
            reason: 'customer Jane Doe changed her mind',
            refund_ids: ['r1'],
            changed_fields: ['status'],
          },
        }),
      ]),
    );

    const activity = await loadActivity({ storeId: STORE, entityType: 'order', entityId: 'o1' });
    render(<ActivityPanel activity={activity} entityType="order" basePath="/base" />);

    expect(api.listAuditLog).toHaveBeenCalledWith({
      store_id: STORE,
      entity_type: 'order',
      entity_id: 'o1',
      page: 1,
      limit: 20,
    });
    const table = screen.getByRole('table', { name: /activity on this order/i });
    expect(within(table).getByText('cancelled · reason, refund_ids, status')).toBeTruthy();
    expect(within(table).getByText('1 refund')).toBeTruthy();
    // The reason is named so the reader knows one exists, and not shown.
    expect(within(table).getByText('reason')).toBeTruthy();
    expect(screen.queryByText(/Jane Doe/)).toBeNull();
  });

  it('shows a shipment as lines and units, with no invented previous value', async () => {
    api.listAuditLog.mockResolvedValue(
      pageOf([
        auditEntry({
          entity_type: 'order',
          entity_id: 'o1',
          action: 'order.ship',
          before: {},
          after: { lines: [{ line_item_id: 'l1', quantity: 2 }] },
        }),
      ]),
    );
    const activity = await loadActivity({ storeId: STORE, entityType: 'order', entityId: 'o1' });
    render(<ActivityPanel activity={activity} entityType="order" basePath="/base" />);

    expect(screen.getByText('shipped · lines')).toBeTruthy();
    expect(screen.getByText('1 line, 2 units')).toBeTruthy();
    // `before: {}` records nothing about the lines, so the row must not read "none → 1 line".
    expect(screen.queryByText('none')).toBeNull();
  });
});

describe('HQ · Audit', () => {
  const searchParams = (params: Record<string, string> = {}) => Promise.resolve(params);

  it('asks for the whole of each calendar day the reader picked', async () => {
    api.listAuditLog.mockResolvedValue(pageOf([auditEntry()]));

    render(
      await AuditPage({
        searchParams: searchParams({
          from: '2026-11-01',
          to: '2026-11-13',
          entity_type: 'product',
        }),
      }),
    );

    expect(api.listAuditLog).toHaveBeenCalledWith({
      page: 1,
      limit: 50,
      sort: 'created_at',
      order: 'desc',
      entity_type: 'product',
      from: '2026-11-01T00:00:00.000Z',
      // The next day's first instant: the log keeps microseconds, and `…59.999` would lose the last ones.
      to: '2026-11-14T00:00:00.000Z',
    });
  });

  it('reads nothing when a filter cannot be used, and says which: leaving it out would show more', async () => {
    render(
      await AuditPage({ searchParams: searchParams({ store_id: 'x', entity_id: 'not-a-uuid' }) }),
    );
    expect(api.listAuditLog).not.toHaveBeenCalled();
    expect(screen.getByRole('alert').textContent).toContain('the store, entity id in the address');
    expect(screen.queryByRole('table')).toBeNull();
    expect(screen.queryByRole('button', { name: /Export/ })).toBeNull();
    expect(screen.getByRole('link', { name: 'Clear filters' })).toBeTruthy();
  });

  it('reads nothing when the action and the entity type exclude each other', async () => {
    render(
      await AuditPage({
        searchParams: searchParams({ action: 'order.ship', entity_type: 'product_media' }),
      }),
    );
    expect(api.listAuditLog).not.toHaveBeenCalled();
    expect(screen.getByRole('alert').textContent).toContain(
      'order.ship is recorded on order, not on product media',
    );
  });

  it.each([
    'finance',
    'operations',
    'analyst',
    'support',
    'storeAdmin',
    'storeStaff',
    'unassigned',
  ])('checks first: %s is refused and no Admin API call is made', async (key) => {
    principalOf.current = key;
    const { container } = render(
      await AuditPage({ searchParams: searchParams({ action: 'order.ship' }) }),
    );
    expect(container.textContent).toBe('refused');
    for (const call of Object.values(api)) expect(call).not.toHaveBeenCalled();
  });

  it.each([401, 503, 0])(
    'no session (401) or an unreadable principal (%i): refused, with no Admin API call',
    async (status) => {
      principalOf.failure = status;
      const { container } = render(await AuditPage({ searchParams: searchParams() }));
      expect(container.textContent).toBe('refused');
      for (const call of Object.values(api)) expect(call).not.toHaveBeenCalled();
    },
  );

  it('links each entry to its record and to every change of that record, keeping the zone', async () => {
    api.listAuditLog.mockResolvedValue(
      pageOf([
        auditEntry(),
        auditEntry({ id: 'b', entity_type: 'cart', action: 'fraud.block', before: null }),
      ]),
    );
    render(await AuditPage({ searchParams: searchParams({ tz: 'Asia/Tokyo', limit: '20' }) }));
    const open = screen.getByRole('link', { name: 'Open product 30000000' });
    expect(open.getAttribute('href')).toBe(`/${STORE}/catalog/${PRODUCT}`);
    expect(open.getAttribute('title')).toBe(PRODUCT);
    expect(
      screen.getByRole('link', { name: 'All changes to product 30000000' }).getAttribute('href'),
    ).toBe(`/audit?entity_type=product&entity_id=${PRODUCT}&limit=20&tz=Asia%2FTokyo`);
    // A cart has no page: its id is there, the link is not.
    expect(screen.queryByRole('link', { name: /Open cart/ })).toBeNull();
    expect(screen.getByRole('link', { name: 'All changes to cart 30000000' })).toBeTruthy();
  });

  it('shows the time in the chosen zone, with the exact UTC instant beside it', async () => {
    api.listAuditLog.mockResolvedValue(
      pageOf([auditEntry({ created_at: '2026-11-13T16:30:05.123Z' })]),
    );
    render(await AuditPage({ searchParams: searchParams({ tz: 'Asia/Tokyo' }) }));
    expect(screen.getByRole('columnheader', { name: 'When (Asia/Tokyo)' })).toBeTruthy();
    const time = document.querySelector('time')!;
    expect(time.getAttribute('datetime')).toBe('2026-11-13T16:30:05.123Z');
    expect(time.textContent).toContain('2026-11-14 01:30:05 +09:00');
    expect(time.textContent).toContain('2026-11-13 16:30:05.123 UTC');
    expect(screen.getByText('From (day in Asia/Tokyo)')).toBeTruthy();
  });

  it('in UTC the time is to the millisecond, as the log has it', async () => {
    api.listAuditLog.mockResolvedValue(
      pageOf([auditEntry({ created_at: '2026-11-13T16:30:05.123Z' })]),
    );
    render(await AuditPage({ searchParams: searchParams({ tz: 'UTC' }) }));
    expect(document.querySelector('time')!.textContent).toBe('2026-11-13 16:30:05.123 UTC');
  });

  it('sends the page size, and keeps it in the paging links', async () => {
    api.listAuditLog.mockResolvedValue(pageOf([auditEntry()], 45));
    render(await AuditPage({ searchParams: searchParams({ limit: '20', page: '2' }) }));
    expect(api.listAuditLog).toHaveBeenCalledWith(expect.objectContaining({ limit: 20, page: 2 }));
    expect(screen.getByRole('link', { name: /Older/ }).getAttribute('href')).toBe(
      '/audit?page=3&limit=20',
    );
    expect(screen.getByRole('combobox', { name: 'Rows per page' })).toBeTruthy();
  });

  it('each control is named by its own label alone, never by its options (a screen reader reads the name)', async () => {
    api.listAuditLog.mockResolvedValue(pageOf([auditEntry()]));
    render(await AuditPage({ searchParams: searchParams({ tz: 'UTC' }) }));
    const form = screen.getByRole('form', { name: 'Audit filters' });
    const labels = [...form.querySelectorAll('label')];
    expect(labels.map((label) => label.textContent)).toEqual([
      'Store',
      'Entity type',
      'Entity id',
      'Actor',
      'From (day in UTC)',
      'To (day in UTC)',
      'Time zone',
      'Order',
      'Rows per page',
      'Action',
      'Actor kind',
    ]);
    for (const label of labels) {
      expect(label.control).not.toBeNull();
      expect(within(form).getByLabelText(label.textContent!)).toBe(label.control);
    }
  });

  it('names people past the first hundred', async () => {
    const people = Array.from({ length: 100 }, (_, index) =>
      user(`00000000-0000-4000-8000-1${String(index).padStart(11, '0')}`, `Person ${index}`),
    );
    api.listUsers.mockImplementation(async ({ page }: { page: number }) =>
      pageOf(page === 1 ? people : [user(ADA, 'Ada Lovelace')], 101),
    );
    api.listAuditLog.mockResolvedValue(pageOf([auditEntry()]));
    render(await AuditPage({ searchParams: searchParams() }));
    expect(within(screen.getByRole('table')).getByText('Ada Lovelace')).toBeTruthy();
  });

  it('a staff list that failed, or is longer than is read, is "Name not read": nobody is called unknown', async () => {
    api.listAuditLog.mockResolvedValue(pageOf([auditEntry({ actor_id: SERVICE })]));
    api.listUsers.mockResolvedValueOnce(fail(503));
    const { unmount } = render(await AuditPage({ searchParams: searchParams() }));
    expect(screen.getByText('Name not read (00000000)')).toBeTruthy();
    unmount();

    api.listUsers.mockImplementation(async ({ page }: { page: number }) =>
      pageOf(
        Array.from({ length: 100 }, (_, index) =>
          user(`00000000-0000-4000-8000-${page}${String(index).padStart(11, '0')}`, 'Somebody'),
        ),
        800,
      ),
    );
    render(await AuditPage({ searchParams: searchParams() }));
    expect(api.listUsers).toHaveBeenCalledTimes(1 + 5);
    expect(screen.getByText('Name not read (00000000)')).toBeTruthy();
  });

  describe('a search by action or actor kind', () => {
    const many = (total: number, action: (index: number) => string) =>
      api.listAuditLog.mockImplementation(
        async ({ page, limit }: { page: number; limit: number }) =>
          pageOf(
            Array.from(
              { length: Math.max(0, Math.min(limit, total - (page - 1) * limit)) },
              (_, i) => {
                const index = (page - 1) * limit + i;
                return auditEntry({
                  id: `e${index}`,
                  action: action(index),
                  created_at: new Date(Date.UTC(2026, 10, 13, 12) - index * 1000).toISOString(),
                });
              },
            ),
            total,
          ),
      );

    it('says up front that it searches the newest 1,000', async () => {
      api.listAuditLog.mockResolvedValue(pageOf([auditEntry()]));
      render(await AuditPage({ searchParams: searchParams() }));
      const group = screen.getByRole('group', {
        name: 'Searches the newest 1,000 matching entries',
      });
      expect(within(group).getByRole('combobox', { name: 'Action' })).toBeTruthy();
      expect(within(group).getByRole('combobox', { name: 'Actor kind' })).toBeTruthy();
    });

    it('finding nothing is said as "not among these", with where to continue', async () => {
      many(14310, () => 'product.update');
      render(
        await AuditPage({ searchParams: searchParams({ action: 'product.archive', tz: 'UTC' }) }),
      );
      const reach = screen.getByRole('status');
      expect(reach.textContent).toBe(
        'Looked at the newest 1,000 of 14,310, back to 2026-11-13 11:43:21. Continue from there',
      );
      expect(
        screen.getByText('None of them match. Older entries were not looked at.'),
      ).toBeTruthy();
      expect(screen.queryByText(/No changes match/)).toBeNull();
      expect(screen.getByRole('link', { name: 'Continue from there' }).getAttribute('href')).toBe(
        '/audit?action=product.archive&before=2026-11-13T11%3A43%3A21.001Z&tz=UTC',
      );
    });

    it('pages through what it found, oldest first when asked', async () => {
      many(130, (index) => (index % 2 === 0 ? 'product.archive' : 'product.update'));
      render(
        await AuditPage({
          searchParams: searchParams({
            action: 'product.archive',
            limit: '20',
            page: '4',
            order: 'asc',
          }),
        }),
      );
      expect(screen.getByRole('status').textContent).toBe(
        'Looked at all 130 entries that match the other filters.',
      );
      expect(screen.getByText('Changes · 61–65 of 65 found')).toBeTruthy();
      const times = [...document.querySelectorAll('time')].map((time) => time.dateTime);
      expect(times).toEqual([...times].sort());
      expect(times.at(-1)).toBe('2026-11-13T12:00:00.000Z');
    });

    it('a failed read is an error, not the part that was read', async () => {
      api.listAuditLog
        .mockResolvedValueOnce(
          pageOf(
            Array.from({ length: 100 }, (_, index) => auditEntry({ id: `e${index}` })),
            500,
          ),
        )
        .mockResolvedValue(fail(503));
      render(await AuditPage({ searchParams: searchParams({ actor_kind: 'staff' }) }));
      expect(screen.queryByRole('table')).toBeNull();
      expect(screen.getByText(/503/)).toBeTruthy();
    });
  });

  describe('the export button', () => {
    const answer = (status: number, body: string, headers: Record<string, string>) =>
      vi.stubGlobal(
        'fetch',
        vi.fn(async () => new Response(body, { status, headers })),
      );
    const saved: string[] = [];
    beforeEach(() => {
      saved.length = 0;
      URL.createObjectURL = vi.fn(() => 'blob:x');
      URL.revokeObjectURL = vi.fn();
      vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (
        this: HTMLAnchorElement,
      ) {
        saved.push(this.download);
      });
    });
    afterEach(() => {
      vi.unstubAllGlobals();
      vi.restoreAllMocks();
    });

    it('exports the whole filtered range: not the page, not where a search continued', async () => {
      answer(200, 'x', {
        'content-type': 'text/csv; charset=utf-8',
        'content-disposition': 'attachment; filename="audit-filtered-2026-11-13T12-00.csv"',
      });
      api.listAuditLog.mockResolvedValue(pageOf([auditEntry()]));
      render(
        await AuditPage({
          searchParams: searchParams({
            action: 'product.update',
            before: '2026-11-20T00:00:00.000Z',
            page: '1',
            tz: 'UTC',
          }),
        }),
      );
      fireEvent.click(screen.getByRole('button', { name: 'Export CSV' }));
      await waitFor(() => expect(saved).toEqual(['audit-filtered-2026-11-13T12-00.csv']));
      expect(fetch).toHaveBeenCalledWith('/audit/export?action=product.update&tz=UTC', {
        cache: 'no-store',
      });
    });

    it('a refusal is its sentence, and nothing is saved', async () => {
      answer(422, JSON.stringify({ code: 'x', message: 'These filters cover 14,310 entries.' }), {
        'content-type': 'application/json',
      });
      render(<ExportButton href="/audit/export?" />);
      fireEvent.click(screen.getByRole('button'));
      expect((await screen.findByRole('alert')).textContent).toBe(
        'These filters cover 14,310 entries.',
      );
      expect(saved).toEqual([]);
    });

    it('a sign-in page in place of the file is not saved as one', async () => {
      answer(200, '<html>sign in</html>', { 'content-type': 'text/html' });
      render(<ExportButton href="/audit/export?" />);
      fireEvent.click(screen.getByRole('button'));
      expect((await screen.findByRole('alert')).textContent).toContain('nothing was downloaded');
      expect(saved).toEqual([]);
    });
  });

  describe('the time zone field', () => {
    const local = Intl.DateTimeFormat().resolvedOptions().timeZone;

    it('puts the reader’s own zone in the address on a first visit, keeping the rest', () => {
      nav.search = 'entity_type=product';
      render(<ZoneField id="tz" zone={null} className="" />);
      expect(nav.replace).toHaveBeenCalledWith(
        `/audit?${new URLSearchParams({ entity_type: 'product', tz: local })}`,
        { scroll: false },
      );
    });

    it('leaves a zone that is there alone, also one the server refused, so it cannot loop', () => {
      for (const search of ['tz=UTC', 'tz=Mars%2FBase']) {
        nav.search = search;
        render(<ZoneField id="tz" zone={null} className="" />);
      }
      expect(nav.replace).not.toHaveBeenCalled();
    });
  });

  it('shows the store on each row and exports the same filters', async () => {
    api.listAuditLog.mockResolvedValue(pageOf([auditEntry()]));
    render(await AuditPage({ searchParams: searchParams({ entity_type: 'product' }) }));

    const table = screen.getByRole('table', { name: 'Audit entries' });
    expect(within(table).getByText('Brand A (brand-a)')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Export CSV' })).toBeTruthy();
    // What the file is, and what does not happen, said on the control.
    expect(document.body.textContent).toContain('This download is not itself recorded yet (#1003)');
    expect(screen.getByRole('link', { name: '#1003' }).getAttribute('href')).toMatch(
      /\/issues\/1003$/,
    );
  });

  it('forwards the API refusal instead of rendering an empty, reassuring table', async () => {
    api.listAuditLog.mockResolvedValue(fail(403));
    render(await AuditPage({ searchParams: searchParams() }));
    expect(screen.queryByRole('table', { name: 'Audit entries' })).toBeNull();
    expect(screen.getByText(/Admin API returned 403/)).toBeTruthy();
  });
});
