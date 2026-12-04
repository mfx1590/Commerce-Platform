/**
 * #870 wave 1 item 6 (D1): campaign and feed edit / delete / bulk, and the attribution window and
 * CSV. The full-object PATCHes are guarded against lost updates: the record is read back and a
 * changed `updated_at` saves nothing. Delete needs the typed name; a launched campaign is never
 * deleted (bulk: "skipped" with the reason). The attribution CSV holds aggregates only.
 */
/** @vitest-environment node */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { AdminComponents } from '@/lib/api/admin-client';
import { SEED, type PrincipalKey } from '../fixtures/principals';

vi.mock('server-only', () => ({}));
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }));
const principalOf = vi.hoisted(() => ({ current: 'storeAdmin' as string }));
vi.mock('@/lib/principal', () => ({
  loadPrincipal: async () => ({
    ok: true,
    status: 200,
    data: (await import('../fixtures/principals')).principals[principalOf.current as PrincipalKey],
  }),
}));
const api = vi.hoisted(() => ({
  getCampaign: vi.fn(),
  listCampaigns: vi.fn(),
  updateCampaign: vi.fn(),
  deleteCampaign: vi.fn(),
  launchCampaign: vi.fn(),
  endCampaign: vi.fn(),
  getFeed: vi.fn(),
  updateFeed: vi.fn(),
  deleteFeed: vi.fn(),
}));
vi.mock('@/app/(store)/[storeId]/marketing/_api', () => api);
const adminApi = vi.hoisted(() => ({ getStore: vi.fn() }));
vi.mock('@/lib/api/admin', () => adminApi);

const actions = await import('@/app/(store)/[storeId]/marketing/_actions');
const edit = await import('@/lib/marketing/edit');

type Campaign = AdminComponents['Campaign'];
const STORE = SEED.stores.brandA;
const ID = (n: number) => `80000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const RENDERED = '2026-11-20T10:00:00Z';

function campaign(n: number, over: Partial<Campaign> = {}): Campaign {
  return {
    id: ID(n),
    store_id: STORE,
    name: `Campaign ${n}`,
    type: 'email',
    status: 'draft',
    starts_at: '2026-12-01T09:00:30Z',
    ends_at: null,
    budget: { amount_minor: 150000, currency: 'EUR' },
    utm_source: 'newsletter',
    utm_medium: 'email',
    utm_campaign: 'autumn',
    promotion_id: null,
    segment_id: null,
    landing_path: '/autumn',
    external_ref: null,
    launched_at: null,
    ended_at: null,
    metadata: { owner_note: 'keep me' },
    created_at: '2026-11-01T00:00:00Z',
    updated_at: RENDERED,
    ...over,
  } as Campaign;
}
const ok = <T>(data: T, status = 200) => ({ ok: true as const, status, data });

beforeEach(() => {
  vi.clearAllMocks();
  principalOf.current = 'storeAdmin';
});

describe('the current values', () => {
  it('campaignInputOf carries every field, metadata included (the core replaces every column)', () => {
    const input = edit.campaignInputOf(campaign(1));
    expect(input).toMatchObject({
      name: 'Campaign 1',
      starts_at: '2026-12-01T09:00:30Z',
      budget: { amount_minor: 150000, currency: 'EUR' },
      landing_path: '/autumn',
      metadata: { owner_note: 'keep me' },
    });
    expect(input).not.toHaveProperty('status');
    expect(input).not.toHaveProperty('updated_at');
  });

  it('feedInputOf keeps the mapping and the filters as they are; an error status is not sent back', () => {
    const feed = {
      id: ID(9),
      name: 'Google',
      channel: 'google_merchant',
      locale: 'en-GB',
      currency: 'EUR',
      filters: { category_ids: [ID(5)], future_key: 1 },
      mapping: { brand: 'Brand A' },
      status: 'error',
    } as unknown as AdminComponents['ProductFeed'];
    const input = edit.feedInputOf(feed);
    expect(input.mapping).toEqual({ brand: 'Brand A' });
    expect(input.filters).toEqual({ category_ids: [ID(5)], future_key: 1 });
    expect(input).not.toHaveProperty('status');
  });
});

describe('lost updates: the record is read back first', () => {
  it('a campaign changed since the form was rendered: nothing is saved, "reload"', async () => {
    api.getCampaign.mockResolvedValue(ok(campaign(1, { updated_at: '2026-11-20T10:05:00Z' })));
    const result = await actions.updateCampaignAction(
      STORE,
      ID(1),
      RENDERED,
      edit.campaignInputOf(campaign(1)),
    );
    expect(result).toMatchObject({
      status: 'error',
      formError: expect.stringContaining('nothing was saved'),
    });
    expect(api.updateCampaign).not.toHaveBeenCalled();
  });

  it('unchanged: the body goes as sent; the same instant in another spelling is not "changed"', async () => {
    api.getCampaign.mockResolvedValue(ok(campaign(1, { updated_at: '2026-11-20T10:00:00.000Z' })));
    api.updateCampaign.mockResolvedValue(ok(campaign(1)));
    const body = edit.campaignInputOf(campaign(1));
    expect((await actions.updateCampaignAction(STORE, ID(1), RENDERED, body)).status).toBe(
      'success',
    );
    expect(api.updateCampaign).toHaveBeenCalledWith(STORE, ID(1), body);
  });

  it('an ended campaign is not edited', async () => {
    api.getCampaign.mockResolvedValue(ok(campaign(1, { status: 'ended' })));
    expect(
      await actions.updateCampaignAction(STORE, ID(1), RENDERED, edit.campaignInputOf(campaign(1))),
    ).toMatchObject({
      formError: expect.stringContaining('ended campaign is not edited'),
    });
    expect(api.updateCampaign).not.toHaveBeenCalled();
  });

  it('a feed changed since (another edit, a publish): nothing is saved', async () => {
    api.getFeed.mockResolvedValue(
      ok({ id: ID(9), name: 'Google', updated_at: '2026-11-21T00:00:00Z' }),
    );
    expect(
      await actions.updateFeedAction(STORE, ID(9), RENDERED, { name: 'Google' } as never),
    ).toMatchObject({
      formError: expect.stringContaining('This feed was changed'),
    });
    expect(api.updateFeed).not.toHaveBeenCalled();
  });
});

describe('#974 review: the budget currency', () => {
  const body = (currency: string | null, amount = 150000) => ({
    ...edit.campaignInputOf(campaign(1)),
    budget: currency === null ? null : { amount_minor: amount, currency },
  });
  beforeEach(() => {
    api.getCampaign.mockResolvedValue(ok(campaign(1)));
    api.updateCampaign.mockResolvedValue(ok(campaign(1)));
    adminApi.getStore.mockResolvedValue(ok({ currencies: ['EUR', 'JPY'] }));
  });

  it('a newly chosen currency that is not the store’s is refused on the budget, before the PATCH', async () => {
    expect(await actions.updateCampaignAction(STORE, ID(1), RENDERED, body('USD'))).toMatchObject({
      status: 'error',
      fieldErrors: { budget: "USD is not one of this store's currencies (EUR, JPY)." },
    });
    expect(api.updateCampaign).not.toHaveBeenCalled();
  });

  it('a newly chosen store currency is saved', async () => {
    expect(
      (await actions.updateCampaignAction(STORE, ID(1), RENDERED, body('JPY', 1980))).status,
    ).toBe('success');
    expect(api.updateCampaign).toHaveBeenCalledTimes(1);
  });

  it('an UNCHANGED legacy currency is kept (the store is not even read)', async () => {
    api.getCampaign.mockResolvedValue(
      ok(campaign(1, { budget: { amount_minor: 5000, currency: 'GBP' } })),
    );
    expect(
      (await actions.updateCampaignAction(STORE, ID(1), RENDERED, body('GBP', 7000))).status,
    ).toBe('success');
    expect(adminApi.getStore).not.toHaveBeenCalled();
  });

  it('a first budget on a campaign without one must be a store currency', async () => {
    api.getCampaign.mockResolvedValue(ok(campaign(1, { budget: null })));
    expect((await actions.updateCampaignAction(STORE, ID(1), RENDERED, body('USD'))).status).toBe(
      'error',
    );
    expect(api.updateCampaign).not.toHaveBeenCalled();
  });

  it('the store not read and a new currency: refused, nothing saved', async () => {
    adminApi.getStore.mockResolvedValue({
      ok: false,
      status: 503,
      error: { code: 'x', message: 'down' },
    });
    expect(await actions.updateCampaignAction(STORE, ID(1), RENDERED, body('JPY'))).toMatchObject({
      fieldErrors: { budget: expect.stringContaining('could not be read') },
    });
    expect(api.updateCampaign).not.toHaveBeenCalled();
  });

  it('no budget: no currency check', async () => {
    expect((await actions.updateCampaignAction(STORE, ID(1), RENDERED, body(null))).status).toBe(
      'success',
    );
    expect(adminApi.getStore).not.toHaveBeenCalled();
  });
});

describe('delete', () => {
  it('needs the name typed exactly; a launched campaign is refused with the reason', async () => {
    api.getCampaign.mockResolvedValue(ok(campaign(1)));
    expect(await actions.deleteCampaignAction(STORE, ID(1), 'campaign 1')).toMatchObject({
      fieldErrors: { confirm: expect.any(String) },
    });
    api.getCampaign.mockResolvedValue(ok(campaign(1, { status: 'active' })));
    expect(await actions.deleteCampaignAction(STORE, ID(1), 'Campaign 1')).toMatchObject({
      formError: expect.stringContaining('a launched campaign is ended instead'),
    });
    expect(api.deleteCampaign).not.toHaveBeenCalled();
    api.getCampaign.mockResolvedValue(ok(campaign(1)));
    api.deleteCampaign.mockResolvedValue(ok(null, 204));
    expect((await actions.deleteCampaignAction(STORE, ID(1), '  Campaign 1 ')).status).toBe(
      'success',
    );
    expect(api.deleteCampaign).toHaveBeenCalledWith(STORE, ID(1));
  });

  it('a feed needs its name typed', async () => {
    api.getFeed.mockResolvedValue(ok({ id: ID(9), name: 'Google', updated_at: RENDERED }));
    expect((await actions.deleteFeedAction(STORE, ID(9), 'google')).status).toBe('error');
    expect(api.deleteFeed).not.toHaveBeenCalled();
    api.deleteFeed.mockResolvedValue(ok(null, 204));
    expect((await actions.deleteFeedAction(STORE, ID(9), 'Google')).status).toBe('success');
  });
});

describe('bulk', () => {
  it('delete: drafts deleted, launched ones SKIPPED with the reason (not failures), every row named', async () => {
    api.listCampaigns.mockResolvedValue(
      ok({
        items: [campaign(1), campaign(2, { status: 'active' }), campaign(3, { status: 'ended' })],
        total: 3,
      }),
    );
    api.deleteCampaign.mockResolvedValue(ok(null, 204));
    const result = await actions.bulkCampaignsAction(
      STORE,
      { mode: 'all-matching', excluded: [], total: 3, filters: {} },
      'delete',
    );
    if (result.status !== 'success') throw new Error('bulk failed');
    expect(api.deleteCampaign).toHaveBeenCalledTimes(1);
    expect(result.data.results.map((r) => [r.label, r.outcome])).toEqual([
      ['Campaign 1', 'done'],
      ['Campaign 2', 'skipped'],
      ['Campaign 3', 'skipped'],
    ]);
    expect(result.data.results[1]!.message).toBe(
      'Not deleted: it is active. Only drafts are deleted; a launched campaign is ended instead.',
    );
    expect(result.data.counts.failed).toBe(0);
  });

  it('ticked ids: each campaign is read for its status; launch skips what cannot launch', async () => {
    api.getCampaign.mockImplementation(async (_s: string, id: string) =>
      ok(id === ID(1) ? campaign(1) : campaign(2, { status: 'active' })),
    );
    api.launchCampaign.mockResolvedValue(ok(campaign(1, { status: 'active' })));
    const result = await actions.bulkCampaignsAction(
      STORE,
      { mode: 'rows', ids: [ID(1), ID(2)] },
      'launch',
    );
    if (result.status !== 'success') throw new Error('bulk failed');
    expect(api.launchCampaign).toHaveBeenCalledTimes(1);
    expect(result.data.results.map((r) => r.outcome)).toEqual(['done', 'skipped']);
  });

  it('an unknown kind — even an inherited name like toString — is refused', async () => {
    expect(
      await actions.bulkCampaignsAction(STORE, { mode: 'rows', ids: [ID(1)] }, 'toString' as never),
    ).toMatchObject({ status: 'error', formError: 'Unknown action.' });
    expect(api.getCampaign).not.toHaveBeenCalled();
  });

  it('refused up front without store_admin', async () => {
    principalOf.current = 'storeStaff';
    expect(
      await actions.bulkCampaignsAction(STORE, { mode: 'rows', ids: [ID(1)] }, 'end'),
    ).toMatchObject({ status: 'error', refusal: { status: 403 } });
    expect(api.getCampaign).not.toHaveBeenCalled();
  });
});

describe('attribution', () => {
  const NOW = new Date('2026-11-26T15:00:00Z');
  it('default: the last 30 days ending today, last touch; the end day is included', () => {
    expect(edit.attributionWindow({}, NOW)).toEqual({
      fromDay: '2026-10-28',
      toDay: '2026-11-26',
      touch: 'last',
      from: '2026-10-28T00:00:00.000Z',
      to: '2026-11-27T00:00:00.000Z',
      problem: null,
    });
  });

  it('any range and first touch from the URL; a bad or inverted range is said and not used', () => {
    expect(
      edit.attributionWindow({ from: '2025-01-01', to: '2025-12-31', touch: 'first' }, NOW),
    ).toMatchObject({
      from: '2025-01-01T00:00:00.000Z',
      to: '2026-01-01T00:00:00.000Z',
      touch: 'first',
      problem: null,
    });
    expect(edit.attributionWindow({ from: '2026-11-10', to: '2026-11-01' }, NOW).problem).toContain(
      'starts after it ends',
    );
    expect(edit.attributionWindow({ from: 'last week' }, NOW).problem).toContain('not two dates');
  });

  it('the CSV: aggregates only — no customer or order ids even if the API sent some — and the currency in the header', () => {
    const report = {
      from: '2026-11-01T00:00:00Z',
      to: '2026-11-27T00:00:00Z',
      touch: 'last',
      currency: 'JPY',
      totals: { orders_count: 3, revenue: { amount_minor: 9000, currency: 'JPY' } },
      items: [
        {
          utm_source: 'meta',
          utm_medium: 'paid_social',
          utm_campaign: 'autumn',
          campaign_id: ID(1),
          orders_count: 3,
          revenue: { amount_minor: 9000, currency: 'JPY' },
          // Not in the contract; must never reach the file.
          customer_id: '90000000-0000-4000-8000-000000000001',
          order_ids: ['91000000-0000-4000-8000-000000000001'],
          email: 'a@example.test',
        },
      ],
    } as unknown as AdminComponents['AttributionReport'];
    const { header, rows } = edit.attributionCsv(report, { [ID(1)]: 'Autumn' });
    expect(header).toContain('revenue_minor_JPY');
    expect(header.join(',')).not.toMatch(/customer|order_id|email/i);
    const file = JSON.stringify(rows);
    expect(file).not.toContain('90000000-0000-4000-8000-000000000001');
    expect(file).not.toContain('91000000');
    expect(file).not.toContain('example.test');
    expect(rows[0]).toContain('Autumn');
    expect(rows.at(-1)).toEqual(expect.arrayContaining(['TOTAL', 3, 9000]));
  });
});
