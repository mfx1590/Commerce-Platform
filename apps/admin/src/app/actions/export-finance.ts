'use server';

import { listJournalLines, listPayouts } from '@/lib/api/accounting';
import type { JournalLine, Payout } from '@/lib/api/accounting-client';
import type { ActionResult } from '@/lib/forms/action-result';
import { actionError } from '@/lib/forms/action-result';
import { exportHqList, type CsvExport } from '@/lib/table/export-server';
import {
  JOURNAL_CSV_HEADER,
  JOURNAL_FILTER_KEYS,
  JOURNAL_FILTER_RULES,
  PAYOUT_CSV_HEADER,
  PAYOUT_FILTER_KEYS,
  PAYOUT_FILTER_RULES,
} from '@/lib/finance';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const BAD_ENTITY = actionError({
  fieldErrors: {},
  formError: 'That legal entity is not valid.',
});

/**
 * "Export CSV" of HQ › Finance's journal lines and payouts (#870 item 2).
 *
 * Two gates, both before any read:
 *
 * - `exportHqList` asks the **finance HQ section** (`refuseUnlessHqSection`), because a server
 *   action is a public POST endpoint and the page's guard does nothing for a crafted request;
 * - every accounting call also re-checks `finance` on `organization:hq` inside
 *   `src/lib/api/accounting.ts`, and the service checks a third time.
 *
 * Only the keys the operation declares are sent back, so a crafted body cannot widen the file, and
 * the legal entity must be a uuid before it reaches a path.
 *
 * **No money is summed in either file**: every row carries its own `currency` and there is no
 * totals row. Minor units are written exactly as the service reports them.
 */
export async function exportJournalLinesCsvAction(
  legalEntityId: string,
  filters: Record<string, string>,
): Promise<ActionResult<CsvExport>> {
  if (!UUID.test(legalEntityId)) return BAD_ENTITY;
  return exportHqList<JournalLine>({
    sectionId: 'finance',
    filters,
    filterKeys: JOURNAL_FILTER_KEYS,
    filterRules: JOURNAL_FILTER_RULES,
    listPage: (query) => listJournalLines(legalEntityId, query),
    header: JOURNAL_CSV_HEADER,
    toRow: (line) => [
      line.id,
      line.entry_date,
      line.journal,
      line.account_code,
      line.account_name,
      line.debit_minor,
      line.credit_minor,
      line.currency,
      line.reference_type ?? null,
      line.reference_id ?? null,
      line.source_event_id,
      line.source_topic,
      line.posted_to_erp_at,
      line.erp_reference,
      line.store_id,
    ],
  });
}

export async function exportPayoutsCsvAction(
  legalEntityId: string,
  filters: Record<string, string>,
): Promise<ActionResult<CsvExport>> {
  if (!UUID.test(legalEntityId)) return BAD_ENTITY;
  return exportHqList<Payout>({
    sectionId: 'finance',
    filters,
    filterKeys: PAYOUT_FILTER_KEYS,
    filterRules: PAYOUT_FILTER_RULES,
    listPage: (query) => listPayouts(legalEntityId, query),
    header: PAYOUT_CSV_HEADER,
    toRow: (payout) => [
      payout.id,
      payout.provider,
      payout.provider_payout_id,
      payout.currency,
      payout.amount_minor,
      payout.arrival_date,
      payout.status,
      payout.line_count,
      payout.matched_count,
      payout.discrepancy_count,
      payout.posted_at,
      payout.imported_at,
      payout.reconciled_at,
    ],
  });
}
