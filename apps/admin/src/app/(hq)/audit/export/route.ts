import { listAuditLog } from '@/lib/api/admin';
import type { AdminError } from '@/lib/api/admin-client';
import { exportCsv, readForExport } from '@/lib/audit/export';
import { mayReadAudit } from '@/lib/audit/gate';
import { loadAuditLookups } from '@/lib/audit/lookups';
import { actionMismatch, isFiltered, parseAuditQuery, zoneOf } from '@/lib/audit/query';
import { env } from '@/lib/env';
import { HQ_SECTIONS } from '@/lib/nav/sections';
import { loadPrincipal } from '@/lib/principal';
import { isServiceAccount } from '@/lib/roles';
import { startedHere } from '@/lib/security/same-origin';
import { csvFileName } from '@/lib/table/csv';

export const dynamic = 'force-dynamic';

const PRIVATE = {
  'cache-control': 'no-store, no-cache, must-revalidate, private',
  'x-content-type-options': 'nosniff',
};

const json = (status: number, error: AdminError) =>
  new Response(JSON.stringify(error), {
    status,
    headers: { ...PRIVATE, 'content-type': 'application/json; charset=utf-8' },
  });

/** The relation the `audit` section's own catalogue entry asks for, so the two cannot drift. */
const REQUIRED = HQ_SECTIONS.find((section) => section.id === 'audit')?.requires[0] ?? 'owner';

/**
 * Every entry the filters match, as CSV (#870 wave 1 item 3).
 *
 * In this order, each before the next:
 *
 * 1. **Started here.** Another site can't start this download with the owner's session (`startedHere`
 *    states the rule).
 * 2. **Allowed.** A route handler is not a screen: the section guard does nothing for a typed address, and
 *    `listAuditLog` itself is only `viewer` on a store (#896 Fable review). No session is 401, a failed
 *    `/admin/me` keeps its own status, and a principal without the section is 403.
 * 3. **Understood.** A filter that can't be used is a 400. Leaving it out would put more in the file.
 * 4. **Complete.** Read whole or refused (`readForExport`). An API refusal keeps its status; it never becomes
 *    an empty file that reads as "nothing happened".
 *
 * Nothing before step 4 reaches the Admin API. What a line may hold is decided in `lib/audit/export.ts`. The
 * core does not record this download yet (#1003), and the screen says so.
 */
export async function GET(request: Request): Promise<Response> {
  if (!startedHere(request.headers, env.appUrl)) {
    return json(403, {
      code: 'forbidden',
      message:
        'This export can only be started from the admin itself. Open HQ › Audit and use Export.',
    });
  }

  const principal = await loadPrincipal();
  if (!principal.ok) {
    return json(principal.status === 0 ? 502 : principal.status, principal.error);
  }
  if (!mayReadAudit(principal.data)) {
    return json(403, {
      code: 'forbidden',
      message: `You need the ${REQUIRED} relation on organization:hq to export the audit log.`,
      details: { relation: REQUIRED, object: 'organization:hq' },
    });
  }

  const query = parseAuditQuery(new URL(request.url).searchParams);
  if (query.invalid.length > 0 || actionMismatch(query) !== null) {
    return json(400, {
      code: 'validation_error',
      message:
        query.invalid.length > 0
          ? `The ${query.invalid.join(', ')} can't be used, so nothing was exported.`
          : 'That action is not recorded on that entity type, so there is nothing to export.',
    });
  }

  const entries = await readForExport(query, listAuditLog, isServiceAccount);
  if (!entries.ok) return json(entries.status === 0 ? 502 : entries.status, entries.error);

  const csv = exportCsv(entries.data, await loadAuditLookups(), zoneOf(query));
  // The byte-order mark makes a spreadsheet read accents and Japanese titles correctly.
  return new Response(`\uFEFF${csv}`, {
    status: 200,
    headers: {
      ...PRIVATE,
      'content-type': 'text/csv; charset=utf-8',
      'content-disposition': `attachment; filename="${csvFileName(isFiltered(query) ? 'audit-filtered' : 'audit-all')}"`,
    },
  });
}
