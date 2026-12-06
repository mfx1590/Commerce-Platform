/**
 * The payout summary's input: the WHOLE filtered set, not the page on screen (#870 item 2, the
 * manager's condition).
 *
 * A total on a dashboard is read as covering what its label says. The page shows 25 payouts; a
 * figure computed from those 25 under a heading that names the filters would be a lie that looks
 * like a fact. So this reads every payout the filters match, in pages of `PAGE`, up to the same
 * `EXPORT_CAP` the CSV uses — and above that cap it returns **no figure at all** and says so,
 * rather than a total of the first thousand.
 *
 * Cost: at most ten reads, only on the payouts tab, only when the set is under the cap. The first
 * read answers `total`, so an over-cap set costs exactly one.
 */
import 'server-only';

import { listPayouts } from '../api/accounting';
import type { AccountingQuery, Payout } from '../api/accounting-client';
import type { AdminError } from '../api/admin-client';
import { EXPORT_CAP } from '../table/csv';

const PAGE = 100;

export type PayoutTotals =
  | { kind: 'totals'; payouts: readonly Payout[]; total: number }
  /** More matched than can be totalled honestly; the panel says so and shows no figure. */
  | { kind: 'over-cap'; total: number; cap: number }
  | { kind: 'failed'; status: number; error: AdminError };

export async function readPayoutTotals(
  legalEntityId: string,
  query: AccountingQuery<'listPayouts'>,
): Promise<PayoutTotals> {
  // The query without paging: this is about the whole matched set, whatever page is on screen.
  const { page: _page, limit: _limit, ...filters } = query;
  const payouts: Payout[] = [];
  let total = 0;
  for (let page = 1; ; page += 1) {
    const result = await listPayouts(legalEntityId, { ...filters, page, limit: PAGE });
    if (!result.ok) return { kind: 'failed', status: result.status, error: result.error };
    if (page === 1) {
      total = result.data.total;
      if (total > EXPORT_CAP) return { kind: 'over-cap', total, cap: EXPORT_CAP };
    }
    payouts.push(...result.data.items);
    if (result.data.items.length < PAGE || payouts.length >= total) break;
  }
  return { kind: 'totals', payouts, total };
}
