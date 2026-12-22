import 'server-only';

import { actionError, type ActionResult } from '../forms/action-result';
import { mapServerError } from '../forms/server-errors';
import { visibleHqSections, visibleStoreSections } from '../nav/navigation';
import { HQ_SECTIONS, STORE_SECTIONS } from '../nav/sections';
import { loadPrincipal } from '../principal';
import { EXPORT_CAP, toCsv, type CsvCell } from './csv';
import { checkedQuery, invalidFiltersMessage, type FilterRules } from './filter-rules';

export { EXPORT_CAP };

const EXPORT_PAGE = 100;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export interface CsvExport {
  csv: string;
  /** Rows written. */
  exported: number;
  /** Rows the filter matched when the export began. */
  total: number;
  /** More matched than the cap: the file holds the first `EXPORT_CAP` in the list's order. */
  truncated: boolean;
}

/**
 * Null when the principal may open the store section `sectionId` — the same predicate the page's
 * `StoreSectionGuard` renders by, because an export is that page's data in another shape. A server
 * action is reachable without the page, so it checks for itself.
 */
export async function refuseUnlessSection(
  storeId: string,
  sectionId: string,
): Promise<ActionResult<never> | null> {
  if (!UUID.test(storeId)) {
    return actionError({ fieldErrors: {}, formError: 'That store is not valid.' });
  }
  const principal = await loadPrincipal();
  if (!principal.ok) {
    const failure = { status: principal.status, error: principal.error };
    const refusal = failure.status === 401 || failure.status === 403 ? failure : undefined;
    return actionError(mapServerError(failure), refusal);
  }
  if (visibleStoreSections(principal.data, storeId).some((section) => section.id === sectionId)) {
    return null;
  }
  const relation =
    STORE_SECTIONS.find((section) => section.id === sectionId)?.requires[0] ?? 'viewer';
  const object = `store:${storeId}`;
  const error = {
    code: 'forbidden',
    message: `requires ${relation} on ${object}`,
    details: { relation, object },
  };
  return actionError(mapServerError({ status: 403, error }), { status: 403, error });
}

/**
 * Null when the principal may open the HQ section `sectionId`.
 *
 * The HQ sibling of `refuseUnlessSection`: same reasoning, different object. An HQ section is gated
 * on `organization:hq` and has no store in it, so the store version cannot be reused — and reusing
 * it with some placeholder store would be a gate that answers the wrong question. #896's review
 * found an export route with no gate at all; this exists so an HQ export cannot repeat it.
 */
export async function refuseUnlessHqSection(
  sectionId: string,
): Promise<ActionResult<never> | null> {
  const principal = await loadPrincipal();
  if (!principal.ok) {
    const failure = { status: principal.status, error: principal.error };
    const refusal = failure.status === 401 || failure.status === 403 ? failure : undefined;
    return actionError(mapServerError(failure), refusal);
  }
  if (visibleHqSections(principal.data).some((section) => section.id === sectionId)) {
    return null;
  }
  const relation = HQ_SECTIONS.find((section) => section.id === sectionId)?.requires[0] ?? 'viewer';
  const object = 'organization:hq';
  const error = {
    code: 'forbidden',
    message: `requires ${relation} on ${object}`,
    details: { relation, object },
  };
  return actionError(mapServerError({ status: 403, error }), { status: 403, error });
}

type Page<T> =
  | { ok: true; data: { items: readonly T[]; total: number } }
  | { ok: false; status: number; error: { code: string; message: string } };

/**
 * "Export CSV" of a store table's current filtered list (#870 wave 1 item 2): the section checked
 * first, only the table's own filters and sort sent back to the API, the list paged through up to
 * `EXPORT_CAP` rows, and the file built here (the token never leaves the server).
 */
export async function exportStoreList<T>({
  storeId,
  sectionId,
  filters,
  filterKeys,
  filterRules,
  sort,
  sortKeys,
  listPage,
  header,
  toRow,
}: {
  storeId: string;
  sectionId: string;
  filters: Record<string, string>;
  filterKeys: readonly string[];
  /** What each filter may hold: a value that breaks its rule refuses the export, before any read. */
  filterRules: FilterRules;
  sort: { sort: string | null; order: 'asc' | 'desc' };
  sortKeys: readonly string[];
  listPage: (query: Record<string, string | number>) => Promise<Page<T>>;
  header: readonly string[];
  toRow: (row: T) => readonly CsvCell[];
}): Promise<ActionResult<CsvExport>> {
  const refused = await refuseUnlessSection(storeId, sectionId);
  if (refused !== null) return refused;

  // A file that silently left a filter out would hold MORE than the list on screen.
  // The CHECKED values go downstream, never the raw input: a one-item array passed the check and was then
  // dropped, which exported every row (#1040 re-review).
  const checked = checkedQuery(filters, filterKeys, filterRules);
  if (checked.invalid.length > 0) {
    return actionError({ fieldErrors: {}, formError: invalidFiltersMessage(checked.invalid) });
  }
  const query: Record<string, string | number> = { ...checked.filters };
  if (sort.sort !== null && sortKeys.includes(sort.sort)) {
    query['sort'] = sort.sort;
    query['order'] = sort.order === 'asc' ? 'asc' : 'desc';
  }

  const rows: T[] = [];
  let total = 0;
  for (let page = 1; rows.length < EXPORT_CAP; page += 1) {
    const result = await listPage({ ...query, page, limit: EXPORT_PAGE });
    if (!result.ok) {
      const failure = { status: result.status, error: result.error };
      const refusal = failure.status === 401 || failure.status === 403 ? failure : undefined;
      return actionError(mapServerError(failure), refusal);
    }
    if (page === 1) total = result.data.total;
    rows.push(...result.data.items);
    if (result.data.items.length < EXPORT_PAGE || page * EXPORT_PAGE >= total) break;
  }
  const kept = rows.slice(0, EXPORT_CAP);
  return {
    status: 'success',
    data: {
      csv: toCsv(header, kept.map(toRow)),
      exported: kept.length,
      total,
      truncated: total > kept.length,
    },
  };
}

/**
 * "Export CSV" of an HQ list's current filtered rows — `exportStoreList` without the store.
 *
 * Same shape and the same guarantees: **the section checked before anything is read** (a server
 * action is reachable without the page that renders the button), only the list's own filter keys
 * sent back to the API so a crafted request cannot widen the export, the list paged through up to
 * `EXPORT_CAP`, and the file built on the server. No `sort`: the HQ list that has an export
 * (`listStockItems`) takes none.
 */
export async function exportHqList<T>({
  sectionId,
  filters,
  filterKeys,
  filterRules,
  listPage,
  header,
  toRow,
}: {
  sectionId: string;
  filters: Record<string, string>;
  filterKeys: readonly string[];
  /** What each filter may hold: a value that breaks its rule refuses the export, before any read. */
  filterRules: FilterRules;
  listPage: (query: Record<string, string | number>) => Promise<Page<T>>;
  header: readonly string[];
  toRow: (row: T) => readonly CsvCell[];
}): Promise<ActionResult<CsvExport>> {
  const refused = await refuseUnlessHqSection(sectionId);
  if (refused !== null) return refused;

  // A file that silently left a filter out would hold MORE than the list on screen.
  // The CHECKED values go downstream, never the raw input: a one-item array passed the check and was then
  // dropped, which exported every row (#1040 re-review).
  const checked = checkedQuery(filters, filterKeys, filterRules);
  if (checked.invalid.length > 0) {
    return actionError({ fieldErrors: {}, formError: invalidFiltersMessage(checked.invalid) });
  }
  const query: Record<string, string | number> = { ...checked.filters };

  const rows: T[] = [];
  let total = 0;
  for (let page = 1; rows.length < EXPORT_CAP; page += 1) {
    const result = await listPage({ ...query, page, limit: EXPORT_PAGE });
    if (!result.ok) {
      const failure = { status: result.status, error: result.error };
      const refusal = failure.status === 401 || failure.status === 403 ? failure : undefined;
      return actionError(mapServerError(failure), refusal);
    }
    if (page === 1) total = result.data.total;
    rows.push(...result.data.items);
    if (result.data.items.length < EXPORT_PAGE || page * EXPORT_PAGE >= total) break;
  }
  const kept = rows.slice(0, EXPORT_CAP);
  return {
    status: 'success',
    data: {
      csv: toCsv(header, kept.map(toRow)),
      exported: kept.length,
      total,
      truncated: total > kept.length,
    },
  };
}
