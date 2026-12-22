'use server';

import { getPromotion, listPromotions, updatePromotion } from '@/lib/api/admin';
import type { AdminComponents } from '@/lib/api/admin-client';
import type { ActionResult } from '@/lib/forms/action-result';
import { outcomeOf, type BulkReport, type BulkSelection } from '@/lib/table/bulk';
import { runStoreBulkAction } from '@/lib/table/bulk-server';
import {
  PROMOTION_FILTER_KEYS,
  PROMOTION_FILTER_RULES,
} from '@/app/(store)/[storeId]/promotions/promotions-table.config';
// `windowNote` is synchronous, and every export of a 'use server' module must be an async
// function, so it lives in a pure module: `next build` refuses it here even though tsc and the
// unit tests do not.
import { windowNote } from '@/lib/promotions/window';

type Promotion = AdminComponents['Promotion'];

/**
 * How a promotion is named in the report. A promotion without a `code` is legal in the contract
 * (`code` is nullable), and "Summer sale (null)" is nobody's idea of a label (#999 review).
 */
const labelOf = (promotion: { name: string; code?: string | null }): string =>
  promotion.code === null || promotion.code === undefined
    ? promotion.name
    : `${promotion.name} (${promotion.code})`;

/** The two states this action sets. `draft` is never a target: nothing un-publishes to a draft. */
export type PromotionBulkStatus = 'active' | 'disabled';

/**
 * Bulk enable / disable on the promotions table (#870 wave 1 item 2).
 *
 * One `updatePromotion(…, { status })` per row through `runStoreBulkAction` — `store_admin`, the
 * same relation the operation itself carries (the entry in `bulk-permissions.ts` exists so the
 * exhaustiveness check sees an action that is not an operation id).
 *
 * `PromotionPatch.status` is `active | draft | disabled`, not a boolean, so:
 *
 * - **Enable** sends `active`, and a `draft` becoming active is reported as such — publishing a
 *   draft is what a merchant means by enabling it, but they should see that it happened;
 * - **Disable** sends `disabled`;
 * - a promotion already in the target state is **skipped**, not written again;
 * - a promotion the core refuses on activation (its code or rules) is reported **in the API's own
 *   words**, because the core knows why and the admin does not.
 *
 * `listPromotions` takes no filter parameters, so "all matching" here means every promotion in the
 * store, up to the shared cap. The confirmation says the count for that reason.
 */
export async function bulkSetPromotionStatusAction(
  storeId: string,
  status: PromotionBulkStatus,
  selection: BulkSelection,
): Promise<ActionResult<BulkReport>> {
  if (status !== 'active' && status !== 'disabled') {
    return { status: 'error', fieldErrors: {}, formError: 'That promotion status is not valid.' };
  }

  return runStoreBulkAction<Promotion>({
    operation: 'bulkSetPromotionStatus',
    storeId,
    selection,
    filterKeys: PROMOTION_FILTER_KEYS,
    filterRules: PROMOTION_FILTER_RULES,
    idOf: (promotion) => promotion.id,
    labelOf: (promotion) => labelOf(promotion),
    listPage: (filters) => (page, limit) => listPromotions(storeId, { ...filters, page, limit }),
    perRow: async (promotionId, row) => {
      let before: Promotion | null = row;
      if (before === null) {
        const read = await getPromotion(storeId, promotionId);
        if (!read.ok) return outcomeOf(read, 'Changed.');
        before = read.data;
      }
      const label = labelOf(before);
      const wasDraft = before.status === 'draft';

      if (before.status === status) {
        return {
          outcome: 'skipped',
          // An already-active promotion whose window has passed is exactly as inert as one this
          // run just enabled, so it gets the same sentence (#999 review). "Already active." on its
          // own would read like "nothing to do here".
          message:
            status === 'active' ? `Already active.${windowNote(before)}` : 'Already disabled.',
          label,
        };
      }

      const result = await updatePromotion(storeId, promotionId, { status });
      if (!result.ok) return { ...outcomeOf(result, 'Changed.'), label };

      const done =
        status === 'active'
          ? `${wasDraft ? 'Draft → active.' : 'Enabled.'}${windowNote(result.data)}`
          : 'Disabled.';
      return { outcome: 'done', message: done, label };
    },
    revalidate: [`/${storeId}/promotions`],
  });
}
