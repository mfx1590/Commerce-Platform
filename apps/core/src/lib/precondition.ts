// The Admin API's optional update precondition (#975): `expected_updated_at` in the body of the wholesale PATCHes
// (updateStore, updateCampaign, updateSegment, updateSegmentTemplate, updateFeed, updateShippingOption). When given,
// the write applies only if the row's `updated_at` is EXACTLY that instant; otherwise 409 `stale`, nothing written.
//
// How a writer uses it:
//   const expected = expectedUpdatedAt(body);                       // null when absent; 400 when malformed
//   UPDATE … WHERE id = $1 AND ($n::timestamptz IS NULL OR updated_at = $n::timestamptz) RETURNING …
//   0 rows and the row exists → throw staleError(what, expected, row.updated_at)
// The comparison happens in SQL, on the stored value: the five tables store `updated_at` as timestamptz(3)
// (@platform/db 0210), the precision the API renders, so the value a client read compares equal — and a value
// carrying finer digits than it was given does not. A writer that already holds the row lock may compare under
// that lock instead (`isFresh`), which is the same thing.
import type { Queryable } from '@platform/db';
import { AppError, validationError } from './errors';

/** The body property; `<X>Update = allOf[<X>Input, UpdatePrecondition]` in admin-api.yaml. */
export interface UpdatePrecondition {
  expected_updated_at?: string | undefined;
}

const RFC3339 =
  /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})(\.\d{1,9})?(Z|[+-](\d{2}):(\d{2}))$/;

/**
 * A real instant, not just the right punctuation: the value goes into a `::timestamptz` cast, and Postgres refuses
 * `2026-02-30` (a 500 if it got that far) where JavaScript's `Date.parse` quietly rolls it over to March.
 */
function isInstant(raw: string): boolean {
  const m = RFC3339.exec(raw);
  if (!m) return false;
  const [year, month, day, hour, minute, second] = m.slice(1, 7).map(Number) as [
    number,
    number,
    number,
    number,
    number,
    number,
  ];
  if (year < 1 || month < 1 || month > 12 || day < 1) return false;
  if (day > new Date(Date.UTC(year, month, 0)).getUTCDate()) return false; // the last day of that month
  if (hour > 23 || minute > 59 || second > 59) return false;
  if (m[9] !== undefined && (Number(m[9]) > 23 || Number(m[10]) > 59)) return false; // the UTC offset
  return true;
}

/** The precondition of a PATCH body: the instant as the client sent it, or null when there is none. 400 if malformed. */
export function expectedUpdatedAt(body: unknown): string | null {
  if (body === null || typeof body !== 'object') return null;
  const raw = (body as { expected_updated_at?: unknown }).expected_updated_at;
  if (raw === undefined) return null;
  if (typeof raw !== 'string' || !isInstant(raw)) {
    throw validationError('invalid expected_updated_at', {
      expected_updated_at: 'an RFC 3339 date-time: the updated_at exactly as the API returned it',
    });
  }
  return raw;
}

/** True when a body carries nothing but the precondition: a PATCH of nothing. */
export function onlyPrecondition(body: object): boolean {
  return Object.keys(body).every((key) => key === 'expected_updated_at');
}

/** 409 `stale`: the record changed since the client read it; nothing was written. */
export function staleError(what: string, expected: string, actual: Date): AppError {
  return new AppError('stale', `the ${what} changed since expected_updated_at; nothing was saved`, {
    expected_updated_at: expected,
    updated_at: actual.toISOString(),
  });
}

/**
 * For a writer that holds the row lock: is the row's `updated_at` exactly `expected`? Compared in SQL on the stored
 * value. `table` is a literal chosen by the caller, never input.
 */
export async function isFresh(
  tx: Queryable,
  table: 'store',
  id: string,
  expected: string,
): Promise<boolean> {
  const r = await tx.query<{ fresh: boolean }>(
    `SELECT updated_at = $2::timestamptz AS fresh FROM ${table} WHERE id = $1`,
    [id, expected],
  );
  return r.rows[0]?.fresh === true;
}
