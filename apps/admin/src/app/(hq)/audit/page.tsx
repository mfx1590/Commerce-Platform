import Link from 'next/link';
import { ActivityRows } from '@/components/audit/activity-panel';
import { HqSectionGuard } from '@/components/shell/section-guard';
import { RequestErrorPanel } from '@/components/states/state-panel';
import { Card, CardBody, CardHeader } from '@/components/ui/card';
import { listAuditLog } from '@/lib/api/admin';
import type { AdminComponents, AdminError } from '@/lib/api/admin-client';
import { ACTOR_KIND_LABELS, ACTOR_KINDS, AUDITED_ACTIONS } from '@/lib/audit/actions';
import { EXPORT_ENTRY_CAP } from '@/lib/audit/export';
import { mayReadAudit } from '@/lib/audit/gate';
import { loadAuditLookups } from '@/lib/audit/lookups';
import { toAuditRows } from '@/lib/audit/projection';
import {
  actionMismatch,
  AUDITED_ENTITY_TYPES,
  clearedSearch,
  entityHistorySearch,
  isFiltered,
  isSearch,
  parseAuditQuery,
  toListQuery,
  toSearch,
  zoneOf,
  type AuditQuery,
} from '@/lib/audit/query';
import { SEARCH_LIMIT, searchAuditLog, type SearchResult } from '@/lib/audit/search';
import { formatInZone } from '@/lib/audit/zone';
import { loadPrincipal } from '@/lib/principal';
import { isServiceAccount } from '@/lib/roles';
import { PAGE_SIZES } from '@/lib/table/page-size';
import { ExportButton } from './export-button';
import { ZoneField } from './zone-field';

type AuditEntry = AdminComponents['AuditEntry'];

export const dynamic = 'force-dynamic';

const INPUT =
  'border-line bg-canvas rounded-md border px-2 py-1 text-sm focus:outline-accent min-w-40';

/** Nothing records that the log was downloaded. Said on the control until the core does. */
const EXPORT_RECORD_ISSUE = 'https://github.com/mfx1590/Commerce-Platform/issues/1003';

const count = (value: number) => value.toLocaleString('en');

/**
 * The label stands beside its control and names it by id. Around a `<select>` it would hold every option's text,
 * and a screen reader reads that as the name.
 */
function Field({ id, label, children }: { id: string; label: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-1 text-xs">
      <label htmlFor={id} className="text-muted">
        {label}
      </label>
      {children}
    </div>
  );
}

type Listing =
  | { ok: true; items: AuditEntry[]; total: number; search: SearchResult | null }
  | { ok: false; status: number; error: AdminError };

/** One page of the log, or of a bounded search's matches. */
async function readListing(query: AuditQuery): Promise<Listing> {
  if (!isSearch(query)) {
    const page = await listAuditLog(toListQuery(query));
    return page.ok
      ? { ok: true, items: page.data.items, total: page.data.total, search: null }
      : page;
  }
  const found = await searchAuditLog(query, listAuditLog, isServiceAccount);
  if (!found.ok) return found;
  const { matches } = found.data;
  const ordered = query.order === 'asc' ? [...matches].reverse() : matches;
  const start = (query.page - 1) * query.limit;
  return {
    ok: true,
    items: ordered.slice(start, start + query.limit),
    total: matches.length,
    search: found.data,
  };
}

/** How far a search looked: an empty result is "not among these", never "there are none". */
function SearchReach({
  query,
  search,
  zone,
}: {
  query: AuditQuery;
  search: SearchResult;
  zone: string;
}) {
  const { looked, total, oldest, continueFrom } = search;
  const since = query.before === null ? '' : ` before ${formatInZone(query.before, zone)}`;
  return (
    <p role="status" className="text-sm">
      {continueFrom === null || oldest === null ? (
        `Looked at all ${count(looked)} entries${since} that match the other filters.`
      ) : (
        <>
          Looked at the newest {count(looked)} of {count(total)}
          {since}, back to {formatInZone(oldest, zone)}.{' '}
          <Link
            prefetch={false}
            className="text-accent hover:underline"
            href={`/audit?${toSearch({ ...query, page: 1, before: continueFrom })}`}
          >
            Continue from there
          </Link>
        </>
      )}
    </p>
  );
}

/**
 * HQ · Audit (#870 wave 1 item 3): every recorded change in the organization, filtered.
 *
 * **Checked first, read after.** The section's rule is applied before any Admin API call, so a refused
 * person causes none. `HqSectionGuard` then shows the refusal.
 *
 * **Scope is the server's, not this form's.** `listAuditLog` with no `store_id` returns what the
 * caller's own scope allows — organization scope sees every row including the ones with no store,
 * a store-scoped caller sees only their stores — and with `store_id` the core re-checks `viewer`
 * on that store before answering. The store filter here narrows a result the server has already
 * decided; it never widens one.
 *
 * **Nothing raw is rendered.** Rows become `AuditRow`s on the server, so a `before`/`after` body
 * never reaches the browser and never reaches the CSV. See `src/lib/audit/redaction.ts`.
 *
 * **Action and actor kind are a bounded search** (`src/lib/audit/search.ts`), because the API has no
 * parameter for them (#1001), and the screen says how far it looked.
 */
export default async function AuditPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const principal = await loadPrincipal();
  if (!principal.ok || !mayReadAudit(principal.data)) {
    return <HqSectionGuard id="audit">{null}</HqSectionGuard>;
  }

  const raw = await searchParams;
  const query = parseAuditQuery({
    get: (name) => {
      const value = raw[name];
      return typeof value === 'string' ? value : null;
    },
  });
  const zone = zoneOf(query);
  const mismatch = actionMismatch(query);
  const readable = query.invalid.length === 0 && mismatch === null;

  const [listing, lookups] = await Promise.all([
    readable ? readListing(query) : null,
    loadAuditLookups(),
  ]);

  const total = listing?.ok === true ? listing.total : 0;
  const shown = listing?.ok === true ? listing.items.length : 0;
  const first = (query.page - 1) * query.limit + 1;
  const hasMore = query.page * query.limit < total;
  const search = listing?.ok === true ? listing.search : null;
  const link = (page: number) => `/audit?${toSearch({ ...query, page })}`;
  const [previous, next] = query.order === 'asc' ? ['← Older', 'Newer →'] : ['← Newer', 'Older →'];

  return (
    <HqSectionGuard id="audit">
      <div className="space-y-6">
        <Card>
          <CardHeader
            title="Audit"
            description="Every change staff made, across the organization. Values are shown only for fields that are safe to print; everything else names the field and withholds the value."
          />
          <CardBody>
            {/* Keyed by the address: the fields are uncontrolled, and a link ("All changes") must refill them. */}
            <form
              key={toSearch(query)}
              method="get"
              aria-label="Audit filters"
              className="flex flex-wrap items-end gap-3"
            >
              <Field id="audit-store_id" label="Store">
                <select
                  id="audit-store_id"
                  name="store_id"
                  defaultValue={query.storeId ?? ''}
                  className={INPUT}
                >
                  <option value="">All stores</option>
                  {[...lookups.stores].map(([id, label]) => (
                    <option key={id} value={id}>
                      {label}
                    </option>
                  ))}
                </select>
              </Field>
              <Field id="audit-entity_type" label="Entity type">
                <select
                  id="audit-entity_type"
                  name="entity_type"
                  defaultValue={query.entityType ?? ''}
                  className={INPUT}
                >
                  <option value="">All types</option>
                  {AUDITED_ENTITY_TYPES.map((type) => (
                    <option key={type} value={type}>
                      {type.replaceAll('_', ' ')}
                    </option>
                  ))}
                </select>
              </Field>
              <Field id="audit-entity_id" label="Entity id">
                <input
                  id="audit-entity_id"
                  type="text"
                  name="entity_id"
                  defaultValue={query.entityId ?? ''}
                  placeholder="The full id"
                  className={`${INPUT} font-mono`}
                />
              </Field>
              <Field id="audit-actor_id" label="Actor">
                <select
                  id="audit-actor_id"
                  name="actor_id"
                  defaultValue={query.actorId ?? ''}
                  className={INPUT}
                >
                  <option value="">Anyone</option>
                  {[...lookups.staff.values()].map((user) => (
                    <option key={user.id} value={user.id}>
                      {user.display_name}
                      {isServiceAccount(user.id) ? ' (service account)' : ''}
                    </option>
                  ))}
                </select>
              </Field>
              <Field id="audit-from" label={`From (day in ${zone})`}>
                <input
                  id="audit-from"
                  type="date"
                  name="from"
                  defaultValue={query.from ?? ''}
                  className={INPUT}
                />
              </Field>
              <Field id="audit-to" label={`To (day in ${zone})`}>
                <input
                  id="audit-to"
                  type="date"
                  name="to"
                  defaultValue={query.to ?? ''}
                  className={INPUT}
                />
              </Field>
              <Field id="audit-tz" label="Time zone">
                <ZoneField id="audit-tz" zone={query.zone} className={INPUT} />
              </Field>
              <Field id="audit-order" label="Order">
                <select id="audit-order" name="order" defaultValue={query.order} className={INPUT}>
                  <option value="desc">Newest first</option>
                  <option value="asc">Oldest first</option>
                </select>
              </Field>
              <Field id="audit-limit" label="Rows per page">
                <select id="audit-limit" name="limit" defaultValue={query.limit} className={INPUT}>
                  {PAGE_SIZES.map((size) => (
                    <option key={size} value={size}>
                      {size}
                    </option>
                  ))}
                </select>
              </Field>
              <fieldset className="border-line flex flex-wrap items-end gap-3 rounded-md border p-2">
                <legend className="text-muted px-1 text-xs">
                  Searches the newest {count(SEARCH_LIMIT)} matching entries
                </legend>
                <Field id="audit-action" label="Action">
                  <select
                    id="audit-action"
                    name="action"
                    defaultValue={query.action ?? ''}
                    className={INPUT}
                  >
                    <option value="">Any action</option>
                    {Object.keys(AUDITED_ACTIONS).map((action) => (
                      <option key={action} value={action}>
                        {action}
                      </option>
                    ))}
                  </select>
                </Field>
                <Field id="audit-actor_kind" label="Actor kind">
                  <select
                    id="audit-actor_kind"
                    name="actor_kind"
                    defaultValue={query.actorKind ?? ''}
                    className={INPUT}
                  >
                    <option value="">Any kind</option>
                    {ACTOR_KINDS.map((kind) => (
                      <option key={kind} value={kind}>
                        {ACTOR_KIND_LABELS[kind]}
                      </option>
                    ))}
                  </select>
                </Field>
              </fieldset>
              <button
                type="submit"
                className="border-line bg-canvas rounded-md border px-3 py-1.5 text-sm font-medium"
              >
                Apply
              </button>
              {isFiltered(query) && (
                <Link
                  href={`/audit?${clearedSearch(query)}`}
                  className="text-accent text-sm hover:underline"
                >
                  Clear filters
                </Link>
              )}
            </form>
          </CardBody>
        </Card>

        <Card>
          <CardHeader
            title={
              shown === 0
                ? 'Changes'
                : `Changes · ${count(first)}–${count(first + shown - 1)} of ${count(total)}${search === null ? '' : ' found'}`
            }
            description="Open a record from its id, or list every change to it."
          />
          <CardBody>
            {listing === null ? (
              <p role="alert" className="text-sm">
                {query.invalid.length > 0
                  ? `Nothing was read: the ${query.invalid.join(', ')} in the address can't be used. Correct it or clear the filters.`
                  : `Nothing was read: ${query.action} is recorded on ${mismatch?.replaceAll('_', ' ')}, not on ${query.entityType?.replaceAll('_', ' ')}.`}
              </p>
            ) : !listing.ok ? (
              <RequestErrorPanel status={listing.status} error={listing.error} />
            ) : (
              <div className="space-y-3">
                {search !== null && <SearchReach query={query} search={search} zone={zone} />}
                {listing.items.length === 0 ? (
                  <p className="text-muted text-sm">
                    {total > 0
                      ? 'This page is past the last change.'
                      : search !== null
                        ? search.continueFrom === null
                          ? 'None of them match.'
                          : 'None of them match. Older entries were not looked at.'
                        : isFiltered(query)
                          ? 'No changes match these filters.'
                          : 'No changes recorded yet in the stores you can see.'}
                  </p>
                ) : (
                  <ActivityRows
                    rows={toAuditRows(listing.items, lookups)}
                    caption="Audit entries"
                    hq={{
                      zone,
                      historyHref: (row) => {
                        const history = entityHistorySearch(row.entity_type, row.entity_id, query);
                        return history === null ? null : `/audit?${history}`;
                      },
                    }}
                  />
                )}
                <div className="flex items-center gap-3 text-xs">
                  {query.page > 1 && (
                    <Link className="text-accent hover:underline" href={link(query.page - 1)}>
                      {previous}
                    </Link>
                  )}
                  {hasMore && (
                    <Link className="text-accent hover:underline" href={link(query.page + 1)}>
                      {next}
                    </Link>
                  )}
                </div>
                <div className="border-line flex flex-wrap items-start gap-3 border-t pt-3 text-xs">
                  <p className="text-muted max-w-prose">
                    The file holds every entry these filters match, not only this page or this
                    search&rsquo;s reach: one line per changed field. It carries staff names, and
                    fewer values than this screen. The filters besides action and actor kind may
                    cover about {count(EXPORT_ENTRY_CAP)} entries at most; above that nothing is
                    exported. This download is not itself recorded yet (
                    <a
                      className="text-accent hover:underline"
                      href={EXPORT_RECORD_ISSUE}
                      target="_blank"
                      rel="noreferrer"
                    >
                      #1003
                    </a>
                    ).
                  </p>
                  <div className="ml-auto">
                    <ExportButton
                      href={`/audit/export?${toSearch({ ...query, page: 1, before: null })}`}
                    />
                  </div>
                </div>
              </div>
            )}
          </CardBody>
        </Card>
      </div>
    </HqSectionGuard>
  );
}
