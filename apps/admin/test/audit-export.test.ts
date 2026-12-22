/**
 * What the audit export may hold, and that it is whole or refused (#870, follow-ups to #896).
 *
 * The allow-list is pinned EXACTLY: this file leaves the building, so a new value in it has to be a decision
 * somebody makes here, and never a side effect of showing one more field on the screen.
 */
import { describe, expect, it, vi } from 'vitest';
import type { AdminComponents } from '@/lib/api/admin-client';
import {
  EXPORT_COLUMNS,
  EXPORT_ENTRY_CAP,
  EXPORT_VALUE_FIELDS,
  exportCsv,
  isExportField,
  readForExport,
} from '@/lib/audit/export';
import { parseAuditQuery } from '@/lib/audit/query';
import { SAFE_VALUE_FIELDS } from '@/lib/audit/redaction';

type AuditEntry = AdminComponents['AuditEntry'];

const MARKER = 'LEAKED-BODY-MARKER';
const STORE = '00000000-0000-4000-8000-000000000031';
const ADA = '00000000-0000-4000-8000-000000000044';
const SERVICE = '00000000-0000-4000-8000-000000000061';
const PRODUCT = '30000000-0000-4000-8000-000000000201';
const isServiceAccount = (id: string) => id === SERVICE;

const lookups = {
  isServiceAccount,
  stores: new Map([[STORE, 'Brand A (brand-a)']]),
  staff: new Map([
    [
      ADA,
      {
        id: ADA,
        email: `ada-${MARKER}@example.test`,
        display_name: 'Ada Lovelace',
        status: 'active' as const,
        last_login_at: null,
      },
    ],
  ]),
};

const entry = (over: Partial<AuditEntry> = {}): AuditEntry => ({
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
  created_at: '2026-11-13T16:30:05.123Z',
  ...over,
});

/** The lines as objects. None of the cells in these tests holds a comma, a quote or a line break. */
const linesOf = (entries: AuditEntry[], zone = 'UTC') =>
  exportCsv(entries, lookups, zone)
    .trimEnd()
    .split('\r\n')
    .slice(1)
    .map((line) =>
      Object.fromEntries(line.split(',').map((value, index) => [EXPORT_COLUMNS[index], value])),
    );

describe('what may be in the file', () => {
  it('the values allowed are exactly these', () => {
    expect(EXPORT_VALUE_FIELDS).toEqual({
      product: ['title', 'handle', 'status'],
      product_variant: [
        'sku',
        'title',
        'inventory_quantity',
        'allow_backorder',
        'manage_inventory',
      ],
      product_category: ['name', 'handle'],
      order: [
        'status',
        'payment_status',
        'fulfillment_status',
        'display_id',
        'total_minor',
        'currency',
        'line_count',
        'payment_provider',
        'line_item_id',
        'from_quantity',
        'to_quantity',
        'lines',
        'refund_ids',
        'return_id',
        'exchanged_order_id',
        'reason_code',
        'note_present',
      ],
      payment: [
        'status',
        'amount_minor',
        'authorized_minor',
        'fee_minor',
        'partial',
        'captured_at',
      ],
      promotion: ['type', 'status', 'starts_at', 'ends_at', 'usage_limit', 'stackable'],
      customer: ['status', 'customer_group_id', 'requested_at'],
      price_list: ['type', 'status', 'priority'],
      campaign: ['status', 'type'],
      segment: ['status'],
      product_feed: ['status', 'format'],
      stock_movement: ['reason', 'delta', 'warehouse_id', 'stock_item_id'],
      role_assignment: ['relation', 'object_type', 'object_id'],
      staff_user: ['status'],
    });
  });

  it('every one of them is on the screen’s list too, and survives NEVER_SHOW', () => {
    for (const [type, fields] of Object.entries(EXPORT_VALUE_FIELDS)) {
      for (const field of fields) {
        expect(SAFE_VALUE_FIELDS[type]).toContain(field);
        expect([type, field, isExportField(type, field)]).toEqual([type, field, true]);
      }
    }
  });

  it.each([
    ['promotion', 'code'],
    ['promotion', 'name'],
    ['campaign', 'name'],
    ['segment', 'name'],
    ['price_list', 'name'],
    ['product_feed', 'name'],
    ['product', 'subtitle'],
    ['order', 'reason'],
    ['customer', 'email'],
    ['staff_user', 'email'],
    ['store_api_key', 'key'],
    ['__proto__', 'title'],
    ['product', 'toString'],
  ])('the value of %s.%s is withheld, and its name is not', (entity_type, field) => {
    const csv = exportCsv(
      [entry({ entity_type, before: { [field]: MARKER }, after: { [field]: `${MARKER}-2` } })],
      lookups,
      'UTC',
    );
    expect(csv).not.toContain(MARKER);
    expect(csv).toContain(`,${field},,,withheld,`);
  });

  it('no shape of body gets a marker into the file', () => {
    const deep = { a: [{ b: MARKER }], [MARKER]: MARKER };
    const bodies: unknown[] = [
      { settings: deep, psp_account_id: MARKER, api_token: MARKER },
      { title: deep },
      { title: [MARKER] },
      { lines: [{ line_item_id: MARKER, quantity: 1, note: MARKER }] },
      { lines: [{ quantity: MARKER }] },
      { refund_ids: [{ id: MARKER }] },
      { changed_fields: [`note: ${MARKER}`, { x: MARKER }, 'email'] },
      { [`${MARKER} as a key`]: 1 },
      [{ title: MARKER }],
      MARKER,
    ];
    for (const entity_type of ['product', 'order', 'customer', 'unheard_of', '__proto__']) {
      for (const body of bodies) {
        for (const [before, after] of [
          [null, body],
          [body, null],
          [{}, body],
        ]) {
          const csv = exportCsv(
            [entry({ entity_type, before, after } as Partial<AuditEntry>)],
            lookups,
            'UTC',
          );
          expect(csv).not.toContain(MARKER);
        }
      }
    }
  });

  it('never a staff email; a customer who acted is neither named nor identified', () => {
    const csv = exportCsv([entry()], lookups, 'UTC');
    expect(csv).toContain('Ada Lovelace');
    expect(csv).not.toContain('@');
    const [line] = linesOf([entry({ actor_type: 'customer' })]);
    expect(line).toMatchObject({ actor: 'Customer', actor_kind: 'customer', actor_id: '' });
  });
});

describe('the lines', () => {
  it('has exactly these columns', () => {
    expect(exportCsv([], lookups, 'UTC')).toBe(
      'time_utc,time_local,time_zone,store,store_id,actor,actor_kind,actor_id,action,entity_type,entity_id,field,before,after,value_state,request_id,entry_id\r\n',
    );
  });

  it('one line per changed field, each with the whole entry', () => {
    const lines = linesOf(
      [
        entry({
          before: { title: 'Classic T', subtitle: 'x', status: 'draft' },
          after: { title: 'Classic Tee', subtitle: 'y', status: 'draft' },
        }),
      ],
      'Asia/Tokyo',
    );
    expect(lines).toHaveLength(2);
    const common = {
      time_utc: '2026-11-13T16:30:05.123Z',
      time_local: '2026-11-14T01:30:05+09:00',
      time_zone: 'Asia/Tokyo',
      store: 'Brand A (brand-a)',
      store_id: STORE,
      actor: 'Ada Lovelace',
      actor_kind: 'staff',
      actor_id: ADA,
      action: 'product.update',
      entity_type: 'product',
      entity_id: PRODUCT,
      request_id: 'req_abc',
      entry_id: '90000000-0000-4000-8000-000000000001',
    };
    expect(lines[0]).toEqual({
      ...common,
      field: 'subtitle',
      before: '',
      after: '',
      value_state: 'withheld',
    });
    expect(lines[1]).toEqual({
      ...common,
      field: 'title',
      before: 'Classic T',
      after: 'Classic Tee',
      value_state: 'shown',
    });
  });

  it('an entry with no fields still has its line, and an organization-level one says so', () => {
    const lines = linesOf([entry({ before: null, after: null, store_id: null, request_id: null })]);
    expect(lines).toHaveLength(1);
    expect(lines[0]).toMatchObject({
      store: 'organization',
      store_id: '',
      field: '',
      value_state: '',
    });
  });

  it('the local time tells the two 02:30s of the night the clocks go back apart', () => {
    const times = [
      '2026-10-25T00:30:00.000Z',
      '2026-10-25T01:30:00.000Z',
      '2026-03-29T01:00:00.000Z',
    ].map((created_at) => linesOf([entry({ created_at })], 'Europe/Rome')[0]!['time_local']);
    expect(times).toEqual([
      '2026-10-25T02:30:00+02:00',
      '2026-10-25T02:30:00+01:00',
      '2026-03-29T03:00:00+02:00',
    ]);
  });

  it('"not recorded" is empty, and a recorded null is the word none', () => {
    const [ship] = linesOf([
      entry({ entity_type: 'order', before: {}, after: { status: 'shipped' } }),
    ]);
    expect(ship).toMatchObject({ before: '', after: 'shipped', value_state: 'shown' });
    const [ends] = linesOf([
      entry({ entity_type: 'promotion', before: { ends_at: null }, after: { ends_at: '2026' } }),
    ]);
    expect(ends).toMatchObject({ before: 'none', after: '2026', value_state: 'shown' });
  });

  it('a stock change of -5 stays a number, and a formula does not stay a formula', () => {
    const [moved] = linesOf([
      entry({ entity_type: 'stock_movement', after: { delta: -5 }, before: null }),
    ]);
    expect(moved!['after']).toBe('-5');
    for (const typed of ['=1+1', '+1', '@SUM(A1)', '-5+cmd', '-', '-1e9']) {
      const [line] = linesOf([entry({ before: { title: 'x' }, after: { title: typed } })]);
      expect(line!['after']).toBe(`'${typed}`);
    }
    const csv = exportCsv(
      [entry({ after: { title: '=HYPERLINK("x","y")' }, request_id: '=1+1' })],
      lookups,
      'UTC',
    );
    expect(csv).toContain(`"'=HYPERLINK(""x"",""y"")"`);
    expect(csv).toContain(",'=1+1,");
  });

  it('a staff list that was not read to its end says so, and does not call anyone unknown', () => {
    const csv = exportCsv(
      [entry({ actor_id: PRODUCT })],
      { ...lookups, staffIncomplete: true },
      'UTC',
    );
    expect(csv).toContain(`,Name not read (30000000),staff,${PRODUCT},`);
    expect(csv).not.toContain('Unknown staff');
  });

  it('tells a service account, the system and an unnamed person apart', () => {
    const lines = linesOf([
      entry({ actor_id: SERVICE }),
      entry({ actor_type: 'system', actor_id: null }),
      entry({ actor_id: PRODUCT }),
    ]);
    expect(lines.map((line) => [line['actor_kind'], line['actor']])).toEqual([
      ['service', 'Unknown staff (00000000)'],
      ['system', 'System'],
      ['staff', 'Unknown staff (30000000)'],
    ]);
  });
});

describe('whole, or refused', () => {
  const logOf = (size: number) =>
    Array.from({ length: size }, (_, index) =>
      entry({
        id: `e${index}`,
        action: index % 2 === 0 ? 'product.update' : 'product.create',
        created_at: new Date(Date.UTC(2026, 10, 13) - index * 1000).toISOString(),
      }),
    );
  const serving = (log: AuditEntry[], onPage?: (page: number) => void) =>
    vi.fn(async (query: Record<string, string | number>) => {
      onPage?.(Number(query['page']));
      const start = (Number(query['page']) - 1) * 100;
      return {
        ok: true as const,
        status: 200,
        data: { items: log.slice(start, start + 100), total: log.length },
      };
    });
  const read = (search: string, page: ReturnType<typeof serving>) =>
    readForExport(parseAuditQuery(new URLSearchParams(search)), page, isServiceAccount);

  it('reads every page, whatever page the screen was on, and drops a search’s cursor', async () => {
    const page = serving(logOf(250));
    const result = await read(
      'page=3&limit=20&action=product.update&before=2026-11-01T00:00:00.000Z',
      page,
    );
    expect(page.mock.calls.map(([query]) => [query['page'], query['limit']])).toEqual([
      [1, 100],
      [2, 100],
      [3, 100],
    ]);
    expect(page.mock.calls[0]![0]).not.toHaveProperty('to');
    expect(result.ok && result.data.length).toBe(125);
    expect(result.ok && result.data.every((item) => item.action === 'product.update')).toBe(true);
  });

  it('is in the order chosen, and always read newest first', async () => {
    const page = serving(logOf(150));
    const result = await read('order=asc', page);
    expect(page.mock.calls.every(([query]) => query['order'] === 'desc')).toBe(true);
    expect(result.ok && [result.data[0]!.id, result.data.at(-1)!.id]).toEqual(['e149', 'e0']);
  });

  it('exactly the cap is exported; one more is refused after a single read, with the numbers', async () => {
    const whole = await read('', serving(logOf(EXPORT_ENTRY_CAP)));
    expect(whole.ok && whole.data.length).toBe(5000);

    const page = serving(logOf(EXPORT_ENTRY_CAP + 1));
    const refused = await read('', page);
    expect(page).toHaveBeenCalledTimes(1);
    expect(refused).toMatchObject({
      ok: false,
      status: 422,
      error: { code: 'export_too_large', details: { total: 5001, cap: 5000 } },
    });
    expect(!refused.ok && refused.error.message).toContain('5,001');
  });

  it('entries written meanwhile neither repeat nor push any out', async () => {
    for (const size of [200, 250, EXPORT_ENTRY_CAP]) {
      const log = logOf(size);
      const result = await read(
        '',
        serving(log, (page) => {
          if (page === 2) log.unshift(entry({ id: 'new-1' }), entry({ id: 'new-2' }));
        }),
      );
      if (!result.ok) throw new Error(`refused at ${size}`);
      const ids = result.data.map((item) => item.id);
      expect(new Set(ids).size).toBe(ids.length);
      expect(ids.filter((id) => id.startsWith('e'))).toHaveLength(size);
    }
  });

  // The #1005 review's trace: `created_at` is a transaction's start, so a slow one commits BELOW the newest entries.
  const landing = (log: AuditEntry[], at: number, size: number) =>
    log.splice(
      at,
      0,
      ...Array.from({ length: size }, (_, index) =>
        entry({ id: `late-${index}`, created_at: log[at]!.created_at }),
      ),
    );

  it('a batch that lands in the middle of the log pushes nobody out of the file', async () => {
    const log = logOf(950);
    const result = await read(
      '',
      serving(log, (page) => {
        if (page === 2) landing(log, 150, 300);
      }),
    );
    if (!result.ok) throw new Error('refused');
    const ids = new Set(result.data.map((item) => item.id));
    expect(ids.size).toBe(result.data.length);
    for (let index = 0; index < 950; index += 1) expect(ids).toContain(`e${index}`);
  });

  it('near the cap, a batch too large to read past is a refusal: the new entries must not make up the number', async () => {
    const log = logOf(4950);
    const page = serving(log, (number) => {
      if (number === 2) landing(log, 150, 300);
    });
    expect(await read('', page)).toMatchObject({
      ok: false,
      status: 409,
      error: { code: 'export_incomplete' },
    });
    expect(page).toHaveBeenCalledTimes(52);
  });

  it('only a short page is the end: a count that is behind its own rows does not end the read', async () => {
    const good = serving(logOf(250));
    const page = vi.fn(async (query: Record<string, string | number>) => {
      const result = await good(query);
      return { ...result, data: { ...result.data, total: 200 } };
    });
    const result = await read('', page);
    expect(result.ok && result.data.length).toBe(250);
  });

  it('fewer than the API counted is refused, not written as if it were all', async () => {
    const log = logOf(250);
    const page = serving(log);
    page.mockImplementationOnce(async () => ({
      ok: true as const,
      status: 200,
      data: { items: log.slice(0, 100), total: 260 },
    }));
    expect(await read('', page)).toMatchObject({
      ok: false,
      status: 409,
      error: { code: 'export_incomplete', details: { read: 250, expected: 260 } },
    });
  });

  it('a failed page in the middle is that failure', async () => {
    const good = serving(logOf(500));
    const page = vi.fn(async (query: Record<string, string | number>) =>
      query['page'] === 3
        ? { ok: false as const, status: 503, error: { code: 'unavailable', message: 'no' } }
        : good(query),
    );
    expect(
      await readForExport(parseAuditQuery(new URLSearchParams()), page, isServiceAccount),
    ).toMatchObject({ ok: false, status: 503 });
    expect(page).toHaveBeenCalledTimes(3);
  });
});
