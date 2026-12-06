import type { TableQueryDefaults } from '@/lib/table/query-state';

/** Plain module (no `'use client'`) — imported by the server page as well as the client table. */

/** `listUsers` sorts by exactly these (Admin API, `sort` enum). */
export const USERS_SORTABLE_COLUMNS = ['email', 'display_name', 'created_at'] as const;

/** The operation's only filter parameter; anything else would be a 400. */
export const USER_FILTER_KEYS = ['q'] as const;

export const USERS_TABLE_DEFAULTS: TableQueryDefaults = { sort: 'created_at', order: 'desc' };

/**
 * The page's own parameter, carried across the table's navigation.
 *
 * `?user=` is what selects the person whose roles and recent activity are shown below the list, so
 * paging or sorting the list must not empty that panel (#870 item 2). It is never sent to the API:
 * it is not one of `USER_FILTER_KEYS`, and `keepParams` carries it opaque.
 */
export const USERS_KEEP_PARAMS = ['user'] as const;
