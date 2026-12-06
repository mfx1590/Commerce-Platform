/**
 * One staff user as the Roles list renders it, built here because both the server page and the
 * POST-backed search action (`src/app/actions/search-lists.ts`) answer the same rows.
 *
 * The row carries the **email** — on screen because an operator managing roles has to tell two
 * people apart. That is also why this list has no CSV: a download of every staff email is a bulk
 * extraction of personal data, the rule the customers list already follows
 * (`test/roles-screens.test.tsx` pins that there is no export control anywhere on the page).
 *
 * Not a `ClientSafe<…>` projection, and deliberately so: `StaffUser` has exactly these five fields
 * and the screen shows all five, so there is nothing for a projection to hold back and
 * `markClientSafe` refuses a value that is structurally the record itself (`src/lib/client-safe.ts`
 * — the brand exists to stop a record from being handed over *with its hidden fields*). What is
 * left of the rule is enforced by `service` being required: a raw `StaffUser` does not satisfy
 * `StaffUserRow`, so the record cannot reach a client component by accident.
 */

import type { AdminComponents } from '../api/admin-client';
import { isServiceAccount } from './index';

type StaffUser = AdminComponents['StaffUser'];

export interface StaffUserRow {
  id: string;
  display_name: string;
  email: string;
  status: StaffUser['status'];
  last_login_at: string | null;
  /** Resolved on the server (#860): a service account is read-only on this page. */
  service: boolean;
}

export function forStaffUserRow(user: StaffUser): StaffUserRow {
  return {
    id: user.id,
    display_name: user.display_name,
    email: user.email,
    status: user.status,
    last_login_at: user.last_login_at,
    service: isServiceAccount(user.id),
  };
}

export const forStaffUserRows = (users: readonly StaffUser[]): StaffUserRow[] =>
  users.map(forStaffUserRow);
