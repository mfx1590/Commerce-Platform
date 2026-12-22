import { text, uuid, whole, type FilterRules } from '@/lib/table/filter-rules';

/** Plain module (no `'use client'`): the page and `test/list-params-drift.test.ts` read it. */

/** `listInventoryLevels` sorts by exactly these. */
export const INVENTORY_SORTS = ['sku', 'available', 'on_hand'] as const;

/**
 * The filters the page offers, with `listInventoryLevels`' parameter types. `store_id` is the page's own store and
 * `variant_id` is not offered, so neither comes from the address.
 */
export const INVENTORY_FILTER_RULES: FilterRules = {
  sku: text(),
  warehouse_id: uuid(),
  below_available: whole(),
};
