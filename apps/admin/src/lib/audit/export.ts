/**
 * The audit log as a file (#870, follow-ups to #896): what it may hold, and how it is read. The most sensitive
 * file this app makes, so both are stricter than the screen. Pure: the route supplies the reads.
 */

import type { AdminComponents, AdminError, ApiResult } from '../api/admin-client';
import { toCsv, type CsvCell } from '../table/csv';
import { actorKindOf } from './actions';
import { actorLabel, type AuditLookups } from './projection';
import { MAX_LIMIT, toListQuery, type AuditQuery } from './query';
import { fieldChanges, isSafeField } from './redaction';
import { matchesSearch, type ReadPage } from './search';
import { inZone } from './zone';

type AuditEntry = AdminComponents['AuditEntry'];

/** The most entries one export READS. Over it nothing is written: a cut audit file looks complete. */
export const EXPORT_ENTRY_CAP = 5000;

/**
 * The only fields whose VALUES go into the file, per entity type. Its own list, not the screen's: adding a field
 * to the screen must never add it to a file that leaves the building. A value needs both lists.
 *
 * Left out on purpose, though the screen shows them: a promotion's `code` (whoever holds the file could use
 * it), and text staff typed as a name or a line of copy (campaigns, segments, price lists, feeds, a product's
 * subtitle). `test/audit-export.test.ts` pins this list exactly.
 */
export const EXPORT_VALUE_FIELDS: Readonly<Record<string, readonly string[]>> = {
  product: ['title', 'handle', 'status'],
  product_variant: ['sku', 'title', 'inventory_quantity', 'allow_backorder', 'manage_inventory'],
  product_category: ['name', 'handle'],
  order: [
    'status',
    'payment_status',
    'fulfillment_status',
    'display_id',
    'total_minor',
    'currency',
    'line_count',
    'payment_provider',
    'line_item_id',
    'from_quantity',
    'to_quantity',
    'lines',
    'refund_ids',
    'return_id',
    'exchanged_order_id',
    // #922: the cancel's reason CODE (an enum) and whether a note was given (a boolean). The note itself is in no
    // audit row, and the free-text `reason` of rows written before #922 is on neither list.
    'reason_code',
    'note_present',
  ],
  payment: ['status', 'amount_minor', 'authorized_minor', 'fee_minor', 'partial', 'captured_at'],
  promotion: ['type', 'status', 'starts_at', 'ends_at', 'usage_limit', 'stackable'],
  customer: ['status', 'customer_group_id', 'requested_at'],
  price_list: ['type', 'status', 'priority'],
  campaign: ['status', 'type'],
  segment: ['status'],
  product_feed: ['status', 'format'],
  stock_movement: ['reason', 'delta', 'warehouse_id', 'stock_item_id'],
  role_assignment: ['relation', 'object_type', 'object_id'],
  staff_user: ['status'],
};

export function isExportField(entityType: string, field: string): boolean {
  return (
    isSafeField(entityType, field) &&
    Object.hasOwn(EXPORT_VALUE_FIELDS, entityType) &&
    EXPORT_VALUE_FIELDS[entityType]!.includes(field)
  );
}

/** One line per changed field, so a spreadsheet can filter on `field`; an entry with none gets one line. */
export const EXPORT_COLUMNS = [
  'time_utc',
  'time_local',
  'time_zone',
  'store',
  'store_id',
  'actor',
  'actor_kind',
  'actor_id',
  'action',
  'entity_type',
  'entity_id',
  'field',
  'before',
  'after',
  'value_state',
  'request_id',
  'entry_id',
] as const;

/** A column name. `changed_fields` is a list of strings somebody wrote; anything else is not repeated. */
const FIELD_NAME = /^[A-Za-z][A-Za-z0-9_.]{0,63}$/;

/** A negative whole number stays one: the formula guard would turn a stock change of -5 into text. */
const cell = (value: string | null): CsvCell =>
  value !== null && /^-\d{1,15}$/.test(value) ? Number(value) : value;

export function exportLines(
  entry: AuditEntry,
  lookups: AuditLookups & { isServiceAccount: (id: string) => boolean },
  zone: string,
): CsvCell[][] {
  const at = new Date(entry.created_at);
  const local = inZone(at, zone);
  const kind = actorKindOf(entry, lookups.isServiceAccount);
  const before: CsvCell[] = [
    at.toISOString(),
    `${local.day}T${local.time}${local.offset}`,
    zone,
    entry.store_id === null ? 'organization' : (lookups.stores?.get(entry.store_id) ?? ''),
    entry.store_id,
    actorLabel(entry, lookups).name,
    kind,
    // A customer is neither named nor identified as the one who acted.
    kind === 'customer' ? null : entry.actor_id,
    entry.action,
    entry.entity_type,
    entry.entity_id,
  ];
  const after: CsvCell[] = [entry.request_id, entry.id];

  const changes = fieldChanges(entry);
  if (changes.length === 0) return [[...before, null, null, null, null, ...after]];
  return changes.map((change) => {
    const shown = change.kind === 'shown' && isExportField(entry.entity_type, change.field);
    return [
      ...before,
      FIELD_NAME.test(change.field) ? change.field : '(unreadable name)',
      shown ? cell(change.before) : null,
      shown ? cell(change.after) : null,
      shown ? 'shown' : 'withheld',
      ...after,
    ];
  });
}

export function exportCsv(
  entries: readonly AuditEntry[],
  lookups: AuditLookups & { isServiceAccount: (id: string) => boolean },
  zone: string,
): string {
  return toCsv(
    EXPORT_COLUMNS,
    entries.flatMap((entry) => exportLines(entry, lookups, zone)),
  );
}

const refusal = (status: number, code: string, message: string, details?: object) => ({
  ok: false as const,
  status,
  error: { code, message, ...(details === undefined ? {} : { details }) } as AdminError,
});

/**
 * Every entry the filters match, or a refusal; never a part.
 *
 * Read newest first, one page after the other, until a SHORT page. That is the only proof of the end. The log only
 * grows, so whatever is written meanwhile pushes the rest back: a page can repeat an entry (dropped by id) and can't
 * skip one. New entries don't all land on top: `created_at` can be the start of a slow transaction, so a batch can
 * appear in the middle of what is being read. A count can't end the read (it may be behind the rows beside it), and
 * it can't prove the read whole (new entries make up the number). Every entry there when the read began is in the
 * file; one written during it may be.
 */
export async function readForExport(
  asked: AuditQuery,
  readPage: ReadPage,
  isServiceAccount: (id: string) => boolean,
): Promise<ApiResult<AuditEntry[]>> {
  // The whole range: the page on screen and a search's "continue from there" are not part of it.
  const query: AuditQuery = { ...asked, before: null };
  const filters = { ...toListQuery(query), order: 'desc', limit: MAX_LIMIT };
  const seen = new Map<string, AuditEntry>();
  let expected = 0;
  // The empty page after exactly the cap, and one to spare for entries written while reading.
  const lastPage = EXPORT_ENTRY_CAP / MAX_LIMIT + 2;
  for (let page = 1; ; page += 1) {
    const result = await readPage({ ...filters, page });
    if (!result.ok) return result;
    const { items, total } = result.data;
    if (page === 1) {
      expected = total;
      if (total > EXPORT_ENTRY_CAP) {
        return refusal(
          422,
          'export_too_large',
          `These filters cover ${total.toLocaleString('en')} entries and one file holds at most ${EXPORT_ENTRY_CAP.toLocaleString('en')}. Nothing was exported. Choose a shorter range of days, or a store or entity type.`,
          { total, cap: EXPORT_ENTRY_CAP },
        );
      }
    }
    for (const entry of items) seen.set(entry.id, entry);
    if (items.length < MAX_LIMIT) break;
    if (page === lastPage) {
      return refusal(
        409,
        'export_incomplete',
        'The log grew too fast to be read to its end, so nothing was exported. Try again, or choose an end day that is over.',
        { read: seen.size, expected },
      );
    }
  }
  // Can't happen with a log that only grows. If it does, the file would be short.
  if (seen.size < expected) {
    return refusal(
      409,
      'export_incomplete',
      `Only ${seen.size.toLocaleString('en')} of ${expected.toLocaleString('en')} entries could be read, so nothing was exported. Try again.`,
      { read: seen.size, expected },
    );
  }
  const found = [...seen.values()].filter((entry) => matchesSearch(entry, query, isServiceAccount));
  return { ok: true, status: 200, data: query.order === 'asc' ? found.reverse() : found };
}
