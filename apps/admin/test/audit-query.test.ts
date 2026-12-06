/**
 * The HQ audit view's filters, zones, links and bounded search (#870, follow-ups to #896).
 *
 * The rules that matter here: a filter that can't be used is never left out in silence (the reader would see
 * MORE than they asked for); no entry falls between two days; a search says how far it looked and continues
 * from an instant without skipping one; a link is made only from ids that passed the uuid check.
 */
import { describe, expect, it, vi } from 'vitest';
import type { AdminComponents } from '@/lib/api/admin-client';
import { recordHref, type LinkableEntry } from '@/lib/audit/links';
import {
  actionMismatch,
  clearedSearch,
  entityHistorySearch,
  parseAuditQuery,
  toListQuery,
  toSearch,
} from '@/lib/audit/query';
import { SEARCH_LIMIT, searchAuditLog } from '@/lib/audit/search';
import { dayEnd, dayStart, formatInZone, inZone, isDay, canonicalZone } from '@/lib/audit/zone';

type AuditEntry = AdminComponents['AuditEntry'];

const STORE = '00000000-0000-4000-8000-000000000031';
const PRODUCT = '30000000-0000-4000-8000-000000000201';
const OTHER = '30000000-0000-4000-8000-000000000999';
const SERVICE = '00000000-0000-4000-8000-000000000061';
const isService = (id: string) => id === SERVICE;
const parse = (search: string) => parseAuditQuery(new URLSearchParams(search));

describe('time zones', () => {
  it('accepts UTC and the names in the runtime list, and nothing else', () => {
    for (const zone of ['UTC', 'Europe/Rome', 'Asia/Tokyo', 'America/New_York']) {
      expect(canonicalZone(zone)).toBe(zone);
    }
    for (const bad of [
      '',
      'Mars/Base',
      '+09:00',
      '__proto__',
      "UTC' OR 1",
      'UTC x: y',
      'Etc/GMT+5',
    ]) {
      expect(canonicalZone(bad)).toBeNull();
    }
    // Two names of one zone end as one, in the list's spelling.
    expect(canonicalZone('Asia/Kolkata')).not.toBeNull();
    expect(canonicalZone('Asia/Kolkata')).toBe(canonicalZone('Asia/Calcutta'));
    expect(parse('tz=europe/rome').zone).toBe('Europe/Rome');
  });

  it('a day runs from its first instant to the first instant of the next one', () => {
    expect(dayStart('2026-11-13', 'UTC')).toBe('2026-11-13T00:00:00.000Z');
    expect(dayEnd('2026-11-13', 'UTC')).toBe('2026-11-14T00:00:00.000Z');
    expect(dayStart('2026-11-13', 'Asia/Tokyo')).toBe('2026-11-12T15:00:00.000Z');
    // The furthest zones each way.
    expect(dayStart('2026-11-13', 'Pacific/Kiritimati')).toBe('2026-11-12T10:00:00.000Z');
    expect(dayStart('2026-11-13', 'Pacific/Pago_Pago')).toBe('2026-11-13T11:00:00.000Z');
  });

  it('is right on the days the clocks change', () => {
    const hours = (day: string, zone: string) =>
      (Date.parse(dayEnd(day, zone)) - Date.parse(dayStart(day, zone))) / 3_600_000;
    expect(hours('2026-03-29', 'Europe/Rome')).toBe(23);
    expect(hours('2026-10-25', 'Europe/Rome')).toBe(25);
    // Chile moves at midnight: 00:00 does not exist on 2026-09-06, the day begins at 01:00.
    const start = new Date(dayStart('2026-09-06', 'America/Santiago'));
    expect(inZone(start, 'America/Santiago')).toMatchObject({
      day: '2026-09-06',
      time: '01:00:00',
    });
    expect(hours('2026-09-06', 'America/Santiago')).toBe(23);
  });

  it('every day begins where the one before it ended', () => {
    for (const zone of ['Europe/Rome', 'America/Santiago', 'UTC']) {
      expect(dayEnd('2026-09-05', zone)).toBe(dayStart('2026-09-06', zone));
      expect(dayEnd('2026-10-24', zone)).toBe(dayStart('2026-10-25', zone));
    }
  });

  it('shows an instant in the zone, with the offset that tells two 01:30s apart', () => {
    expect(formatInZone('2026-11-13T12:00:05.123Z', 'Asia/Tokyo')).toBe('2026-11-13 21:00:05');
    expect(formatInZone('not a time', 'UTC')).toBe('not a time');
    expect(inZone(new Date('2026-10-25T00:30:00Z'), 'Europe/Rome')).toEqual({
      day: '2026-10-25',
      time: '02:30:00',
      offset: '+02:00',
    });
    expect(inZone(new Date('2026-10-25T01:30:00Z'), 'Europe/Rome')).toEqual({
      day: '2026-10-25',
      time: '02:30:00',
      offset: '+01:00',
    });
  });

  it('knows which days exist', () => {
    expect(isDay('2028-02-29')).toBe(true);
    for (const bad of ['2026-02-29', '2026-13-01', '2026-1-1', 'today']) {
      expect(isDay(bad)).toBe(false);
    }
  });
});

describe('the filters', () => {
  it('names every parameter it cannot use, and never drops one in silence', () => {
    const query = parse(
      'store_id=x&entity_type=x&entity_id=x&actor_id=x&action=x&actor_kind=x&from=x&to=2026-02-30&before=x&tz=x',
    );
    expect(query.invalid).toEqual([
      'time zone',
      'store',
      'entity type',
      'entity id',
      'actor',
      'action',
      'actor kind',
      'from day',
      'to day',
      'continue-from time',
    ]);
    expect(query.zone).toBeNull();
  });

  it('takes the page sizes it offers, and no other', () => {
    for (const size of [20, 50, 100])
      expect(parse(`limit=${size}`)).toMatchObject({ limit: size, invalid: [] });
    for (const bad of ['1', '37', '101', '050', '1e2', '-20', 'x']) {
      expect(parse(`limit=${bad}`)).toMatchObject({ limit: 50, invalid: ['rows per page'] });
    }
  });

  it('reads an empty form field as no filter, and trims a pasted id', () => {
    expect(parse('store_id=&entity_id=&action=&tz=').invalid).toEqual([]);
    expect(parse(`entity_id=%20${PRODUCT}%20`).entityId).toBe(PRODUCT);
  });

  it('a name from the prototype chain is not an action', () => {
    for (const name of ['__proto__', 'toString', 'constructor']) {
      expect(parse(`action=${name}`).invalid).toEqual(['action']);
    }
  });

  it('counts the days in the zone chosen, and sends only parameters the API has', () => {
    const query = parse(
      `tz=Asia/Tokyo&from=2026-11-01&to=2026-11-02&entity_id=${PRODUCT}&action=product.update&actor_kind=staff`,
    );
    expect(toListQuery(query)).toEqual({
      page: 1,
      limit: 50,
      sort: 'created_at',
      order: 'desc',
      // From the action: the API has no `action`, but it does filter by the type it is recorded on.
      entity_type: 'product',
      entity_id: PRODUCT,
      from: '2026-10-31T15:00:00.000Z',
      to: '2026-11-02T15:00:00.000Z',
    });
  });

  it('continues a search from the earlier of its cursor and the end day, and ignores a cursor otherwise', () => {
    const cursor = '2026-11-01T10:00:00.000Z';
    expect(toListQuery(parse(`action=order.ship&before=${cursor}`))['to']).toBe(cursor);
    expect(toListQuery(parse(`action=order.ship&before=${cursor}&to=2026-11-05`))['to']).toBe(
      cursor,
    );
    expect(toListQuery(parse(`action=order.ship&before=${cursor}&to=2026-10-05`))['to']).toBe(
      '2026-10-06T00:00:00.000Z',
    );
    expect(toListQuery(parse(`before=${cursor}`))).not.toHaveProperty('to');
    expect(toSearch(parse(`before=${cursor}`))).toBe('');
  });

  it('does not narrow by type an action two types record', () => {
    expect(toListQuery(parse('action=product.media.add'))).not.toHaveProperty('entity_type');
  });

  it('says when an action and an entity type exclude each other', () => {
    expect(actionMismatch(parse('action=order.ship&entity_type=product'))).toBe('order');
    expect(actionMismatch(parse('action=order.ship&entity_type=order'))).toBeNull();
    expect(actionMismatch(parse('action=product.media.add&entity_type=product_media'))).toBeNull();
  });

  it('goes to the address and back unchanged', () => {
    const search = `store_id=${STORE}&entity_type=order&entity_id=${PRODUCT}&actor_id=${SERVICE}&action=order.ship&actor_kind=service&from=2026-11-01&to=2026-11-02&before=2026-11-01T10%3A00%3A00.000Z&order=asc&page=3&limit=20&tz=Europe%2FRome`;
    expect(toSearch(parse(search))).toBe(search);
  });

  it('clearing the filters, and listing one record, keep the zone, the order and the page size', () => {
    const query = parse('tz=Europe/Rome&limit=20&order=asc&page=4&action=order.ship');
    expect(clearedSearch(query)).toBe('order=asc&limit=20&tz=Europe%2FRome');
    expect(entityHistorySearch('product', PRODUCT, query)).toBe(
      `entity_type=product&entity_id=${PRODUCT}&order=asc&limit=20&tz=Europe%2FRome`,
    );
    expect(entityHistorySearch('unheard_of', PRODUCT, query)).toBeNull();
    expect(entityHistorySearch('product', '../x', query)).toBeNull();
  });
});

describe('links to the record', () => {
  const href = (over: Partial<LinkableEntry>) =>
    recordHref({
      action: 'x.update',
      store_id: STORE,
      entity_type: 'product',
      entity_id: PRODUCT,
      before: null,
      after: null,
      ...over,
    });

  it.each([
    ['product', `/${STORE}/catalog/${PRODUCT}`],
    ['product_media', `/${STORE}/catalog/${PRODUCT}`],
    ['order', `/${STORE}/orders/${PRODUCT}`],
    ['customer', `/${STORE}/customers/${PRODUCT}`],
    ['promotion', `/${STORE}/promotions/${PRODUCT}`],
    ['price_list', `/${STORE}/promotions/price-lists/${PRODUCT}`],
    ['campaign', `/${STORE}/marketing/campaigns/${PRODUCT}`],
    ['product_feed', `/${STORE}/marketing/feeds/${PRODUCT}`],
    ['segment', `/${STORE}/marketing/segments/${PRODUCT}`],
    ['store', `/stores/${PRODUCT}`],
    ['staff_user', `/roles?user=${PRODUCT}`],
    ['store_domain', `/${STORE}/settings`],
    ['store_api_key', `/${STORE}/settings`],
    ['shipping_option', `/${STORE}/settings`],
    ['tax_rate', `/${STORE}/settings`],
    ['sales_channel', `/${STORE}/settings`],
    ['cart', null],
    ['stock_movement', null],
    ['__proto__', null],
    ['toString', null],
  ])('%s → %s', (entity_type, expected) => {
    expect(href({ entity_type })).toBe(expected);
  });

  it.each([
    ['product_variant', 'product_id', `/${STORE}/catalog/${OTHER}`],
    ['customer_address', 'customer_id', `/${STORE}/customers/${OTHER}`],
    ['payment', 'order_id', `/${STORE}/orders/${OTHER}`],
    ['role_assignment', 'staff_user_id', `/roles?user=${OTHER}`],
  ])('%s is opened through %s in the body', (entity_type, field, expected) => {
    expect(href({ entity_type, after: { [field]: OTHER } })).toBe(expected);
    expect(href({ entity_type, before: { [field]: OTHER } })).toBe(expected);
    expect(href({ entity_type })).toBeNull();
    for (const bad of ['../../settings', '//evil.test', `${OTHER}/x`, 7, null, { id: OTHER }]) {
      expect(href({ entity_type, after: { [field]: bad } })).toBeNull();
    }
    expect(href({ entity_type, after: [{ [field]: OTHER }] })).toBeNull();
  });

  it('a segment template, which has no store, opens HQ Marketing', () => {
    expect(href({ entity_type: 'segment', store_id: null })).toBe('/marketing');
    expect(href({ entity_type: 'product', store_id: null })).toBeNull();
  });

  it('a deleted record has no page; a deleted image still has its product', () => {
    expect(href({ entity_type: 'campaign', action: 'campaign.delete' })).toBeNull();
    expect(
      href({ entity_type: 'segment', action: 'segment_template.delete', store_id: null }),
    ).toBeNull();
    expect(href({ action: 'product.media.delete' })).toBe(`/${STORE}/catalog/${PRODUCT}`);
    expect(
      href({
        entity_type: 'role_assignment',
        action: 'role_assignment.delete',
        before: { staff_user_id: OTHER },
      }),
    ).toBe(`/roles?user=${OTHER}`);
  });

  it('never from ids that are not uuids', () => {
    expect(href({ entity_id: '../../x' })).toBeNull();
    expect(href({ store_id: '/evil.test' })).toBeNull();
  });
});

describe('the bounded search', () => {
  const NEWEST = Date.parse('2026-11-13T12:00:00.000Z');
  const uuidOf = (index: number) => `90000000-0000-4000-8000-${String(index).padStart(12, '0')}`;
  /** Entry `index`, one second older than the one before; every seventh is `order.ship`. */
  const entry = (index: number, over: Partial<AuditEntry> = {}): AuditEntry => ({
    id: uuidOf(index),
    store_id: STORE,
    actor_id: PRODUCT,
    actor_type: 'staff',
    action: index % 7 === 0 ? 'order.ship' : 'order.place',
    entity_type: 'order',
    entity_id: PRODUCT,
    before: null,
    after: null,
    request_id: null,
    created_at: new Date(NEWEST - index * 1000).toISOString(),
    ...over,
  });
  const serving = (log: AuditEntry[]) =>
    vi.fn(async (query: Record<string, string | number>) => {
      const start = (Number(query['page']) - 1) * Number(query['limit']);
      return {
        ok: true as const,
        status: 200,
        data: { items: log.slice(start, start + Number(query['limit'])), total: log.length },
      };
    });

  it('reads at most 1,000 entries, newest first, one page after the other', async () => {
    const read = serving(Array.from({ length: 1500 }, (_, index) => entry(index)));
    const result = await searchAuditLog(
      parse('action=order.ship&order=asc&page=9'),
      read,
      isService,
    );
    if (!result.ok) throw new Error('refused');
    expect(SEARCH_LIMIT).toBe(1000);
    expect(read).toHaveBeenCalledTimes(10);
    expect(read.mock.calls.map(([query]) => query['page'])).toEqual([
      1, 2, 3, 4, 5, 6, 7, 8, 9, 10,
    ]);
    expect(read.mock.calls.every(([query]) => query['order'] === 'desc')).toBe(true);
    expect(result.data).toMatchObject({ looked: 1000, total: 1500 });
    expect(result.data.matches).toHaveLength(143);
  });

  it('continues from the oldest instant it read: nothing skipped, also within one millisecond', async () => {
    // Entries 995 to 1004 share a millisecond, so the limit cuts through them.
    const same = entry(995).created_at;
    const log = Array.from({ length: 1500 }, (_, index) =>
      entry(index, index >= 995 && index <= 1004 ? { created_at: same } : {}),
    );
    const first = await searchAuditLog(parse('action=order.ship'), serving(log), isService);
    if (!first.ok) throw new Error('refused');
    const cursor = first.data.continueFrom!;
    expect(first.data.oldest).toBe(same);
    expect(Date.parse(cursor)).toBe(Date.parse(same) + 1);

    const rest = log.filter((item) => item.created_at <= cursor);
    const second = await searchAuditLog(
      parse(`action=order.ship&before=${cursor}`),
      serving(rest),
      isService,
    );
    if (!second.ok) throw new Error('refused');
    expect(second.data.continueFrom).toBeNull();
    const found = new Set([...first.data.matches, ...second.data.matches].map((item) => item.id));
    expect(found.size).toBe(log.filter((item) => item.action === 'order.ship').length);
  });

  it('offers nothing to continue when it has looked at all of them', async () => {
    for (const size of [0, 30, 100, 999, 1000]) {
      const result = await searchAuditLog(
        parse('action=order.ship'),
        serving(Array.from({ length: size }, (_, index) => entry(index))),
        isService,
      );
      if (!result.ok) throw new Error('refused');
      expect(result.data).toMatchObject({ looked: size, total: size, continueFrom: null });
    }
  });

  it('only a short page is the end: a count that is behind its own rows does not end the search', async () => {
    const good = serving(Array.from({ length: 250 }, (_, index) => entry(index)));
    const read = vi.fn(async (query: Record<string, string | number>) => {
      const page = await good(query);
      return { ...page, data: { ...page.data, total: 200 } };
    });
    const result = await searchAuditLog(parse('action=order.ship'), read, isService);
    expect(result.ok && result.data.looked).toBe(250);
    // Exactly 1,000 in all: the count says there is no more, so nothing to continue.
    const full = await searchAuditLog(
      parse('action=order.ship'),
      serving(Array.from({ length: 1000 }, (_, index) => entry(index))),
      isService,
    );
    expect(full.ok && full.data.continueFrom).toBeNull();
    // 1,001: there is.
    const over = await searchAuditLog(
      parse('action=order.ship'),
      serving(Array.from({ length: 1001 }, (_, index) => entry(index))),
      isService,
    );
    expect(over.ok && over.data.continueFrom).not.toBeNull();
  });

  it('an entry written meanwhile repeats one, which is counted once', async () => {
    const log = Array.from({ length: 150 }, (_, index) => entry(index));
    const read = vi.fn(async (query: Record<string, string | number>) => {
      if (query['page'] === 2) log.unshift(entry(149, { id: uuidOf(9999) }));
      const start = (Number(query['page']) - 1) * 100;
      return {
        ok: true as const,
        status: 200,
        data: { items: log.slice(start, start + 100), total: log.length },
      };
    });
    const result = await searchAuditLog(parse('actor_kind=staff'), read, isService);
    if (!result.ok) throw new Error('refused');
    expect(result.data.looked).toBe(150);
    expect(new Set(result.data.matches.map((item) => item.id)).size).toBe(150);
  });

  it('tells a service account from a person, whatever name either has', async () => {
    const log = [
      entry(1),
      entry(2, { actor_id: SERVICE }),
      entry(3, { actor_type: 'system', actor_id: null }),
      entry(4, { actor_type: 'customer' }),
      entry(5, { actor_id: null }),
    ];
    const idsFor = async (kind: string) => {
      const result = await searchAuditLog(parse(`actor_kind=${kind}`), serving(log), isService);
      return result.ok ? result.data.matches.map((item) => item.id) : null;
    };
    expect(await idsFor('staff')).toEqual([uuidOf(1), uuidOf(5)]);
    expect(await idsFor('service')).toEqual([uuidOf(2)]);
    expect(await idsFor('system')).toEqual([uuidOf(3)]);
    expect(await idsFor('customer')).toEqual([uuidOf(4)]);
  });

  it('a failed page fails the search: half of it would read as the whole', async () => {
    const good = serving(Array.from({ length: 500 }, (_, index) => entry(index)));
    const read = vi.fn(async (query: Record<string, string | number>) =>
      query['page'] === 3
        ? { ok: false as const, status: 503, error: { code: 'unavailable', message: 'no' } }
        : good(query),
    );
    expect(await searchAuditLog(parse('action=order.ship'), read, isService)).toMatchObject({
      ok: false,
      status: 503,
    });
    expect(read).toHaveBeenCalledTimes(3);
  });
});
