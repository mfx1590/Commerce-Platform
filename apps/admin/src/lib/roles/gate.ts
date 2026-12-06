/**
 * Who may see HQ › Roles: the section's own rule, from its own catalogue entry (`owner` on
 * `organization:hq`), asked BEFORE any Admin API call.
 *
 * The sibling of `src/lib/audit/gate.ts`, and for the same reason the #1004 review gave: the page
 * read three lists in one `Promise.all` and only then let `HqSectionGuard` decide, so a principal
 * who may not open Roles still cost `listUsers` + `listStores` + `GET /admin/me`. The API refuses
 * them, which is the real protection — but a screen must not ask for what it already knows it may
 * not have.
 */
import { visibleHqSections, type Principal } from '../nav/navigation';

export function mayManageRoles(principal: Principal): boolean {
  return visibleHqSections(principal).some((section) => section.id === 'roles');
}
