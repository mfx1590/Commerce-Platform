/**
 * The audit CSV route's own gate (#896 Fable review).
 *
 * A route handler is not a screen. The section guard that hides `/audit` from a non-owner does
 * nothing for a URL typed into the address bar, and `listAuditLog` is only `viewer` on a store —
 * so before this gate existed, a store-scoped staff user could have downloaded their stores' whole
 * audit log as a file. These tests are the thing that keeps the handler and the page agreeing, and
 * they assert the Admin API is **not reached** when the caller is refused.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { principals, SEED, type PrincipalKey } from './fixtures/principals';

vi.mock('server-only', () => ({}));
vi.mock('@/lib/roles', () => ({ isServiceAccount: () => false }));

const principalOf = vi.hoisted(() => ({
  current: 'owner' as string,
  failure: null as { status: number } | null,
}));
vi.mock('@/lib/principal', () => ({
  loadPrincipal: async () =>
    principalOf.failure !== null
      ? {
          ok: false as const,
          status: principalOf.failure.status,
          error: { code: 'unauthorized', message: 'No session' },
        }
      : {
          ok: true as const,
          status: 200,
          data: principals[principalOf.current as PrincipalKey],
        },
}));

const api = vi.hoisted(() => ({
  listAuditLog: vi.fn(),
  listUsers: vi.fn(),
  listStores: vi.fn(),
}));
vi.mock('@/lib/api/admin', () => api);

const { GET } = await import('@/app/(hq)/audit/export/route');

const ok = <T>(data: T) => ({ ok: true as const, status: 200, data });
const page = <T>(items: T[]) => ok({ page: 1, limit: 50, total: items.length, items });

const entry = {
  id: '90000000-0000-4000-8000-000000000001',
  store_id: SEED.stores.brandA,
  actor_id: SEED.users.storeAdmin,
  actor_type: 'staff',
  action: 'product.update',
  entity_type: 'product',
  entity_id: '30000000-0000-4000-8000-000000000201',
  before: { title: 'Classic T' },
  after: { title: 'Classic Tee' },
  request_id: 'req_abc',
  created_at: '2026-11-13T12:00:00.000Z',
};

const get = (search = '', headers: Record<string, string> = { 'sec-fetch-site': 'same-origin' }) =>
  GET(new Request(`http://admin.test/audit/export${search}`, { headers }));
const noApiCall = () => {
  for (const call of Object.values(api)) expect(call).not.toHaveBeenCalled();
};

beforeEach(() => {
  vi.clearAllMocks();
  principalOf.current = 'owner';
  principalOf.failure = null;
  api.listAuditLog.mockResolvedValue(page([entry]));
  api.listStores.mockResolvedValue(
    page([{ id: SEED.stores.brandA, name: 'Brand A', code: 'brand-a' }]),
  );
  api.listUsers.mockResolvedValue(page([]));
});

describe('the gate', () => {
  // The rule itself is in test/same-origin.test.ts; `http://localhost:3000` is the app's default origin.
  it.each([
    [{ 'sec-fetch-site': 'cross-site' }, 403],
    [{ 'sec-fetch-site': 'same-site' }, 403],
    [{ 'sec-fetch-site': 'none' }, 200],
    [{ 'sec-fetch-site': 'same-origin' }, 200],
    [{}, 403],
    [{ referer: 'http://evil.test/' }, 403],
    [{ referer: 'http://localhost:3000/audit' }, 200],
  ])('started with %j → %i, for the owner', async (headers, status) => {
    const response = await get('', headers as Record<string, string>);
    expect(response.status).toBe(status);
    if (status === 403) noApiCall();
  });

  it('refuses another site before it asks who is there', async () => {
    principalOf.failure = { status: 401 };
    expect((await get('', { 'sec-fetch-site': 'cross-site' })).status).toBe(403);
  });

  it('401 without a session, and the Admin API is never called', async () => {
    principalOf.failure = { status: 401 };
    const response = await get();
    expect(response.status).toBe(401);
    noApiCall();
  });

  it('forwards a failed /admin/me rather than deciding for itself (503 stays 503)', async () => {
    // A fail-closed OpenFGA answers 503. Treating that as "no relation" would be a 403 the owner
    // cannot act on; treating it as fine would be worse.
    principalOf.failure = { status: 503 };
    const response = await get();
    expect(response.status).toBe(503);
    noApiCall();
  });

  it('403 for a store-scoped user, who is exactly who the API alone would have served', async () => {
    principalOf.current = 'storeAdmin';
    const response = await get();
    expect(response.status).toBe(403);
    const body = (await response.json()) as { code: string; details?: { relation?: string } };
    expect(body.code).toBe('forbidden');
    expect(body.details?.relation).toBe('owner');
    noApiCall();
  });

  it.each(['finance', 'operations', 'analyst', 'support', 'storeStaff', 'unassigned'] as const)(
    '403 for %s',
    async (key) => {
      principalOf.current = key;
      expect((await get()).status).toBe(403);
      noApiCall();
    },
  );
});

describe('past the gate', () => {
  it('an owner gets a CSV attachment', async () => {
    const response = await get();
    expect(response.status).toBe(200);
    expect(response.headers.get('content-type')).toBe('text/csv; charset=utf-8');
    expect(response.headers.get('content-disposition')).toMatch(
      /^attachment; filename="audit-all-\d{4}-\d\d-\d\dT\d\d-\d\d\.csv"$/,
    );
    expect(response.headers.get('cache-control')).toContain('no-store');
    expect(response.headers.get('x-content-type-options')).toBe('nosniff');

    const bytes = new Uint8Array(await response.arrayBuffer());
    expect([...bytes.slice(0, 3)]).toEqual([0xef, 0xbb, 0xbf]);
    const csv = new TextDecoder().decode(bytes);
    expect(csv.split('\r\n')[0]).toBe(
      'time_utc,time_local,time_zone,store,store_id,actor,actor_kind,actor_id,action,entity_type,entity_id,field,before,after,value_state,request_id,entry_id',
    );
    expect(csv).toContain(',title,Classic T,Classic Tee,shown,req_abc,');
    expect(csv).toContain('Brand A (brand-a)');
  });

  it('names the file after the filters and sends the filters on', async () => {
    const response = await get('?entity_type=product&from=2026-11-01');
    expect(response.headers.get('content-disposition')).toMatch(/audit-filtered-\d/);
    expect(api.listAuditLog).toHaveBeenCalledWith(
      expect.objectContaining({
        entity_type: 'product',
        from: '2026-11-01T00:00:00.000Z',
      }),
    );
  });

  it('applies the two filters the API does not have', async () => {
    api.listAuditLog.mockResolvedValue(
      page([entry, { ...entry, id: 'other', action: 'product.create', request_id: 'req_other' }]),
    );
    const csv = await (await get('?action=product.create')).text();
    expect(csv).toContain('req_other');
    expect(csv).not.toContain('req_abc');
    expect(await (await get('?actor_kind=system')).text()).not.toContain('req_');
  });

  it('over the cap: 422 with a sentence, and no file', async () => {
    api.listAuditLog.mockResolvedValue(ok({ page: 1, limit: 100, total: 14310, items: [entry] }));
    const response = await get();
    expect(response.status).toBe(422);
    expect(response.headers.get('content-disposition')).toBeNull();
    expect(((await response.json()) as { message: string }).message).toContain('14,310');
  });

  it.each(['?entity_id=x', '?tz=Mars/Base', '?action=x', '?action=order.ship&entity_type=product'])(
    'exports nothing for %s: without the filter the file would hold more than was asked for',
    async (search) => {
      const response = await get(search);
      expect(response.status).toBe(400);
      noApiCall();
    },
  );

  it("forwards the API's refusal with its status, not an empty file", async () => {
    api.listAuditLog.mockResolvedValue({
      ok: false as const,
      status: 403,
      error: { code: 'forbidden', message: 'Forbidden' },
    });
    const response = await get();
    expect(response.status).toBe(403);
    expect(response.headers.get('content-type')).toBe('application/json; charset=utf-8');
  });

  it('an unreachable API is a 502, not a 0', async () => {
    api.listAuditLog.mockResolvedValue({
      ok: false as const,
      status: 0,
      error: { code: 'unavailable', message: 'no answer' },
    });
    expect((await get()).status).toBe(502);
  });
});
