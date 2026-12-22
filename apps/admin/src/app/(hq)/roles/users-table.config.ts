import type { TableQueryDefaults } from '@/lib/table/query-state';
import { text, type FilterRules } from '@/lib/table/filter-rules';

/** Plain module (no `'use client'`) — imported by the server page as well as the client table. */

/** `listUsers` sorts by exactly these (Admin API, `sort` enum). */
export const USERS_SORTABLE_COLUMNS = ['email', 'display_name', 'created_at'] as const;

/** The operation's only filter parameter; anything else would be a 400. */
export const USER_FILTER_KEYS = ['q'] as const;

/** What each filter may hold: `listUsers`' parameter types (`test/list-params-drift.test.ts`). */
export const USER_FILTER_RULES: FilterRules = { q: text() };

/**
 * What the ADDRESS may carry: nothing (#946, #1009 review). `q` on this list is a staff **name or
 * email**, so it travels in `searchStaffUsersAction`'s request body and never in an address, where
 * it would land in browser history and in a same-origin `Referer`. A `q` already in a bookmarked
 * URL is ignored, because the page parses with these keys and not with `USER_FILTER_KEYS`.
 */
export const USER_URL_FILTER_KEYS: readonly string[] = USER_FILTER_KEYS.filter(
  (key) => key !== 'q',
);

export const USERS_TABLE_DEFAULTS: TableQueryDefaults = { sort: 'created_at', order: 'desc' };

/**
 * The page's own parameter, carried across the table's navigation.
 *
 * `?user=` is what selects the person whose roles and recent activity are shown below the list, so
 * paging or sorting the list must not empty that panel (#870 item 2). It is never sent to the API:
 * it is not one of `USER_FILTER_KEYS`, and `keepParams` carries it opaque.
 */
export const USERS_KEEP_PARAMS = ['user'] as const;
