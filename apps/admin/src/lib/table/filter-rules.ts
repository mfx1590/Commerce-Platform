/**
 * What each list filter may hold, from the Admin API's own parameter types (#870 item 2).
 *
 * A filter value is checked BEFORE the API call. Unlike a bad sort (which falls back to the default, because a
 * sort can't show more than was asked for), a filter that can't be used stops the read and is named: leaving it
 * out would show the reader MORE than they asked for, and "Archive all matching" or an export would act on it.
 * `test/list-params-drift.test.ts` pins every list's rules to `admin-api.yaml`.
 *
 * Pure: no `next/*`, no I/O.
 */

export type FilterRule =
  | { kind: 'text' }
  | { kind: 'uuid' }
  | { kind: 'enum'; values: readonly string[] }
  | { kind: 'date-time' }
  /** `format: date`: a calendar day, `YYYY-MM-DD`, that exists (no 2026-02-30). */
  | { kind: 'date' }
  /** `type: integer`: whole digits, optionally negative. */
  | { kind: 'integer' }
  | { kind: 'boolean' };

export type FilterRules = Readonly<Record<string, FilterRule>>;

export const text = (): FilterRule => ({ kind: 'text' });
export const uuid = (): FilterRule => ({ kind: 'uuid' });
export const oneOf = (values: readonly string[]): FilterRule => ({ kind: 'enum', values });
export const dateTime = (): FilterRule => ({ kind: 'date-time' });
export const day = (): FilterRule => ({ kind: 'date' });
export const whole = (): FilterRule => ({ kind: 'integer' });
export const flag = (): FilterRule => ({ kind: 'boolean' });

/** The longest value any filter takes; the API caps its own strings, this keeps nonsense out of a request. */
export const MAX_FILTER_LENGTH = 200;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/** RFC 3339, as the contract's `format: date-time`: a day, a time, and a zone. */
const DATE_TIME = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d{1,9})?)?(?:Z|[+-]\d{2}:\d{2})$/;
const DATE = /^\d{4}-\d{2}-\d{2}$/;

/** A day that is on the calendar: `Date.parse` rolls 2026-02-30 over to March, so the round trip is checked. */
function isCalendarDay(value: string): boolean {
  const date = new Date(`${value}T00:00:00.000Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

export function isValidFilter(rule: FilterRule, value: string): boolean {
  if (value.length > MAX_FILTER_LENGTH) return false;
  switch (rule.kind) {
    case 'text':
      return true;
    case 'uuid':
      return UUID.test(value);
    case 'enum':
      return rule.values.includes(value);
    case 'date-time':
      return (
        DATE_TIME.test(value) &&
        isCalendarDay(value.slice(0, 10)) &&
        !Number.isNaN(Date.parse(value))
      );
    case 'date':
      return DATE.test(value) && isCalendarDay(value);
    case 'integer':
      return /^-?\d{1,15}$/.test(value);
    case 'boolean':
      return value === 'true' || value === 'false';
  }
}

/** A key as a reader would say it: `category_id` → "category id". */
export function filterLabel(key: string): string {
  return key.replaceAll('_', ' ');
}

/**
 * The filters a list may send, and the ones that can't be used.
 *
 * Only keys in `rules` are looked at (anything else was never the list's, and is dropped as before). An empty
 * value is "no filter". Keys are looked up with `Object.hasOwn`, so `__proto__` or `toString` is not a rule.
 */
export function checkFilters(
  filters: Readonly<Record<string, unknown>>,
  rules: FilterRules,
): { filters: Record<string, string>; invalid: string[] } {
  const valid: Record<string, string> = {};
  const invalid: string[] = [];
  for (const key of Object.keys(rules)) {
    if (!Object.hasOwn(filters, key)) continue;
    // `?status=a&status=b` arrives as an array. Keeping one of the two would pick for the reader, and dropping
    // both would widen the list: it is named, like any other value that isn't one string. Every array is named,
    // a one-item or an empty one included (#1040 re-review): a page never sends one, so it was crafted.
    const raw = filters[key];
    if (raw === undefined || raw === null) continue;
    if (typeof raw !== 'string') {
      invalid.push(key);
      continue;
    }
    // A person types these: "5 " in Available below is 5.
    const value = raw.trim();
    if (value === '') continue;
    if (isValidFilter(rules[key]!, value)) valid[key] = value;
    else invalid.push(key);
  }
  return { filters: valid, invalid };
}

/**
 * The query a server path may send, built from the CHECKED values only (#1040 re-review): the declared keys,
 * each value as `checkFilters` passed it. A declared key that has no rule is passed on as trimmed text when it is
 * one string, and named when it is anything else, so nothing that narrows is ever dropped.
 */
export function checkedQuery(
  filters: Readonly<Record<string, unknown>>,
  filterKeys: readonly string[],
  rules: FilterRules,
): { filters: Record<string, string>; invalid: string[] } {
  const checked = checkFilters(filters, rules);
  const out: Record<string, string> = {};
  const invalid = [...checked.invalid];
  for (const key of filterKeys) {
    if (Object.hasOwn(rules, key)) {
      if (Object.hasOwn(checked.filters, key)) out[key] = checked.filters[key]!;
      continue;
    }
    if (!Object.hasOwn(filters, key)) continue;
    const raw = filters[key];
    if (raw === undefined || raw === null) continue;
    if (typeof raw !== 'string') invalid.push(key);
    else if (raw.trim() !== '') out[key] = raw.trim();
  }
  return { filters: out, invalid };
}

/** A page's search params, every value kept: a repeated key stays repeated, so the check can name it. */
export function paramsFromRecord(
  raw: Readonly<Record<string, string | string[] | undefined>>,
): URLSearchParams {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(raw)) {
    for (const each of Array.isArray(value) ? value : value === undefined ? [] : [value]) {
      params.append(key, each);
    }
  }
  return params;
}

/** The sentence a refused read shows, naming each filter. */
export function invalidFiltersMessage(invalid: readonly string[]): string {
  const names = invalid.map(filterLabel).join(', ');
  return `Nothing was read: the ${names} filter${invalid.length === 1 ? '' : 's'} can't be used. Correct ${invalid.length === 1 ? 'it' : 'them'} or clear the filters.`;
}

/** The error code of a read the admin refused itself because a filter can't be used. */
export const INVALID_FILTERS = 'invalid_filters';

export interface InvalidFiltersFailure {
  ok: false;
  status: 400;
  error: { code: typeof INVALID_FILTERS; message: string; details: { filters: string[] } };
}

export function invalidFiltersFailure(invalid: readonly string[]): InvalidFiltersFailure {
  return {
    ok: false,
    status: 400,
    error: {
      code: INVALID_FILTERS,
      message: invalidFiltersMessage(invalid),
      details: { filters: [...invalid] },
    },
  };
}

/**
 * The list read, or, when the address held a filter that can't be used, no read at all: the failure the page
 * renders in its place (`ApiStatePanel` names the filters and offers to clear them).
 */
export async function readUnlessInvalid<R>(
  query: { invalidFilters?: readonly string[] },
  read: () => Promise<R>,
): Promise<R | InvalidFiltersFailure> {
  const invalid = query.invalidFilters ?? [];
  return invalid.length > 0 ? invalidFiltersFailure(invalid) : read();
}
