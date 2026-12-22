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
 * ## Why the paging is checked, not trusted (#1017 review)
 *
 * The service orders payouts by `arrival_date, provider_payout_id` and a re-import can insert, move
 * or remove a row **between two of these reads**. Offset paging then repeats a row or skips one:
 * 250 match, a new row lands before row 100, page 2 begins with the row page 1 ended on, and the
 * sum counts it twice while the label still says "All 250 payouts". A removed row gives the mirror
 * image — a figure that is quietly short.
 *
 * Neither is acceptable for a number labelled complete, and neither is detectable from one page.
 * So: rows are kept in a Map **keyed by `id`** (a repeat overwrites rather than double-counts),
 * every page's `total` is compared with the first one's, and a figure is returned **only** when the
 * unique count equals a `total` that never moved. Otherwise the answer is `changed`, and the panel
 * asks for a reload instead of showing a number it cannot stand behind.
 *
 * Cost: at most **eleven** reads — ten pages for a capped set of 1,000, plus the one the page bound
 * below allows before it gives up on a service that keeps answering with rows already held. Only on
 * the payouts tab, and only when the set is under the cap: the first read answers `total`, so an
 * over-cap set costs exactly one.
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
  /** The set moved under the reads: a repeated or missing row. No figure, and a reload offered. */
  | { kind: 'changed'; total: number; counted: number }
  | { kind: 'failed'; status: number; error: AdminError };

export async function readPayoutTotals(
  legalEntityId: string,
  query: AccountingQuery<'listPayouts'>,
): Promise<PayoutTotals> {
  // The query without paging: this is about the whole matched set, whatever page is on screen.
  const { page: _page, limit: _limit, ...filters } = query;
  /** Keyed by id, so a row that appears on two pages is counted once, not twice. */
  const byId = new Map<string, Payout>();
  let total = 0;

  for (let page = 1; ; page += 1) {
    const result = await listPayouts(legalEntityId, { ...filters, page, limit: PAGE });
    if (!result.ok) return { kind: 'failed', status: result.status, error: result.error };

    if (page === 1) {
      total = result.data.total;
      if (total > EXPORT_CAP) return { kind: 'over-cap', total, cap: EXPORT_CAP };
    } else if (result.data.total !== total) {
      // The set grew or shrank mid-read; nothing summed from it can be called complete.
      return { kind: 'changed', total, counted: byId.size };
    }

    for (const payout of result.data.items) byId.set(payout.id, payout);

    if (result.data.items.length < PAGE || byId.size >= total) break;
    // A bound, so a service repeating a full page of rows we already hold cannot spin here: one
    // page more than the set can need, after which the equality check below rejects the read.
    if (page > Math.ceil(total / PAGE)) break;
  }

  // The check the whole exercise is for: `total` never moved AND every row was seen exactly once.
  if (byId.size !== total) return { kind: 'changed', total, counted: byId.size };
  return { kind: 'totals', payouts: [...byId.values()], total };
}
