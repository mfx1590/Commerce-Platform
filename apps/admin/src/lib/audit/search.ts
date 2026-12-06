/**
 * The bounded search behind the action and actor-kind filters.
 *
 * `listAuditLog` has no parameter for either (#1001), so the newest entries that match every other filter
 * are read and looked through, at most {@link SEARCH_LIMIT}. The result always says how far it looked: an
 * empty answer means "not among these", never "there are none". `test/audit-drift.test.ts` fails when the
 * contract gains the parameters, and then this file goes.
 */

import type { AdminComponents, AdminError, ApiResult } from '../api/admin-client';
import { actorKindOf } from './actions';
import { MAX_LIMIT, toListQuery, type AuditQuery } from './query';

type AuditEntry = AdminComponents['AuditEntry'];
export type ReadPage = (
  query: Record<string, string | number>,
) => Promise<ApiResult<{ items: AuditEntry[]; total: number }>>;

/** Ten API calls at most. */
export const SEARCH_LIMIT = 1000;

export interface SearchResult {
  matches: AuditEntry[];
  /** Entries read, and entries that matched the filters the API knows. */
  looked: number;
  total: number;
  /** The oldest instant read; null when nothing was. */
  oldest: string | null;
  /** Where to continue, when older entries were not read. */
  continueFrom: string | null;
}

export function matchesSearch(
  entry: AuditEntry,
  query: AuditQuery,
  isServiceAccount: (id: string) => boolean,
): boolean {
  return (
    (query.action === null || entry.action === query.action) &&
    (query.actorKind === null || actorKindOf(entry, isServiceAccount) === query.actorKind)
  );
}

/**
 * Newest first whatever the order chosen: "the newest 1,000" is the promise. One page after the other,
 * never in parallel. Entries written meanwhile push the rest back, so a page can repeat an entry (dropped by
 * id) but can't skip one; pages read at the same time could. Only a short page is the end:
 * the API counts and reads in two steps, so `total` can be behind the rows beside it. A failed page fails the search.
 */
export async function searchAuditLog(
  query: AuditQuery,
  readPage: ReadPage,
  isServiceAccount: (id: string) => boolean,
): Promise<{ ok: true; data: SearchResult } | { ok: false; status: number; error: AdminError }> {
  const filters = { ...toListQuery(query), order: 'desc', limit: MAX_LIMIT };
  const seen = new Map<string, AuditEntry>();
  let total = 0;
  let more = false;
  for (let page = 1; page <= SEARCH_LIMIT / MAX_LIMIT; page += 1) {
    const result = await readPage({ ...filters, page });
    if (!result.ok) return result;
    total = result.data.total;
    for (const entry of result.data.items) seen.set(entry.id, entry);
    // A full page may have more behind it. Exactly 1,000 in all is not "more": the API's count says so. That count
    // can lag the rows (`total` and the page are two reads), so it only ever takes "Continue" away at the 1,000th.
    more =
      result.data.items.length === MAX_LIMIT &&
      !(page * MAX_LIMIT === SEARCH_LIMIT && seen.size >= total);
    if (!more) break;
  }

  const read = [...seen.values()];
  const oldest = read.at(-1)?.created_at ?? null;
  return {
    ok: true,
    data: {
      matches: read.filter((entry) => matchesSearch(entry, query, isServiceAccount)),
      looked: read.length,
      total,
      oldest,
      continueFrom: more && oldest !== null ? cursorAfter(oldest) : null,
    },
  };
}

/**
 * The `to` that continues at `oldest`. The API returns milliseconds and compares microseconds, so `oldest`
 * itself would leave out entries of that same millisecond. One more millisecond repeats a few and skips none.
 */
function cursorAfter(oldest: string): string {
  return new Date(Date.parse(oldest) + 1).toISOString();
}
