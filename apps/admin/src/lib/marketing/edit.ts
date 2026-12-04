/**
 * Editing marketing records (#870 wave 1 item 6, PR D1): pure helpers for the campaign and feed
 * edit forms, the bulk bar, and the attribution report's window and CSV.
 *
 * `updateCampaign` and `updateFeed` take the WHOLE input object and the core writes every column
 * (metadata and mapping included), so an edit starts from the record's current values
 * (`campaignInputOf`, `feedInputOf`) and changes only what the person changed. The API has no
 * conditional write, so the action re-reads the record first and refuses when its `updated_at`
 * is not the one the form was rendered with (`isStale`) — "reload, nothing was saved".
 */

import type { AdminComponents } from '../api/admin-client';
import type { CsvCell } from '../table/csv';

type Campaign = AdminComponents['Campaign'];
type CampaignInput = AdminComponents['CampaignInput'];
type ProductFeed = AdminComponents['ProductFeed'];
type ProductFeedInput = AdminComponents['ProductFeedInput'];
type AttributionReport = AdminComponents['AttributionReport'];

// ------------------------------------------------------------------------------ stale check

/** True when the record changed since the form was rendered (compared as instants). */
export function isStale(renderedUpdatedAt: string, currentUpdatedAt: string): boolean {
  const rendered = Date.parse(renderedUpdatedAt);
  const current = Date.parse(currentUpdatedAt);
  if (Number.isNaN(rendered) || Number.isNaN(current))
    return renderedUpdatedAt !== currentUpdatedAt;
  return rendered !== current;
}

export function staleMessage(what: 'campaign' | 'feed' | 'template'): string {
  return `This ${what} was changed since you opened it, so nothing was saved. Reload to see its current values, then make your change again.`;
}

// -------------------------------------------------------------------------------- campaigns

/** The campaign as the input `updateCampaign` replaces it with: every field, as it is now. */
export function campaignInputOf(campaign: Campaign): CampaignInput {
  return {
    name: campaign.name,
    type: campaign.type,
    starts_at: campaign.starts_at ?? null,
    ends_at: campaign.ends_at ?? null,
    budget: campaign.budget ?? null,
    utm_source: campaign.utm_source ?? null,
    utm_medium: campaign.utm_medium ?? null,
    utm_campaign: campaign.utm_campaign ?? null,
    promotion_id: campaign.promotion_id ?? null,
    segment_id: campaign.segment_id ?? null,
    landing_path: campaign.landing_path ?? null,
    external_ref: campaign.external_ref ?? null,
    metadata: campaign.metadata ?? {},
  };
}

/** Launchable / endable, mirrored from the core's transitions (the server decides). */
export const LAUNCHABLE_STATUSES: readonly string[] = ['draft', 'scheduled', 'paused'];
export const ENDABLE_STATUSES: readonly string[] = ['active', 'paused'];

export type CampaignBulkKind = 'launch' | 'end' | 'delete';

/**
 * Why a bulk run skips a campaign in this status, or null when it acts on it. A launched campaign
 * is never deleted (the core refuses: it is the record the attribution report reads) — it is
 * "skipped" with the reason, not a failure.
 */
export function campaignBulkSkip(kind: CampaignBulkKind, status: string): string | null {
  if (kind === 'delete') {
    return status === 'draft'
      ? null
      : `Not deleted: it is ${status}. Only drafts are deleted; a launched campaign is ended instead.`;
  }
  if (kind === 'launch') {
    return LAUNCHABLE_STATUSES.includes(status)
      ? null
      : `Not launched: a ${status} campaign cannot be launched.`;
  }
  return ENDABLE_STATUSES.includes(status)
    ? null
    : `Not ended: a ${status} campaign cannot be ended.`;
}

/** A typed confirmation: the record's name exactly (spaces at the ends ignored). */
export function confirmationMatches(typed: string, name: string): boolean {
  return typed.trim() !== '' && typed.trim() === name.trim();
}

// ------------------------------------------------------------------------------------ feeds

/** The feed as the input `updateFeed` replaces it with: every field, as it is now. */
export function feedInputOf(feed: ProductFeed): ProductFeedInput {
  const status = feed.status === 'error' ? undefined : feed.status;
  return {
    name: feed.name,
    channel: feed.channel,
    locale: feed.locale,
    currency: feed.currency,
    filters: feed.filters ?? {},
    mapping: feed.mapping ?? {},
    ...(status === undefined ? {} : { status }),
  };
}

/** Tags as typed ("linen, kitchen, linen") → unique, trimmed, non-empty. */
export function parseTags(raw: string): string[] {
  return [
    ...new Set(
      raw
        .split(',')
        .map((tag) => tag.trim())
        .filter((tag) => tag !== ''),
    ),
  ];
}

// ------------------------------------------------------------------------------ attribution

export type Touch = 'first' | 'last';

const DAY = /^\d{4}-\d{2}-\d{2}$/;
const DAY_MS = 24 * 3_600_000;

function dayOf(t: number): string {
  return new Date(t).toISOString().slice(0, 10);
}

export interface AttributionWindow {
  /** Whole UTC days, both inclusive — what the screen shows and keeps in the URL. */
  fromDay: string;
  toDay: string;
  touch: Touch;
  /** What the API is asked: `[from, to)` instants. */
  from: string;
  to: string;
  /** Set when what the URL asked for could not be used; the default window is used instead. */
  problem: string | null;
}

/**
 * The report window from the URL (`from`, `to` as UTC days, inclusive; `touch`), or the last 30
 * days ending today when nothing (or nothing usable) is given. Any range is allowed.
 */
export function attributionWindow(
  raw: Readonly<Record<string, string | undefined>>,
  now: Date,
): AttributionWindow {
  const touch: Touch = raw['touch'] === 'first' ? 'first' : 'last';
  const today = dayOf(now.getTime());
  const fallback = { fromDay: dayOf(now.getTime() - 29 * DAY_MS), toDay: today };
  const fromRaw = raw['from'];
  const toRaw = raw['to'];
  let problem: string | null = null;
  let days = fallback;
  if (fromRaw !== undefined || toRaw !== undefined) {
    const fromDay = fromRaw ?? fallback.fromDay;
    const toDay = toRaw ?? today;
    const valid =
      DAY.test(fromDay) &&
      DAY.test(toDay) &&
      !Number.isNaN(Date.parse(`${fromDay}T00:00:00Z`)) &&
      !Number.isNaN(Date.parse(`${toDay}T00:00:00Z`));
    if (!valid) problem = 'That range is not two dates (YYYY-MM-DD): the last 30 days are shown.';
    else if (fromDay > toDay)
      problem = 'The range starts after it ends: the last 30 days are shown.';
    else days = { fromDay, toDay };
  }
  return {
    ...days,
    touch,
    from: `${days.fromDay}T00:00:00.000Z`,
    to: new Date(Date.parse(`${days.toDay}T00:00:00Z`) + DAY_MS).toISOString(),
    problem,
  };
}

/**
 * The report as CSV: one row per channel / campaign plus the total — AGGREGATES ONLY. The report
 * carries no customer or order ids and none are added; the currency is named in the header.
 */
export function attributionCsv(
  report: AttributionReport,
  campaignNames: Readonly<Record<string, string>>,
): { header: string[]; rows: CsvCell[][] } {
  const currency = report.currency;
  const header = [
    'touch',
    'from',
    'to',
    'utm_source',
    'utm_medium',
    'utm_campaign',
    'campaign_id',
    'campaign_name',
    'orders',
    `revenue_minor_${currency}`,
  ];
  const span = [report.touch, report.from, report.to];
  const rows: CsvCell[][] = report.items.map((item) => [
    ...span,
    item.utm_source,
    item.utm_medium,
    item.utm_campaign,
    item.campaign_id,
    item.campaign_id === null ? null : (campaignNames[item.campaign_id] ?? null),
    item.orders_count,
    item.revenue.amount_minor,
  ]);
  rows.push([
    ...span,
    'TOTAL',
    null,
    null,
    null,
    null,
    report.totals.orders_count,
    report.totals.revenue.amount_minor,
  ]);
  return { header, rows };
}

// ------------------------------------------------------------------- budget currency (#974 review)

/**
 * Why a campaign's budget currency cannot be saved, or null. The core checks only its shape, so the
 * admin checks it is one of the store's currencies — but only when it is NEWLY chosen: an unchanged
 * currency the store has since dropped (a legacy budget) is kept (the manager's decision).
 * `storeCurrencies` null = the store could not be read.
 */
export function budgetCurrencyProblem(
  next: { currency: string } | null | undefined,
  current: { currency: string } | null | undefined,
  storeCurrencies: readonly string[] | null,
): string | null {
  if (next === null || next === undefined) return null;
  if (current !== null && current !== undefined && next.currency === current.currency) return null;
  if (storeCurrencies === null) {
    return "The store's currencies could not be read, so a new budget currency cannot be checked; nothing was saved. Try again.";
  }
  if (storeCurrencies.includes(next.currency)) return null;
  return `${next.currency} is not one of this store's currencies (${storeCurrencies.join(', ') || 'none'}).`;
}
