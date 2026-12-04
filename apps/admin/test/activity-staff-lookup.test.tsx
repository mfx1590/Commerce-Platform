/**
 * #964: the Activity panel's staff-name lookup (`listUsers`, owner on organization:hq) is made ONLY for an
 * owner, decided from the principal on the server. A store admin, store staff or support reader gets
 * "Staff (<short id>)" with no request the API would refuse. Counted on all four pages that mount the
 * panel: product, order, customer, promotion.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { order } from './fixtures/orders';
import { SEED, type PrincipalKey } from './fixtures/principals';

vi.mock('server-only', () => ({}));
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn(), back: vi.fn() }),
  usePathname: () => '/x',
  notFound: vi.fn(),
  redirect: vi.fn(),
}));

const principalOf = vi.hoisted(() => ({ current: 'owner' as string }));
vi.mock('@/lib/principal', () => ({
  loadPrincipal: async () => ({
    ok: true,
    status: 200,
    data: (await import('./fixtures/principals')).principals[principalOf.current as PrincipalKey],
  }),
}));

const STORE = SEED.stores.brandA;
const ACTOR = '00000000-0000-4000-8000-0000000000ab';
const ok = <T,>(data: T) => ({ ok: true as const, status: 200, data });
const notFound = { ok: false as const, status: 404, error: { code: 'not_found', message: 'nope' } };

/** Named calls the test sets; any other wrapper the pages call answers 404, which they all handle. */
const named = vi.hoisted(() => ({
  listUsers: vi.fn(),
  listAuditLog: vi.fn(),
  getOrder: vi.fn(),
  getStore: vi.fn(),
}));
vi.mock('@/lib/api/admin', () => {
  const fallback = vi.fn(async () => notFound);
  // Only API-wrapper names answer: never `then` (it would make the module a thenable, and `await
  // import()` would wait on it forever), nor symbols or vitest's own probes.
  const wrapper = (key: string | symbol): key is string =>
    typeof key === 'string' && /^(get|list|create|update|delete|search|query)[A-Z]/.test(key);
  return new Proxy(named, {
    get: (target, key) =>
      key in target ? target[key as keyof typeof target] : wrapper(key) ? fallback : undefined,
    has: (target, key) => key in target || wrapper(key),
  });
});

const pages = {
  product: (await import('@/app/(store)/[storeId]/catalog/[productId]/page')).default,
  order: (await import('@/app/(store)/[storeId]/orders/[orderId]/page')).default,
  customer: (await import('@/app/(store)/[storeId]/customers/[customerId]/page')).default,
  promotion: (await import('@/app/(store)/[storeId]/promotions/[promotionId]/page')).default,
};
const ID = '30000000-0000-4000-8000-000000000201';
const params = {
  product: { storeId: STORE, productId: ID },
  order: { storeId: STORE, orderId: order().id },
  customer: { storeId: STORE, customerId: ID },
  promotion: { storeId: STORE, promotionId: ID },
};
const render = (key: keyof typeof pages) =>
  (pages[key] as (props: unknown) => Promise<unknown>)({
    params: Promise.resolve(params[key]),
    searchParams: Promise.resolve({}),
  });

const entry = {
  id: '70000000-0000-4000-8000-000000000001',
  created_at: '2026-11-20T10:00:00Z',
  store_id: STORE,
  actor_type: 'staff',
  actor_id: ACTOR,
  action: 'update',
  entity_type: 'product',
  entity_id: ID,
  summary: 'updated',
  changed_fields: ['title'],
  before: null,
  after: null,
  request_id: null,
};

beforeEach(() => {
  for (const fn of Object.values(named)) fn.mockReset();
  named.listUsers.mockResolvedValue(ok({ page: 1, limit: 100, total: 0, items: [] }));
  named.listAuditLog.mockResolvedValue(ok({ page: 1, limit: 20, total: 1, items: [entry] }));
  // The order page reads the order and the store before its activity; the others read it in parallel.
  named.getOrder.mockResolvedValue(ok(order()));
  named.getStore.mockResolvedValue(
    ok({
      id: STORE,
      name: 'Brand A',
      code: 'brand-a',
      default_locale: 'en-GB',
      default_currency: 'EUR',
    }),
  );
});

describe.each(['product', 'customer', 'promotion'] as const)('the %s page', (key) => {
  it('an owner: one staff lookup, for the Activity panel', async () => {
    principalOf.current = 'owner';
    await render(key);
    expect(named.listAuditLog).toHaveBeenCalled();
    expect(named.listUsers).toHaveBeenCalledTimes(1);
  });

  it.each<PrincipalKey>(['storeAdmin', 'storeStaff', 'support'])(
    '%s: no staff lookup at all (the API would refuse it)',
    async (who) => {
      principalOf.current = who;
      await render(key);
      expect(named.listAuditLog).toHaveBeenCalled();
      expect(named.listUsers).not.toHaveBeenCalled();
    },
  );
});

describe('the order page (its own history and its payments)', () => {
  it('an owner: one staff lookup per history panel (order, payments)', async () => {
    principalOf.current = 'owner';
    await render('order');
    expect(named.listAuditLog).toHaveBeenCalled();
    expect(named.listUsers).toHaveBeenCalledTimes(order().payments.length > 0 ? 2 : 1);
  });

  it.each<PrincipalKey>(['storeAdmin', 'storeStaff', 'support'])(
    '%s: no staff lookup at all',
    async (who) => {
      principalOf.current = who;
      await render('order');
      expect(named.listAuditLog).toHaveBeenCalled();
      expect(named.listUsers).not.toHaveBeenCalled();
    },
  );
});

describe('what a non-owner reads instead', () => {
  it('"Staff (<short id>)", never "Unknown staff", which would claim a lookup that never ran', async () => {
    principalOf.current = 'storeAdmin';
    const { loadActivity } = await import('@/lib/audit/load');
    const activity = await loadActivity({ storeId: STORE, entityType: 'product', entityId: ID });
    expect(activity.rows[0]?.actor).toEqual({
      name: `Staff (${ACTOR.slice(0, 8)})`,
      kind: 'unknown',
    });
    expect(named.listUsers).not.toHaveBeenCalled();
  });

  it('an owner whose lookup does not name the actor still reads "Unknown staff"', async () => {
    principalOf.current = 'owner';
    const { loadActivity } = await import('@/lib/audit/load');
    const activity = await loadActivity({ storeId: STORE, entityType: 'product', entityId: ID });
    expect(activity.rows[0]?.actor.name).toBe(`Unknown staff (${ACTOR.slice(0, 8)})`);
  });
});
