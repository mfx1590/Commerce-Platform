/**
 * #870 wave 1 item 6 (D3), a store segment from an HQ template. Two rules mean something else in
 * every store: an amount (bare minor units) and a customer group (one store's). The server works
 * that out again and creates nothing that means everybody, or an amount nobody confirmed.
 */
/** @vitest-environment node */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { SEED, type PrincipalKey } from '../fixtures/principals';

vi.mock('server-only', () => ({}));
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }));
const principalOf = vi.hoisted(() => ({ current: 'owner' as string }));
vi.mock('@/lib/principal', () => ({
  loadPrincipal: async () => ({
    ok: true,
    status: 200,
    data: (await import('../fixtures/principals')).principals[principalOf.current as PrincipalKey],
  }),
}));
const api = vi.hoisted(() => ({
  createSegment: vi.fn(),
  getSegment: vi.fn(),
  updateSegment: vi.fn(),
  getSegmentTemplate: vi.fn(),
  getStore: vi.fn(),
  listCustomerGroups: vi.fn(),
}));
vi.mock('@/app/(store)/[storeId]/marketing/_api', () => ({
  createSegment: api.createSegment,
  getSegment: api.getSegment,
  updateSegment: api.updateSegment,
}));
vi.mock('@/app/(hq)/marketing/_api', () => ({ getSegmentTemplate: api.getSegmentTemplate }));
vi.mock('@/lib/api/admin', () => ({
  getStore: api.getStore,
  listCustomerGroups: api.listCustomerGroups,
}));

const actions = await import('@/app/(store)/[storeId]/marketing/_actions');
const { MATCHES_EVERYBODY, summariseTemplate } =
  await import('@/app/(store)/[storeId]/marketing/segments/_template');

const STORE = SEED.stores.brandA;
const ID = '82000000-0000-4000-8000-000000000001';
const OWN = '40000000-0000-4000-8000-00000000000a';
const FOREIGN = '40000000-0000-4000-8000-00000000000f';
const RENDERED = '2026-12-01T10:00:00Z';
const INPUT = { name: ' VIP ', description: null };
const ok = <T>(data: T, status = 200) => ({ ok: true as const, status, data });
const failed = (status: number) => ({
  ok: false as const,
  status,
  error: { code: 'x', message: 'no answer' },
});
type Row = Record<string, unknown>;
const rulesOf = (...groups: Row[][]) => ({ v: 1, all: groups.map((any) => ({ any })) });
const SPENT: Row = { field: 'total_spent_minor', op: 'gte', value: 50000 };
const ORDERS: Row = { field: 'orders_count', op: 'gte', value: 3 };
const group = (op: 'in' | 'not_in', ...value: string[]): Row => ({
  field: 'customer_group_ids',
  op,
  value,
});
const templateIs = (rules: unknown, over: Row = {}) =>
  api.getSegmentTemplate.mockResolvedValue(
    ok({ id: ID, name: 'VIP', rules, updated_at: RENDERED, ...over }),
  );
const create = (confirmed: string | null = null, input: unknown = INPUT) =>
  actions.createSegmentFromTemplateAction(STORE, ID, RENDERED, input as never, confirmed);

beforeEach(() => {
  vi.resetAllMocks();
  principalOf.current = 'owner';
  templateIs(rulesOf([ORDERS]));
  api.getStore.mockResolvedValue(ok({ default_currency: 'EUR' }));
  api.listCustomerGroups.mockResolvedValue(ok({ items: [{ id: OWN, code: 'vip', name: 'Gold' }] }));
  api.createSegment.mockResolvedValue(ok({ id: 'new' }, 201));
});

describe('create from a template', () => {
  it('sends the template id and no rules: the core copies them', async () => {
    expect(await create()).toMatchObject({ status: 'success' });
    expect(api.createSegment).toHaveBeenCalledWith(STORE, {
      name: 'VIP',
      description: null,
      template_id: ID,
    });
  });

  it('is refused without store_admin, before any call', async () => {
    for (const who of ['storeStaff', 'analyst', 'support']) {
      principalOf.current = who;
      expect(await create()).toMatchObject({ refusal: { status: 403 } });
    }
    for (const fn of Object.values(api)) expect(fn).not.toHaveBeenCalled();
  });

  it('is refused when the template changed since the page showed it', async () => {
    templateIs(rulesOf([ORDERS]), { updated_at: '2026-12-01T10:00:01Z' });
    expect(await create()).toMatchObject({ formError: expect.stringMatching(/was changed/) });
    expect(api.createSegment).not.toHaveBeenCalled();
  });

  it('a template the person may not read is the API’s own refusal (#993)', async () => {
    api.getSegmentTemplate.mockResolvedValue(failed(403));
    expect(await create()).toMatchObject({ refusal: { status: 403 } });
    expect(api.createSegment).not.toHaveBeenCalled();
  });

  it.each([
    ['nothing', null],
    ['no name', { name: ' ', description: null }],
  ])('is refused with %s, before any read', async (_, input) => {
    expect(await create(null, input)).toMatchObject({ status: 'error' });
    expect(api.getSegmentTemplate).not.toHaveBeenCalled();
  });

  it.each([[null], [{}]])('rules that cannot be read (%j) create nothing', async (rules) => {
    templateIs(rules);
    expect(await create()).toMatchObject({ status: 'error' });
    expect(api.createSegment).not.toHaveBeenCalled();
  });
});

describe('an amount is confirmed in THIS store’s currency', () => {
  it.each([
    ['EUR', 'Total spent at least 500.00 EUR'],
    ['JPY', 'Total spent at least 50,000 JPY'],
  ])('%s: only its own text creates', async (currency, text) => {
    templateIs(rulesOf([SPENT], [ORDERS]));
    api.getStore.mockResolvedValue(ok({ default_currency: currency }));
    const other = currency === 'EUR' ? '50,000 JPY' : '500.00 EUR';
    for (const wrong of [null, '', 'yes', `Total spent at least ${other}`]) {
      expect(await create(wrong)).toMatchObject({
        fieldErrors: { confirm: expect.stringContaining(text) },
      });
    }
    expect(api.createSegment).not.toHaveBeenCalled();
    expect(await create(text)).toMatchObject({ status: 'success' });
  });

  it('the currency not read: refused, whatever was confirmed', async () => {
    templateIs(rulesOf([SPENT]));
    api.getStore.mockResolvedValue(failed(503));
    expect(await create('Total spent at least 500.00 EUR')).toMatchObject({
      formError: expect.stringMatching(/currency could not be read/),
    });
    expect(api.createSegment).not.toHaveBeenCalled();
  });
});

describe('customer groups of another store', () => {
  it('"is not one of" only foreign groups = everybody: refused', async () => {
    templateIs(rulesOf([ORDERS, group('not_in', FOREIGN)]));
    expect(await create()).toMatchObject({
      formError: `${MATCHES_EVERYBODY} Nothing was created.`,
    });
    expect(api.createSegment).not.toHaveBeenCalled();
  });

  it('"is one of" foreign groups matches nobody: said, and allowed', async () => {
    templateIs(rulesOf([group('in', FOREIGN)]));
    const summary = summariseTemplate(rulesOf([group('in', FOREIGN)]), 'EUR', []);
    expect(summary.groups[0]![0]!.note).toMatch(/matches nobody here/);
    expect(await create()).toMatchObject({ status: 'success' });
  });

  it('a row that also names an own group works (case ignored), and says what is ignored', async () => {
    const rules = rulesOf([group('not_in', OWN.toUpperCase(), FOREIGN)]);
    const summary = summariseTemplate(rules, 'EUR', [{ id: OWN, name: 'Gold' }]);
    expect(summary.blocked).toEqual([]);
    expect(summary.groups[0]![0]).toEqual({
      text: 'Customer group is not one of Gold, a group of another store',
      note: '1 of its 2 groups are not this store’s and change nothing here.',
    });
    templateIs(rules);
    expect(await create()).toMatchObject({ status: 'success' });
  });

  it('the store’s groups not read: refused', async () => {
    templateIs(rulesOf([group('in', OWN)]));
    api.listCustomerGroups.mockResolvedValue(failed(503));
    expect(await create()).toMatchObject({
      formError: expect.stringMatching(/groups could not be read/),
    });
    expect(api.createSegment).not.toHaveBeenCalled();
  });
});

describe('the ordinary create (the New segment form)', () => {
  const plain = (body: unknown) => actions.createSegmentAction(STORE, body as never);

  it.each([
    ['no body', null],
    ['neither rules nor a template', { name: 'VIP' }],
    ['null rules', { name: 'VIP', rules: null }],
    ['{} rules', { name: 'VIP', rules: {} }],
    ['a template id, past the checks above', { name: 'VIP', template_id: ID }],
    ['both', { name: 'VIP', template_id: ID, rules: rulesOf([ORDERS]) }],
  ])('refuses %s', async (_, body) => {
    expect(await plain(body)).toMatchObject({ status: 'error' });
    expect(api.createSegment).not.toHaveBeenCalled();
  });

  it('a prefilled row that matches everybody here is refused until it is gone', async () => {
    expect(
      await plain({ name: 'VIP', rules: rulesOf([ORDERS], [group('not_in', FOREIGN)]) }),
    ).toMatchObject({ formError: `${MATCHES_EVERYBODY} Nothing was created.` });
    expect(api.createSegment).not.toHaveBeenCalled();
    expect(await plain({ name: 'VIP', rules: rulesOf([ORDERS]) })).toMatchObject({
      status: 'success',
    });
    expect(api.createSegment).toHaveBeenCalledWith(STORE, {
      name: 'VIP',
      description: null,
      rules: rulesOf([ORDERS]),
    });
  });

  it('a group row with the groups not read is refused; without one they are not asked for', async () => {
    api.listCustomerGroups.mockResolvedValue(failed(503));
    expect(await plain({ name: 'VIP', rules: rulesOf([group('not_in', OWN)]) })).toMatchObject({
      status: 'error',
    });
    expect(api.createSegment).not.toHaveBeenCalled();
    api.listCustomerGroups.mockClear();
    await plain({ name: 'All', rules: rulesOf() });
    expect(api.listCustomerGroups).not.toHaveBeenCalled();
    expect(api.createSegment).toHaveBeenCalledTimes(1);
  });
});

describe('the summary', () => {
  it('says a time inside a day, and that no rules are no groups', () => {
    const at = (value: string) =>
      summariseTemplate(rulesOf([{ field: 'last_order_at', op: 'after', value }]), 'EUR', null)
        .groups[0]![0]!.text;
    expect(at('2026-01-15T00:00:00Z')).toBe('Last order after 2026-01-15');
    expect(at('2026-01-15T13:45:10Z')).toBe('Last order after 2026-01-15 13:45:10 UTC');
    expect(summariseTemplate(rulesOf(), null, null)).toEqual({
      groups: [],
      blocked: [],
      confirmation: null,
    });
  });
});

describe('#1008 review: an edit never ADDS a row that matches everybody here', () => {
  const SEGMENT = '81000000-0000-4000-8000-000000000001';
  const stored = (rules: unknown) =>
    api.getSegment.mockResolvedValue(
      ok({
        id: SEGMENT,
        name: 'VIP',
        description: null,
        rules,
        template_id: null,
        updated_at: RENDERED,
      }),
    );
  const save = (body: unknown) =>
    actions.updateSegmentAction(STORE, SEGMENT, RENDERED, body as never);
  beforeEach(() => api.updateSegment.mockResolvedValue(ok({ id: SEGMENT })));

  it('a new "is not one of" row of another store’s groups: refused, nothing saved', async () => {
    stored(rulesOf([ORDERS]));
    expect(
      await save({ name: 'VIP', rules: rulesOf([ORDERS], [group('not_in', FOREIGN)]) }),
    ).toMatchObject({ formError: `${MATCHES_EVERYBODY} Nothing was saved.` });
    expect(api.updateSegment).not.toHaveBeenCalled();
  });

  it('the store’s groups not read: refused', async () => {
    stored(rulesOf([ORDERS]));
    api.listCustomerGroups.mockResolvedValue(failed(503));
    expect(await save({ name: 'VIP', rules: rulesOf([group('in', OWN)]) })).toMatchObject({
      status: 'error',
    });
    expect(api.updateSegment).not.toHaveBeenCalled();
  });

  it('a row already stored (its group deleted since) does not block a rename', async () => {
    const rules = rulesOf([ORDERS], [group('not_in', FOREIGN)]);
    stored(rules);
    expect(await save({ name: 'Renamed', rules })).toMatchObject({ status: 'success' });
    expect(await save({ name: 'Renamed' })).toMatchObject({ status: 'success' });
    expect(api.updateSegment).toHaveBeenCalledTimes(2);
  });

  it('own groups save; rules without a group row never read the groups', async () => {
    stored(rulesOf([ORDERS]));
    expect(await save({ name: 'VIP', rules: rulesOf([group('not_in', OWN)]) })).toMatchObject({
      status: 'success',
    });
    api.listCustomerGroups.mockClear();
    await save({ name: 'VIP', rules: rulesOf([ORDERS]) });
    expect(api.listCustomerGroups).not.toHaveBeenCalled();
  });
});
