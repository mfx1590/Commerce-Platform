/**
 * The stock-item CSV export's own gate (#870 item 2, the HQ sibling of #896's finding).
 *
 * A server action is a public POST endpoint: the section guard that hides `/warehouse` from a store
 * admin does nothing for a crafted POST, and `listStockItems` is an organization read. So the
 * action asks the **warehouse HQ section** before it reads anything, and these tests assert the
 * Admin API is not reached when the caller is refused — the zero-call rule.
 *
 * The other half is the shape of the file: only the list's own three filters are sent back, so a
 * crafted request cannot widen the export beyond what the page could show.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { principals, SEED, type PrincipalKey } from './fixtures/principals';

vi.mock('server-only', () => ({}));

const principalOf = vi.hoisted(() => ({
  current: 'operations' as string,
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
      : { ok: true as const, status: 200, data: principals[principalOf.current as PrincipalKey] },
}));

const api = vi.hoisted(() => ({ listStockItems: vi.fn() }));
vi.mock('@/lib/api/admin', () => api);

const { exportStockItemsCsvAction } = await import('@/app/actions/export-warehouse');

const item = (sku: string, id: string) => ({
  id,
  sku,
  name: `Item ${sku}`,
  barcode: null,
  variants: [
    { variant_id: '70000000-0000-4000-8000-000000000001', sku, store_id: SEED.stores.brandA },
  ],
  levels: [
    { warehouse_id: '72000000-0000-4000-8000-000000000001', on_hand: 7, reserved: 2 },
    { warehouse_id: '72000000-0000-4000-8000-000000000002', on_hand: 3, reserved: 0 },
  ],
});

beforeEach(() => {
  vi.clearAllMocks();
  principalOf.current = 'operations';
  principalOf.failure = null;
  api.listStockItems.mockResolvedValue({
    ok: true,
    status: 200,
    data: {
      page: 1,
      limit: 100,
      total: 1,
      items: [item('TEE-M-RED', '71000000-0000-4000-8000-000000000001')],
    },
  });
});

describe('the stock-item CSV export', () => {
  it('exports the list, with the quantities summed across its warehouse rows', async () => {
    const result = await exportStockItemsCsvAction({ sku: 'TEE' });
    expect(result.status).toBe('success');
    if (result.status !== 'success') return;
    const lines = result.data.csv.trim().split(/\r?\n/);
    expect(lines[0]).toBe('id,sku,name,barcode,variants,warehouses,on_hand,reserved');
    // 7 + 3 on hand, 2 + 0 reserved, 1 variant, 2 warehouses — counts of things, never money.
    expect(lines[1]).toContain('TEE-M-RED');
    expect(lines[1]?.endsWith(',1,2,10,2')).toBe(true);
    expect(result.data.exported).toBe(1);
    expect(result.data.truncated).toBe(false);
  });

  it.each(['storeAdmin', 'storeStaff', 'finance'] as const)(
    'refuses %s and reads NOTHING',
    async (role) => {
      principalOf.current = role;
      const result = await exportStockItemsCsvAction({});
      expect(result.status).toBe('error');
      if (result.status === 'error') {
        expect(result.refusal?.status).toBe(403);
        expect(result.refusal?.error.message).toContain('on organization:hq');
      }
      expect(api.listStockItems).not.toHaveBeenCalled();
    },
  );

  it('refuses an ended session and reads nothing', async () => {
    principalOf.failure = { status: 401 };
    const result = await exportStockItemsCsvAction({});
    expect(result.status).toBe('error');
    expect(api.listStockItems).not.toHaveBeenCalled();
  });

  it('sends only the list’s own filters, whatever the request carries', async () => {
    await exportStockItemsCsvAction({
      sku: 'TEE',
      store_id: SEED.stores.brandA,
      shared: 'true',
      // Not the list's: a crafted request must not widen the export or reach for another store's rows.
      q: 'anything',
      store_ids: 'all',
      limit: '100000',
    } as Record<string, string>);
    expect(api.listStockItems).toHaveBeenCalledWith({
      sku: 'TEE',
      store_id: SEED.stores.brandA,
      shared: 'true',
      page: 1,
      limit: 100,
    });
  });

  it('a failed read is the failure, not an empty file', async () => {
    api.listStockItems.mockResolvedValue({
      ok: false,
      status: 503,
      error: { code: 'unavailable', message: 'upstream' },
    });
    const result = await exportStockItemsCsvAction({});
    expect(result.status).toBe('error');
    if (result.status === 'error') expect(result.refusal).toBeUndefined();
  });
});
