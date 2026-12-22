import { HqSectionGuard } from '@/components/shell/section-guard';
import { paramsFromRecord, readUnlessInvalid } from '@/lib/table/filter-rules';
import { isServiceAccount } from '@/lib/roles';
import { mayManageRoles } from '@/lib/roles/gate';
import { forStaffUserRows } from '@/lib/roles/user-row';
import { RequestErrorPanel } from '@/components/states/state-panel';
import { Badge } from '@/components/ui/badge';
import { Card, CardBody, CardHeader } from '@/components/ui/card';
import { listAuditLog, listStores, listUserRoles, listUsers } from '@/lib/api/admin';
import { parseTableQuery, toContractQuery } from '@/lib/table/query-state';
import { StaffUsersTable } from './users-table';
import {
  USER_FILTER_RULES,
  USER_URL_FILTER_KEYS,
  USERS_SORTABLE_COLUMNS,
  USERS_TABLE_DEFAULTS,
} from './users-table.config';
import type { AdminComponents } from '@/lib/api/admin-client';
import { loadPrincipal } from '@/lib/principal';
import {
  AssignRoleForm,
  InviteUserForm,
  RevokeAssignmentButton,
  type StoreOption,
} from './role-forms';

export const dynamic = 'force-dynamic';

type RoleAssignment = AdminComponents['RoleAssignment'];
type AuditEntry = AdminComponents['AuditEntry'];

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function formatTime(value: string | null): string {
  return value === null ? 'never' : value.replace('T', ' ').slice(0, 16);
}

/** Enough of a uuid to recognise and to read out, when there is no name to show. */
const shortId = (id: string): string => id.slice(0, 8);

/**
 * HQ · Roles (#428): staff users, their relations on the organization and on stores, invite,
 * assign and revoke, and each person's audit entries. Owner on organization:hq only — the section
 * guard refuses everyone else, and every mutation is re-checked server-side before the API
 * (`src/app/actions/roles.ts`). Audit entries are read per store the person is assigned to, with
 * `actor_id` (the contract's `listAuditLog` is `viewer` on `store:{store_id}`); only the time,
 * the action and the entity are shown — never the before/after bodies.
 */
export default async function RolesPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const raw = await searchParams;

  /*
   * The section is decided BEFORE anything is read (#1009 review, the pattern `(hq)/audit` already
   * follows). The API refuses a principal without `owner` on `organization:hq` anyway — that is the
   * real protection — but a screen must not ask for three lists it already knows it may not have.
   */
  const principal = await loadPrincipal();
  if (!principal.ok || !mayManageRoles(principal.data)) {
    return <HqSectionGuard id="roles">{null}</HqSectionGuard>;
  }
  const organizationId = principal.data.organization.id;

  /*
   * `?user=` selects the person below. Exactly ONE uuid: `?user=a&user=b` arrives as an array and
   * is refused outright rather than silently picking one of them — two selections are a crafted or
   * a mangled URL, and guessing which one was meant is how a panel ends up showing one person's
   * relations under another person's name.
   */
  const asked = raw['user'];
  const selected = typeof asked === 'string' && UUID.test(asked) ? asked : null;

  /*
   * The list is the shared table now (#870 item 2), so it has search, a page size and sorting — it
   * had none of those, not even paging, which on a staff list of any size meant scrolling and
   * hoping. The address carries no filter at all: `q` is a staff name or email and goes through
   * `searchStaffUsersAction` (POST), and `?user=` is not a filter — it is carried by `keepParams`
   * and never sent to the API.
   */
  // Every value kept: a filter given twice is named, not dropped (#1040 review).
  const search = paramsFromRecord(raw);
  const query = parseTableQuery(
    search,
    USER_URL_FILTER_KEYS,
    USERS_TABLE_DEFAULTS,
    USERS_SORTABLE_COLUMNS,
    USER_FILTER_RULES,
  );

  const [users, stores] = await Promise.all([
    readUnlessInvalid(query, () => listUsers(toContractQuery(query, { sortable: true }))),
    listStores({ limit: 100 }),
  ]);
  const storeOptions: StoreOption[] = stores.ok
    ? stores.data.items.map((store) => ({ id: store.id, label: `${store.name} (${store.code})` }))
    : [];
  const storeLabel = new Map(storeOptions.map((store) => [store.id, store.label]));
  const objectLabel = (assignment: RoleAssignment) =>
    assignment.object_type === 'organization'
      ? 'organization:hq'
      : (storeLabel.get(assignment.object_id) ?? assignment.object_id);

  /*
   * Everything in the panel is read by the selected **id**, not found in the list: the list is one
   * page now, so `?user=` plus page 2 or a different sort used to leave the panel empty (#1009
   * review). The name is the one thing the Admin API cannot give for an id — there is no `getUser`
   * (CONTRACT CHANGE #1013) — so it is shown when the person happens to be on the page in view and
   * the id is shown when they are not. The panel itself is always there.
   */
  const named =
    selected !== null && users.ok
      ? users.data.items.find((user) => user.id === selected)
      : undefined;
  // #860: a service account is shown read-only — its roles come from provision:service-accounts.
  const service = selected !== null && isServiceAccount(selected);
  const roles = selected !== null ? await listUserRoles(selected) : null;
  /*
   * A well-formed id that is nobody (#1009 re-review): a 404 from `listUserRoles` is the only
   * unambiguous "no such staff user" the admin can get, so the panel says so and offers no Assign
   * form — assigning a relation to an id that does not exist is not a thing to offer.
   *
   * **The contract documents no 404 on `listUserRoles`** (200 / 401 / 403 only), so this reads a
   * status the core sends and the yaml does not promise. An unknown id that answers 200 with no
   * relations is indistinguishable from a real person who simply has none — that is exactly what
   * `getUser` (CONTRACT CHANGE #1013) settles, and until it lands the description says the id could
   * not be confirmed rather than pretending it was.
   */
  const unknownUser = roles !== null && !roles.ok && roles.status === 404;
  const assignedStores =
    roles !== null && roles.ok
      ? [
          ...new Set(
            roles.data.items
              .filter((assignment) => assignment.object_type === 'store')
              .map((assignment) => assignment.object_id),
          ),
        ]
      : [];
  const audit =
    selected !== null
      ? await Promise.all(
          assignedStores.map(async (storeId) => ({
            storeId,
            result: await listAuditLog({ actor_id: selected, store_id: storeId, limit: 20 }),
          })),
        )
      : [];

  return (
    <HqSectionGuard id="roles">
      <div className="space-y-6">
        <Card>
          <CardHeader
            title="Staff users"
            description="Everyone who can sign in to the admin, and the relations they hold."
          />
          <CardBody>
            <StaffUsersTable
              rows={users.ok ? forStaffUserRows(users.data.items) : []}
              total={users.ok ? users.data.total : 0}
              query={query}
              selected={selected}
              emptyState={<p className="text-muted text-sm">No staff users yet.</p>}
              {...(users.ok ? {} : { error: { status: users.status, error: users.error } })}
            />
          </CardBody>
        </Card>

        {selected !== null && (
          <Card>
            <CardHeader
              title={
                named?.display_name ??
                (unknownUser ? 'No such staff user' : `Selected: ${shortId(selected)}`)
              }
              description={
                unknownUser
                  ? `Nothing is recorded for ${selected}. The person may have been removed since this link was made.`
                  : named !== undefined
                    ? service
                      ? `${named.email} — a service account: its relations and what it changed, read-only.`
                      : `${named.email} — relations, and what this person changed.`
                    : service
                      ? `A service account, selected by id (${selected}): its relations and what it changed, read-only.`
                      : `Selected by id (${selected}) — this person is not on the page of the list in view, so their name is not shown. Relations, and what they changed.`
              }
            />
            <CardBody className="space-y-5">
              {unknownUser ? (
                <p className="text-muted text-sm">
                  No staff user with this id. Nothing to show and nothing to assign — the staff list
                  above is the way back.
                </p>
              ) : (
                <>
                  {service && (
                    <p role="note" className="border-line rounded-md border px-3 py-2 text-sm">
                      Service account: its roles are provisioned by{' '}
                      <span className="font-mono">
                        pnpm --filter @platform/auth-sdk provision:service-accounts
                      </span>
                      , not here. Nothing on this card can change them.
                    </p>
                  )}
                  {roles !== null && !roles.ok ? (
                    <RequestErrorPanel status={roles.status} error={roles.error} />
                  ) : roles !== null && roles.data.items.length === 0 ? (
                    <p className="text-muted text-sm">
                      {service
                        ? 'No relations provisioned.'
                        : 'No relations yet — assign one below.'}
                    </p>
                  ) : (
                    <ul className="divide-line divide-y text-sm" aria-label="Relations">
                      {roles?.ok &&
                        roles.data.items.map((assignment) => {
                          const label = `${assignment.relation} on ${objectLabel(assignment)}`;
                          return (
                            <li
                              key={assignment.id}
                              className="flex flex-wrap items-center gap-3 py-2"
                            >
                              <Badge>{assignment.relation}</Badge>
                              <span>{objectLabel(assignment)}</span>
                              <span className="text-muted text-xs">
                                since {formatTime(assignment.created_at)}
                              </span>
                              {!service && (
                                <span className="ml-auto">
                                  <RevokeAssignmentButton
                                    userId={selected}
                                    assignmentId={assignment.id}
                                    label={label}
                                  />
                                </span>
                              )}
                            </li>
                          );
                        })}
                    </ul>
                  )}
                  {!service && (
                    <AssignRoleForm
                      userId={selected}
                      organizationId={organizationId}
                      stores={storeOptions}
                    />
                  )}

                  <section className="space-y-2" aria-label="Audit entries">
                    <h3 className="text-sm font-semibold">What this person changed</h3>
                    {assignedStores.length === 0 ? (
                      <p className="text-muted text-sm">
                        Audit entries are listed per store; this person holds no store relation.
                      </p>
                    ) : (
                      audit.map(({ storeId, result }) => (
                        <div key={storeId} className="space-y-1">
                          <h4 className="text-muted text-xs">
                            {storeLabel.get(storeId) ?? storeId}
                          </h4>
                          {!result.ok ? (
                            <RequestErrorPanel status={result.status} error={result.error} />
                          ) : result.data.items.length === 0 ? (
                            <p className="text-muted text-sm">Nothing recorded.</p>
                          ) : (
                            <ul className="text-sm" aria-label={`Audit entries for ${storeId}`}>
                              {result.data.items.map((entry: AuditEntry) => (
                                <li key={entry.id} className="flex gap-3 py-0.5">
                                  <span className="text-muted font-mono text-xs">
                                    {formatTime(entry.created_at)}
                                  </span>
                                  <span>{entry.action}</span>
                                  <span className="text-muted">{entry.entity_type}</span>
                                </li>
                              ))}
                            </ul>
                          )}
                        </div>
                      ))
                    )}
                  </section>
                </>
              )}
            </CardBody>
          </Card>
        )}

        <Card>
          <CardHeader
            title="Invite a staff user"
            description="Creates the person in Keycloak; an initial relation can be granted at once."
          />
          <CardBody>
            <InviteUserForm organizationId={organizationId} stores={storeOptions} />
          </CardBody>
        </Card>
      </div>
    </HqSectionGuard>
  );
}
