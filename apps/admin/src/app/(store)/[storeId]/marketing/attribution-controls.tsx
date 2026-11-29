'use client';

import { usePathname, useRouter } from 'next/navigation';
import { useState } from 'react';
import { downloadCsv } from '@/components/table/export-csv';
import { Button } from '@/components/ui/button';
import type { AdminComponents } from '@/lib/api/admin-client';
import { attributionCsv, type Touch } from '@/lib/marketing/edit';
import { csvFileName, toCsv } from '@/lib/table/csv';

const control = 'border-line bg-surface h-9 rounded-md border px-2 text-sm';

/**
 * The attribution report's window and model, kept in the URL (`from`, `to` — whole UTC days, both
 * inclusive — and `touch`), so a link opens the same report. Any range is allowed.
 */
export function AttributionControls({
  fromDay,
  toDay,
  touch,
  search,
}: {
  /** The page's other URL parameters, kept when the window changes. */
  search: Readonly<Record<string, string>>;
  fromDay: string;
  toDay: string;
  touch: Touch;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const [from, setFrom] = useState(fromDay);
  const [to, setTo] = useState(toDay);
  const apply = (next: Record<string, string>) => {
    const query = new URLSearchParams(search as Record<string, string>);
    for (const [key, value] of Object.entries(next)) query.set(key, value);
    router.replace(`${pathname}?${query.toString()}`);
  };
  return (
    <form
      aria-label="Attribution window"
      className="flex flex-wrap items-end gap-3 text-sm"
      onSubmit={(event) => {
        event.preventDefault();
        apply({ from, to });
      }}
    >
      <label className="flex flex-col gap-1">
        <span className="text-muted text-xs">Touch</span>
        <select
          value={touch}
          onChange={(e) => apply({ touch: e.currentTarget.value })}
          className={control}
        >
          <option value="last">Last touch</option>
          <option value="first">First touch</option>
        </select>
      </label>
      <label className="flex flex-col gap-1">
        <span className="text-muted text-xs">From (UTC day)</span>
        <input
          type="date"
          value={from}
          onChange={(e) => setFrom(e.currentTarget.value)}
          className={control}
        />
      </label>
      <label className="flex flex-col gap-1">
        <span className="text-muted text-xs">To (UTC day, included)</span>
        <input
          type="date"
          value={to}
          onChange={(e) => setTo(e.currentTarget.value)}
          className={control}
        />
      </label>
      <Button type="submit" size="sm" variant="secondary">
        Show
      </Button>
    </form>
  );
}

/** The report as CSV — aggregates only (no customer or order ids), the currency in the header. */
export function AttributionCsvButton({
  report,
  campaignNames,
}: {
  report: AdminComponents['AttributionReport'];
  campaignNames: Readonly<Record<string, string>>;
}) {
  return (
    <Button
      size="sm"
      variant="secondary"
      onClick={() => {
        const { header, rows } = attributionCsv(report, campaignNames);
        downloadCsv(csvFileName(`attribution-${report.touch}-touch`), toCsv(header, rows));
      }}
    >
      Export CSV ({report.currency})
    </Button>
  );
}
