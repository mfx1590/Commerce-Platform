/**
 * HQ › Finance's CSV exports and the payout totals (#870 item 2).
 *
 * Both exports are server actions — public POST endpoints — so they ask the **finance HQ section**
 * before anything is read, and these tests assert the accounting wrappers are not called at all
 * when the caller is refused. They also pin the shape of the files: only the operation's own query
 * keys sent back, every row with its own `currency`, and **no totals row anywhere**.
 *
 * `readPayoutTotals` is the summary's input, and the reason it exists: a figure labelled "all
 * payouts matching these filters" has to cover all of them, so it pages through the whole matched
 * set and shows nothing above the export cap.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { principals, type PrincipalKey } from './fixtures/principals';

vi.mock('server-only', () => ({}));

const principalOf = vi.hoisted(() => ({
  current: 'finance' as string,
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

const accounting = vi.hoisted(() => ({ listJournalLines: vi.fn(), listPayouts: vi.fn() }));
vi.mock('@/lib/api/accounting', () => accounting);

const { exportJournalLinesCsvAction, exportPayoutsCsvAction } =
  await import('@/app/actions/export-finance');
const { readPayoutTotals } = await import('@/lib/finance/payout-totals');
const { summarisePayouts } = await import('@/lib/finance');

const ENTITY = '00000000-0000-4000-8000-000000000011';
const STORE = '00000000-0000-4000-8000-000000000031';

const line = (id: string, currency: string) => ({
  id,
  legal_entity_id: ENTITY,
  store_id: STORE,
  journal: 'sales',
  entry_date: '2026-10-05',
  account_code: '1200',
  account_name: 'Accounts receivable — trade',
  debit_minor: 13665,
  credit_minor: 0,
  currency,
  source_event_id: '00000000-0000-4000-8000-00000000e001',
  source_topic: 'order.placed',
  reference_type: 'order',
  reference_id: '00000000-0000-4000-8000-00000000c001',
  posted_to_erp_at: null,
  erp_reference: null,
  created_at: '2026-10-05T10:00:01Z',
});

const payout = (id: string, currency: string, amount: number, status = 'reconciled') => ({
  id,
  legal_entity_id: ENTITY,
  provider: 'stripe',
  provider_payout_id: `po_${id.slice(-4)}`,
  currency,
  amount_minor: amount,
  arrival_date: '2026-10-08',
  status,
  line_count: 9,
  matched_count: 9,
  discrepancy_count: 0,
  posted_at: '2026-10-23T12:00:00Z',
  imported_at: '2026-10-23T12:00:00Z',
  reconciled_at: '2026-10-23T12:00:00Z',
});

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const pageOf = <T>(items: readonly T[], total: number) => ({
  ok: true as const,
  status: 200,
  data: { page: 1, limit: 100, total, items },
});

const page = <T>(items: readonly T[], total = items.length) => ({
  ok: true as const,
  status: 200,
  data: { page: 1, limit: 100, total, items },
});

beforeEach(() => {
  vi.clearAllMocks();
  principalOf.current = 'finance';
  principalOf.failure = null;
  accounting.listJournalLines.mockResolvedValue(
    page([line('00000000-0000-4000-8000-00000000a001', 'EUR')]),
  );
  accounting.listPayouts.mockResolvedValue(
    page([payout('00000000-0000-4000-8000-00000000d001', 'EUR', 276605)]),
  );
});

describe('the journal CSV', () => {
  it('writes the ledger columns, minor units as integers, each row with its currency', async () => {
    const result = await exportJournalLinesCsvAction(ENTITY, { journal: 'sales' });
    expect(result.status).toBe('success');
    if (result.status !== 'success') return;
    const [header, first] = result.data.csv.trim().split(/\r?\n/);
    expect(header).toBe(
      'id,entry_date,journal,account_code,account_name,debit_minor,credit_minor,currency,reference_type,reference_id,source_event_id,source_topic,posted_to_erp_at,erp_reference,store_id',
    );
    expect(first).toContain('13665');
    expect(first).toContain('EUR');
    // No formatted money anywhere: a ledger export is integers in minor units.
    expect(result.data.csv).not.toContain('136.65');
    expect(result.data.csv).not.toMatch(/total/i);
  });

  it('sends only the keys listJournalLines declares', async () => {
    await exportJournalLinesCsvAction(ENTITY, {
      from: '2026-10-01',
      to: '2026-10-31',
      currency: 'EUR',
      journal: 'sales',
      account_code: '1200',
      reference_type: 'order',
      source_event_id: '00000000-0000-4000-8000-00000000e001',
      erp: 'unposted',
      // Not declared: a crafted body must not widen the file or reach another entity's rows.
      legal_entity_id: '00000000-0000-4000-8000-0000000000ff',
      q: 'anything',
      limit: '100000',
    });
    expect(accounting.listJournalLines).toHaveBeenCalledWith(ENTITY, {
      from: '2026-10-01',
      to: '2026-10-31',
      currency: 'EUR',
      journal: 'sales',
      account_code: '1200',
      reference_type: 'order',
      source_event_id: '00000000-0000-4000-8000-00000000e001',
      erp: 'unposted',
      page: 1,
      limit: 100,
    });
  });

  it('refuses a legal entity that is not a uuid, before any read', async () => {
    expect(await exportJournalLinesCsvAction('../x', {})).toMatchObject({ status: 'error' });
    expect(accounting.listJournalLines).not.toHaveBeenCalled();
  });
});

describe('the payouts CSV', () => {
  it('writes the reconciliation columns and no totals row', async () => {
    const result = await exportPayoutsCsvAction(ENTITY, { status: 'reconciled' });
    expect(result.status).toBe('success');
    if (result.status !== 'success') return;
    const lines = result.data.csv.trim().split(/\r?\n/);
    expect(lines[0]).toBe(
      'id,provider,provider_payout_id,currency,amount_minor,arrival_date,status,line_count,matched_count,discrepancy_count,posted_at,imported_at,reconciled_at',
    );
    expect(lines).toHaveLength(2); // the header and the one payout — nothing else
    expect(lines[1]).toContain('276605');
  });

  it('sends only the keys listPayouts declares — and never a currency', async () => {
    await exportPayoutsCsvAction(ENTITY, {
      from: '2026-10-01',
      to: '2026-10-31',
      status: 'discrepant',
      provider: 'stripe',
      // `listPayouts` declares no currency: sending one would be a 400.
      currency: 'EUR',
    });
    expect(accounting.listPayouts).toHaveBeenCalledWith(ENTITY, {
      from: '2026-10-01',
      to: '2026-10-31',
      status: 'discrepant',
      provider: 'stripe',
      page: 1,
      limit: 100,
    });
  });
});

describe('both exports are gated before they read', () => {
  it.each(['storeAdmin', 'operations', 'analyst', 'support'] as const)(
    'refuses %s with zero accounting calls',
    async (role) => {
      principalOf.current = role;
      for (const result of [
        await exportJournalLinesCsvAction(ENTITY, {}),
        await exportPayoutsCsvAction(ENTITY, {}),
      ]) {
        expect(result.status).toBe('error');
        if (result.status === 'error') expect(result.refusal?.status).toBe(403);
      }
      expect(accounting.listJournalLines).not.toHaveBeenCalled();
      expect(accounting.listPayouts).not.toHaveBeenCalled();
    },
  );

  it('refuses an ended session with zero accounting calls', async () => {
    principalOf.failure = { status: 401 };
    expect(await exportPayoutsCsvAction(ENTITY, {})).toMatchObject({ status: 'error' });
    expect(accounting.listPayouts).not.toHaveBeenCalled();
  });
});

describe('readPayoutTotals — the whole matched set, or no figure', () => {
  it('totals a two-page result IN FULL, not the page on screen', async () => {
    const first = Array.from({ length: 100 }, (_, i) =>
      payout(`00000000-0000-4000-8000-0000000${String(i).padStart(5, '0')}`, 'EUR', 100),
    );
    const second = [
      payout('00000000-0000-4000-8000-00000000f001', 'EUR', 50),
      payout('00000000-0000-4000-8000-00000000f002', 'JPY', 41200, 'imported'),
    ];
    accounting.listPayouts
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        data: { page: 1, limit: 100, total: 102, items: first },
      })
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        data: { page: 2, limit: 100, total: 102, items: second },
      });

    // The page on screen asked for 25 rows; the totals ignore that entirely.
    const totals = await readPayoutTotals(ENTITY, { page: 3, limit: 25, status: 'reconciled' });
    expect(totals.kind).toBe('totals');
    if (totals.kind !== 'totals') return;
    expect(totals.total).toBe(102);
    expect(totals.payouts).toHaveLength(102);
    // Paging of its own, and the screen's page/limit never forwarded.
    expect(accounting.listPayouts).toHaveBeenNthCalledWith(1, ENTITY, {
      status: 'reconciled',
      page: 1,
      limit: 100,
    });
    expect(accounting.listPayouts).toHaveBeenCalledTimes(2);

    expect(summarisePayouts(totals.payouts)).toEqual([
      {
        currency: 'EUR',
        count: 101,
        imported: 0,
        reconciled: 101,
        discrepant: 0,
        other: 0,
        amount_minor: 10050,
      },
      {
        currency: 'JPY',
        count: 1,
        imported: 1,
        reconciled: 0,
        discrepant: 0,
        other: 0,
        other: 0,
        amount_minor: 41200,
      },
    ]);
  });

  it('above the cap it reads ONCE and offers no figure at all', async () => {
    accounting.listPayouts.mockResolvedValue({
      ok: true,
      status: 200,
      data: { page: 1, limit: 100, total: 5000, items: [] },
    });
    const totals = await readPayoutTotals(ENTITY, {});
    expect(totals).toEqual({ kind: 'over-cap', total: 5000, cap: 1000 });
    // One read, not fifty: the first answer carries the total.
    expect(accounting.listPayouts).toHaveBeenCalledTimes(1);
  });

  it('a row repeated across a page shift is NOT counted twice — no figure at all', async () => {
    /*
     * The #1017 BLOCK. The service orders payouts by arrival_date, provider_payout_id; a re-import
     * between two reads can insert a row before the page boundary, so page 2 begins with the row
     * page 1 ended on. Offset paging then counts it twice under a label that says "All 250".
     */
    const first = Array.from({ length: 100 }, (_, i) => payout(id(i), 'EUR', 100));
    // page 2 repeats the last row of page 1 and holds one new one: 101 rows read, 100 distinct.
    const second = [payout(id(99), 'EUR', 100), payout(id(200), 'EUR', 7)];
    accounting.listPayouts
      .mockResolvedValueOnce(pageOf(first, 102))
      .mockResolvedValueOnce(pageOf(second, 102));

    const totals = await readPayoutTotals(ENTITY, {});
    // 101 unique of a promised 102: the set moved, so there is no honest figure to show.
    expect(totals).toEqual({ kind: 'changed', total: 102, counted: 101 });
  });

  it('a row that disappears mid-read gives no figure either', async () => {
    const first = Array.from({ length: 100 }, (_, i) => payout(id(i), 'EUR', 100));
    accounting.listPayouts
      .mockResolvedValueOnce(pageOf(first, 102))
      // The deletion lands between the reads: the service now reports 101 and page 2 is short.
      .mockResolvedValueOnce(pageOf([payout(id(200), 'EUR', 7)], 101));

    expect(await readPayoutTotals(ENTITY, {})).toMatchObject({ kind: 'changed', total: 102 });
  });

  it('every page’s rows reach the summary, not just the first page’s', async () => {
    // The second of the two tests the "first page only" mutation must redden (#1017 review): this
    // one is about the SUMMARY, the one above about the rows read.
    const first = Array.from({ length: 100 }, (_, i) => payout(id(i), 'EUR', 100));
    const second = [payout(id(200), 'JPY', 41200, 'imported')];
    accounting.listPayouts
      .mockResolvedValueOnce(pageOf(first, 101))
      .mockResolvedValueOnce(pageOf(second, 101));

    const totals = await readPayoutTotals(ENTITY, {});
    expect(totals.kind).toBe('totals');
    if (totals.kind !== 'totals') return;
    const summary = summarisePayouts(totals.payouts);
    // A JPY row that only exists on page 2 — dropping page 2 loses a whole currency.
    expect(summary.map((row) => row.currency)).toEqual(['EUR', 'JPY']);
    expect(summary[1]?.amount_minor).toBe(41200);
  });

  it('a failed read is reported as failed, never as a total of what arrived', async () => {
    accounting.listPayouts.mockResolvedValue({
      ok: false,
      status: 503,
      error: { code: 'unavailable', message: 'accounting is down' },
    });
    expect(await readPayoutTotals(ENTITY, {})).toMatchObject({ kind: 'failed', status: 503 });
  });
});
