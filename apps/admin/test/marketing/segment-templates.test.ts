/**
 * #870 wave 1 item 6 (D3), HQ segment templates: owner on organization:hq, refused before any call;
 * the stale save, what a save leaves out, rules that would mean "every customer", a store-bound row
 * nobody may add, the duplicate name, and the typed name of a delete.
 */
/** @vitest-environment node */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { PrincipalKey } from '../fixtures/principals';

vi.mock('server-only', () => ({}));
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }));
const principalOf = vi.hoisted(() => ({ current: 'owner' as string | { status: number } }));
vi.mock('@/lib/principal', () => ({
  loadPrincipal: async () =>
    typeof principalOf.current === 'string'
      ? {
          ok: true,
          status: 200,
          data: (await import('../fixtures/principals')).principals[
            principalOf.current as PrincipalKey
          ],
        }
      : {
          ok: false,
          status: principalOf.current.status,
          error: { code: 'unauthorized', message: 'session ended' },
        },
}));
const api = vi.hoisted(() => ({
  createSegmentTemplate: vi.fn(),
  getSegmentTemplate: vi.fn(),
  updateSegmentTemplate: vi.fn(),
  deleteSegmentTemplate: vi.fn(),
}));
vi.mock('@/app/(hq)/marketing/_api', () => api);

const actions = await import('@/app/(hq)/marketing/_actions');

const ID = '82000000-0000-4000-8000-000000000001';
const RENDERED = '2026-12-01T10:00:00Z';
const EVERYONE = { v: 1 as const, all: [] };
const ORDERS = {
  v: 1 as const,
  all: [{ any: [{ field: 'orders_count' as const, op: 'gte' as const, value: 3 }] }],
};
const SPENT = { field: 'total_spent_minor' as const, op: 'gte' as const, value: 50000 };
const GROUP = {
  field: 'customer_group_ids' as const,
  op: 'in' as const,
  value: ['40000000-0000-4000-8000-000000000001'],
};
const STORED = { v: 1 as const, all: [{ any: [SPENT] }, { any: [GROUP] }, ...ORDERS.all] };
const ok = <T>(data: T, status = 200) => ({ ok: true as const, status, data });
const template = (over: Record<string, unknown> = {}) => ({
  id: ID,
  store_id: null,
  name: 'VIP',
  description: 'Spent a lot',
  rules: STORED,
  template_id: null,
  materialised_count: 0,
  last_materialised_at: null,
  created_at: '2026-11-01T00:00:00Z',
  updated_at: RENDERED,
  ...over,
});
const conflict = {
  ok: false as const,
  status: 409,
  error: { code: 'conflict', message: 'exists' },
};

beforeEach(() => {
  vi.resetAllMocks();
  principalOf.current = 'owner';
  api.getSegmentTemplate.mockResolvedValue(ok(template()));
  api.createSegmentTemplate.mockResolvedValue(ok(template(), 201));
  api.updateSegmentTemplate.mockResolvedValue(ok(template()));
  api.deleteSegmentTemplate.mockResolvedValue(ok(null, 204));
});

describe.each([
  ['create', () => actions.createSegmentTemplateAction({ name: 'VIP', rules: ORDERS })],
  ['update', () => actions.updateSegmentTemplateAction(ID, RENDERED, { name: 'VIP' })],
  ['delete', () => actions.deleteSegmentTemplateAction(ID, 'VIP')],
])('%s', (_, call) => {
  it.each(['analyst', 'finance', 'operations', 'support', 'storeAdmin'])(
    'refuses %s with a 403 on organization:hq before any call, the read-back included',
    async (who) => {
      principalOf.current = who;
      expect(await call()).toMatchObject({
        status: 'error',
        refusal: {
          status: 403,
          error: { details: { relation: 'owner', object: 'organization:hq' } },
        },
      });
      for (const fn of Object.values(api)) expect(fn).not.toHaveBeenCalled();
    },
  );

  it('refuses when the session ended', async () => {
    principalOf.current = { status: 401 };
    expect(await call()).toMatchObject({ refusal: { status: 401 } });
    for (const fn of Object.values(api)) expect(fn).not.toHaveBeenCalled();
  });

  it('lets the owner through', async () => {
    expect(await call()).toMatchObject({ status: 'success' });
  });
});

describe('create', () => {
  it('sends name, description and rules, and no template_id', async () => {
    await actions.createSegmentTemplateAction({ name: ' VIP ', rules: ORDERS });
    expect(api.createSegmentTemplate).toHaveBeenCalledWith({
      name: 'VIP',
      description: null,
      rules: ORDERS,
    });
  });

  it.each([
    ['no body', null],
    ['absent rules', { name: 'VIP' }],
    ['null rules', { name: 'VIP', rules: null }],
    ['{} rules', { name: 'VIP', rules: {} }],
    ['an empty name', { name: ' ', rules: ORDERS }],
    ['a "Total spent" row', { name: 'VIP', rules: { v: 1, all: [{ any: [SPENT] }] } }],
    ['a "Customer group" row', { name: 'VIP', rules: { v: 1, all: [{ any: [GROUP] }] } }],
  ])('refuses %s', async (_, body) => {
    expect(await actions.createSegmentTemplateAction(body as never)).toMatchObject({
      status: 'error',
    });
    expect(api.createSegmentTemplate).not.toHaveBeenCalled();
  });

  it('accepts an explicit "every customer"', async () => {
    expect(
      await actions.createSegmentTemplateAction({ name: 'All', rules: EVERYONE }),
    ).toMatchObject({ status: 'success' });
  });

  it('a name that is taken is said on the name', async () => {
    api.createSegmentTemplate.mockResolvedValue(conflict);
    expect(await actions.createSegmentTemplateAction({ name: 'VIP', rules: ORDERS })).toMatchObject(
      { fieldErrors: { name: 'Another template already has this name.' } },
    );
  });
});

describe('update', () => {
  it('changed since the form was rendered: nothing is saved', async () => {
    api.getSegmentTemplate.mockResolvedValue(ok(template({ updated_at: '2026-12-01T10:00:01Z' })));
    expect(
      await actions.updateSegmentTemplateAction(ID, RENDERED, { name: 'VIP', rules: ORDERS }),
    ).toMatchObject({ formError: expect.stringMatching(/This template was changed.*Reload/) });
    expect(api.updateSegmentTemplate).not.toHaveBeenCalled();
  });

  it('a name-only save keeps the stored description and rules', async () => {
    await actions.updateSegmentTemplateAction(ID, '2026-12-01T10:00:00.000Z', { name: 'Best' });
    expect(api.updateSegmentTemplate).toHaveBeenCalledWith(ID, {
      name: 'Best',
      description: 'Spent a lot',
      rules: STORED,
    });
  });

  it('what the form sends for a rename carries every stored row byte for byte', async () => {
    // Stored with its keys in an unusual order: a re-made row would come back as field, op, value.
    const stored = {
      v: 1,
      all: [
        { any: [{ value: 50000, op: 'gte', field: 'total_spent_minor' }] },
        { any: [{ op: 'in', field: 'customer_group_ids', value: GROUP.value }] },
        { any: [{ field: 'last_order_at', op: 'after', value: '2026-01-15T13:45:10Z' }] },
        ...ORDERS.all,
      ],
    };
    api.getSegmentTemplate.mockResolvedValue(ok(template({ rules: stored })));
    // The payload the template form produces for an untouched rule set (`toRules(toTemplateDraft(…))`).
    const { toRules, toTemplateDraft } =
      await import('@/app/(store)/[storeId]/marketing/segments/_rules');
    const rules = toRules(toTemplateDraft(stored as never), null);
    await actions.updateSegmentTemplateAction(ID, RENDERED, {
      name: 'Best',
      description: 'Spent a lot',
      rules: rules!,
    });
    const sent = api.updateSegmentTemplate.mock.calls[0]![1];
    expect(JSON.stringify(sent.rules)).toBe(JSON.stringify(stored));
  });

  it('a null description clears it, and a stored row may be removed', async () => {
    await actions.updateSegmentTemplateAction(ID, RENDERED, {
      name: 'VIP',
      description: null,
      rules: { v: 1, all: [{ any: [GROUP] }] },
    });
    expect(api.updateSegmentTemplate).toHaveBeenCalledWith(ID, {
      name: 'VIP',
      description: null,
      rules: { v: 1, all: [{ any: [GROUP] }] },
    });
  });

  it.each([
    ['null body', null],
    ['null rules', { name: 'VIP', rules: null }],
    ['{} rules', { name: 'VIP', rules: {} }],
    ['another amount', { name: 'VIP', rules: { v: 1, all: [{ any: [{ ...SPENT, value: 1 }] }] } }],
    [
      'the same groups with "is not one of"',
      { name: 'VIP', rules: { v: 1, all: [{ any: [{ ...GROUP, op: 'not_in' }] }] } },
    ],
  ])('refuses %s', async (_, body) => {
    expect(await actions.updateSegmentTemplateAction(ID, RENDERED, body as never)).toMatchObject({
      status: 'error',
    });
    expect(api.updateSegmentTemplate).not.toHaveBeenCalled();
  });

  it('stored rules that cannot be read are never replaced by a name-only save', async () => {
    api.getSegmentTemplate.mockResolvedValue(ok(template({ rules: {} })));
    expect(await actions.updateSegmentTemplateAction(ID, RENDERED, { name: 'VIP' })).toMatchObject({
      status: 'error',
    });
    expect(api.updateSegmentTemplate).not.toHaveBeenCalled();
  });

  it('a name that is taken is said on the name', async () => {
    api.updateSegmentTemplate.mockResolvedValue(conflict);
    expect(
      await actions.updateSegmentTemplateAction(ID, RENDERED, { name: 'Taken' }),
    ).toMatchObject({ fieldErrors: { name: 'Another template already has this name.' } });
  });

  it('an id that is not a uuid never reaches the API', async () => {
    expect(
      await actions.updateSegmentTemplateAction('../x', RENDERED, { name: 'VIP' }),
    ).toMatchObject({ status: 'error' });
    expect(api.getSegmentTemplate).not.toHaveBeenCalled();
  });
});

describe('delete', () => {
  it.each(['vip', '', 'VIP2', undefined])('refuses the typed name %j', async (typed) => {
    expect(await actions.deleteSegmentTemplateAction(ID, typed as string)).toMatchObject({
      fieldErrors: { confirm: expect.stringMatching(/name/) },
    });
    expect(api.deleteSegmentTemplate).not.toHaveBeenCalled();
  });

  it('deletes with the exact name', async () => {
    await actions.deleteSegmentTemplateAction(ID, 'VIP');
    expect(api.deleteSegmentTemplate).toHaveBeenCalledWith(ID);
  });
});
