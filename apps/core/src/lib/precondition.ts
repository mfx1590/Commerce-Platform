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

const RFC3339 = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{1,9})?(Z|[+-]\d{2}:\d{2})$/;

/** The precondition of a PATCH body: the instant as the client sent it, or null when there is none. 400 if malformed. */
export function expectedUpdatedAt(body: unknown): string | null {
  if (body === null || typeof body !== 'object') return null;
  const raw = (body as { expected_updated_at?: unknown }).expected_updated_at;
  if (raw === undefined) return null;
  if (typeof raw !== 'string' || !RFC3339.test(raw) || Number.isNaN(Date.parse(raw))) {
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
