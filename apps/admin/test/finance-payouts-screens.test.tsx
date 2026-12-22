/**
 * HQ › Finance part 2 (#851): payouts and their reconciliation in the payout's own currency (JPY
 * whole yen), each line's verdict and difference, the ERP mapping gaps, and parked events that
 * point at the order whose `order.placed` is missing.
 */
import { render, screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import {
  ErpStatusPanel,
  ParkedEventsPanel,
  PayoutDetailPanel,
  PayoutsPanel,
} from '@/app/(hq)/finance/payout-panels';
import type { Payout, PayoutDetail } from '@/lib/api/accounting-client';
import { readFinanceView } from '@/lib/finance';
// The panels now render the CSV buttons, whose client module reaches the export action —
// and through it `@/lib/api/accounting`, which is `server-only` (#870 item 2).
vi.mock('server-only', () => ({}));

const BRAND_D = '00000000-0000-4000-8000-0000000000d1';
const STORE_D = '9f3c3c2a-42a5-4903-bb1d-fd47e4f6324e';
const PAYOUT = '00000000-0000-4000-8000-00000000d001';

const payout: Payout = {
  id: PAYOUT,
  legal_entity_id: BRAND_D,
  provider: 'stripe',
  provider_payout_id: 'po_fixture_le_brand_d_01',
  currency: 'JPY',
  amount_minor: 4460,
  arrival_date: '2026-11-15',
  status: 'discrepant',
  line_count: 3,
  matched_count: 1,
  discrepancy_count: 2,
  posted_at: null,
  imported_at: '2026-11-15T09:00:00Z',
  reconciled_at: null,
};

const EUR_PAYOUT = '00000000-0000-4000-8000-00000000d0e1';

describe('PayoutsPanel', () => {
  const view = readFinanceView({ entity: BRAND_D, tab: 'payouts', status: 'discrepant' });

  it('JPY payout in whole yen, status and reconciliation counts, a link to the payout', () => {
    render(<PayoutsPanel page={{ page: 1, limit: 20, total: 1, items: [payout] }} view={view} />);
    const row = screen.getByRole('row', { name: /po_fixture_le_brand_d_01/ });
    expect(within(row).getByText(/^(JP)?¥4,460$/)).toBeInTheDocument();
    expect(row).not.toHaveTextContent('¥44.60');
    expect(within(row).getByText('discrepant')).toBeInTheDocument();
    expect(within(row).getByText('1 / 3')).toBeInTheDocument();
    expect(within(row).getByText('not yet')).toBeInTheDocument();
    expect(within(row).getByRole('link', { name: 'po_fixture_le_brand_d_01' })).toHaveAttribute(
      'href',
      `/finance/payouts/${PAYOUT}?entity=${BRAND_D}`,
    );
  });

  it('pages keep the payout filters', () => {
    render(<PayoutsPanel page={{ page: 1, limit: 1, total: 2, items: [payout] }} view={view} />);
    const next = new URL(
      screen.getByRole('link', { name: 'Next' }).getAttribute('href') ?? '',
      'http://x',
    );
    expect(Object.fromEntries(next.searchParams)).toEqual({
      entity: BRAND_D,
      tab: 'payouts',
      status: 'discrepant',
      page: '2',
    });
  });

  it('no payouts is said', () => {
    render(<PayoutsPanel page={{ page: 1, limit: 20, total: 0, items: [] }} view={view} />);
    expect(screen.getByRole('status')).toHaveTextContent('No payouts match these filters.');
  });

  it('offers 25 / 50 / 100 rows and keeps the filters, starting over at page 1', async () => {
    render(<PayoutsPanel page={{ page: 1, limit: 20, total: 1, items: [payout] }} view={view} />);
    const sizes = screen.getByRole('navigation', { name: 'Payout rows per page' });
    const fifty = within(sizes).getByRole('link', { name: '50' });
    const url = new URL(fifty.getAttribute('href') ?? '', 'http://x');
    expect(url.searchParams.get('limit')).toBe('50');
    expect(url.searchParams.get('page')).toBe('1');
    expect(url.searchParams.get('status')).toBe('discrepant');
    expect(url.searchParams.get('entity')).toBe(BRAND_D);
  });

  it('offers the CSV export (no personal data in these columns)', () => {
    render(<PayoutsPanel page={{ page: 1, limit: 20, total: 1, items: [payout] }} view={view} />);
    expect(screen.getByRole('button', { name: /Export CSV/i })).toBeInTheDocument();
  });

  it('totals the WHOLE matched set per currency, names the scope, and never sums across', () => {
    const eur = { ...payout, id: EUR_PAYOUT, currency: 'EUR', amount_minor: 276605 };
    render(
      <PayoutsPanel
        page={{ page: 1, limit: 20, total: 2, items: [payout] }}
        view={view}
        totals={{ kind: 'totals', total: 2, payouts: [payout, eur] }}
      />,
    );
    const summary = screen.getByRole('region', { name: 'Payout totals' });
    // The scope is in words, and it is the matched set — not the one row on screen.
    expect(summary).toHaveTextContent('All 2 payouts matching these filters');
    // Which field is summed, in the contract's own name, and what it means.
    expect(summary).toHaveTextContent('amount_minor');
    expect(summary).toHaveTextContent(/what reached the bank/i);
    // One line per currency: ¥4,460 and €2,766.05. Their sum (281065 minor of nothing) appears nowhere.
    expect(summary).toHaveTextContent(/¥4,460/);
    expect(summary).toHaveTextContent(/€2,766.05/);
    expect(summary).not.toHaveTextContent('2,810.65');
    expect(summary).not.toHaveTextContent('281065');
    expect(within(summary).getAllByRole('listitem')).toHaveLength(2);
  });

  it('a set that moved under the reads shows NO figure and offers a reload', () => {
    // The #1017 BLOCK, at the screen: a repeated or missing row must not become a number.
    render(
      <PayoutsPanel
        page={{ page: 1, limit: 20, total: 102, items: [payout] }}
        view={view}
        totals={{ kind: 'changed', total: 102, counted: 101 }}
      />,
    );
    expect(screen.queryByRole('region', { name: 'Payout totals' })).toBeNull();
    expect(screen.getByRole('status')).toHaveTextContent(
      /changed while they were being totalled \(101 counted of 102\).*reload/i,
    );
  });

  it('a status the contract does not name is shown as "other", so the counts add up', () => {
    render(
      <PayoutsPanel
        page={{ page: 1, limit: 20, total: 2, items: [payout] }}
        view={view}
        totals={{
          kind: 'totals',
          total: 2,
          payouts: [payout, { ...payout, id: EUR_PAYOUT, status: 'something_new' as never }],
        }}
      />,
    );
    const summary = screen.getByRole('region', { name: 'Payout totals' });
    expect(summary).toHaveTextContent('1 other');
  });

  it('above the cap it shows NO figure and says what to do', () => {
    render(
      <PayoutsPanel
        page={{ page: 1, limit: 20, total: 5000, items: [payout] }}
        view={view}
        totals={{ kind: 'over-cap', total: 5000, cap: 1000 }}
      />,
    );
    expect(screen.queryByRole('region', { name: 'Payout totals' })).toBeNull();
    expect(screen.getByRole('status')).toHaveTextContent(
      /More than 1,000 payouts match \(5,000\): narrow the period to see totals/,
    );
  });

  it('a failed totals read says so instead of totalling what arrived', () => {
    render(
      <PayoutsPanel
        page={{ page: 1, limit: 20, total: 1, items: [payout] }}
        view={view}
        totals={{ kind: 'failed', status: 503, error: { code: 'unavailable', message: 'down' } }}
      />,
    );
    expect(screen.queryByRole('region', { name: 'Payout totals' })).toBeNull();
    expect(screen.getByRole('status')).toHaveTextContent('The totals could not be read');
  });
});

describe('PayoutDetailPanel', () => {
  const detail: PayoutDetail = {
    ...payout,
    lines: {
      page: 1,
      limit: 20,
      total: 3,
      items: [
        {
          id: '00000000-0000-4000-8000-00000000f001',
          provider_txn_id: 'txn_fixture_match',
          kind: 'charge',
          provider_reference: 'pi_fixture_ok',
          amount_minor: 1980,
          fee_minor: 70,
          net_minor: 1910,
          currency: 'JPY',
          available_on: '2026-11-14',
          matched_reference_type: 'payment',
          matched_reference_id: '00000000-0000-4000-8000-00000000b001',
          match_status: 'matched',
          difference_minor: 0,
        },
        {
          id: '00000000-0000-4000-8000-00000000f002',
          provider_txn_id: 'txn_fixture_fee',
          kind: 'charge',
          provider_reference: 'pi_fixture_fee',
          amount_minor: 2480,
          fee_minor: 95,
          net_minor: 2385,
          currency: 'JPY',
          available_on: '2026-11-14',
          matched_reference_type: 'payment',
          matched_reference_id: '00000000-0000-4000-8000-00000000b002',
          match_status: 'fee_mismatch',
          difference_minor: 8,
        },
        {
          id: '00000000-0000-4000-8000-00000000f003',
          provider_txn_id: 'txn_fixture_unknown',
          kind: 'charge',
          provider_reference: null,
          amount_minor: 500,
          fee_minor: 0,
          net_minor: 500,
          currency: 'JPY',
          available_on: null,
          matched_reference_type: null,
          matched_reference_id: null,
          match_status: 'unmatched',
          difference_minor: 500,
        },
      ],
    },
  };

  it('each line: amount, fee, net in yen; the verdict in words; the difference only when not zero', () => {
    render(<PayoutDetailPanel payout={detail} entity={BRAND_D} />);
    expect(screen.getByText(/1 of 3 lines matched, 2 not/)).toBeInTheDocument();
    const lines = screen.getByRole('table', { name: 'Payout lines' });
    const fee = within(lines).getByRole('row', { name: /txn_fixture_fee/ });
    expect(within(fee).getByText('Fee differs')).toBeInTheDocument();
    expect(within(fee).getByText(/^(JP)?¥95$/)).toBeInTheDocument();
    expect(within(fee).getByText(/^(JP)?¥8$/)).toBeInTheDocument();
    const unknown = within(lines).getByRole('row', { name: /txn_fixture_unknown/ });
    expect(within(unknown).getByText('No ledger entry')).toBeInTheDocument();
    expect(within(unknown).getByText('—')).toBeInTheDocument();
    const ok = within(lines).getByRole('row', { name: /txn_fixture_match/ });
    expect(within(ok).getByText('Matched')).toBeInTheDocument();
    expect(within(ok).getByText(/payment/)).toHaveTextContent('payment 00000000');
  });
});

describe('payout-level reasons (#865)', () => {
  const allMatched: PayoutDetail = {
    ...payout,
    status: 'discrepant',
    line_count: 1,
    matched_count: 1,
    discrepancy_count: 0,
    lines: { page: 1, limit: 20, total: 0, items: [] },
  };

  it('discrepant with every line matched: says the reason is outside the lines, not in this API', () => {
    render(<PayoutDetailPanel payout={allMatched} entity={BRAND_D} />);
    const note = screen.getByRole('note', { name: 'Payout-level reasons' });
    // Said plainly: the reasons are not available yet — never read as "there is no reason".
    expect(note).toHaveTextContent('Why this payout is discrepant is not available yet.');
    expect(note).toHaveTextContent('Every line above matched, so the reason is at payout level');
    expect(note).toHaveTextContent('CONTRACT CHANGE #865');
    expect(note).toHaveTextContent('No reason shown here does not mean there is none.');
  });

  it('a reconciled payout has no such note', () => {
    render(
      <PayoutDetailPanel
        payout={{ ...allMatched, status: 'reconciled', reconciled_at: '2026-11-15T10:00:00Z' }}
        entity={BRAND_D}
      />,
    );
    expect(screen.queryByRole('note', { name: 'Payout-level reasons' })).toBeNull();
  });
});

describe('the ops view', () => {
  it('ERP: unmapped account codes are an alert; posting progress in counts', () => {
    render(
      <ErpStatusPanel
        status={{
          legal_entity_id: BRAND_D,
          odoo_company_id: null,
          chart: { accounts: 12, mapped: 10, unmapped_codes: ['4010', '6100'] },
          entries: 4,
          posted_entries: 0,
          unposted_entries: 4,
          oldest_unposted_entry_date: '2026-11-13',
          last_posted_at: null,
        }}
      />,
    );
    const erp = screen.getByRole('region', { name: 'ERP sync' });
    expect(erp).toHaveTextContent('not mapped — nothing can be posted');
    expect(erp).toHaveTextContent('10 of 12 accounts mapped');
    expect(within(erp).getByRole('alert')).toHaveTextContent('4010, 6100');
    expect(erp).toHaveTextContent('0 of 4 posted, 4 waiting');
    expect(erp).toHaveTextContent('never');
  });

  it('parked events link to the order whose order.placed is missing', () => {
    const order = '848ec7e3-0000-4000-8000-000000000777';
    render(
      <ParkedEventsPanel
        page={{
          page: 1,
          limit: 20,
          total: 1,
          items: [
            {
              outbox_id: '00000000-0000-4000-8000-00000000e777',
              store_id: STORE_D,
              topic: 'shipment.shipped',
              version: 1,
              order_id: order,
              occurred_at: '2026-11-13T08:00:00Z',
              parked_at: '2026-11-13T08:00:02Z',
            },
          ],
        }}
        view={readFinanceView({ entity: BRAND_D, tab: 'ops' })}
      />,
    );
    expect(screen.getByRole('link', { name: '848ec7e3' })).toHaveAttribute(
      'href',
      `/${STORE_D}/orders/${order}`,
    );
    expect(screen.getByText('shipment.shipped v1')).toBeInTheDocument();
  });

  it('parked events offer a page size, and Next keeps it (#1017 review)', () => {
    // `?limit=50` then Next used to hand back page 2 at the service's default of 20.
    const view = readFinanceView({ entity: BRAND_D, tab: 'ops', limit: '50', page: '1' });
    render(
      <ParkedEventsPanel
        page={{
          page: 1,
          limit: 50,
          total: 120,
          items: [
            {
              outbox_id: '00000000-0000-4000-8000-00000000e778',
              store_id: STORE_D,
              topic: 'shipment.shipped',
              version: 1,
              order_id: '848ec7e3-0000-4000-8000-000000000778',
              occurred_at: '2026-11-13T08:00:00Z',
              parked_at: '2026-11-13T08:00:02Z',
            },
          ],
        }}
        view={view}
      />,
    );
    const sizes = screen.getByRole('navigation', { name: 'Parked event rows per page' });
    expect(within(sizes).getByText('50')).toHaveAttribute('aria-current', 'true');

    const next = new URL(
      screen.getByRole('link', { name: 'Next' }).getAttribute('href') ?? '',
      'http://x',
    );
    expect(next.searchParams.get('limit')).toBe('50');
    expect(next.searchParams.get('page')).toBe('2');
  });

  it('nothing parked is said', () => {
    render(
      <ParkedEventsPanel
        page={{ page: 1, limit: 20, total: 0, items: [] }}
        view={readFinanceView({ entity: BRAND_D, tab: 'ops' })}
      />,
    );
    expect(screen.getByRole('status')).toHaveTextContent('Nothing is parked');
  });
});
