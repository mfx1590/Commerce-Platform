/**
 * Segment templates in words (#870 wave 1 item 6, PR D3). Plain module: the HQ form, the store's
 * "create from a template" page and the server actions all read it.
 *
 * Two kinds of rule do not mean the same thing in every store. "Total spent" is a bare number of
 * minor units: what it is worth is the store's currency. A customer group belongs to one store: the
 * ids of another store's groups match nobody here with "is one of", and EVERYBODY with "is not one
 * of" — which is how a template could silently create a segment of every customer.
 */

import { currencyDigits } from '@/lib/forms/money';
import { rulesAreExplicit } from '@/lib/marketing/segment-edit';
import { specFor, type SegmentPredicate, type SegmentRules, type StoreCurrency } from './_rules';

/** 50000 → "500.00 EUR" / "50,000 JPY". */
export function amountIn(minor: number, currency: string): string {
  const digits = currencyDigits(currency);
  const figure = new Intl.NumberFormat('en-GB', {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  }).format(minor / 10 ** digits);
  return `${figure} ${currency}`;
}

/** A saved instant as its UTC day, with the time when it is not the start of that day. */
export function instantInWords(value: string): string {
  const t = Date.parse(value);
  if (Number.isNaN(t)) return value;
  const iso = new Date(t).toISOString();
  return iso.endsWith('T00:00:00.000Z')
    ? iso.slice(0, 10)
    : `${iso.slice(0, 10)} ${iso.slice(11, 19)} UTC`;
}

function inWords(predicate: SegmentPredicate, value: string): string {
  const spec = specFor(predicate.field);
  const op = spec?.ops.find((o) => o.op === predicate.op)?.label ?? predicate.op;
  return `${spec?.label ?? predicate.field} ${op} ${value}`;
}

function plainValue(predicate: SegmentPredicate): string {
  if (predicate.field === 'last_order_at') return instantInWords(String(predicate.value));
  return Array.isArray(predicate.value) ? predicate.value.join(', ') : String(predicate.value);
}

/**
 * A stored store-bound row as the HQ template form shows it. `currencies` = the default currencies
 * of the organization's stores; null when they could not be read.
 */
export function lockedRowInWords(
  predicate: SegmentPredicate,
  currencies: readonly string[] | null,
): { text: string; note: string } {
  if (predicate.field === 'customer_group_ids') {
    const n = predicate.value.length;
    return {
      text: inWords(predicate, `${n} stored ${n === 1 ? 'group' : 'groups'}`),
      note: `A customer group belongs to one store. In every other store this row matches ${predicate.op === 'in' ? 'nobody' : 'everybody'}. It is kept as it is; it can only be removed.`,
    };
  }
  const known = currencies !== null && currencies.length > 0;
  const worth = known
    ? currencies.map((currency) => amountIn(Number(predicate.value), currency)).join(' / ')
    : `${String(predicate.value)} (minor units)`;
  return {
    text: inWords(predicate, worth),
    note: `${known ? 'One stored number, shown in each store’s default currency: what it is worth depends on the store.' : 'The stores’ currencies could not be read, so this is the bare stored number.'} It is kept as it is; it can only be removed.`,
  };
}

// ------------------------------------------------------------------ creating a segment from one

export interface StoreGroup {
  id: string;
  name: string;
}

export interface SummaryRow {
  text: string;
  /** What to know about this row in THIS store. */
  note: string | null;
}

export interface TemplateSummary {
  /** AND of ORs, in words. Empty = every customer of the store. */
  groups: SummaryRow[][];
  /** Why a segment cannot be created straight from the template; empty = it can. */
  blocked: string[];
  /**
   * The amounts in this store's currency, when there are any. The person confirms exactly this
   * text, and the action compares it with what it reads itself (a bound confirmation).
   */
  confirmation: string | null;
}

export function hasGroupRow(rules: unknown): boolean {
  return (
    rulesAreExplicit(rules) &&
    rules.all.some((group) => group.any.some((p) => p.field === 'customer_group_ids'))
  );
}

function foreignCount(ids: readonly string[], own: readonly StoreGroup[]): number {
  const mine = new Set(own.map((group) => group.id.toLowerCase()));
  return ids.filter((id) => !mine.has(id.toLowerCase())).length;
}

/**
 * The "is not one of" group rows that mean EVERYBODY in this store: none of their groups is the
 * store's. A segment is never created with one, from a template or from the form.
 */
export function rowsMatchingEverybody(
  rules: SegmentRules,
  ownGroups: readonly StoreGroup[],
): SegmentPredicate[] {
  return rules.all
    .flatMap((group) => group.any)
    .filter(
      (p) =>
        p.field === 'customer_group_ids' &&
        p.op === 'not_in' &&
        foreignCount(p.value, ownGroups) === p.value.length,
    );
}

export const MATCHES_EVERYBODY =
  'A “Customer group is not one of” row names only groups that are not this store’s, so it matches everybody here. Remove that row or name this store’s groups; nothing was created.';

function summariseGroupRow(
  predicate: Extract<SegmentPredicate, { field: 'customer_group_ids' }>,
  ownGroups: readonly StoreGroup[] | null,
): SummaryRow {
  const ids = predicate.value;
  if (ownGroups === null) {
    return {
      text: inWords(predicate, `${ids.length} ${ids.length === 1 ? 'group' : 'groups'}`),
      note: 'This store’s customer groups could not be read.',
    };
  }
  const names = new Map(ownGroups.map((group) => [group.id.toLowerCase(), group.name]));
  const text = inWords(
    predicate,
    ids.map((id) => names.get(id.toLowerCase()) ?? 'a group of another store').join(', '),
  );
  const foreign = foreignCount(ids, ownGroups);
  if (foreign === 0) return { text, note: null };
  if (foreign < ids.length) {
    return {
      text,
      note: `${foreign} of its ${ids.length} groups are not this store’s and change nothing here.`,
    };
  }
  return {
    text,
    note:
      predicate.op === 'in'
        ? 'Not this store’s: this row matches nobody here.'
        : 'Not this store’s: this row matches everybody here.',
  };
}

/** What the template means in one store. `ownGroups` null = the store's groups were not read. */
export function summariseTemplate(
  rules: unknown,
  currency: StoreCurrency,
  ownGroups: readonly StoreGroup[] | null,
): TemplateSummary {
  if (!rulesAreExplicit(rules)) {
    return {
      groups: [],
      blocked: ['The template’s rules could not be read.'],
      confirmation: null,
    };
  }
  const blocked = new Set<string>();
  const amounts: string[] = [];
  const groups = rules.all.map((group) =>
    group.any.map((predicate): SummaryRow => {
      if (predicate.field === 'customer_group_ids') {
        if (ownGroups === null) {
          blocked.add(
            'This store’s customer groups could not be read, so the customer-group row cannot be checked. Reload to try again.',
          );
        }
        return summariseGroupRow(predicate, ownGroups);
      }
      if (predicate.field === 'total_spent_minor') {
        if (currency === null) {
          blocked.add(
            'This store’s currency could not be read, so the template’s amount cannot be shown. Reload to try again.',
          );
          return { text: inWords(predicate, '(amount not shown)'), note: null };
        }
        const text = inWords(predicate, amountIn(predicate.value, currency));
        amounts.push(text);
        return {
          text,
          note: `The template stores a bare number; in this store it is read as ${currency}.`,
        };
      }
      return { text: inWords(predicate, plainValue(predicate)), note: null };
    }),
  );
  if (ownGroups !== null && rowsMatchingEverybody(rules, ownGroups).length > 0) {
    blocked.add(MATCHES_EVERYBODY);
  }
  return {
    groups,
    blocked: [...blocked],
    confirmation: amounts.length === 0 ? null : amounts.join('; '),
  };
}
