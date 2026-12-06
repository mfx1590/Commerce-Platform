import Link from 'next/link';
import { RequestErrorPanel } from '@/components/states/state-panel';
import { Badge } from '@/components/ui/badge';
import { Card, CardBody, CardHeader } from '@/components/ui/card';
import { ACTIVITY_PAGE_SIZE, type ActivityData, type AuditRow } from '@/lib/audit/projection';
import { entityLabel } from '@/lib/audit/redaction';
import { formatInZone, inZone } from '@/lib/audit/zone';

/** `?activity=` on the page that hosts the panel; nothing else about that page changes. */
export function activityPage(raw: string | string[] | undefined): number {
  const value = typeof raw === 'string' ? Number.parseInt(raw, 10) : Number.NaN;
  return Number.isFinite(value) && value >= 1 ? value : 1;
}

function formatTime(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return date.toISOString().replace('T', ' ').slice(0, 16);
}

const ACTOR_TONE = {
  service: 'warning',
  system: 'neutral',
  customer: 'neutral',
  unknown: 'danger',
  staff: 'accent',
} as const;

function ChangeList({ row }: { row: AuditRow }) {
  if (row.changes.length === 0) return null;
  return (
    <ul className="text-muted mt-1 space-y-0.5 text-xs">
      {row.changes.map((change) => (
        <li key={change.field}>
          <span className="font-mono">{change.field}</span>{' '}
          {change.kind !== 'shown' ? (
            <span>changed — value not shown</span>
          ) : change.before === null ? (
            // The row records no previous value (`order.ship` writes `before: {}`): show what it
            // does say rather than inventing a "none" it never claimed.
            <span className="font-medium">{change.after}</span>
          ) : change.after === null ? (
            <span>
              was <span className="line-through">{change.before}</span>
            </span>
          ) : (
            <>
              <span className="line-through">{change.before}</span>
              {' → '}
              <span className="font-medium">{change.after}</span>
            </>
          )}
        </li>
      ))}
    </ul>
  );
}

/** The time in the reader's zone, with the exact UTC instant beneath it. */
function ZonedTime({ iso, zone }: { iso: string; zone: string }) {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return <>{iso}</>;
  return (
    <time dateTime={iso}>
      <span className="text-ink block">
        {zone === 'UTC' ? (
          // To the millisecond, as the log has it: two entries a moment apart stay apart.
          iso.replace('T', ' ').replace('Z', ' UTC')
        ) : (
          <>
            {formatInZone(iso, zone)}
            {/* The offset tells the two 01:30s of the night the clocks go back apart. */}
            {` ${inZone(date, zone).offset}`}
          </>
        )}
      </span>
      {zone !== 'UTC' && (
        <span className="block">{iso.replace('T', ' ').replace('Z', ' UTC')}</span>
      )}
    </time>
  );
}

function RecordCell({ row, historyHref }: { row: AuditRow; historyHref: string | null }) {
  const short = row.entity_id.slice(0, 8);
  const name = `${row.entity_label} ${short}`;
  return (
    <>
      <span className="block">{row.entity_label}</span>
      {row.record_href === null ? (
        <span className="font-mono" title={row.entity_id}>
          {short}
        </span>
      ) : (
        <Link
          prefetch={false}
          className="text-accent font-mono hover:underline"
          href={row.record_href}
          title={row.entity_id}
          aria-label={`Open ${name}`}
        >
          {short}
        </Link>
      )}
      {historyHref !== null && (
        <Link
          prefetch={false}
          className="text-accent mt-1 block hover:underline"
          href={historyHref}
          aria-label={`All changes to ${name}`}
        >
          All changes
        </Link>
      )}
    </>
  );
}

/**
 * Rows of an audit page, as a table. Shared by the entity panel and the HQ audit view so both read
 * the same — and so neither can start rendering a `before`/`after` body: an `AuditRow` has none.
 */
export function ActivityRows({
  rows,
  caption,
  hq,
}: {
  rows: readonly AuditRow[];
  caption: string;
  /** The HQ view: the store, the record with its links, and times in the reader's zone. */
  hq?: { zone: string; historyHref: (row: AuditRow) => string | null };
}) {
  return (
    <table className="w-full text-sm" aria-label={caption}>
      <thead className="text-muted text-left text-xs">
        <tr>
          <th className="py-1">{hq === undefined ? 'When' : `When (${hq.zone})`}</th>
          {hq !== undefined && <th>Store</th>}
          <th>Who</th>
          {hq !== undefined && <th>Record</th>}
          <th>What changed</th>
        </tr>
      </thead>
      <tbody className="divide-line divide-y align-top">
        {rows.map((row) => (
          <tr key={row.id}>
            <td className="text-muted py-2 pr-3 text-xs whitespace-nowrap">
              {hq === undefined ? (
                formatTime(row.created_at)
              ) : (
                <ZonedTime iso={row.created_at} zone={hq.zone} />
              )}
            </td>
            {hq !== undefined && (
              <td className="py-2 pr-3 text-xs">{row.store_label ?? 'organization'}</td>
            )}
            <td className="py-2 pr-3">
              <span>{row.actor.name}</span>
              {row.actor.kind !== 'staff' && (
                <Badge className="ml-2" tone={ACTOR_TONE[row.actor.kind]}>
                  {row.actor.kind === 'service' ? 'service account' : row.actor.kind}
                </Badge>
              )}
            </td>
            {hq !== undefined && (
              <td className="py-2 pr-3 text-xs">
                <RecordCell row={row} historyHref={hq.historyHref(row)} />
              </td>
            )}
            <td className="py-2">
              <span className="font-medium">{row.summary}</span>
              <span className="text-muted ml-2 font-mono text-xs">{row.action}</span>
              <ChangeList row={row} />
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

/**
 * "Activity" on an entity's detail page (#870 wave 1 item 3): who changed this thing, when, and
 * what.
 *
 * Synchronous on purpose — the page awaits `loadActivity` with its own data and hands the result
 * down. A page with an async child component cannot be rendered by the screen tests, and the data
 * belongs to the page in any case.
 *
 * Values appear only for an allow-listed `(entity_type, field)` pair (`src/lib/audit/redaction.ts`);
 * every other field is named with its value withheld, so the reader always learns WHAT changed.
 */
export function ActivityPanel({
  activity,
  entityType,
  basePath,
  note,
}: {
  activity: ActivityData;
  entityType: string;
  /** The hosting page's own path; paging links add `?activity=`. */
  basePath: string;
  /** An extra sentence under the heading, where this entity's history has a known gap. */
  note?: string;
}) {
  const label = entityLabel(entityType);
  const { page, total, rows, error } = activity;

  return (
    <Card>
      <CardHeader
        title="Activity"
        description={
          note === undefined
            ? `Who changed this ${label}, newest first.`
            : `Who changed this ${label}, newest first. ${note}`
        }
      />
      <CardBody>
        {error !== undefined ? (
          <RequestErrorPanel status={error.status} error={error.error} />
        ) : rows.length === 0 ? (
          <p className="text-muted text-sm">
            Nothing recorded for this {label} yet. Rows appear here as the core writes them, and a
            change recorded against a related thing of its own appears there rather than here.
          </p>
        ) : (
          <div className="space-y-3">
            <ActivityRows rows={rows} caption={`Activity on this ${label}`} />
            <div className="text-muted flex items-center gap-3 text-xs">
              <span>
                {total} change{total === 1 ? '' : 's'} recorded
              </span>
              {page > 1 && (
                <Link
                  className="text-accent hover:underline"
                  href={`${basePath}?activity=${page - 1}`}
                >
                  ← Newer
                </Link>
              )}
              {page * ACTIVITY_PAGE_SIZE < total && (
                <Link
                  className="text-accent hover:underline"
                  href={`${basePath}?activity=${page + 1}`}
                >
                  Older →
                </Link>
              )}
            </div>
          </div>
        )}
      </CardBody>
    </Card>
  );
}
