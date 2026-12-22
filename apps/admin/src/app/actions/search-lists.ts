'use server';

/**
 * POST-backed list search (#946). The free-text term (an email, a name, an order number) travels in the
 * action's request BODY and is never written to the address bar, so it does not land in browser history
 * or in a `Referer`. Everything else the table shows (filters, page, page size, sort) arrives here too,
 * so a search can be paged and sorted without the term ever entering the URL.
 *
 * Each action is a public POST endpoint: it refuses first (`refuseUnlessPermitted`, the operation's
 * `x-permission`), then whitelists the filters the table offers, clamps page and limit as the page does,
 * and answers the same row projections the server page renders — never the full records.
 */

import { listCustomers, listOrders, listUsers } from '@/lib/api/admin';
import { forCustomerRows, type CustomerRow } from '@/lib/customers/projection';
import { actionError, type ActionResult } from '@/lib/forms/action-result';
import { mapServerError } from '@/lib/forms/server-errors';
import { forOrderRows, type OrderRow } from '@/lib/orders/projection';
import { refuseUnlessPermitted } from '@/lib/permissions/guard';
import { forStaffUserRows, type StaffUserRow } from '@/lib/roles/user-row';
import {
  parseTableQuery,
  toContractQuery,
  type TableQuery,
  type TableQueryDefaults,
} from '@/lib/table/query-state';
import { invalidFiltersMessage, type FilterRules } from '@/lib/table/filter-rules';
import { MAX_SEARCH_TERM } from '@/lib/table/search-term';
import {
  CUSTOMERS_SORTABLE_COLUMNS,
  CUSTOMERS_TABLE_DEFAULTS,
  CUSTOMER_FILTER_RULES,
  CUSTOMER_URL_FILTER_KEYS,
} from '@/app/(store)/[storeId]/customers/customers-table.config';
import {
  ORDERS_SORTABLE_COLUMNS,
  ORDERS_TABLE_DEFAULTS,
  ORDER_FILTER_RULES,
  ORDER_URL_FILTER_KEYS,
} from '@/app/(store)/[storeId]/orders/orders-table.config';
import {
  USERS_SORTABLE_COLUMNS,
  USERS_TABLE_DEFAULTS,
  USER_URL_FILTER_KEYS,
} from '@/app/(hq)/roles/users-table.config';

/** What the table sends with a search: the rest of its state, never the term (that is its own argument). */
export interface SearchRequest {
  page: number;
  limit: number;
  sort: string | null;
  order: 'asc' | 'desc';
  filters: Readonly<Record<string, string>>;
}

export interface SearchPage<T> {
  rows: T[];
  total: number;
}

function normaliseTerm(term: unknown): string | null {
  if (typeof term !== 'string') return null;
  const trimmed = term.trim();
  return trimmed.length === 0 || trimmed.length > MAX_SEARCH_TERM ? null : trimmed;
}

/**
 * The request as a `TableQuery`, through the same parser the page uses: only `filterKeys` survive (never
 * `q`, which is the term's), page and limit are clamped, an unknown order falls back to the default.
 */
function toQuery(
  request: unknown,
  filterKeys: readonly string[],
  defaults: TableQueryDefaults,
  sortable?: readonly string[],
  rules?: FilterRules,
): TableQuery {
  const params = new URLSearchParams();
  const source = (typeof request === 'object' && request !== null ? request : {}) as Record<
    string,
    unknown
  >;
  for (const key of ['page', 'limit', 'sort', 'order'] as const) {
    const value = source[key];
    if (typeof value === 'string' || typeof value === 'number') params.set(key, String(value));
  }
  const filters = source['filters'];
  // A value that is not one string (a list, a number, an object) is not dropped: dropping it would search the
  // wider list. Lists keep every value, so the parser names a repeated key; anything else is named here.
  const unreadable: string[] = [];
  if (typeof filters === 'object' && filters !== null) {
    for (const [key, value] of Object.entries(filters as Record<string, unknown>)) {
      // One string per filter, as the table sends it. A list (`status: []` included, which would otherwise read
      // as no filter at all), a number or an object is named (#1040 re-review).
      if (typeof value === 'string') params.append(key, value);
      else if (value !== undefined && value !== null) unreadable.push(key);
    }
  }
  const query = parseTableQuery(params, filterKeys, defaults, sortable, rules);
  const named = unreadable.filter((key) => filterKeys.includes(key));
  return named.length === 0 || rules === undefined
    ? query
    : { ...query, invalidFilters: [...new Set([...(query.invalidFilters ?? []), ...named])] };
}

/** A filter that breaks its rule: nothing is read, because leaving it out would widen the result. */
function invalidFilters(invalid: readonly string[]) {
  return actionError({ fieldErrors: {}, formError: invalidFiltersMessage(invalid) });
}

const INVALID_TERM = actionError({
  fieldErrors: {},
  formError: `Enter between 1 and ${MAX_SEARCH_TERM} characters to search.`,
});

function failure(status: number, error: Parameters<typeof mapServerError>[0]['error']) {
  const refusal = status === 401 || status === 403 ? { status, error } : undefined;
  return actionError(mapServerError({ status, error }), refusal);
}

/** `listCustomers` with `q`: support on the store. Rows are `CustomerRow` projections. */
export async function searchCustomersAction(
  storeId: string,
  term: string,
  request: SearchRequest,
): Promise<ActionResult<SearchPage<CustomerRow>>> {
  const refused = await refuseUnlessPermitted('listCustomers', storeId);
  if (refused) return refused;
  const q = normaliseTerm(term);
  if (q === null) return INVALID_TERM;
  const query = toQuery(
    request,
    CUSTOMER_URL_FILTER_KEYS,
    CUSTOMERS_TABLE_DEFAULTS,
    CUSTOMERS_SORTABLE_COLUMNS,
    CUSTOMER_FILTER_RULES,
  );
  if (query.invalidFilters?.length) return invalidFilters(query.invalidFilters);
  const result = await listCustomers(storeId, { ...toContractQuery(query, { sortable: true }), q });
  if (!result.ok) return failure(result.status, result.error);
  return {
    status: 'success',
    data: { rows: forCustomerRows(result.data.items), total: result.data.total },
  };
}

/** `listOrders` with `q` (order number or email): viewer on the store. Rows are `OrderRow` projections. */
export async function searchOrdersAction(
  storeId: string,
  term: string,
  request: SearchRequest,
): Promise<ActionResult<SearchPage<OrderRow>>> {
  const refused = await refuseUnlessPermitted('listOrders', storeId);
  if (refused) return refused;
  const q = normaliseTerm(term);
  if (q === null) return INVALID_TERM;
  const query = toQuery(
    request,
    ORDER_URL_FILTER_KEYS,
    ORDERS_TABLE_DEFAULTS,
    ORDERS_SORTABLE_COLUMNS,
    ORDER_FILTER_RULES,
  );
  if (query.invalidFilters?.length) return invalidFilters(query.invalidFilters);
  const result = await listOrders(storeId, { ...toContractQuery(query, { sortable: true }), q });
  if (!result.ok) return failure(result.status, result.error);
  return {
    status: 'success',
    data: { rows: forOrderRows(result.data.items), total: result.data.total },
  };
}

/**
 * `listUsers` with `q` (a staff display name or email): **`owner` on `organization:hq`** — the
 * operation's own `x-permission`, which is also exactly what the Roles section requires, so the
 * action is no weaker than the page. HQ-scoped, so there is no store id to pass.
 *
 * The term is the reason this exists (#1009 review): with `searchKey` alone the table wrote a
 * typed name or email into the address, which is the #946 defect on a staff list. Rows are
 * `StaffUserRow` projections — the same ones the page renders, never the `StaffUser` records.
 */
export async function searchStaffUsersAction(
  term: string,
  request: SearchRequest,
): Promise<ActionResult<SearchPage<StaffUserRow>>> {
  const refused = await refuseUnlessPermitted('listUsers', '');
  if (refused) return refused;
  const q = normaliseTerm(term);
  if (q === null) return INVALID_TERM;
  const query = toQuery(
    request,
    USER_URL_FILTER_KEYS,
    USERS_TABLE_DEFAULTS,
    USERS_SORTABLE_COLUMNS,
  );
  const result = await listUsers({ ...toContractQuery(query, { sortable: true }), q });
  if (!result.ok) return failure(result.status, result.error);
  return {
    status: 'success',
    data: { rows: forStaffUserRows(result.data.items), total: result.data.total },
  };
}
