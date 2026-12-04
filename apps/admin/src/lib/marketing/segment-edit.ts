/**
 * Segments (#870 wave 1 item 6, PR D2; Fable review — segments select customers): pure helpers for
 * the edit, refresh, delete and bulk actions. Nothing here holds a customer: the admin only ever
 * sees a segment's rules and its member COUNT (the API has no members operation).
 *
 * `updateSegment` takes the whole `SegmentInput`; the action re-reads the segment and refuses when
 * its `updated_at` is not the one the form was rendered with (#975 asks the core for a real
 * precondition; until then a change between the re-read and the PATCH is not caught).
 */

import type { AdminComponents } from '../api/admin-client';
import type { BulkSelection } from '../table/bulk';

/** True when the segment changed since the form was rendered (compared as instants). */
export function segmentIsStale(renderedUpdatedAt: string, currentUpdatedAt: string): boolean {
  const rendered = Date.parse(renderedUpdatedAt);
  const current = Date.parse(currentUpdatedAt);
  if (Number.isNaN(rendered) || Number.isNaN(current))
    return renderedUpdatedAt !== currentUpdatedAt;
  return rendered !== current;
}

export const SEGMENT_STALE_MESSAGE =
  'This segment was changed since you opened it, so nothing was saved. A refresh of its members counts as a change too. Reload to see its current rules, then make your change again.';

/** A typed confirmation: the segment's name exactly (spaces at the ends ignored). */
export function segmentNameMatches(typed: string, name: string): boolean {
  return typed.trim() !== '' && typed.trim() === name.trim();
}

export interface RefreshResult {
  before: number;
  after: number;
  /** When the refresh ran (the API's `last_materialised_at`). */
  at: string | null;
}

/** "120 → 134 members (+14)" — the count before and after a refresh; who changed is not known. */
export function describeRefresh({ before, after }: RefreshResult): string {
  const delta = after - before;
  const sign = delta > 0 ? `+${delta}` : delta < 0 ? `−${-delta}` : 'no change';
  return `${before} → ${after} ${after === 1 ? 'member' : 'members'} (${sign})`;
}

/**
 * Why a segment cannot be deleted: the campaigns that have not ended and use it, by name. When
 * they could not be found (more campaigns than were read), says so instead of naming none.
 */
export function segmentInUseMessage(campaignNames: readonly string[], complete: boolean): string {
  if (campaignNames.length === 0) {
    return 'Not deleted: a campaign that has not ended uses this segment. End that campaign or move it to another segment first.';
  }
  const listed = campaignNames
    .slice(0, 5)
    .map((name) => `“${name}”`)
    .join(', ');
  const more = campaignNames.length > 5 ? ` and ${campaignNames.length - 5} more` : '';
  return `Not deleted: used by ${listed}${more}${complete ? '' : ' (and possibly others not read)'}, which ${campaignNames.length === 1 ? 'has' : 'have'} not ended. End ${campaignNames.length === 1 ? 'it' : 'them'} or move ${campaignNames.length === 1 ? 'it' : 'them'} to another segment first.`;
}

/**
 * Whether these rules say what they match. The core reads absent, null and `{}` rules as "no
 * constraints" — EVERY customer of the store — and replaces the stored ones with them (#976 review).
 * Every customer is a legal segment, but only as an explicit `{ v: 1, all: [] }`.
 */
export function rulesAreExplicit(rules: unknown): rules is AdminComponents['SegmentRules'] {
  return (
    typeof rules === 'object' && rules !== null && Array.isArray((rules as { all?: unknown }).all)
  );
}

/** How many segments a bulk selection names: what the person typed to confirm a delete. */
export function selectedCount(selection: BulkSelection): number {
  return selection.mode === 'rows'
    ? new Set(selection.ids).size
    : selection.total - new Set(selection.excluded).size;
}
