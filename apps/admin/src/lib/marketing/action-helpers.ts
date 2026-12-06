/** What the Marketing server actions share (store and HQ): id check, refusals, a failed read-back. */

import 'server-only';

import type { AdminError } from '../api/admin-client';
import { actionError, type ActionResult } from '../forms/action-result';
import { mapServerError } from '../forms/server-errors';

export const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function refuse(message: string, field?: string): ActionResult<never> {
  return actionError(
    field === undefined
      ? { fieldErrors: {}, formError: message }
      : { fieldErrors: { [field]: message }, formError: null },
  );
}

export function readFailure(result: {
  ok: false;
  status: number;
  error: AdminError;
}): ActionResult<never> {
  const failure = { status: result.status, error: result.error };
  return actionError(
    mapServerError(failure),
    failure.status === 401 || failure.status === 403 ? failure : undefined,
  );
}
