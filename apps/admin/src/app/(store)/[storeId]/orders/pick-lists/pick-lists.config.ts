import { oneOf, uuid, type FilterRules } from '@/lib/table/filter-rules';

/** Plain module (no `'use client'`): the page and `test/list-params-drift.test.ts` read it. */

/** What each filter may hold: `listPickLists`' parameter types. */
export const PICK_LIST_FILTER_RULES: FilterRules = {
  warehouse_id: uuid(),
  status: oneOf(['pending', 'picking', 'packed']),
};
