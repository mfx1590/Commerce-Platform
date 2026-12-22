/**
 * HQ › Finance (#851): the pure half — the permission rule, the page's search params read safely
 * against the Accounting API's declared parameters, and what the trial balance says per currency.
 *
 * Money stays integer minor units with its currency; nothing here ever adds amounts of two
 * currencies together.
 */
import type { AccountingQuery, TrialBalance } from '../api/accounting-client';
import type { PermissionRule } from '../permissions/rules';
import { day, oneOf as ruleOneOf, text, uuid, type FilterRules } from '../table/filter-rules';

/** Every accounting operation's `x-permission` (accounting.yaml): finance on organization:hq. */
export const FINANCE_RULE: PermissionRule = { relation: 'finance', object: 'organization' };

export const FINANCE_TABS = ['trial-balance', 'journal', 'payouts', 'ops'] as const;
export type FinanceTab = (typeof FINANCE_TABS)[number];

type JournalQuery = AccountingQuery<'listJournalLines'>;
type PayoutsQuery = AccountingQuery<'listPayouts'>;

/** The contract's enums, pinned to the generated types (a contract change breaks the build here). */
export const JOURNALS = [
  'sales',
  'psp_fees',
  'refunds',
  'cogs',
  'tax',
  'shipping',
  'bank',
] as const satisfies readonly NonNullable<JournalQuery['journal']>[];
export const REFERENCE_TYPES = [
  'order',
  'payment',
  'refund',
  'shipment',
  'payout',
] as const satisfies readonly NonNullable<JournalQuery['reference_type']>[];
export const PAYOUT_STATUSES = [
  'imported',
  'reconciled',
  'discrepant',
] as const satisfies readonly NonNullable<PayoutsQuery['status']>[];

/** What each line verdict means, in words (PayoutLine.match_status). */
export const MATCH_LABELS: Record<string, string> = {
  pending: 'Not checked yet',
  matched: 'Matched',
  unmatched: 'No ledger entry',
  amount_mismatch: 'Amount differs',
  fee_mismatch: 'Fee differs',
};

const PROVIDER = /^[a-z0-9_-]{1,32}$/;

/**
 * The page sizes Finance offers (#870 item 2). The Accounting API declares `limit` 1..100 with a
 * default of 20; anything outside this set is reported in `ignored` rather than forwarded, so a
 * hand-edited URL never becomes a 400 panel.
 */
export const FINANCE_PAGE_SIZES = [25, 50, 100] as const;

/**
 * The query keys each operation declares, and the ONLY ones an export sends back (#870 item 2).
 * `page` and `limit` are not here: an export sets its own paging.
 */
export const JOURNAL_FILTER_KEYS = [
  'from',
  'to',
  'currency',
  'journal',
  'account_code',
  'reference_type',
  'reference_id',
  'source_event_id',
  'erp',
] as const;

export const PAYOUT_FILTER_KEYS = ['from', 'to', 'status', 'provider'] as const;

/** What each filter may hold: `listJournalLines`' parameter types in `accounting.yaml` (`list-params-drift`). */
export const JOURNAL_FILTER_RULES: FilterRules = {
  from: day(),
  to: day(),
  currency: text(),
  journal: ruleOneOf(JOURNALS),
  account_code: text(),
  reference_type: ruleOneOf(REFERENCE_TYPES),
  reference_id: uuid(),
  source_event_id: uuid(),
  erp: ruleOneOf(['posted', 'unposted']),
};

/** What each filter may hold: `listPayouts`' parameter types in `accounting.yaml`. */
export const PAYOUT_FILTER_RULES: FilterRules = {
  from: day(),
  to: day(),
  status: ruleOneOf(PAYOUT_STATUSES),
  provider: text(),
};

/** Every key that narrows what Finance reads: one that can't be used stops the read (`FinanceView.invalid`). */
const NARROWING_KEYS: ReadonlySet<string> = new Set([
  ...JOURNAL_FILTER_KEYS,
  ...PAYOUT_FILTER_KEYS,
]);

/**
 * The CSV columns. **Every row carries its own `currency` and there is no totals row**: that is how
 * a ledger export respects "never summed across currencies". Minor units are written as integers,
 * exactly as the service reports them — no division, no formatting, no locale.
 */
export const JOURNAL_CSV_HEADER = [
  'id',
  'entry_date',
  'journal',
  'account_code',
  'account_name',
  'debit_minor',
  'credit_minor',
  'currency',
  'reference_type',
  'reference_id',
  'source_event_id',
  'source_topic',
  'posted_to_erp_at',
  'erp_reference',
  'store_id',
] as const;

export const PAYOUT_CSV_HEADER = [
  'id',
  'provider',
  'provider_payout_id',
  'currency',
  'amount_minor',
  'arrival_date',
  'status',
  'line_count',
  'matched_count',
  'discrepancy_count',
  'posted_at',
  'imported_at',
  'reconciled_at',
] as const;

export const ERP_STATES = ['posted', 'unposted'] as const satisfies readonly NonNullable<
  JournalQuery['erp']
>[];

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const CURRENCY = /^[A-Z]{3}$/;
const ACCOUNT_CODE = /^[A-Za-z0-9._-]{1,32}$/;

type Params = Record<string, string | string[] | undefined>;

function one(params: Params, key: string): string | undefined {
  const value = params[key];
  const first = Array.isArray(value) ? value[0] : value;
  return first === undefined || first.trim() === '' ? undefined : first.trim();
}

/** A real calendar date as YYYY-MM-DD, or undefined. */
export function isoDate(value: string | undefined): string | undefined {
  if (value === undefined || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return undefined;
  const date = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value
    ? value
    : undefined;
}

function oneOf<T extends string>(allowed: readonly T[], value: string | undefined): T | undefined {
  return allowed.find((each) => each === value);
}

export interface FinanceView {
  entity: string | null;
  tab: FinanceTab;
  period: { from?: string; to?: string };
  currency?: string;
  /** The chosen page size, when one is in the URL and offered; the control marks it. */
  limit?: number;
  journal: JournalQuery;
  payouts: PayoutsQuery;
  /** `page` and the chosen page size for the parked events (ops tab). */
  parked: { page?: number; limit?: number };
  /** What was typed but ignored, said on the page rather than silently dropped: only keys that cannot widen. */
  ignored: string[];
  /**
   * Filters that can't be used, a repeated one included. Leaving one out would show MORE than was asked for, so
   * the page reads nothing while this is not empty (#1040 review).
   */
  invalid: string[];
}

/**
 * The page's search params as the Accounting API's query. Anything malformed is left out (and
 * named in `ignored`), so a hand-edited URL is never a 400 panel, and nothing undeclared is sent.
 */
export function readFinanceView(params: Params): FinanceView {
  const ignored: string[] = [];
  const invalid: string[] = [];
  const reject = (key: string) => {
    if (NARROWING_KEYS.has(key)) {
      if (!invalid.includes(key)) invalid.push(key);
    } else if (!ignored.includes(key)) ignored.push(key);
  };
  // `?journal=sales&journal=tax`: keeping the first would choose for the reader; it is named instead.
  for (const key of NARROWING_KEYS) {
    const value = params[key];
    if (Array.isArray(value) && value.length > 1) reject(key);
  }
  const keep = <T>(key: string, value: T | undefined): T | undefined => {
    if (value === undefined && one(params, key) !== undefined) reject(key);
    return value;
  };
  const entity = keep(
    'entity',
    UUID.test(one(params, 'entity') ?? '') ? one(params, 'entity') : undefined,
  );
  const from = keep('from', isoDate(one(params, 'from')));
  let to = keep('to', isoDate(one(params, 'to')));
  if (from !== undefined && to !== undefined && to < from) {
    reject('to');
    to = undefined;
  }
  const currency = keep(
    'currency',
    CURRENCY.test(one(params, 'currency') ?? '') ? one(params, 'currency') : undefined,
  );
  const pageText = one(params, 'page');
  const page = keep(
    'page',
    pageText !== undefined && /^[1-9]\d{0,5}$/.test(pageText) ? Number(pageText) : undefined,
  );
  const limitText = one(params, 'limit');
  const limit = keep(
    'limit',
    (FINANCE_PAGE_SIZES as readonly number[]).includes(Number(limitText))
      ? Number(limitText)
      : undefined,
  );
  const period = { ...(from ? { from } : {}), ...(to ? { to } : {}) };
  const journal: JournalQuery = {
    ...period,
    ...(currency ? { currency } : {}),
    ...(page ? { page } : {}),
    ...(limit ? { limit } : {}),
  };
  const filters = {
    journal: keep('journal', oneOf(JOURNALS, one(params, 'journal'))),
    account_code: keep(
      'account_code',
      ACCOUNT_CODE.test(one(params, 'account_code') ?? '')
        ? one(params, 'account_code')
        : undefined,
    ),
    reference_type: keep('reference_type', oneOf(REFERENCE_TYPES, one(params, 'reference_type'))),
    reference_id: keep(
      'reference_id',
      UUID.test(one(params, 'reference_id') ?? '') ? one(params, 'reference_id') : undefined,
    ),
    source_event_id: keep(
      'source_event_id',
      UUID.test(one(params, 'source_event_id') ?? '') ? one(params, 'source_event_id') : undefined,
    ),
    erp: keep('erp', oneOf(ERP_STATES, one(params, 'erp'))),
  };
  for (const [key, value] of Object.entries(filters)) {
    if (value !== undefined) (journal as Record<string, unknown>)[key] = value;
  }
  const status = keep('status', oneOf(PAYOUT_STATUSES, one(params, 'status')));
  // A person types the provider: "Stripe" is stripe, the form the accounting service records (#1040 re-review).
  const typedProvider = one(params, 'provider')?.toLowerCase();
  const provider = keep('provider', PROVIDER.test(typedProvider ?? '') ? typedProvider : undefined);
  // Payouts declare no `currency`: it is never sent to listPayouts.
  const payouts: PayoutsQuery = {
    ...period,
    ...(status ? { status } : {}),
    ...(provider ? { provider } : {}),
    ...(page ? { page } : {}),
    ...(limit ? { limit } : {}),
  };
  return {
    entity: entity ?? null,
    tab: oneOf(FINANCE_TABS, one(params, 'tab')) ?? 'trial-balance',
    period,
    ...(currency ? { currency } : {}),
    ...(limit ? { limit } : {}),
    journal,
    payouts,
    parked: { ...(page ? { page } : {}), ...(limit ? { limit } : {}) },
    ignored,
    invalid,
  };
}

/** A Finance URL for the same view with some params changed (undefined removes one). */
export function financeHref(
  view: { entity: string | null; tab: FinanceTab },
  params: Record<string, string | number | undefined>,
): string {
  const search = new URLSearchParams();
  if (view.entity !== null) search.set('entity', view.entity);
  search.set('tab', view.tab);
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== '') search.set(key, String(value));
  }
  return `/finance?${search.toString()}`;
}

export type CurrencyBalance = {
  currency: string;
  debit_minor: number;
  credit_minor: number;
  difference_minor: number;
  balanced: boolean;
};

/**
 * Per currency, never across: the service's own totals, each balanced only when its difference is
 * zero. An empty list means the period has no lines — the page says so instead of "balanced".
 */
export function balanceByCurrency(trialBalance: TrialBalance): CurrencyBalance[] {
  return trialBalance.totals.map((total) => ({
    currency: total.currency,
    debit_minor: total.debit_minor,
    credit_minor: total.credit_minor,
    difference_minor: total.difference_minor,
    // Both, not the difference alone: a service whose difference disagreed with its own sums is
    // not "balanced" here (#853 review).
    balanced: total.difference_minor === 0 && total.debit_minor === total.credit_minor,
  }));
}

/**
 * Currencies that have rows but no entry in `totals` (the service always sends both; if it ever
 * does not, those rows are shown and said, never dropped). Order as the rows first name them.
 */
export function currenciesWithoutTotals(trialBalance: TrialBalance): string[] {
  const totalled = new Set(trialBalance.totals.map((total) => total.currency));
  return [...new Set(trialBalance.rows.map((row) => row.currency))].filter(
    (currency) => !totalled.has(currency),
  );
}

/** Where a journal line's reference opens in the admin, when it has a page there. */
export function referenceHref(line: {
  store_id?: string | null;
  reference_type?: string | null;
  reference_id?: string | null;
}): string | null {
  if (line.reference_type === 'order' && line.store_id && line.reference_id) {
    return `/${line.store_id}/orders/${line.reference_id}`;
  }
  return null;
}

/** One currency's share of a payout set: counts by status, and what reached the bank in it. */
export interface PayoutCurrencySummary {
  currency: string;
  count: number;
  imported: number;
  reconciled: number;
  discrepant: number;
  /**
   * Anything the contract's enum does not name, so the three counts plus this always add up to
   * `count` (#1017 review). A status this admin does not know about is a fact about the data, not
   * a reason for a row to go missing from its own total.
   */
  other: number;
  /** Σ `Payout.amount_minor` **within this currency** — "what reached the bank" (accounting.yaml). */
  amount_minor: number;
}

/**
 * Payouts grouped by currency (#870 item 2, the manager's condition on the summary line).
 *
 * **Never across currencies**: the return is one entry per currency and there is no total of
 * totals — EUR 2,766.05 and JPY 41,200 are two facts, and their sum is not a third.
 *
 * The field summed is `amount_minor`, and **"what reached the bank" is the contract's own
 * description of it** (accounting.yaml) — that is the wording to use, here and on screen. What the
 * service puts in it is net of the provider's fees and of refunds it withheld, which is a fact
 * about the service rather than a promise of the contract, so it is said as the detail and never in
 * place of the contract's words.
 *
 * Pure, and summing a SET the caller chose: the caller reads the whole filtered set (up to the
 * export cap) rather than the page on screen, so a figure here always covers what its label says.
 */
export function summarisePayouts(
  payouts: readonly { currency: string; status: string; amount_minor: number }[],
): PayoutCurrencySummary[] {
  const byCurrency = new Map<string, PayoutCurrencySummary>();
  for (const payout of payouts) {
    const row = byCurrency.get(payout.currency) ?? {
      currency: payout.currency,
      count: 0,
      imported: 0,
      reconciled: 0,
      discrepant: 0,
      other: 0,
      amount_minor: 0,
    };
    row.count += 1;
    row.amount_minor += payout.amount_minor;
    if (payout.status === 'imported') row.imported += 1;
    else if (payout.status === 'reconciled') row.reconciled += 1;
    else if (payout.status === 'discrepant') row.discrepant += 1;
    else row.other += 1;
    byCurrency.set(payout.currency, row);
  }
  return [...byCurrency.values()].sort((a, b) => a.currency.localeCompare(b.currency));
}
