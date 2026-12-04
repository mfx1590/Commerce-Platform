/**
 * Who may read staff display names (#964). `listUsers` is `owner` on organization:hq, so anyone else
 * would only be refused: the lookup is made for an owner and nobody else, and the rows say "Staff
 * (<short id>)" instead. Decided from the principal on the server, the same rule the customer page's
 * export trail uses (#870 item 4 PR C). REQUEST #891 asks for names readable below owner.
 */
import type { Principal } from '../nav/navigation';
import { expandOrganizationRelations, type Relation } from '../nav/relations';

export function mayReadStaffNames(principal: Principal): boolean {
  return expandOrganizationRelations(principal.organization_relations as Relation[]).has('owner');
}
