'use server';

import { getCustomer, listCustomerGroups, listCustomers, updateCustomer } from '@/lib/api/admin';
import type { AdminComponents } from '@/lib/api/admin-client';
import type { ActionResult } from '@/lib/forms/action-result';
import { outcomeOf, type BulkReport, type BulkSelection } from '@/lib/table/bulk';
import { runStoreBulkAction } from '@/lib/table/bulk-server';
import { refuseUnlessPermitted } from '@/lib/permissions/guard';
import {
  CUSTOMER_FILTER_KEYS,
  displayName,
  CUSTOMER_FILTER_RULES,
} from '@/app/(store)/[storeId]/customers/customers-table.config';

type Customer = AdminComponents['Customer'];

/** A uuid, or `null` for "no group" — both are things a reader can mean. */
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Bulk customer-group assignment (#870 wave 1 item 2).
 *
 * One `updateCustomer(…, { customer_group_id })` per row — the API has no bulk operation — through
 * `runStoreBulkAction`, so the selection, the cap, the per-row permission re-check, the
 * never-retried unknown outcome and the per-row report are the shared ones.
 *
 * **Gated at `store_admin`, deliberately stricter than `updateCustomer`'s `support`** (the
 * manager's decision, 12-04): a customer group selects price lists and promotions, so moving up to
 * 500 customers is a pricing decision rather than a support edit. Changing ONE customer's group
 * stays `support`, as the customer form has it. The screen says this, and
 * `src/lib/table/bulk-permissions.ts` records why; the rule is pinned as stricter-not-looser in
 * `test/action-permissions.test.ts`.
 *
 * Two rows are reported rather than written:
 *
 * - **already in that group** — read from the row the list returned for "all matching", or with
 *   `getCustomer` for a ticked id. A no-op write would still be an audit row saying somebody
 *   changed this customer, which is worse than useless when reading the trail later.
 * - **erased** — `Customer.status` carries `erased` (contract 0.4.x). On the "all matching" path
 *   the list row already says so, so no record is opened to find out; on the ticked path the row
 *   is read anyway (there is no row to read from), and the status comes from that same read. An
 *   erased customer has no group to be in. Either way `updateCustomer` is never called for one.
 *
 * The group id is checked against this store's groups **once, before any row** — a wrong id would
 * otherwise be up to 500 refused calls to the core — and the group's name comes from that same
 * read, so the report says "Assigned to Wholesale." rather than a uuid (#999 review).
 */
export async function bulkAssignCustomerGroupAction(
  storeId: string,
  groupId: string | null,
  selection: BulkSelection,
): Promise<ActionResult<BulkReport>> {
  if (groupId !== null && !UUID.test(groupId)) {
    return { status: 'error', fieldErrors: {}, formError: 'That customer group is not valid.' };
  }

  // The permission first — nothing is read before the principal is allowed to do this. The shared
  // runner checks it again (and per row); this one is so the group read below cannot precede it.
  const refused = await refuseUnlessPermitted('bulkAssignCustomerGroup', storeId);
  if (refused !== null) return refused;

  let groupName = 'no group';
  if (groupId !== null) {
    const groups = await listCustomerGroups(storeId);
    if (!groups.ok) {
      return {
        status: 'error',
        fieldErrors: {},
        formError: 'The customer groups could not be read, so nothing was assigned. Try again.',
      };
    }
    const group = groups.data.items.find((candidate) => candidate.id === groupId);
    if (group === undefined) {
      return {
        status: 'error',
        fieldErrors: {},
        formError:
          'That group does not belong to this store, so nothing was assigned. Reload the page — it may have been renamed or removed.',
      };
    }
    groupName = group.name;
  }

  return runStoreBulkAction<Customer>({
    operation: 'bulkAssignCustomerGroup',
    storeId,
    selection,
    filterKeys: CUSTOMER_FILTER_KEYS,
    filterRules: CUSTOMER_FILTER_RULES,
    idOf: (customer) => customer.id,
    labelOf: (customer) => displayName(customer),
    listPage: (filters) => (page, limit) => listCustomers(storeId, { ...filters, page, limit }),
    perRow: async (customerId, row) => {
      // The state before: the row the list already read, or one read for a ticked id.
      let before: Customer | null = row;
      if (before === null) {
        const read = await getCustomer(storeId, customerId);
        if (!read.ok) return outcomeOf(read, 'Assigned.');
        before = read.data;
      }
      const label = displayName(before);

      if (before.status === 'erased') {
        return { outcome: 'skipped', message: 'Erased — it has no group.', label };
      }
      if ((before.customer_group_id ?? null) === groupId) {
        return {
          outcome: 'skipped',
          message: groupId === null ? 'Already in no group.' : `Already in ${groupName}.`,
          label,
        };
      }

      const result = await updateCustomer(storeId, customerId, { customer_group_id: groupId });
      return {
        ...outcomeOf(
          result,
          groupId === null ? 'Removed from its group.' : `Assigned to ${groupName}.`,
        ),
        label,
      };
    },
    revalidate: [`/${storeId}/customers`],
  });
}
