'use client';

import { ExportCsvButton } from '@/components/table/export-csv';
import { exportJournalLinesCsvAction, exportPayoutsCsvAction } from '@/app/actions/export-finance';

/**
 * "Export CSV" for the journal and the payouts.
 *
 * Thin client wrappers, and they have to be: `ExportCsvButton` takes a `run` **closure** over the
 * entity and the current filters, and a closure cannot cross the server/client boundary. The server
 * page hands over the id and the filters as plain values; both gates live inside the action.
 */
export function ExportJournalLinesButton({
  legalEntityId,
  filters,
}: {
  legalEntityId: string;
  filters: Record<string, string>;
}) {
  return (
    <ExportCsvButton
      what="journal-lines"
      run={() => exportJournalLinesCsvAction(legalEntityId, filters)}
    />
  );
}

export function ExportPayoutsButton({
  legalEntityId,
  filters,
}: {
  legalEntityId: string;
  filters: Record<string, string>;
}) {
  return (
    <ExportCsvButton what="payouts" run={() => exportPayoutsCsvAction(legalEntityId, filters)} />
  );
}
