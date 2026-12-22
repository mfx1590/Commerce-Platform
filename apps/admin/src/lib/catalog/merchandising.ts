/**
 * Search merchandising rules (#870 wave 1 item 5, PR C; Opus review): pure helpers shared by the
 * rules screen and its server actions. One rule per store + scope (a category, or a whole search
 * query); pins (ordered, shown first), boosts (weight 1–100) and buries, which HIDE a product from
 * that scope's results (`consequence.hide`), never rank it last; enabled; an optional window. `publishMerchandisingRules` replaces the index's rules with every enabled, in-window rule
 * and stamps `published_at` — it answers with counts only, so the per-rule result is read back
 * from the list (see `publishOutcomes`).
 */

import type { AdminComponents } from '../api/admin-client';
import type { CsvCell } from '../table/csv';
import { oneOf, text, uuid, type FilterRules } from '../table/filter-rules';

export type MerchandisingRule = AdminComponents['MerchandisingRule'];
export type MerchandisingScope = AdminComponents['MerchandisingScope'];

/** The storefront's product list does not read published rules yet; the screen says so and links this. */
export const STOREFRONT_GAP_ISSUE = 'https://github.com/mfx1590/Commerce-Platform/issues/985';

/** The contract's limits (MerchandisingRuleInput). */
export const PINS_MAX = 50;
export const BOOSTS_MAX = 200;
export const BURIES_MAX = 200;
export const QUERY_MAX = 200;

// ------------------------------------------------------------------------------------ state

export type RuleState = 'live' | 'disabled' | 'scheduled' | 'ended';

export const RULE_STATE_LABEL: Record<RuleState, string> = {
  live: 'Live',
  disabled: 'Disabled',
  scheduled: 'Scheduled',
  ended: 'Ended',
};

function time(value: string | null | undefined): number | null {
  if (value === null || value === undefined) return null;
  const t = Date.parse(value);
  return Number.isNaN(t) ? null : t;
}

/** What the rule is at `now`: what a publish at `now` would do with it. */
export function ruleState(
  rule: Pick<MerchandisingRule, 'enabled' | 'starts_at' | 'ends_at'>,
  now: Date,
): RuleState {
  if (!rule.enabled) return 'disabled';
  const starts = time(rule.starts_at);
  const ends = time(rule.ends_at);
  if (starts !== null && starts > now.getTime()) return 'scheduled';
  if (ends !== null && ends <= now.getTime()) return 'ended';
  return 'live';
}

export function scopeLabel(
  scope: MerchandisingScope,
  categoryNames: Readonly<Record<string, string>>,
): string {
  if (scope.type === 'query') return `Search “${scope.query ?? ''}”`;
  const id = scope.category_id ?? '';
  return `Category ${categoryNames[id] ?? `(unknown category ${id.slice(0, 8)})`}`;
}

// ---------------------------------------------------------------------------------- filters

/**
 * The filters of the rules screen. The API has none: they apply to its full list. The text filter
 * (`q`) is held in the page, never in the address, like every other search term (#946).
 */
export const RULE_URL_FILTER_KEYS = ['scope', 'state', 'category_id'] as const;
export const RULE_FILTER_KEYS = [...RULE_URL_FILTER_KEYS, 'q'] as const;

/**
 * What each in-memory filter may hold (#1040 follow-up). The API has no filters for the rules (#991), so these
 * are the admin's own: the scope kinds, the states `ruleState` returns, a category id and the search text. The
 * bulk actions and the page check them; a value that breaks one is named and nothing is acted on or read.
 */
export const RULE_FILTER_RULES: FilterRules = {
  scope: oneOf(['category', 'query']),
  state: oneOf(['live', 'disabled', 'scheduled', 'ended']),
  category_id: uuid(),
  q: text(),
};

export function filterRules(
  rules: readonly MerchandisingRule[],
  filters: Readonly<Record<string, string | undefined>>,
  now: Date,
): MerchandisingRule[] {
  const scope = filters['scope'];
  const state = filters['state'];
  const category = filters['category_id'];
  const q = (filters['q'] ?? '').trim().toLowerCase();
  return rules.filter(
    (rule) =>
      (scope === undefined || scope === '' || rule.scope.type === scope) &&
      (state === undefined || state === '' || ruleState(rule, now) === state) &&
      (category === undefined || category === '' || rule.scope.category_id === category) &&
      (q === '' || (rule.scope.query ?? '').toLowerCase().includes(q)),
  );
}

/** Most useful first: by scope kind, then the category's name or the query. */
export function sortRules(
  rules: readonly MerchandisingRule[],
  categoryNames: Readonly<Record<string, string>>,
): MerchandisingRule[] {
  return [...rules].sort((a, b) =>
    scopeLabel(a.scope, categoryNames).localeCompare(scopeLabel(b.scope, categoryNames), 'en'),
  );
}

// ------------------------------------------------------------------------------- validation

export interface RuleDraft {
  scope: { type: 'category' | 'query'; category_id: string; query: string };
  pins: string[];
  boosts: { product_id: string; weight: number }[];
  buries: string[];
  enabled: boolean;
  /**
   * ISO instants WITH their zone, or null (#963 review): the browser converts what the person typed
   * in their own time (`localToIso`) before the action is called. The server never reads a
   * zone-less time — it would read it in the SERVER's zone — and refuses one (`instantProblem`).
   */
  starts_at: string | null;
  ends_at: string | null;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// ---------------------------------------------------------------------------- times (#963 review)

/** An ISO date-time that names its zone: `Z` or an offset. */
const ZONED_INSTANT = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d{1,9})?)?(Z|[+-]\d{2}:\d{2})$/;

/** Why a schedule time cannot be sent: not an instant, or no zone. Null when it can. */
export function instantProblem(value: string | null): string | null {
  if (value === null) return null;
  if (!ZONED_INSTANT.test(value) || Number.isNaN(Date.parse(value))) {
    return 'Not a date and time with its time zone.';
  }
  return null;
}

/**
 * BROWSER ONLY: a `datetime-local` value, read in the person's own zone, as a UTC instant; ''
 * as null; undefined when it is not a date and time. Never call it on the server: there the
 * zone-less value would be read in the server's zone.
 */
export function localToIso(value: string): string | null | undefined {
  if (value.trim() === '') return null;
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2})?$/.test(value)) return undefined;
  const t = new Date(value).getTime();
  return Number.isNaN(t) ? undefined : new Date(t).toISOString();
}

/** BROWSER ONLY: an instant as a `datetime-local` value in the person's own zone (minutes). */
export function isoToLocalInput(iso: string | null): string {
  if (iso === null) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

/**
 * BROWSER ONLY: what a schedule field sends. Untouched (the input still shows what it was opened
 * with) → the API's own value, byte for byte: the input has minutes only, so converting it back
 * would drop seconds and move the time. Changed → the typed local time as a UTC instant.
 */
export function scheduleValue(
  original: string | null,
  openedWith: string,
  input: string,
): string | null | undefined {
  return input === openedWith ? original : localToIso(input);
}

/** An instant for people: `2026-12-01 09:00 UTC` (always UTC, always said). */
export function utcLabel(iso: string | null): string {
  if (iso === null) return '—';
  const t = Date.parse(iso);
  return Number.isNaN(t) ? iso : `${new Date(t).toISOString().slice(0, 16).replace('T', ' ')} UTC`;
}

/** An instant for a file: ISO 8601 in UTC with its `Z`. */
function utcIso(iso: string | null): string {
  if (iso === null) return '';
  const t = Date.parse(iso);
  return Number.isNaN(t) ? iso : new Date(t).toISOString();
}

/** Problems with a draft, by field; empty when it may be sent. */
export function ruleProblems(draft: RuleDraft): Record<string, string> {
  const problems: Record<string, string> = {};
  if (draft.scope.type === 'category') {
    if (!UUID.test(draft.scope.category_id)) problems['scope'] = 'Choose the category.';
  } else {
    const query = draft.scope.query.trim();
    if (query === '') problems['scope'] = 'Type the search query the rule is for.';
    else if (query.length > QUERY_MAX)
      problems['scope'] = `Keep the query to ${QUERY_MAX} characters.`;
  }
  if (draft.pins.length > PINS_MAX) problems['pins'] = `At most ${PINS_MAX} pinned products.`;
  if (draft.boosts.length > BOOSTS_MAX)
    problems['boosts'] = `At most ${BOOSTS_MAX} boosted products.`;
  if (draft.buries.length > BURIES_MAX)
    problems['buries'] = `At most ${BURIES_MAX} buried products.`;
  if (draft.boosts.some((b) => !Number.isInteger(b.weight) || b.weight < 1 || b.weight > 100)) {
    problems['boosts'] = 'A boost weight is a whole number from 1 to 100.';
  }
  const boosted = draft.boosts.map((b) => b.product_id);
  const all = [...draft.pins, ...boosted, ...draft.buries];
  if (all.some((id) => !UUID.test(id))) problems['form'] = 'A product in the lists is not valid.';
  // What the core refuses, and no more: a product twice in one list, or both pinned and hidden. The
  // other overlaps are allowed with a warning (`ruleOverlaps`), so every rule it accepts can be saved.
  else if (draft.pins.some((id) => draft.buries.includes(id))) {
    problems['form'] = 'A product is both pinned and hidden: keep it in one of the two lists.';
  }
  for (const [field, ids] of [
    ['pins', draft.pins],
    ['boosts', boosted],
    ['buries', draft.buries],
  ] as const) {
    if (new Set(ids).size !== ids.length) problems[field] ??= 'A product is in this list twice.';
  }
  const startsProblem = instantProblem(draft.starts_at);
  const endsProblem = instantProblem(draft.ends_at);
  if (startsProblem !== null) problems['starts_at'] = startsProblem;
  if (endsProblem !== null) problems['ends_at'] = endsProblem;
  if (
    startsProblem === null &&
    endsProblem === null &&
    draft.starts_at !== null &&
    draft.ends_at !== null &&
    Date.parse(draft.ends_at) <= Date.parse(draft.starts_at)
  ) {
    problems['ends_at'] = 'The end must be after the start.';
  }
  return problems;
}

// --------------------------------------------------------------------------------- publish

export type PublishRow =
  | { id: string; outcome: 'published'; why: string }
  | { id: string; outcome: 'skipped'; why: string }
  | { id: string; outcome: 'not-confirmed'; why: string };

export interface PublishReport {
  index: string;
  /** The API's own counts. */
  published: number;
  skipped: number;
  rows: PublishRow[];
  /** Set when the API's counts and the rules read back after the publish disagree. */
  mismatch: string | null;
}

/**
 * Per rule, from the list read back after the publish (the API answers with counts only):
 * - expected in the index (enabled and in its window at `startedAt`) and stamped at or after
 *   `startedAt` → published;
 * - expected but not stamped → not confirmed (said; never reported as published);
 * - disabled / not started / ended → skipped, with the reason.
 * When the API's counts differ from these, `mismatch` says so: the screen shows both.
 */
export function publishOutcomes(
  answer: { index: string; published: number; skipped: number },
  after: readonly MerchandisingRule[],
  startedAt: Date,
): PublishReport {
  const rows: PublishRow[] = after.map((rule) => {
    const state = ruleState(rule, startedAt);
    if (state === 'disabled') return { id: rule.id, outcome: 'skipped', why: 'Disabled.' };
    if (state === 'scheduled') {
      return {
        id: rule.id,
        outcome: 'skipped',
        why: `Not started: starts ${utcLabel(rule.starts_at)}.`,
      };
    }
    if (state === 'ended') {
      return { id: rule.id, outcome: 'skipped', why: `Ended ${utcLabel(rule.ends_at)}.` };
    }
    const stamped = time(rule.published_at);
    // A small allowance for the clocks of this server and the API's.
    return stamped !== null && stamped >= startedAt.getTime() - 5_000
      ? {
          id: rule.id,
          outcome: 'published',
          why: `In the index since ${utcLabel(rule.published_at)}.`,
        }
      : {
          id: rule.id,
          outcome: 'not-confirmed',
          why: 'Should be in the index, but its publish time was not updated: check it, then publish again.',
        };
  });
  const published = rows.filter((row) => row.outcome === 'published').length;
  const skipped = rows.filter((row) => row.outcome === 'skipped').length;
  const mismatch =
    published === answer.published && skipped === answer.skipped
      ? null
      : `The search service counted ${answer.published} published and ${answer.skipped} skipped; the rules read back show ${published} published and ${skipped} skipped. A rule may have changed during the publish: reload and check.`;
  return {
    index: answer.index,
    published: answer.published,
    skipped: answer.skipped,
    rows,
    mismatch,
  };
}

// ------------------------------------------------------------------------------------- CSV

export const RULES_CSV_HEADER = [
  'rule_id',
  'scope',
  'scope_type',
  'category_id',
  'query',
  'state',
  'enabled',
  'starts_at',
  'ends_at',
  'published_at',
  'never_published',
  'pins',
  'boosts',
  'hidden',
] as const;

/** One row per rule; products by name (id when the name is not known), in their list order. */
export function ruleCsvRow(
  rule: MerchandisingRule,
  names: {
    categories: Readonly<Record<string, string>>;
    products: Readonly<Record<string, string>>;
  },
  now: Date,
): CsvCell[] {
  const product = (id: string) => names.products[id] ?? id;
  return [
    rule.id,
    scopeLabel(rule.scope, names.categories),
    rule.scope.type,
    rule.scope.category_id ?? '',
    rule.scope.query ?? '',
    RULE_STATE_LABEL[ruleState(rule, now)],
    rule.enabled,
    utcIso(rule.starts_at),
    utcIso(rule.ends_at),
    utcIso(rule.published_at),
    rule.published_at === null,
    rule.pins.map(product).join(' | '),
    rule.boosts.map((b) => `${product(b.product_id)} (${b.weight})`).join(' | '),
    rule.buries.map(product).join(' | '),
  ];
}

// ------------------------------------------------------------------------------ to the API

/** The patch a valid draft sends: everything but the scope, which the API does not change. */
export function draftToPatch(draft: RuleDraft): AdminComponents['MerchandisingRulePatch'] {
  return {
    pins: [...draft.pins],
    boosts: draft.boosts.map((b) => ({ product_id: b.product_id, weight: b.weight })),
    buries: [...draft.buries],
    enabled: draft.enabled,
    // Sent as they are: instants the browser made (or the API's own, untouched).
    starts_at: draft.starts_at,
    ends_at: draft.ends_at,
  };
}

export function draftToInput(draft: RuleDraft): AdminComponents['MerchandisingRuleInput'] {
  return {
    scope:
      draft.scope.type === 'category'
        ? { type: 'category', category_id: draft.scope.category_id }
        : { type: 'query', query: draft.scope.query.trim() },
    ...draftToPatch(draft),
    enabled: draft.enabled,
  };
}

/** What a publish now would do: the live rules go in, the rest are skipped. */
export function publishPreview(
  rules: readonly MerchandisingRule[],
  now: Date,
): { live: number; skipped: number } {
  const live = rules.filter((rule) => ruleState(rule, now) === 'live').length;
  return { live, skipped: rules.length - live };
}

// ------------------------------------------------------- the six fields, and what was confirmed

/** Everything an edit can change. The scope is fixed once the rule exists. */
export type RuleFields = Pick<
  MerchandisingRule,
  'pins' | 'boosts' | 'buries' | 'enabled' | 'starts_at' | 'ends_at'
>;
export const RULE_FIELD_KEYS = [
  'pins',
  'boosts',
  'buries',
  'enabled',
  'starts_at',
  'ends_at',
] as const satisfies readonly (keyof RuleFields)[];

export const ruleFields = (rule: RuleFields): RuleFields => ({
  pins: rule.pins,
  boosts: rule.boosts,
  buries: rule.buries,
  enabled: rule.enabled,
  starts_at: rule.starts_at,
  ends_at: rule.ends_at,
});

/** Whether `value` has the six fields' shapes: a server action's arguments are whatever was posted. */
export function isRuleFields(value: unknown): value is RuleFields {
  if (typeof value !== 'object' || value === null) return false;
  const v = value as Record<string, unknown>;
  const ids = (x: unknown) => Array.isArray(x) && x.every((id) => typeof id === 'string');
  const when = (x: unknown) => x === null || typeof x === 'string';
  return (
    ids(v['pins']) &&
    ids(v['buries']) &&
    Array.isArray(v['boosts']) &&
    v['boosts'].every(
      (b: unknown) =>
        typeof b === 'object' &&
        b !== null &&
        typeof (b as Record<string, unknown>)['product_id'] === 'string' &&
        typeof (b as Record<string, unknown>)['weight'] === 'number',
    ) &&
    typeof v['enabled'] === 'boolean' &&
    when(v['starts_at']) &&
    when(v['ends_at'])
  );
}

/**
 * One field as text, equal exactly when the field means the same: the pins' order counts, the order of
 * the other two lists does not, and a time is its instant, however it is written.
 */
function fieldKey(fields: RuleFields, key: keyof RuleFields): string {
  switch (key) {
    case 'pins':
      return JSON.stringify(fields.pins);
    case 'boosts':
      return JSON.stringify(fields.boosts.map((b) => [b.product_id, b.weight]).sort());
    case 'buries':
      return JSON.stringify([...fields.buries].sort());
    case 'enabled':
      return String(fields.enabled);
    default:
      return String(time(fields[key]) ?? fields[key]);
  }
}

/** The fields that differ. Never `updated_at`: a publish moves it without an edit (#986). */
export const changedRuleFields = (a: RuleFields, b: RuleFields): (keyof RuleFields)[] =>
  RULE_FIELD_KEYS.filter((key) => fieldKey(a, key) !== fieldKey(b, key));

/** Products this change hides that were not hidden before: it takes them out of customers' results. */
export const newlyHidden = (before: readonly string[], after: readonly string[]): string[] => [
  ...new Set(after.filter((id) => !before.includes(id))),
];

/** Products in two lists the core accepts together, and what that does. */
export function ruleOverlaps(draft: Pick<RuleFields, 'pins' | 'boosts' | 'buries'>): {
  id: string;
  why: string;
}[] {
  return draft.boosts.flatMap(({ product_id: id }) =>
    draft.buries.includes(id)
      ? [{ id, why: 'is boosted and hidden: hidden wins, the boost does nothing' }]
      : draft.pins.includes(id)
        ? [{ id, why: 'is pinned and boosted: the pin already sets its place' }]
        : [],
  );
}

/** What a save changes, in words and product names. A diff of the RULE, not of any search result. */
export function ruleChanges(
  before: RuleFields,
  after: RuleFields,
  name: (id: string) => string,
): string[] {
  const changed = new Set(changedRuleFields(before, after));
  const out: string[] = [];
  const gone = (a: readonly string[], b: readonly string[]) => a.filter((id) => !b.includes(id));
  if (changed.has('pins')) {
    for (const id of gone(after.pins, before.pins))
      out.push(`Pinned at ${after.pins.indexOf(id) + 1}: ${name(id)}`);
    for (const id of gone(before.pins, after.pins)) out.push(`No longer pinned: ${name(id)}`);
    const kept = after.pins.filter((id) => before.pins.includes(id));
    if (kept.join() !== before.pins.filter((id) => after.pins.includes(id)).join())
      out.push(`Pin order: ${after.pins.map(name).join(', ')}`);
  }
  if (changed.has('boosts')) {
    const was = new Map(before.boosts.map((b) => [b.product_id, b.weight]));
    for (const b of after.boosts) {
      const old = was.get(b.product_id);
      if (old === undefined) out.push(`Boosted (${b.weight}): ${name(b.product_id)}`);
      else if (old !== b.weight)
        out.push(`Boost weight ${old} → ${b.weight}: ${name(b.product_id)}`);
      was.delete(b.product_id);
    }
    for (const id of was.keys()) out.push(`No longer boosted: ${name(id)}`);
  }
  if (changed.has('buries')) {
    for (const id of newlyHidden(before.buries, after.buries))
      out.push(`Hidden from this search: ${name(id)}`);
    for (const id of gone(before.buries, after.buries)) out.push(`No longer hidden: ${name(id)}`);
  }
  if (changed.has('enabled')) out.push(after.enabled ? 'Enabled' : 'Disabled');
  if (changed.has('starts_at'))
    out.push(`Starts: ${utcLabel(before.starts_at)} → ${utcLabel(after.starts_at)}`);
  if (changed.has('ends_at'))
    out.push(`Ends: ${utcLabel(before.ends_at)} → ${utcLabel(after.ends_at)}`);
  return out;
}

/** One rule as the publish dialog showed it: its six fields and whether it goes out. */
export interface PublishShown {
  id: string;
  state: RuleState;
  fields: string;
}

export const publishShown = (rules: readonly MerchandisingRule[], now: Date): PublishShown[] =>
  rules.map((rule) => ({
    id: rule.id,
    state: ruleState(rule, now),
    fields: JSON.stringify(RULE_FIELD_KEYS.map((key) => fieldKey(rule, key))),
  }));

/** Whether what was confirmed is what is there now: the same rules, fields and states. */
export function samePublish(shown: unknown, current: readonly PublishShown[]): boolean {
  if (!Array.isArray(shown) || shown.length !== current.length) return false;
  const key = (row: PublishShown | null) => JSON.stringify([row?.id, row?.state, row?.fields]);
  const agreed = new Set((shown as (PublishShown | null)[]).map(key));
  return agreed.size === current.length && current.every((row) => agreed.has(key(row)));
}
