/**
 * Time zones for the audit screen: which names are accepted, where a calendar day begins and ends in
 * one, and how an instant reads there. Pure, so the page, the export and the browser agree.
 *
 * A zone name comes from the address. It is resolved and looked up in the runtime's own list and used as
 * an `Intl` option; a name outside the list is not a zone.
 */

const DAY = /^\d{4}-\d{2}-\d{2}$/;

let known: ReadonlySet<string> | null = null;

/**
 * The runtime's own name for a zone, or null when it has none. A browser may send another name for the same
 * zone (`Asia/Kolkata`, `Asia/Calcutta`), so the name is resolved first and the RESULT must be in the list:
 * what is used, shown and put back in the address is always the list's spelling.
 */
export function canonicalZone(value: string): string | null {
  if (!/^[A-Za-z][A-Za-z0-9_+/-]{1,63}$/.test(value)) return null;
  let name: string;
  try {
    name = new Intl.DateTimeFormat('en-US', { timeZone: value }).resolvedOptions().timeZone;
  } catch {
    return null;
  }
  known ??= new Set(['UTC', ...Intl.supportedValuesOf('timeZone')]);
  return known.has(name) ? name : null;
}

const formatters = new Map<string, Intl.DateTimeFormat>();

function formatter(zone: string): Intl.DateTimeFormat {
  let found = formatters.get(zone);
  if (found === undefined) {
    found = new Intl.DateTimeFormat('en-US', {
      timeZone: zone,
      hourCycle: 'h23',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      timeZoneName: 'longOffset',
    });
    formatters.set(zone, found);
  }
  return found;
}

/** `{ day: '2026-11-13', time: '21:00:05', offset: '+09:00' }` of an instant in a zone. */
export function inZone(instant: Date, zone: string): { day: string; time: string; offset: string } {
  const part: Record<string, string> = {};
  for (const { type, value } of formatter(zone).formatToParts(instant)) part[type] = value;
  const offset = (part['timeZoneName'] ?? '').replace('GMT', '');
  return {
    day: `${(part['year'] ?? '').padStart(4, '0')}-${part['month']}-${part['day']}`,
    time: `${part['hour']}:${part['minute']}:${part['second']}`,
    offset: offset === '' ? '+00:00' : offset,
  };
}

/** `2026-11-13 21:00:05`, or the text itself when it is not a time. */
export function formatInZone(iso: string, zone: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  const { day, time } = inZone(date, zone);
  return `${day} ${time}`;
}

/** A day that exists in the calendar: `2026-02-30` is not one. */
export function isDay(value: string): boolean {
  if (!DAY.test(value)) return false;
  const date = new Date(`${value}T00:00:00.000Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

/**
 * The first instant of a calendar day in a zone.
 *
 * Searched for rather than computed from an offset: where the clocks change at midnight, 00:00 does not
 * exist and the day begins at 01:00. The local day never goes backwards in practice, so the first
 * second whose local day is `day` or later is the answer.
 */
export function dayStart(day: string, zone: string): string {
  const utc = Date.parse(`${day}T00:00:00.000Z`) / 1000;
  // Every offset ever used is within 16 hours of UTC.
  let before = utc - 16 * 3600;
  let from = utc + 16 * 3600;
  while (from - before > 1) {
    const middle = Math.floor((before + from) / 2);
    if (inZone(new Date(middle * 1000), zone).day >= day) from = middle;
    else before = middle;
  }
  return new Date(from * 1000).toISOString();
}

/**
 * Where a calendar day ends: the first instant of the next one.
 *
 * Not "23:59:59.999": the API compares with `<=` and the log keeps microseconds, so an entry written in
 * the last millisecond of a day would belong to no day at all. Better an entry at exactly midnight in two
 * days than one in none.
 */
export function dayEnd(day: string, zone: string): string {
  const next = new Date(Date.parse(`${day}T00:00:00.000Z`) + 24 * 3600 * 1000);
  return dayStart(next.toISOString().slice(0, 10), zone);
}
