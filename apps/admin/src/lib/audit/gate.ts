/**
 * Who may see the audit log: the `audit` section's own rule, from its own catalogue entry, for the page and
 * the export alike. Both ask BEFORE any Admin API call: `listAuditLog` itself is only `viewer` on a store.
 */
import { visibleHqSections, type Principal } from '../nav/navigation';

export function mayReadAudit(principal: Principal): boolean {
  return visibleHqSections(principal).some((section) => section.id === 'audit');
}
