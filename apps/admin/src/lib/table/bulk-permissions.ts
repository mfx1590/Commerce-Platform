/**
 * Bulk rules that are the admin's own, not an `x-permission` copied from the contract
 * (#870 wave 1 item 2, the manager's decision 12-04).
 *
 * Every other entry in the guard's `OPERATIONS` table is an `operationId` pinned to the relation
 * `admin-api.yaml` carries, and `test/action-permissions.test.ts` fails if the two drift. These two
 * keys are deliberately NOT operation ids: they guard a server action that calls a single-record
 * operation up to 500 times, and doing something 500 times is not always the same act as doing it
 * once.
 *
 * The rule that keeps this honest rather than a lie: **a bulk rule may be stricter than the
 * operation it calls, never looser.** Anyone who passes the bulk gate also passes the API's own
 * gate, so the admin never promises something the server would refuse — and the server still
 * decides, per row. `test/bulk-group-promotions.test.ts` asserts exactly that, reading the yaml.
 */

import type { PermissionRule } from '../permissions/rules';

export const ADMIN_BULK_PERMISSIONS = {
  bulkAssignCustomerGroup: { relation: 'store_admin', object: 'store' },
  bulkSetPromotionStatus: { relation: 'store_admin', object: 'store' },
} as const satisfies Record<string, PermissionRule>;

export type AdminBulkRule = keyof typeof ADMIN_BULK_PERMISSIONS;

/**
 * For each bulk rule: the operation it actually calls, and why the admin's rule is what it is.
 *
 * The test reads this to check the "stricter, never looser" property against the yaml, so a new
 * bulk rule cannot be added without saying which operation it stands in front of.
 */
export const BULK_RULE_BASIS: Record<AdminBulkRule, { operation: string; why: string }> = {
  bulkAssignCustomerGroup: {
    operation: 'updateCustomer',
    why: "updateCustomer is `support`, and one customer's group is a support edit. A customer group selects price lists and promotions, so moving up to 500 customers at once is a PRICING decision — store_admin. The screen says so, and single-customer assignment stays at support.",
  },
  bulkSetPromotionStatus: {
    operation: 'updatePromotion',
    why: 'Same relation as the operation (store_admin): listed here because the action is not an operation id, so the exhaustiveness check would otherwise not see it.',
  },
};
