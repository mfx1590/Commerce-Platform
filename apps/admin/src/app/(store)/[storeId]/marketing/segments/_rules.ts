/**
 * The rule-builder's model of the frozen segment grammar (#149).
 *
 * **Plain module, no React, no `'use client'`** — the builder is a client component, the pages that render it
 * are server components, and a constant exported from a client module becomes a client reference when a server
 * component imports it (Memory-main global gotchas).
 *
 * The grammar itself is the contract's: `#/components/schemas/SegmentRules` and `SegmentPredicate` in
 * `admin-api.yaml` since contracts-v0.4.4. This file is the *editing* model — a flat list of rows the UI can
 * render — plus the two pure functions that convert between it and the contract shape. `toRules` is what the
 * acceptance criterion tests: the builder must emit exactly the JSON the contract defines. The type is the
 * structural half of that guarantee (a shape the contract does not describe does not compile) and
 * `test-contract/marketing` is the other half — it posts this output to Prism and lets the spec validate it,
 * so no copy of the grammar lives in this app.
 */

import type { AdminComponents } from '@/lib/api/admin-client';
import { formatMoneyInput, moneyErrorMessage, parseMoney } from '@/lib/forms/money';

export type SegmentRules = AdminComponents['SegmentRules'];
export type SegmentPredicate = SegmentRules['all'][number]['any'][number];

export type ValueKind =
  'integer' | 'money' | 'timestamp' | 'text' | 'consent' | 'countries' | 'uuids';

export interface FieldSpec {
  readonly field: SegmentPredicate['field'];
  readonly label: string;
  readonly ops: readonly { readonly op: string; readonly label: string }[];
  readonly value: ValueKind;
  readonly hint: string;
}

/**
 * Exactly the seven fields of `SegmentPredicate`, with the operators each one allows. Adding a row here
 * without adding it to the contract would produce a 400 at save time, which is the point of the closed set.
 */
export const SEGMENT_FIELDS: readonly FieldSpec[] = [
  {
    field: 'orders_count',
    label: 'Orders placed',
    ops: [
      { op: 'gte', label: 'at least' },
      { op: 'lte', label: 'at most' },
      { op: 'eq', label: 'exactly' },
    ],
    value: 'integer',
    hint: 'Cancelled orders are not counted.',
  },
  {
    field: 'total_spent_minor',
    label: 'Total spent',
    ops: [
      { op: 'gte', label: 'at least' },
      { op: 'lte', label: 'at most' },
      { op: 'eq', label: 'exactly' },
    ],
    value: 'money',
    // The currency is named beside the field (`fieldHint`): an amount without one is a guess.
    hint: 'Cancelled orders are not counted.',
  },
  {
    field: 'last_order_at',
    label: 'Last order',
    ops: [
      { op: 'after', label: 'after' },
      { op: 'before', label: 'before' },
    ],
    value: 'timestamp',
    hint: 'Days start at 00:00 UTC, so “after” a day includes that day. A customer who never ordered matches neither direction.',
  },
  {
    field: 'tags',
    label: 'Tag',
    ops: [
      { op: 'includes', label: 'includes' },
      { op: 'excludes', label: 'excludes' },
    ],
    value: 'text',
    hint: 'Read from customer.metadata.tags; no tags means the tag is simply absent.',
  },
  {
    field: 'consent',
    label: 'Marketing consent',
    ops: [
      { op: 'granted', label: 'granted for' },
      { op: 'not_granted', label: 'not granted for' },
      { op: 'never_asked', label: 'never asked for' },
    ],
    value: 'consent',
    hint: '"Not granted" is the suppression list: never asked, refused and opted out. "Never asked" is only those with no recorded decision — the re-consent audience; someone who refused is never in it.',
  },
  {
    field: 'country',
    label: 'Country',
    ops: [
      { op: 'in', label: 'is one of' },
      { op: 'not_in', label: 'is not one of' },
    ],
    value: 'countries',
    hint: 'The default shipping address only — a stale second address never pulls someone in.',
  },
  {
    field: 'customer_group_ids',
    label: 'Customer group',
    ops: [
      { op: 'in', label: 'is one of' },
      { op: 'not_in', label: 'is not one of' },
    ],
    value: 'uuids',
    hint: 'Matched against the customer group on the customer.',
  },
] as const;

/**
 * Not offered in an HQ template (#870 item 6, D3): what these two mean depends on the store it is
 * copied into. `total_spent_minor` is a bare number of minor units (50000 = EUR 500 or JPY 50 000)
 * and a customer group belongs to ONE store.
 */
const STORE_BOUND_FIELDS: readonly string[] = ['total_spent_minor', 'customer_group_ids'];

export const TEMPLATE_FIELDS: readonly FieldSpec[] = SEGMENT_FIELDS.filter(
  (spec) => !STORE_BOUND_FIELDS.includes(spec.field),
);

export const CONSENT_CHANNELS = ['email', 'sms'] as const;

export function specFor(field: string): FieldSpec | undefined {
  return SEGMENT_FIELDS.find((f) => f.field === field);
}

/**
 * The store's default currency, or null when the store could not be read. `total_spent_minor` is
 * compared in MINOR units, and how many minor units a typed amount is depends on the currency
 * (EUR 100 = 10000, JPY 100 = 100): without it an amount is neither shown nor sent (#976 review).
 */
export type StoreCurrency = string | null;

/** The line beside a field; an amount names its currency and what the core adds up. */
export function fieldHint(spec: FieldSpec, currency: StoreCurrency): string {
  if (spec.value !== 'money' || currency === null) return spec.hint;
  return `In ${currency}: type 100 for 100 ${currency}. Orders in other currencies are added by their number, not converted. ${spec.hint}`;
}

/** One editable row. `value` is always a string in the UI; `toRules` is what types it. */
export interface DraftPredicate {
  field: string;
  op: string;
  value: string;
  /**
   * A saved date: the day the input shows and the instant it stands for. An untouched date goes back
   * as that exact instant — the input holds a day only, so converting it back would move it.
   */
  original?: { shown: string; value: string };
  /** A saved row this form does not edit: shown in words, removable, and sent back exactly. */
  locked?: SegmentPredicate;
}

/** A group of rows combined with OR. Groups are combined with AND. */
export interface DraftGroup {
  any: DraftPredicate[];
}

export const EMPTY_PREDICATE: DraftPredicate = { field: 'orders_count', op: 'gte', value: '1' };

export function emptyDraft(): DraftGroup[] {
  return [];
}

/** The default row for a field, so switching field never leaves an operator the field does not allow. */
export function predicateFor(field: string): DraftPredicate {
  const spec = specFor(field);
  if (spec === undefined) return { ...EMPTY_PREDICATE };
  return { field, op: spec.ops[0]!.op, value: '' };
}

function parseList(value: string): string[] {
  return value
    .split(',')
    .map((part) => part.trim())
    .filter((part) => part !== '');
}

/** Why a row cannot be converted, for the inline message. `null` means it is fine. */
export function predicateProblem(row: DraftPredicate, currency: StoreCurrency): string | null {
  if (row.locked !== undefined) return null;
  const spec = specFor(row.field);
  if (spec === undefined) return 'Unknown field.';
  if (!spec.ops.some((o) => o.op === row.op))
    return `${spec.label} does not support that comparison.`;

  switch (spec.value) {
    case 'integer': {
      const n = Number(row.value);
      if (row.value.trim() === '' || !Number.isInteger(n)) return 'A whole number is needed.';
      if (n < 0) return 'Must not be negative.';
      return null;
    }
    case 'money': {
      if (currency === null) {
        return 'The store’s currency could not be read, so this amount can be neither shown nor saved. Reload to try again.';
      }
      const parsed = parseMoney(row.value, currency);
      return parsed.ok ? null : moneyErrorMessage(parsed.reason, currency, row.value);
    }
    case 'timestamp':
      return row.value.trim() === '' || Number.isNaN(Date.parse(row.value))
        ? 'A date is needed.'
        : null;
    case 'text':
      return row.value.trim() === '' ? 'A value is needed.' : null;
    case 'consent':
      return (CONSENT_CHANNELS as readonly string[]).includes(row.value) ? null : 'Pick a channel.';
    case 'countries': {
      const list = parseList(row.value);
      if (list.length === 0) return 'At least one country code.';
      // Case-insensitive on the way in — `toPredicate` upper-cases for the contract. Refusing `nl` when we
      // are about to write `NL` anyway is a validation message nobody learns anything from.
      return list.every((c) => /^[A-Za-z]{2}$/.test(c))
        ? null
        : 'Two-letter country codes, comma separated (NL, DE).';
    }
    case 'uuids': {
      const list = parseList(row.value);
      if (list.length === 0) return 'At least one group id.';
      return list.every((id) =>
        /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id),
      )
        ? null
        : 'Comma-separated ids.';
    }
  }
}

function toPredicate(row: DraftPredicate, currency: StoreCurrency): SegmentPredicate {
  if (row.locked !== undefined) return row.locked;
  const spec = specFor(row.field)!;
  switch (spec.value) {
    case 'integer':
      return { field: row.field, op: row.op, value: Number(row.value) } as SegmentPredicate;
    case 'money': {
      const parsed = currency === null ? null : parseMoney(row.value, currency);
      // `toRules` converts only rows `predicateProblem` passed.
      if (parsed === null || !parsed.ok) throw new Error('an amount was converted unchecked');
      return { field: row.field, op: row.op, value: parsed.amountMinor } as SegmentPredicate;
    }
    case 'timestamp':
      if (row.original !== undefined && row.value === row.original.shown) {
        return { field: row.field, op: row.op, value: row.original.value } as SegmentPredicate;
      }
      return {
        field: row.field,
        op: row.op,
        value: new Date(Date.parse(row.value)).toISOString(),
      } as SegmentPredicate;
    case 'countries':
      return {
        field: row.field,
        op: row.op,
        value: parseList(row.value).map((c) => c.toUpperCase()),
      } as SegmentPredicate;
    case 'uuids':
      return { field: row.field, op: row.op, value: parseList(row.value) } as SegmentPredicate;
    default:
      return { field: row.field, op: row.op, value: row.value.trim() } as SegmentPredicate;
  }
}

/**
 * The draft as the contract's `SegmentRules`. Returns `null` when any row is incomplete, so the builder never
 * sends half a rule and gets a 400 it could have prevented — the server still decides, this just stops the
 * obviously-wrong request.
 *
 * Empty groups are dropped rather than sent: the contract requires `any` to have at least one predicate, and
 * an empty group would match nobody, which is never what someone meant to save. `all: []` (no groups at all)
 * is legal and means every customer of the store.
 */
export function toRules(
  groups: readonly DraftGroup[],
  currency: StoreCurrency,
): SegmentRules | null {
  const all: SegmentRules['all'] = [];
  for (const group of groups) {
    const rows = group.any.filter((row) => row.field !== '' || row.value !== '');
    if (rows.length === 0) continue;
    if (rows.some((row) => predicateProblem(row, currency) !== null)) return null;
    all.push({ any: rows.map((row) => toPredicate(row, currency)) });
  }
  return { v: 1, all };
}

/** A saved instant as the UTC day a date input can show (it shows nothing for a full ISO string). */
function dayOf(value: string): string | null {
  const t = Date.parse(value);
  return Number.isNaN(t) ? null : new Date(t).toISOString().slice(0, 10);
}

function toDraftRow(
  row: { field?: unknown; op?: unknown; value?: unknown },
  currency: StoreCurrency,
): DraftPredicate {
  const field = String(row.field ?? '');
  const op = String(row.op ?? '');
  const value = Array.isArray(row.value) ? row.value.join(', ') : String(row.value ?? '');
  const kind = specFor(field)?.value;
  if (kind === 'money') {
    // Minor units are never shown as if they were the amount: no currency, no figure.
    const known = currency !== null && typeof row.value === 'number';
    return { field, op, value: known ? formatMoneyInput(row.value as number, currency) : '' };
  }
  if (kind === 'timestamp') {
    const shown = dayOf(value);
    if (shown !== null) return { field, op, value: shown, original: { shown, value } };
  }
  return { field, op, value };
}

/** The saved rules as editable rows. Unknown shapes yield an empty draft rather than throwing. */
export function toDraft(rules: unknown, currency: StoreCurrency): DraftGroup[] {
  if (rules === null || typeof rules !== 'object') return [];
  const all = (rules as { all?: unknown }).all;
  if (!Array.isArray(all)) return [];
  return all.flatMap((group): DraftGroup[] => {
    const any = (group as { any?: unknown }).any;
    if (!Array.isArray(any)) return [];
    return [
      {
        any: any.map((p) =>
          toDraftRow(p as { field?: unknown; op?: unknown; value?: unknown }, currency),
        ),
      },
    ];
  });
}

/** A template's saved rules as rows: the store-bound ones are locked, the rest are editable. */
export function toTemplateDraft(rules: SegmentRules): DraftGroup[] {
  return rules.all.map((group) => ({
    any: group.any.map((predicate) =>
      STORE_BOUND_FIELDS.includes(predicate.field)
        ? { field: predicate.field, op: predicate.op, value: '', locked: predicate }
        : toDraftRow(predicate, null),
    ),
  }));
}

/**
 * Whether `next` adds a store-bound row the template does not already have. The form offers none;
 * this is the same rule for the server action, which anything can call.
 */
export function addsStoreBoundRow(next: SegmentRules, stored: SegmentRules): boolean {
  const key = (p: SegmentPredicate) => JSON.stringify([p.field, p.op, p.value]);
  const rows = (rules: SegmentRules) =>
    rules.all
      .flatMap((group) => group.any)
      .filter((p) => STORE_BOUND_FIELDS.includes(p.field))
      .map(key);
  const had = new Set(rows(stored));
  return rows(next).some((row) => !had.has(row));
}
