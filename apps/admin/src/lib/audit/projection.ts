/**
 * An audit entry as the screens render it: already redacted, with the actor named.
 *
 * `AuditRow` is what crosses into a `'use client'` table (src/lib/client-safe.ts: a client
 * component never takes a contract record). It has **no `before`/`after`** by construction — the
 * raw bodies are reduced to `FieldChange[]` on the server and the blobs are left behind, so
 * nothing unreviewed can reach the browser's Flight payload. The CSV has its own, narrower projection
 * (`export.ts`).
 *
 * Pure: no `next/*`, no I/O.
 */

import type { AdminComponents, AdminError } from '../api/admin-client';
import { recordHref } from './links';
import { fieldChanges, entityLabel, summarise, type FieldChange } from './redaction';

type AuditEntry = AdminComponents['AuditEntry'];
type StaffUser = AdminComponents['StaffUser'];

export const ACTIVITY_PAGE_SIZE = 20;

/**
 * What a panel renders: rows, the count, the page, or the refusal to show instead.
 *
 * It lives here, in the pure module, rather than beside the fetchers in `load.ts` — that module
 * imports the `server-only` API client, so a presentational component that needed this type was
 * dragging the whole server module into any test or client bundle that touched it.
 */
export interface ActivityData {
  rows: AuditRow[];
  total: number;
  page: number;
  /** Set when the audit read itself failed — the panel shows the refusal, not an empty table. */
  error?: { status: number; error: AdminError };
}

export type ActorKind = 'staff' | 'service' | 'system' | 'customer' | 'unknown';

export interface ActorLabel {
  name: string;
  kind: ActorKind;
}

export interface AuditRow {
  id: string;
  created_at: string;
  store_id: string | null;
  store_label: string | null;
  actor: ActorLabel;
  action: string;
  action_label: string;
  entity_type: string;
  entity_label: string;
  entity_id: string;
  /** The record's page, built from checked ids (`links.ts`); null when there is none. */
  record_href: string | null;
  summary: string;
  changes: readonly FieldChange[];
  request_id: string | null;
}

/** What the row renderer needs to put a name on an id. */
export interface AuditLookups {
  staff?: ReadonlyMap<string, StaffUser>;
  stores?: ReadonlyMap<string, string>;
  isServiceAccount?: (userId: string) => boolean;
  /**
   * The reader may not read staff names, so none were looked up (#964): a staff actor is "Staff (<short
   * id>)", not "Unknown staff", which would claim a lookup that never ran.
   */
  namesWithheld?: boolean;
  /**
   * The staff list could not be read, or not to its end: an id that isn't in it is "Name not read", not "Unknown
   * staff", which reads as a deleted account.
   */
  staffIncomplete?: boolean;
}

const shortId = (id: string) => id.slice(0, 8);

/**
 * Who did it, as a person rather than a uuid.
 *
 * A **customer** actor is never named: an audit row is read by staff, and the customer's name is
 * personal data this screen has no reason to show. A staff id that resolves to nobody (deleted
 * user, another organization's row) is labelled "unknown staff" with a short id — never a bare
 * uuid pretending to be a name, and never silently blank.
 */
export function actorLabel(entry: AuditEntry, lookups: AuditLookups = {}): ActorLabel {
  if (entry.actor_type === 'system') return { name: 'System', kind: 'system' };
  if (entry.actor_type === 'customer') return { name: 'Customer', kind: 'customer' };
  const id = entry.actor_id;
  if (id === null) return { name: 'Unknown', kind: 'unknown' };
  const user = lookups.staff?.get(id);
  const service = lookups.isServiceAccount?.(id) === true;
  if (user === undefined) {
    const label =
      lookups.namesWithheld === true
        ? 'Staff'
        : lookups.staffIncomplete === true
          ? 'Name not read'
          : 'Unknown staff';
    return { name: `${label} (${shortId(id)})`, kind: 'unknown' };
  }
  return { name: user.display_name, kind: service ? 'service' : 'staff' };
}

/** One entry, reduced to what a screen may render. */
export function toAuditRow(entry: AuditEntry, lookups: AuditLookups = {}): AuditRow {
  return {
    id: entry.id,
    created_at: entry.created_at,
    store_id: entry.store_id,
    store_label:
      entry.store_id === null ? null : (lookups.stores?.get(entry.store_id) ?? entry.store_id),
    actor: actorLabel(entry, lookups),
    action: entry.action,
    action_label: summarise(entry),
    entity_type: entry.entity_type,
    entity_label: entityLabel(entry.entity_type),
    entity_id: entry.entity_id,
    record_href: recordHref(entry),
    summary: summarise(entry),
    changes: fieldChanges(entry),
    request_id: entry.request_id,
  };
}

export function toAuditRows(
  entries: readonly AuditEntry[],
  lookups: AuditLookups = {},
): AuditRow[] {
  return entries.map((entry) => toAuditRow(entry, lookups));
}
