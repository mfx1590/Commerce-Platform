/**
 * Parameters a page asks the shared table to carry over, unchanged, when it navigates.
 *
 * **Why this exists.** `DataTable` rebuilds the URL from `toSearchParams` — its filters plus
 * `sort` / `order` / `page` / `limit` — so anything else in the query string disappears on the next
 * page, sort or page-size change. That is fine for a list that owns its whole URL and fatal for one
 * that does not: HQ › Roles selects a person with `?user=`, HQ › Warehouse keeps a section, and
 * HQ › Finance carries a whole view descriptor (entity, tab, period, currency). Each of those
 * pages hand-rolled its own table rather than lose that state (#870 item 2).
 *
 * **The rules, because a carry-over mechanism is a way to smuggle state.**
 *
 * - The names come from the CALLER, never from the URL. A page lists what it owns; a visitor
 *   cannot add to that list by typing a parameter.
 * - A kept name may never be one the table itself writes (`sort`, `order`, `page`, `limit`, or one
 *   of the table's filter keys). Silently letting one through would mean a page parameter and a
 *   table parameter fighting over the same key, and the loser changes depending on the order the
 *   query string happens to be built in. In development that is a thrown error, because it is a
 *   programming mistake and should be loud; in production the name is dropped and a warning logged,
 *   because a broken filter is better than a broken screen.
 * - Values are carried **opaque**. This never validates, parses or re-encodes them: the page read
 *   them and the page is still the only thing that decides what they mean. Nothing here can turn a
 *   parameter into a filter the API sees.
 *
 * Pure: no React, no `next/*`.
 */

/** What `DataTable` writes itself, besides its filter keys. */
export const TABLE_OWN_PARAMS: readonly string[] = ['sort', 'order', 'page', 'limit'];

/**
 * The names a table may carry over, with the ones that collide with its own removed.
 *
 * Throws in development so a mistake is found at the first render; warns and drops in production.
 */
export function usableKeepParams(
  keep: readonly string[],
  owned: readonly string[],
): readonly string[] {
  const clash = keep.filter((name) => owned.includes(name));
  if (clash.length > 0) {
    const message = `keepParams may not include a parameter the table writes itself: ${clash.join(', ')}`;
    if (process.env.NODE_ENV !== 'production') throw new Error(message);
    console.warn(`[DataTable] ${message}`);
  }
  return keep.filter((name) => !owned.includes(name));
}

/**
 * `search` (what the table built) plus the kept parameters as the current URL has them.
 *
 * `read` is the current query string's reader — `useSearchParams().get` at the call site. A name
 * the URL does not carry, or carries empty, is simply not added: a kept parameter never appears
 * out of nowhere.
 */
export function withKeptParams({
  search,
  keep,
  owned,
  read,
}: {
  search: string;
  keep: readonly string[];
  owned: readonly string[];
  read: (name: string) => string | null;
}): string {
  const usable = usableKeepParams(keep, owned);
  if (usable.length === 0) return search;
  const params = new URLSearchParams(search);
  for (const name of usable) {
    const value = read(name);
    if (value !== null && value !== '') params.set(name, value);
  }
  return params.toString();
}

/**
 * Everything the table writes for this query: its own parameters plus the filter keys in play, and
 * the search key when the table has a POST-backed search (the term never reaches the URL, but the
 * key is still the table's to own).
 */
export function tableOwnedParams(
  filterKeys: readonly string[],
  searchKey?: string | undefined,
): readonly string[] {
  return [
    ...TABLE_OWN_PARAMS,
    ...filterKeys,
    ...(searchKey === undefined || searchKey === '' ? [] : [searchKey]),
  ];
}
