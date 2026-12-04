/**
 * The server-side permission check in front of every mutating server action (registry, orders,
 * roles, warehouse).
 *
 * A server action is a public POST endpoint: anything the browser can reach, a crafted request can
 * reach too, whatever the page offered. So each action loads the principal (`GET /admin/me`, the
 * Admin API's own answer from OpenFGA) and refuses — before calling the operation — unless it holds
 * the operation's `x-permission` (`REGISTRY_PERMISSIONS`, `ORDER_PERMISSIONS`,
 * `ROLES_PERMISSIONS`, `WAREHOUSE_PERMISSIONS`, `CATALOG_PERMISSIONS`, `CUSTOMER_PERMISSIONS`,
 * `PRICING_PERMISSIONS`, `PROMOTION_PERMISSIONS`, …). The Admin API checks again; this check means a refused request never
 * reaches it, and the refusal has the contract's own 403 shape.
 */

import 'server-only';

import { actionError, type ActionResult } from '../forms/action-result';
import { mapServerError } from '../forms/server-errors';
import { CATALOG_PERMISSIONS } from '../catalog/permissions';
import { COPY_DRAFT_PERMISSIONS } from '../copy-drafts';
import { CUSTOMER_PERMISSIONS } from '../customers/permissions';
import { MARKETING_PERMISSIONS } from '../marketing/permissions';
import { ORDER_PERMISSIONS } from '../orders/permissions';
import { PRICING_PERMISSIONS } from '../pricing/permissions';
import { PROMOTION_PERMISSIONS } from '../promotions/permissions';
import type { Principal } from '../nav/navigation';
import { loadPrincipal } from '../principal';
import { ROLES_PERMISSIONS } from '../roles/permissions';
import { LIST_SEARCH_PERMISSIONS } from '../table/search-permissions';
import { REGISTRY_PERMISSIONS } from '../settings';
import { SHIPPING_PERMISSIONS } from '../shipping-options';
import { TAX_PERMISSIONS } from '../tax-rates';
import { WAREHOUSE_PERMISSIONS } from '../warehouse/permissions';
import { ADMIN_BULK_PERMISSIONS } from '../table/bulk-permissions';
import { holds, ruleObject, type PermissionRule } from './rules';

const OPERATIONS = {
  ...REGISTRY_PERMISSIONS,
  ...ORDER_PERMISSIONS,
  ...ROLES_PERMISSIONS,
  ...WAREHOUSE_PERMISSIONS,
  ...TAX_PERMISSIONS,
  ...SHIPPING_PERMISSIONS,
  ...COPY_DRAFT_PERMISSIONS,
  ...CATALOG_PERMISSIONS,
  ...CUSTOMER_PERMISSIONS,
  ...PRICING_PERMISSIONS,
  ...PROMOTION_PERMISSIONS,
  ...LIST_SEARCH_PERMISSIONS,
  ...MARKETING_PERMISSIONS,
  // The admin's own bulk rules, stricter than the operations they call and pinned as such.
  ...ADMIN_BULK_PERMISSIONS,
} satisfies Record<string, PermissionRule>;

export type GuardedOperation = keyof typeof OPERATIONS;

const STORE_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Null when the principal may perform `operation` on `storeId`; otherwise the refusal to return. */
export async function refuseUnlessPermitted(
  operation: GuardedOperation,
  storeId: string,
): Promise<ActionResult<never> | null> {
  const rule: PermissionRule = OPERATIONS[operation];
  // A store id, when one is named, must be a uuid: anything else never reaches the principal check
  // or the API. Only an organization-scoped operation may name none ('' — `createStore`, the roles).
  const unscoped = storeId === '' && rule.object === 'organization';
  if (!unscoped && !STORE_ID.test(storeId)) {
    return actionError({ fieldErrors: {}, formError: 'That store is not valid.' });
  }
  const principal = await loadPrincipal();
  if (!principal.ok) {
    // No principal, no mutation. A 401 is the ended session's panel; anything else is a message.
    const failure = { status: principal.status, error: principal.error };
    const refusal = failure.status === 401 || failure.status === 403 ? failure : undefined;
    return actionError(mapServerError(failure), refusal);
  }
  return refusalFor(principal.data, operation, storeId);
}

/**
 * The same decision for a principal already loaded: null when it holds the operation's relation on
 * the store, else the contract's `Forbidden` refusal. Pure — a bulk action loads the principal ONCE
 * and asks this per row: React's `cache()` memoises `loadPrincipal` within a server render, not
 * inside a server action's body, so calling `refuseUnlessPermitted` per row would cost one
 * `GET /admin/me` per row (#904 review).
 */
export function refusalFor(
  principal: Principal,
  operation: GuardedOperation,
  storeId: string,
): ActionResult<never> | null {
  const rule: PermissionRule = OPERATIONS[operation];
  if (holds(principal, rule, storeId)) return null;
  // The contract's `Forbidden` body, as `requiresRelation` in the state panels builds it.
  const object = ruleObject(rule, storeId);
  const error = {
    code: 'forbidden',
    message: `requires ${rule.relation} on ${object}`,
    details: { relation: rule.relation, object },
  };
  return actionError(mapServerError({ status: 403, error }), { status: 403, error });
}
