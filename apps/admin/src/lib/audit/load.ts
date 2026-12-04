import { listAuditLog, listUsers } from '@/lib/api/admin';
import type { AdminComponents } from '@/lib/api/admin-client';
import { ACTIVITY_PAGE_SIZE, toAuditRows, type ActivityData } from './projection';
import { isServiceAccount } from '@/lib/roles';
import { loadPrincipal } from '@/lib/principal';
import { mayReadStaffNames } from './staff';

type StaffUser = AdminComponents['StaffUser'];
type AuditEntry = AdminComponents['AuditEntry'];

/** More payments than this on one order does not happen; the merge stays bounded. */
const MAX_PAYMENTS = 5;

// Both are defined in the pure `projection` module so a panel does not import this one.
export { ACTIVITY_PAGE_SIZE, type ActivityData };

/**
 * The audit read for one entity, reduced to rendered rows **here, on the server**.
 *
 * The fetching lives in this module rather than inside the panel so the panel stays a synchronous
 * component: a page that embeds an async child cannot be rendered by the screen tests (and the
 * page is the right place for its own data anyway). The raw `before`/`after` bodies die in
 * `toAuditRows` and never reach a client component.
 *
 * **Actor names need `owner` on `organization:hq`** — that is `listUsers`' permission. So the lookup
 * is made ONLY for an owner (#964), decided from the principal (`loadPrincipal` is `cache()`d per
 * render, so this adds no `/admin/me`). Everyone else gets "Staff (<short id>)" without a request
 * the API would refuse. An owner's lookup may still fail: the history renders anyway, with
 * "Unknown staff (<short id>)". Losing the whole panel because names are not available would be the
 * worse trade.
 */
export async function loadActivity({
  storeId,
  entityType,
  entityId,
  page = 1,
}: {
  storeId: string;
  entityType: string;
  entityId: string;
  page?: number;
}): Promise<ActivityData> {
  const [entries, users] = await Promise.all([
    listAuditLog({
      store_id: storeId,
      entity_type: entityType,
      entity_id: entityId,
      page,
      limit: ACTIVITY_PAGE_SIZE,
    }),
    staffLookup(),
  ]);

  if (!entries.ok) {
    return { rows: [], total: 0, page, error: { status: entries.status, error: entries.error } };
  }
  return {
    rows: toAuditRows(entries.data.items, { ...users, isServiceAccount }),
    total: entries.data.total,
    page,
  };
}

/**
 * The audit rows of an order's PAYMENTS.
 *
 * The order's own rows exist since #920 and are read by `loadActivity` with
 * `entityType: 'order'`; this function is the other half of that page, the money side.
 * `listAuditLog` takes one `entity_id`, so the payments are fetched in parallel and merged
 * newest-first, bounded at {@link MAX_PAYMENTS} and capped at one page — paging a merge of N
 * queries would misstate the ordering.
 */
export async function loadOrderPaymentActivity(
  storeId: string,
  paymentIds: readonly string[],
): Promise<ActivityData> {
  const ids = paymentIds.slice(0, MAX_PAYMENTS);
  if (ids.length === 0) return { rows: [], total: 0, page: 1 };

  const [results, users] = await Promise.all([
    Promise.all(
      ids.map((id) =>
        listAuditLog({
          store_id: storeId,
          entity_type: 'payment',
          entity_id: id,
          limit: ACTIVITY_PAGE_SIZE,
        }),
      ),
    ),
    staffLookup(),
  ]);

  const entries: AuditEntry[] = results
    .flatMap((result) => (result.ok ? result.data.items : []))
    .sort((a, b) => b.created_at.localeCompare(a.created_at))
    .slice(0, ACTIVITY_PAGE_SIZE);

  if (entries.length === 0) {
    const failed = results.find((result) => !result.ok);
    if (failed !== undefined && !failed.ok) {
      return { rows: [], total: 0, page: 1, error: { status: failed.status, error: failed.error } };
    }
  }
  return {
    rows: toAuditRows(entries, { ...users, isServiceAccount }),
    total: entries.length,
    page: 1,
  };
}

/** The staff names for an owner; for anyone else, no request and `namesWithheld` (#964). */
async function staffLookup(): Promise<{ staff: Map<string, StaffUser> } | { namesWithheld: true }> {
  const principal = await loadPrincipal();
  if (!principal.ok || !mayReadStaffNames(principal.data)) return { namesWithheld: true };
  const users = await listUsers({ limit: 100 });
  return { staff: new Map(users.ok ? users.data.items.map((user) => [user.id, user]) : []) };
}
