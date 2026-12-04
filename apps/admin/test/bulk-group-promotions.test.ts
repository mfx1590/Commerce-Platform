/**
 * Bulk customer-group assignment and bulk promotion enable / disable (#870 wave 1 item 2).
 *
 * Both run through `runStoreBulkAction`, so what is tested here is what each action decides for
 * itself: the relation it is gated at, what it reads before it writes, which rows it refuses to
 * write at all, and the words a reader gets back per row.
 *
 * The one that matters most: **group assignment is `store_admin` in the admin although
 * `updateCustomer` is `support` in the contract** (the manager's decision, 12-04 — a customer group
 * selects price lists and promotions, so moving up to 500 customers is a pricing decision). That is
 * a deliberate admin-side rule, so it is pinned here as stricter-never-looser rather than against
 * the yaml, which would fail.
 */
import type { ActionResult } from '@/lib/forms/action-result';
import type { BulkReport } from '@/lib/table/bulk';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { SEED, type PrincipalKey } from './fixtures/principals';

vi.mock('server-only', () => ({}));
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }));

const principalOf = vi.hoisted(() => ({ current: 'storeAdmin' as string }));
vi.mock('@/lib/principal', () => ({
  loadPrincipal: async () => ({
    ok: true,
    status: 200,
    data: (await import('./fixtures/principals')).principals[principalOf.current as PrincipalKey],
  }),
}));

const api = vi.hoisted(() => ({
  listCustomerGroups: vi.fn(),
  listCustomers: vi.fn(),
  getCustomer: vi.fn(),
  updateCustomer: vi.fn(),
  listPromotions: vi.fn(),
  getPromotion: vi.fn(),
  updatePromotion: vi.fn(),
}));
vi.mock('@/lib/api/admin', () => api);

const { bulkAssignCustomerGroupAction } = await import('@/app/actions/bulk-customers');
const { bulkSetPromotionStatusAction } = await import('@/app/actions/bulk-promotions');
const { windowNote } = await import('@/lib/promotions/window');
const { ADMIN_BULK_PERMISSIONS, BULK_RULE_BASIS } = await import('@/lib/table/bulk-permissions');
const { expandStoreRelations } = await import('@/lib/nav/relations');

const STORE = SEED.stores.brandA;
const GROUP = '40000000-0000-4000-8000-000000000001';
const OTHER_GROUP = '40000000-0000-4000-8000-000000000002';
/** A real uuid that is not one of this store's groups. */
const STRANGER_GROUP = '40000000-0000-4000-8000-0000000000ff';
const id = (n: number) => `20000000-0000-4000-8000-${String(n).padStart(12, '0')}`;

const ok = <T>(data: T, status = 200) => ({ ok: true as const, status, data });

/**
 * The report of a successful action.
 *
 * `if (result.status === 'success') { … }` silently passes when the action FAILED, so the
 * assertions inside never run and the test is green for the wrong reason (#999 review). This
 * narrows and throws instead.
 */
function reportOf(result: ActionResult<BulkReport>): BulkReport {
  expect(result.status).toBe('success');
  if (result.status !== 'success') throw new Error('the action did not succeed');
  return result.data;
}
const fail = (status: number, message: string, code = 'conflict') => ({
  ok: false as const,
  status,
  error: { code, message },
});

const customer = (n: number, over: Record<string, unknown> = {}) => ({
  id: id(n),
  email: `person${n}@example.test`,
  first_name: 'Jane',
  last_name: `Number ${n}`,
  phone: null,
  customer_group_id: null,
  status: 'registered',
  consent: {},
  created_at: '2026-01-01T00:00:00Z',
  ...over,
});

const promotion = (n: number, over: Record<string, unknown> = {}) => ({
  id: id(n),
  code: `SAVE${n}`,
  name: `Promotion ${n}`,
  type: 'percentage',
  value: 1000,
  status: 'draft',
  starts_at: null,
  ends_at: null,
  ...over,
});

const listOf =
  <T>(items: readonly T[]) =>
  (_store: string, query: { page: number; limit: number }) => {
    const start = (query.page - 1) * query.limit;
    return Promise.resolve(
      ok({
        page: query.page,
        limit: query.limit,
        total: items.length,
        items: items.slice(start, start + query.limit),
      }),
    );
  };

beforeEach(() => {
  vi.clearAllMocks();
  principalOf.current = 'storeAdmin';
  api.listCustomers.mockImplementation(listOf([customer(1), customer(2)]));
  api.getCustomer.mockImplementation((_s: string, customerId: string) =>
    Promise.resolve(ok(customer(Number(customerId.slice(-3))))),
  );
  api.updateCustomer.mockImplementation((_s: string, customerId: string, patch: unknown) =>
    Promise.resolve(ok({ ...customer(Number(customerId.slice(-3))), ...(patch as object) })),
  );
  api.listCustomerGroups.mockResolvedValue(
    ok({
      items: [
        { id: GROUP, code: 'wholesale', name: 'Wholesale' },
        { id: OTHER_GROUP, code: 'vip', name: 'VIP' },
      ],
    }),
  );
  api.listPromotions.mockImplementation(listOf([promotion(1), promotion(2)]));
  api.getPromotion.mockImplementation((_s: string, promotionId: string) =>
    Promise.resolve(ok(promotion(Number(promotionId.slice(-3))))),
  );
  api.updatePromotion.mockImplementation((_s: string, promotionId: string, patch: unknown) =>
    Promise.resolve(ok({ ...promotion(Number(promotionId.slice(-3))), ...(patch as object) })),
  );
});

describe('the bulk rules are the admin’s own, and stricter than the operations they call', () => {
  const spec = readFileSync(
    resolve(process.cwd(), '../../packages/contracts/openapi/admin-api.yaml'),
    'utf8',
  ).replace(/\r\n/g, '\n');

  it('names, for every bulk rule, the operation it stands in front of', () => {
    expect(Object.keys(BULK_RULE_BASIS).sort()).toEqual(Object.keys(ADMIN_BULK_PERMISSIONS).sort());
  });

  it('is deliberately NOT an operation id — the yaml pin must not be loosened to fit it', () => {
    for (const key of Object.keys(ADMIN_BULK_PERMISSIONS)) {
      expect(spec, key).not.toContain(`operationId: ${key}\n`);
    }
  });

  it('is at least as strict as the x-permission of the operation it calls', () => {
    for (const [key, rule] of Object.entries(ADMIN_BULK_PERMISSIONS)) {
      const basis = BULK_RULE_BASIS[key as keyof typeof BULK_RULE_BASIS];
      const at = spec.indexOf(`operationId: ${basis.operation}\n`);
      expect(at, basis.operation).toBeGreaterThan(-1);
      const permission = /x-permission: \{ relation: (\w+), object: '([^']+)' \}/.exec(
        spec.slice(at, at + 2000),
      );
      const needed = permission?.[1] ?? '';
      // Whoever passes the admin's bulk gate also passes the API's own gate, so the screen never
      // offers something the server would refuse. The reverse — looser than the contract — would
      // be a promise the admin cannot keep.
      expect([...expandStoreRelations([rule.relation])], `${key} must imply ${needed}`).toContain(
        needed,
      );
      expect(basis.why.length, `${key} needs a reason`).toBeGreaterThan(40);
    }
  });

  it('gates group assignment above the contract, which is the whole point', () => {
    expect(ADMIN_BULK_PERMISSIONS.bulkAssignCustomerGroup.relation).toBe('store_admin');
    expect(spec).toContain('operationId: updateCustomer\n');
    // If the contract itself ever becomes store_admin, this rule stops being stricter and the
    // comment in bulk-permissions.ts needs rewriting — so it is asserted, not assumed.
    const at = spec.indexOf('operationId: updateCustomer\n');
    expect(spec.slice(at, at + 400)).toContain('relation: support');
  });
});

describe('bulk customer-group assignment', () => {
  it('refuses support before any read — stricter than updateCustomer on purpose', async () => {
    principalOf.current = 'support';
    const result = await bulkAssignCustomerGroupAction(STORE, GROUP, {
      mode: 'rows',
      ids: [id(1)],
    });
    expect(result.status).toBe('error');
    expect(api.listCustomers).not.toHaveBeenCalled();
    expect(api.getCustomer).not.toHaveBeenCalled();
    expect(api.updateCustomer).not.toHaveBeenCalled();
  });

  it('refuses a group id that is not a uuid, before anything is read', async () => {
    const result = await bulkAssignCustomerGroupAction(STORE, 'vip', {
      mode: 'rows',
      ids: [id(1)],
    });
    expect(result.status).toBe('error');
    expect(api.updateCustomer).not.toHaveBeenCalled();
  });

  it('ticked ids: reads each customer, then writes only the group', async () => {
    const result = await bulkAssignCustomerGroupAction(STORE, GROUP, {
      mode: 'rows',
      ids: [id(1), id(2)],
    });
    expect(result.status).toBe('success');
    expect(api.getCustomer).toHaveBeenCalledTimes(2);
    expect(api.updateCustomer).toHaveBeenCalledWith(STORE, id(1), { customer_group_id: GROUP });
    {
      const report = reportOf(result);
      expect(report.counts.done).toBe(2);
      expect(report.results.every((row) => row.message === 'Assigned to Wholesale.')).toBe(true);
    }
  });

  it('a customer already in that group is skipped, not written again', async () => {
    api.getCustomer.mockResolvedValue(ok(customer(1, { customer_group_id: GROUP })));
    const result = await bulkAssignCustomerGroupAction(STORE, GROUP, {
      mode: 'rows',
      ids: [id(1)],
    });
    expect(result.status).toBe('success');
    {
      const report = reportOf(result);
      expect(report.counts.skipped).toBe(1);
      expect(report.results[0]?.message).toBe('Already in Wholesale.');
    }
    // A no-op write would still be an audit row saying somebody changed this customer.
    expect(api.updateCustomer).not.toHaveBeenCalled();
  });

  it('null means remove, and "already in no group" is still a skip', async () => {
    api.getCustomer
      .mockResolvedValueOnce(ok(customer(1, { customer_group_id: OTHER_GROUP })))
      .mockResolvedValueOnce(ok(customer(2, { customer_group_id: null })));
    const result = await bulkAssignCustomerGroupAction(STORE, null, {
      mode: 'rows',
      ids: [id(1), id(2)],
    });
    expect(api.updateCustomer).toHaveBeenCalledTimes(1);
    expect(api.updateCustomer).toHaveBeenCalledWith(STORE, id(1), { customer_group_id: null });
    {
      const report = reportOf(result);
      expect(report.results.map((row) => row.message).sort()).toEqual([
        'Already in no group.',
        'Removed from its group.',
      ]);
    }
  });

  it('an erased customer is skipped from the LIST row, without reading the record', async () => {
    // `Customer.status` carries `erased`, so nothing has to open a record to find out — which
    // matters when the record is a person who asked to be forgotten.
    api.listCustomers.mockImplementation(listOf([customer(1, { status: 'erased' }), customer(2)]));
    const result = await bulkAssignCustomerGroupAction(STORE, GROUP, {
      mode: 'all-matching',
      excluded: [],
      total: 2,
      filters: {},
    });
    expect(api.getCustomer).not.toHaveBeenCalled();
    expect(api.updateCustomer).toHaveBeenCalledTimes(1);
    expect(api.updateCustomer).toHaveBeenCalledWith(STORE, id(2), { customer_group_id: GROUP });
    const erased = reportOf(result).results.find((row) => row.id === id(1));
    expect(erased?.outcome).toBe('skipped');
    expect(erased?.message).toBe('Erased — it has no group.');
  });

  it('a group that is not this store’s is refused before a single row is touched', async () => {
    // Up to 500 refused calls to the core otherwise, one per row, for one wrong id (#999 review).
    const result = await bulkAssignCustomerGroupAction(STORE, STRANGER_GROUP, {
      mode: 'rows',
      ids: [id(1), id(2)],
    });
    expect(result.status).toBe('error');
    if (result.status === 'error')
      expect(result.formError).toMatch(/does not belong to this store/);
    expect(api.getCustomer).not.toHaveBeenCalled();
    expect(api.updateCustomer).not.toHaveBeenCalled();
  });

  it('names the group in the report, from the one read it already did', async () => {
    const result = await bulkAssignCustomerGroupAction(STORE, GROUP, {
      mode: 'rows',
      ids: [id(1)],
    });
    expect(reportOf(result).results[0]?.message).toBe('Assigned to Wholesale.');
    // One read for the whole action, not one per row.
    expect(api.listCustomerGroups).toHaveBeenCalledTimes(1);
  });

  it('refuses when the groups cannot be read at all, rather than guessing', async () => {
    api.listCustomerGroups.mockResolvedValue(fail(503, 'upstream unavailable', 'unavailable'));
    const result = await bulkAssignCustomerGroupAction(STORE, GROUP, {
      mode: 'rows',
      ids: [id(1)],
    });
    expect(result.status).toBe('error');
    expect(api.updateCustomer).not.toHaveBeenCalled();
  });

  it('a TICKED erased customer is skipped too, and nothing is written', async () => {
    // The all-matching path reads `status` from the list row; this one reads the record (there is
    // no row), and the skip has to happen on both (#999 review).
    api.getCustomer.mockResolvedValue(ok(customer(1, { status: 'erased' })));
    const result = await bulkAssignCustomerGroupAction(STORE, GROUP, {
      mode: 'rows',
      ids: [id(1)],
    });
    const report = reportOf(result);
    expect(report.results[0]?.outcome).toBe('skipped');
    expect(report.results[0]?.message).toBe('Erased — it has no group.');
    expect(api.updateCustomer).not.toHaveBeenCalled();
  });

  it('all matching: the group before comes from the list row, with no second read', async () => {
    api.listCustomers.mockImplementation(
      listOf([customer(1, { customer_group_id: GROUP }), customer(2)]),
    );
    await bulkAssignCustomerGroupAction(STORE, GROUP, {
      mode: 'all-matching',
      excluded: [],
      total: 2,
      filters: {},
    });
    expect(api.getCustomer).not.toHaveBeenCalled();
    expect(api.updateCustomer).toHaveBeenCalledTimes(1);
  });

  it('all matching: the list moved since the count → refused, nothing written', async () => {
    const result = await bulkAssignCustomerGroupAction(STORE, GROUP, {
      mode: 'all-matching',
      excluded: [],
      total: 99,
      filters: {},
    });
    expect(result.status).toBe('error');
    expect(api.updateCustomer).not.toHaveBeenCalled();
  });

  it('a 5xx is reported unknown and never retried', async () => {
    api.updateCustomer.mockResolvedValue(fail(503, 'upstream unavailable', 'unavailable'));
    const result = await bulkAssignCustomerGroupAction(STORE, GROUP, {
      mode: 'rows',
      ids: [id(1)],
    });
    expect(api.updateCustomer).toHaveBeenCalledTimes(1);
    {
      const report = reportOf(result);
      expect(report.counts.unknown).toBe(1);
    }
  });

  it('a 409 is skipped in the API’s own words', async () => {
    api.updateCustomer.mockResolvedValue(fail(409, 'the customer is disabled'));
    const result = await bulkAssignCustomerGroupAction(STORE, GROUP, {
      mode: 'rows',
      ids: [id(1)],
    });
    {
      const report = reportOf(result);
      expect(report.results[0]?.outcome).toBe('skipped');
      expect(report.results[0]?.message).toContain('the customer is disabled');
    }
  });
});

describe('bulk promotion enable / disable', () => {
  it('refuses store_staff: updatePromotion is store_admin', async () => {
    principalOf.current = 'storeStaff';
    const result = await bulkSetPromotionStatusAction(STORE, 'active', {
      mode: 'rows',
      ids: [id(1)],
    });
    expect(result.status).toBe('error');
    expect(api.updatePromotion).not.toHaveBeenCalled();
  });

  it('refuses a status that is not one of the two it sets', async () => {
    const result = await bulkSetPromotionStatusAction(STORE, 'draft' as never, {
      mode: 'rows',
      ids: [id(1)],
    });
    expect(result.status).toBe('error');
    expect(api.updatePromotion).not.toHaveBeenCalled();
  });

  it('a draft becoming active says so, rather than only "Enabled."', async () => {
    const result = await bulkSetPromotionStatusAction(STORE, 'active', {
      mode: 'rows',
      ids: [id(1)],
    });
    expect(api.updatePromotion).toHaveBeenCalledWith(STORE, id(1), { status: 'active' });
    {
      const report = reportOf(result);
      expect(report.results[0]?.message).toBe('Draft → active.');
    }
  });

  it('an already-active promotion whose window has passed says so too', async () => {
    // "Already active." on its own reads like "nothing to see here", and the promotion is as inert
    // as one this run just enabled (#999 review).
    api.getPromotion.mockResolvedValue(
      ok(promotion(1, { status: 'active', ends_at: '2026-01-31T00:00:00Z' })),
    );
    const result = await bulkSetPromotionStatusAction(STORE, 'active', {
      mode: 'rows',
      ids: [id(1)],
    });
    expect(reportOf(result).results[0]?.message).toMatch(/Already active\. It ended on 2026-01-31/);
  });

  it('names a promotion without a code by its name alone, not "(null)"', async () => {
    api.getPromotion.mockResolvedValue(ok(promotion(1, { code: null })));
    const result = await bulkSetPromotionStatusAction(STORE, 'active', {
      mode: 'rows',
      ids: [id(1)],
    });
    expect(reportOf(result).results[0]?.label).toBe('Promotion 1');
  });

  it('a promotion already in that status is skipped', async () => {
    api.getPromotion.mockResolvedValue(ok(promotion(1, { status: 'active' })));
    const result = await bulkSetPromotionStatusAction(STORE, 'active', {
      mode: 'rows',
      ids: [id(1)],
    });
    expect(api.updatePromotion).not.toHaveBeenCalled();
    {
      const report = reportOf(result);
      expect(report.results[0]?.message).toBe('Already active.');
    }
  });

  it('says when an enabled promotion discounts nothing because its window has passed', async () => {
    api.updatePromotion.mockResolvedValue(
      ok(promotion(1, { status: 'active', ends_at: '2026-01-31T00:00:00Z' })),
    );
    const result = await bulkSetPromotionStatusAction(STORE, 'active', {
      mode: 'rows',
      ids: [id(1)],
    });
    {
      const report = reportOf(result);
      expect(report.results[0]?.message).toMatch(/ended on 2026-01-31 \(UTC\)/);
    }
  });

  it('says when an enabled promotion has not started yet', () => {
    const future = new Date(Date.now() + 7 * 24 * 3600 * 1000).toISOString();
    expect(windowNote({ starts_at: future, ends_at: null })).toMatch(/starts on/);
    expect(windowNote({ starts_at: null, ends_at: null })).toBe('');
  });

  it('disables, and reports a core refusal in the API’s words', async () => {
    api.getPromotion.mockResolvedValue(ok(promotion(1, { status: 'active' })));
    api.updatePromotion.mockResolvedValue(fail(409, 'the promotion is referenced by a campaign'));
    const result = await bulkSetPromotionStatusAction(STORE, 'disabled', {
      mode: 'rows',
      ids: [id(1)],
    });
    expect(api.updatePromotion).toHaveBeenCalledWith(STORE, id(1), { status: 'disabled' });
    {
      const report = reportOf(result);
      expect(report.results[0]?.message).toContain('referenced by a campaign');
    }
  });

  it('all matching: the status before comes from the list row, no second read', async () => {
    api.listPromotions.mockImplementation(
      listOf([promotion(1, { status: 'active' }), promotion(2)]),
    );
    await bulkSetPromotionStatusAction(STORE, 'active', {
      mode: 'all-matching',
      excluded: [],
      total: 2,
      filters: {},
    });
    expect(api.getPromotion).not.toHaveBeenCalled();
    expect(api.updatePromotion).toHaveBeenCalledTimes(1);
    expect(api.updatePromotion).toHaveBeenCalledWith(STORE, id(2), { status: 'active' });
  });
});
