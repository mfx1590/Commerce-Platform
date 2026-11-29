/**
 * #870 wave 1 item 6 (D2, Fable review — segments select customers): edit guarded against a stale
 * save (template kept), refresh reporting the count before → after, delete with the typed name and
 * the live campaigns NAMED on a 409, bulk refresh / delete per row. Only counts ever leave the
 * server: no action returns a member.
 */
/** @vitest-environment node */
import { beforeEach, describe, expect, it, vi } from 'vitest';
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
  getSegment: vi.fn(),
  listSegments: vi.fn(),
  updateSegment: vi.fn(),
  deleteSegment: vi.fn(),
  materializeSegment: vi.fn(),
  listCampaigns: vi.fn(),
}));
vi.mock('@/app/(store)/[storeId]/marketing/_api', () => api);

const actions = await import('@/app/(store)/[storeId]/marketing/_actions');
const lib = await import('@/lib/marketing/segment-edit');

const STORE = SEED.stores.brandA;
const ID = (n: number) => `81000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const TEMPLATE = '82000000-0000-4000-8000-000000000001';
const RENDERED = '2026-11-20T10:00:00Z';
const RULES = { v: 1, all: [] };
const ok = <T>(data: T, status = 200) => ({ ok: true as const, status, data });
const segment = (n: number, over: Record<string, unknown> = {}) => ({
  id: ID(n),
  store_id: STORE,
  name: `Segment ${n}`,
  description: null,
  rules: RULES,
  template_id: TEMPLATE,
  materialised_count: 120,
  last_materialised_at: '2026-11-19T00:00:00Z',
  created_at: '2026-11-01T00:00:00Z',
  updated_at: RENDERED,
  ...over,
});
const conflict = {
  ok: false as const,
  status: 409,
  error: { code: 'conflict', message: 'segment is used by a campaign that has not ended' },
};

beforeEach(() => {
  vi.clearAllMocks();
  principalOf.current = 'storeAdmin';
});

describe('edit', () => {
  it('changed since the form was rendered: nothing is saved, "reload"', async () => {
    api.getSegment.mockResolvedValue(ok(segment(1, { updated_at: '2026-11-20T10:01:00Z' })));
    expect(
      await actions.updateSegmentAction(STORE, ID(1), RENDERED, {
        name: 'VIP',
        rules: RULES as never,
      }),
    ).toMatchObject({
      formError: lib.SEGMENT_STALE_MESSAGE,
    });
    expect(api.updateSegment).not.toHaveBeenCalled();
  });

  it('unchanged: name, description and rules are saved; the template link is kept as it is', async () => {
    api.getSegment.mockResolvedValue(ok(segment(1)));
    api.updateSegment.mockResolvedValue(ok(segment(1)));
    await actions.updateSegmentAction(STORE, ID(1), '2026-11-20T10:00:00.000Z', {
      name: ' VIP ',
      description: 'Bought twice',
      rules: RULES as never,
    });
    expect(api.updateSegment).toHaveBeenCalledWith(STORE, ID(1), {
      name: 'VIP',
      description: 'Bought twice',
      rules: RULES,
      template_id: TEMPLATE,
    });
  });

  it('an empty name is refused before any read', async () => {
    expect(
      await actions.updateSegmentAction(STORE, ID(1), RENDERED, {
        name: ' ',
        rules: RULES as never,
      }),
    ).toMatchObject({
      fieldErrors: { name: 'A name is needed.' },
    });
    expect(api.getSegment).not.toHaveBeenCalled();
  });
});

describe('refresh', () => {
  it('reports the count before and after; nothing about who', async () => {
    api.getSegment.mockResolvedValue(ok(segment(1, { materialised_count: 120 })));
    api.materializeSegment.mockResolvedValue(
      ok(
        segment(1, { materialised_count: 134, last_materialised_at: '2026-11-29T10:00:00Z' }),
        202,
      ),
    );
    const result = await actions.materializeSegmentAction(STORE, ID(1));
    expect(result).toEqual({
      status: 'success',
      data: { before: 120, after: 134, at: '2026-11-29T10:00:00Z' },
    });
    expect(lib.describeRefresh({ before: 120, after: 134, at: null })).toBe(
      '120 → 134 members (+14)',
    );
    expect(lib.describeRefresh({ before: 5, after: 1, at: null })).toBe('5 → 1 member (−4)');
    expect(lib.describeRefresh({ before: 3, after: 3, at: null })).toBe(
      '3 → 3 members (no change)',
    );
  });
});

describe('delete', () => {
  it('needs the name typed exactly', async () => {
    api.getSegment.mockResolvedValue(ok(segment(1)));
    expect(await actions.deleteSegmentAction(STORE, ID(1), 'segment 1')).toMatchObject({
      fieldErrors: { confirm: expect.any(String) },
    });
    expect(api.deleteSegment).not.toHaveBeenCalled();
  });

  it('a 409 names the campaigns that have not ended and use it (ended ones and others not named)', async () => {
    api.getSegment.mockResolvedValue(ok(segment(1)));
    api.deleteSegment.mockResolvedValue(conflict);
    api.listCampaigns.mockResolvedValue(
      ok({
        items: [
          { name: 'Autumn', segment_id: ID(1), status: 'active' },
          { name: 'Spring', segment_id: ID(1), status: 'ended' },
          { name: 'Other', segment_id: ID(2), status: 'active' },
          { name: 'Winter', segment_id: ID(1), status: 'draft' },
        ],
        total: 4,
      }),
    );
    expect(await actions.deleteSegmentAction(STORE, ID(1), 'Segment 1')).toMatchObject({
      formError:
        'Not deleted: used by “Autumn”, “Winter”, which have not ended. End them or move them to another segment first.',
    });
  });

  it('campaigns not all read: says so rather than naming none', () => {
    expect(lib.segmentInUseMessage(['Autumn'], false)).toContain('(and possibly others not read)');
    expect(lib.segmentInUseMessage([], true)).toContain(
      'a campaign that has not ended uses this segment',
    );
  });
});

describe('bulk', () => {
  it('refresh: one call per segment, each row says before → after', async () => {
    api.listSegments.mockResolvedValue(
      ok({
        items: [segment(1, { materialised_count: 10 }), segment(2, { materialised_count: 0 })],
        total: 2,
      }),
    );
    api.materializeSegment.mockImplementation(async (_s: string, id: string) =>
      ok(segment(1, { id, materialised_count: id === ID(1) ? 12 : 0 }), 202),
    );
    const result = await actions.bulkSegmentsAction(
      STORE,
      { mode: 'all-matching', excluded: [], total: 2, filters: {} },
      'refresh',
    );
    if (result.status !== 'success') throw new Error('bulk failed');
    expect(result.data.results.map((r) => r.message)).toEqual([
      'Refreshed: 10 → 12 members (+2).',
      'Refreshed: 0 → 0 members (no change).',
    ]);
    // Only counts: no member, no customer id, anywhere in the report.
    expect(JSON.stringify(result.data)).not.toMatch(/customer/i);
  });

  it('delete: a segment a live campaign uses is SKIPPED with the campaign named, not failed', async () => {
    api.getSegment.mockImplementation(async (_s: string, id: string) =>
      ok(segment(id === ID(1) ? 1 : 2, { id })),
    );
    api.deleteSegment.mockImplementation(async (_s: string, id: string) =>
      id === ID(1) ? conflict : ok(null, 204),
    );
    api.listCampaigns.mockResolvedValue(
      ok({ items: [{ name: 'Autumn', segment_id: ID(1), status: 'active' }], total: 1 }),
    );
    const result = await actions.bulkSegmentsAction(
      STORE,
      { mode: 'rows', ids: [ID(1), ID(2)] },
      'delete',
    );
    if (result.status !== 'success') throw new Error('bulk failed');
    expect(result.data.results.map((r) => [r.label, r.outcome])).toEqual([
      ['Segment 1', 'skipped'],
      ['Segment 2', 'done'],
    ]);
    expect(result.data.results[0]!.message).toContain('“Autumn”');
    expect(result.data.counts.failed).toBe(0);
  });

  it('refused up front without store_admin', async () => {
    principalOf.current = 'storeStaff';
    expect(
      await actions.bulkSegmentsAction(STORE, { mode: 'rows', ids: [ID(1)] }, 'refresh'),
    ).toMatchObject({
      status: 'error',
      refusal: { status: 403 },
    });
    expect(api.getSegment).not.toHaveBeenCalled();
    expect(api.materializeSegment).not.toHaveBeenCalled();
  });
});
