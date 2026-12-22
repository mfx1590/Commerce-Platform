/**
 * Table state lives in the URL, not in React state.
 *
 * Sorting, paging and filtering are all server-driven — the contract returns
 * `{ page, limit, total, items }` — so the URL is the only place that can hold the request the
 * server should answer. Keeping it there also makes every list view linkable, back-button correct
 * and reproducible in a bug report.
 *
 * Pure: no `next/*`, no I/O.
 */

import { checkFilters, type FilterRules } from './filter-rules';

export type SortOrder = 'asc' | 'desc';

export interface TableQuery {
  page: number;
  limit: number;
  sort: string | null;
  order: SortOrder;
  /** Contract filter parameters (`q`, `status`, `category_id`, …), already narrowed to strings. */
  filters: Readonly<Record<string, string>>;
  /**
   * Filters given in the address that can't be used, when the caller passed their rules. The page must then
   * read nothing and name them (`filter-rules.ts`): dropping one would widen the result.
   */
  invalidFilters?: readonly string[];
}

export const DEFAULT_LIMIT = 20;
/** `components/parameters/Limit` caps at 100. */
const MAX_LIMIT = 100;

export interface TableQueryDefaults {
  limit?: number;
  sort?: string | null;
  order?: SortOrder;
}

/** A minimal read-only view of URLSearchParams, so tests need no DOM. */
export interface ReadableParams {
  get: (name: string) => string | null;
  /** Every value of a key; when present, a filter given more than once is named invalid (it would widen). */
  getAll?: (name: string) => string[];
}

function positiveInt(raw: string | null, fallback: number, max?: number): number {
  if (raw === null) return fallback;
  const value = Number.parseInt(raw, 10);
  if (!Number.isFinite(value) || value < 1) return fallback;
  return max !== undefined && value > max ? max : value;
}

export function parseTableQuery(
  params: ReadableParams,
  filterKeys: readonly string[] = [],
  defaults: TableQueryDefaults = {},
  /**
   * The columns the OPERATION can sort by, when the caller knows them.
   *
   * Without this, `?sort=` is taken from the URL unchanged and forwarded to the API, which answers
   * 400 for anything outside its own enum — so a hand-typed or stale-bookmarked URL turns a list
   * into an error panel. Given, an unknown sort falls back to the default instead (#870 item 2).
   *
   * Optional on purpose: every existing caller behaves exactly as before until it passes one.
   */
  sortable?: readonly string[],
  /**
   * The rules of the operation's filters (`filter-rules.ts`). Given, a value that breaks its rule is left out
   * of `filters` and named in `invalidFilters`, and only keys of `filterKeys` are read either way.
   */
  rules?: FilterRules,
): TableQuery {
  const raw: Record<string, string | string[]> = {};
  for (const key of filterKeys) {
    const all = params.getAll?.(key) ?? [];
    if (rules !== undefined && all.length > 1) {
      raw[key] = all;
      continue;
    }
    const value = params.get(key);
    if (value !== null && value !== '') {
      raw[key] = value;
    }
  }
  const checked =
    rules === undefined
      ? {
          filters: Object.fromEntries(
            Object.entries(raw).filter(
              (entry): entry is [string, string] => typeof entry[1] === 'string',
            ),
          ),
          invalid: [] as string[],
        }
      : checkFilters(
          raw,
          Object.fromEntries(Object.entries(rules).filter(([key]) => filterKeys.includes(key))),
        );
  const filters = checked.filters;

  const rawOrder = params.get('order');
  const rawSort = params.get('sort');
  const sort =
    rawSort !== null && (sortable === undefined || sortable.includes(rawSort))
      ? rawSort
      : (defaults.sort ?? null);

  return {
    page: positiveInt(params.get('page'), 1),
    limit: positiveInt(params.get('limit'), defaults.limit ?? DEFAULT_LIMIT, MAX_LIMIT),
    sort,
    order: rawOrder === 'asc' || rawOrder === 'desc' ? rawOrder : (defaults.order ?? 'desc'),
    filters,
    ...(rules === undefined ? {} : { invalidFilters: checked.invalid }),
  };
}

/**
 * Back to a query string, omitting anything at its default so shared links stay short and the
 * "unfiltered" URL is genuinely `/stores` rather than `/stores?page=1&limit=20&order=desc`.
 */
export function toSearchParams(query: TableQuery, defaults: TableQueryDefaults = {}): string {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(query.filters)) {
    if (value !== '') params.set(key, value);
  }
  if (query.sort !== null && query.sort !== (defaults.sort ?? null)) {
    params.set('sort', query.sort);
  }
  if (query.sort !== null && query.order !== (defaults.order ?? 'desc')) {
    params.set('order', query.order);
  }
  if (query.page > 1) params.set('page', String(query.page));
  if (query.limit !== (defaults.limit ?? DEFAULT_LIMIT)) params.set('limit', String(query.limit));
  return params.toString();
}

/**
 * The parameters actually sent to the Admin API.
 *
 * `sortable` stays opt-in even though Admin API 0.2.0 added `sort`/`order` (CONTRACT CHANGE #56):
 * they were added to the four list operations the admin app renders as tables, not to every list in
 * the contract, and each one accepts its own enum of sortable fields. A screen declares that its
 * operation supports them, so a table on some other endpoint cannot send a parameter that endpoint
 * does not define.
 */
export function toContractQuery(
  query: TableQuery,
  options: { sortable?: boolean } = {},
): Record<string, string | number> {
  const contract: Record<string, string | number> = {
    page: query.page,
    limit: query.limit,
    ...query.filters,
  };
  if (options.sortable === true && query.sort !== null) {
    contract['sort'] = query.sort;
    contract['order'] = query.order;
  }
  return contract;
}

/**
 * Header click cycle: unsorted → descending → ascending → unsorted.
 *
 * Descending first because every default in this app is "newest / largest first"; making the first
 * click reverse that would be surprising.
 */
export function nextSort(query: TableQuery, columnId: string): TableQuery {
  if (query.sort !== columnId) {
    return { ...query, sort: columnId, order: 'desc', page: 1 };
  }
  if (query.order === 'desc') {
    return { ...query, order: 'asc', page: 1 };
  }
  return { ...query, sort: null, order: 'desc', page: 1 };
}

/** Any change to what is being matched resets to page 1; paging past the end shows nothing. */
export function withFilter(query: TableQuery, key: string, value: string | null): TableQuery {
  const filters = { ...query.filters };
  if (value === null || value === '') {
    delete filters[key];
  } else {
    filters[key] = value;
  }
  return { ...query, filters, page: 1 };
}

export function withPage(query: TableQuery, page: number): TableQuery {
  return { ...query, page: page < 1 ? 1 : page };
}

export function pageCount(total: number, limit: number): number {
  if (total <= 0 || limit <= 0) return 0;
  return Math.ceil(total / limit);
}

/** "1–20 of 137", or an honest empty string when there is nothing to describe. */
export function describeRange(page: number, limit: number, total: number): string {
  if (total <= 0) return '';
  const first = (page - 1) * limit + 1;
  if (first > total) return `0 of ${total}`;
  return `${first}–${Math.min(page * limit, total)} of ${total}`;
}

/** `aria-sort` for a column header, per WAI-ARIA. */
export function ariaSort(query: TableQuery, columnId: string): 'ascending' | 'descending' | 'none' {
  if (query.sort !== columnId) return 'none';
  return query.order === 'asc' ? 'ascending' : 'descending';
}
