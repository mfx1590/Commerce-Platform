/**
 * Store shipping options (#809 / #815, Admin API 0.4.28): the permission table, the form schemas, what
 * each refusal says, and the activation 409's uncovered countries. Pure — no React, no `next/*`.
 *
 * A cart can only check out to the countries of the store's ACTIVE options in the cart's currency, and
 * `activateStore` requires an active option in the store's `default_currency` for every market country
 * (409 `details.missing_shipping_countries`). Rows are never deleted — `is_active: false` deactivates —
 * and `code` / `currency` are immutable. On an active store, a create or update that would leave a
 * market country without an active option in the store currency is refused with the same 409.
 *
 * Money is integer minor units in the option's own currency, typed as text and parsed with that
 * currency's digits (`parseMoney`, #810): "1980" for JPY is 1980 (¥1,980), "19.90" for EUR is 1990.
 */

import { z } from 'zod';
import type { AdminError } from '../api/admin-client';
import type { FormErrors } from '../forms/server-errors';
import { mapServerError } from '../forms/server-errors';
import { formatMoneyInput, moneyErrorMessage, parseMoney } from '../forms/money';
import type { Principal } from '../nav/navigation';
import { holds, type PermissionRule } from '../permissions/rules';

/** Each mutation's `x-permission` in `admin-api.yaml` (pinned in a unit test). */
export const SHIPPING_PERMISSIONS = {
  createShippingOption: { relation: 'store_admin', object: 'store' },
  updateShippingOption: { relation: 'store_admin', object: 'store' },
} as const satisfies Record<string, PermissionRule>;

/** `listShippingOptions` is `viewer` on the store: whoever reaches the settings page reads them. */
export const SHIPPING_READS = {
  listShippingOptions: { relation: 'viewer', object: 'store:{storeId}' },
} as const;

/** Whether the principal may change this store's options (a convenience: the server decides). */
export function mayManageShippingOptions(principal: Principal, storeId: string): boolean {
  return holds(principal, SHIPPING_PERMISSIONS.createShippingOption, storeId);
}

// ---------------------------------------------------------------------------- rules (#870 item 7, B2)

/**
 * The `rules` keys the core reads, and nothing else.
 *
 * `rules` is a free-form jsonb column (`additionalProperties: true` in the contract) and
 * `updateShippingOption` REPLACES it wholesale —
 * `rules = CASE WHEN $15::boolean THEN $16::jsonb ELSE rules END` in the core's
 * `registry/shipping-options.ts`. So a patch that touches rules is a read-modify-write: these four
 * keys are set over whatever the option already has, and any other key survives. (Same shape of
 * trap as `store.settings` in PR A; this is the second surface of it in this item.)
 *
 * The four come from `parseRules` in `apps/core/src/modules/shipping/rate-shopping.ts`, not from the
 * contract — which says only "object". `test/shipping-option-rules-drift.test.ts` pins that reader.
 */
export const RULE_KEYS = [
  'min_subtotal_minor',
  'max_weight_g',
  'free_over_subtotal_minor',
  'live',
] as const;

/** What a form shows for the rules: amounts and the weight as typed, `''` meaning "no rule". */
export interface RuleFormValues {
  min_subtotal: string;
  max_weight_g: string;
  free_over_subtotal: string;
  live: boolean;
}

/** The rules as the API takes them. A key the reader should treat as unset is simply absent. */
export interface RulesPatch {
  min_subtotal_minor?: number;
  max_weight_g?: number;
  free_over_subtotal_minor?: number;
  live?: true;
}

/**
 * `live` prices an option from the carrier — but only with a `service` to match the quote against.
 * Without one the core calls no carrier at all (`wantsLive` requires `live && row.service`) and the
 * option silently prices at its flat amount. So "live" and no service is never what anyone meant,
 * and this refuses it. The form shows it; the ACTION enforces it.
 */
export function liveNeedsService(next: { service: string | null; rules: RulesPatch }): boolean {
  return next.rules.live === true && (next.service === null || next.service.trim() === '');
}

export const LIVE_WITHOUT_SERVICE =
  'Live carrier pricing needs a carrier service to match the quote against — without one the carrier is never called and the option quietly charges its flat price. Add a service, or switch live pricing off.';

/**
 * The rules as typed → the four keys, or a message per field.
 *
 * Empty means **no rule**, which is not the same as `0`: a `min_subtotal_minor` of 0 offers the
 * option to every cart, and a `free_over_subtotal_minor` of 0 makes every cart ship free. The core
 * reads each through `nonNegativeInt`, which **silently ignores** a negative or fractional value
 * rather than refusing it, so anything it would drop is refused here instead — a threshold that
 * does nothing is worse than one that is rejected.
 */
export function parseRuleValues(
  values: RuleFormValues,
  currency: string,
): { ok: true; rules: RulesPatch } | { ok: false; errors: Record<string, string> } {
  const rules: RulesPatch = {};
  const errors: Record<string, string> = {};

  for (const [field, key] of [
    ['min_subtotal', 'min_subtotal_minor'],
    ['free_over_subtotal', 'free_over_subtotal_minor'],
  ] as const) {
    const raw = values[field].trim();
    if (raw === '') continue;
    const parsed = parseMoney(raw, currency);
    if (!parsed.ok) errors[field] = moneyErrorMessage(parsed.reason, currency, raw);
    else rules[key] = parsed.amountMinor;
  }

  const weight = values.max_weight_g.trim();
  if (weight !== '') {
    // Digits only, deliberately: `Number()` accepts `1e3`, `0x10`, ` 12 ` and `Infinity`, and the
    // core would then either store something nobody typed or drop the rule entirely (#977 review).
    if (!/^[0-9]+$/.test(weight) || !Number.isSafeInteger(Number(weight))) {
      errors.max_weight_g = 'A whole number of grams, 0 or more. Leave empty for no weight limit.';
    } else {
      rules.max_weight_g = Number(weight);
    }
  }

  if (values.live) rules.live = true;
  return Object.keys(errors).length > 0 ? { ok: false, errors } : { ok: true, rules };
}

/** The rules of an option as a form shows them, in that option's own currency. */
export function ruleFormValues(rules: unknown, currency: string): RuleFormValues {
  const r = rules !== null && typeof rules === 'object' ? (rules as Record<string, unknown>) : {};
  const amount = (value: unknown): string =>
    typeof value === 'number' && Number.isInteger(value) && value >= 0
      ? formatMoneyInput(value, currency)
      : '';
  return {
    min_subtotal: amount(r['min_subtotal_minor']),
    free_over_subtotal: amount(r['free_over_subtotal_minor']),
    max_weight_g:
      typeof r['max_weight_g'] === 'number' && Number.isInteger(r['max_weight_g'])
        ? String(r['max_weight_g'])
        : '',
    // `r.live === true` is exactly what the core tests, so "live" is false for `"true"` or `1`.
    live: r['live'] === true,
  };
}

/**
 * The option's rules with these four keys set over them, and any other key kept.
 *
 * A key absent from the patch is DELETED, because absent is how the core reads "no rule" — storing
 * `0` instead would mean "every cart", and `false` for `live` is a value the reader does not need.
 */
export function withRules(current: unknown, next: RulesPatch): Record<string, unknown> {
  const merged: Record<string, unknown> =
    current !== null && typeof current === 'object' && !Array.isArray(current)
      ? { ...(current as Record<string, unknown>) }
      : {};
  for (const key of RULE_KEYS) {
    const value = next[key];
    if (value === undefined) delete merged[key];
    else merged[key] = value;
  }
  return merged;
}

/**
 * `settings.shipping.provider`, when the store has one.
 *
 * Live rates are shopped from the **store's** integration, not from an option's `carrier`
 * (`rate-shopping.ts` resolves the provider with `carrierConfigFor(store.settings).provider`), so
 * the live-pricing hint names it. Read here rather than with the settings catalogue, which belongs
 * to #870 item 7's own PRs and is not on main yet.
 */
export function storeShippingProvider(settings: unknown): string | undefined {
  const root = settings !== null && typeof settings === 'object' ? settings : {};
  const shipping = (root as Record<string, unknown>)['shipping'];
  const provider =
    shipping !== null && typeof shipping === 'object'
      ? (shipping as Record<string, unknown>)['provider']
      : undefined;
  return typeof provider === 'string' && provider.trim() !== '' ? provider.trim() : undefined;
}

/**
 * Whether a rate from `provider` could match an option whose carrier is `carrier`.
 *
 * Mirrors the core's `sameCarrier` (a prefix match, either way) against the provider name, which is
 * what the built-in providers report as a rate's carrier. It is a HINT, not a rule: EasyPost
 * reports real carriers (`UPS`, `DHL`), so a non-match there is normal and the text says "would
 * keep its flat price" rather than refusing anything.
 */
export function carrierCanMatch(carrier: string, provider: string): boolean {
  const a = carrier.trim().toLowerCase();
  const b = provider.trim().toLowerCase();
  if (a === '' || b === '') return true;
  if (b !== 'manual') return true; // a real carrier's rates name the carrier, not the integration
  return a === b || a.startsWith(b) || b.startsWith(a);
}

/**
 * What the page could learn about the integration live rates would come from.
 *
 * Three states, and they are different things to say (#977 review): the store's settings name a
 * provider; the settings were read and name none, so the core's own default (`manual`) applies; or
 * **the store could not be read at all**, in which case the card must say so rather than assert a
 * provider it does not know.
 */
export type StoreProviderInfo = { read: true; name: string } | { read: false };

/** The services the built-in `manual` provider actually quotes, and the currencies it quotes in. */
export const MANUAL_SERVICES = [
  'manual_standard',
  'manual_express',
  'manual_international',
] as const;
export const MANUAL_CURRENCIES = ['EUR', 'GBP', 'USD'] as const;

/**
 * The hint for the carrier-service box, which depends on the provider.
 *
 * For `manual` the real service codes are knowable, so they are named instead of a made-up example
 * (`DEFAULT_MANUAL_CONFIG` in the core's `manual-provider.ts`) — and so is the fact that it quotes
 * only in EUR, GBP and USD, which is why an option in another currency never gets a live rate from
 * it. For anything else the admin cannot know the catalogue, so it asks for the carrier's own code.
 */
export function serviceHint(provider: StoreProviderInfo, currency: string): string {
  if (!provider.read) {
    return 'The carrier’s own service code. Needed for live pricing; empty means this option always charges its flat price.';
  }
  if (provider.name === 'manual') {
    const quotes = (MANUAL_CURRENCIES as readonly string[]).includes(currency.toUpperCase())
      ? ''
      : ` The manual provider quotes only in ${MANUAL_CURRENCIES.join(', ')}, so an option in ${currency.toUpperCase()} never gets a live rate from it.`;
    return `With the manual provider the services are ${MANUAL_SERVICES.join(', ')}. Empty means this option always charges its flat price.${quotes}`;
  }
  return `The service code ${provider.name} itself returns, e.g. UPSGround. Needed for live pricing; empty means this option always charges its flat price.`;
}

/**
 * The one sentence that has to be said wherever `live` is on: what happens when the carrier does
 * not answer with a usable rate.
 *
 * Traced to `rate-shopping.ts`: `shop()` returns null — so the flat price is used — when the
 * provider is not registered, when there is no warehouse with a usable address, when the cart has
 * no destination yet, and when the provider throws or times out; `priceOf` keeps the flat price
 * when no returned rate matches on service and carrier; and the free-over threshold is applied
 * afterwards either way.
 */
export const LIVE_FALLBACK_NOTE =
  'If no returned rate matches this carrier and service — or the carrier is down, the provider name is not registered, there is no warehouse with an address, or the cart has no destination yet — the option charges this flat price. A free-over threshold still applies on top.';

// ------------------------------------------------- the form's values, and the lost-update guard

/** Every field of the edit form, as strings, exactly as the form holds them. */
export interface OptionFormValues extends RuleFormValues {
  name: string;
  price: string;
  countries: string;
  carrier: string;
  service: string;
  sales_channel_id: string;
}

/**
 * The option as the form would render it. This is the **baseline**: the form submits it alongside
 * what was typed, and the action refuses the save when its own re-read does not match — the
 * field-wise version of #968's `updated_at` check, needed because `ShippingOption` carries no
 * version token in the contract at all.
 */
export function optionFormValues(option: ShippingOptionLike): OptionFormValues {
  const currency = option.price.currency;
  return {
    name: option.name,
    price: formatMoneyInput(option.price.amount_minor, currency),
    countries: option.countries.join(', '),
    carrier: option.carrier,
    service: option.service ?? '',
    sales_channel_id: option.sales_channel_id ?? '',
    ...ruleFormValues(option.rules, currency),
  };
}

/** What `optionFormValues` needs: the option as the API returns it. */
export interface ShippingOptionLike {
  name: string;
  price: { amount_minor: number; currency: string };
  carrier: string;
  service: string | null;
  sales_channel_id: string | null;
  rules: Record<string, unknown>;
  countries: string[];
}

/** The fields where two form states differ, by form key. */
export function changedFields(
  baseline: OptionFormValues,
  typed: OptionFormValues,
): Array<keyof OptionFormValues> {
  return (Object.keys(baseline) as Array<keyof OptionFormValues>).filter(
    (key) => baseline[key] !== typed[key],
  );
}

/**
 * The changes a reader must confirm against a diff before they are saved (#977 review).
 *
 * Only the two that give shipping away or hand pricing to a carrier:
 *
 * - `free_over_subtotal` when it is **set** or **lowered** — more carts ship free than before — and
 *   **always** when it is 0, which is every cart in the store;
 * - `live` either way: switching it on hands the price to the carrier, and switching it off takes
 *   it back to a flat amount that may be years old.
 *
 * A higher threshold, a cleared one, `min_subtotal` and the weight limit are not here: each of
 * those can only ever make the option apply less often or cost more.
 */
export function consequentialOptionChanges(
  baseline: OptionFormValues,
  typed: OptionFormValues,
  currency: string,
): Array<{ path: string; to: string }> {
  const out: Array<{ path: string; to: string }> = [];

  if (typed.free_over_subtotal !== baseline.free_over_subtotal) {
    const before = parseMoney(baseline.free_over_subtotal, currency);
    const after = parseMoney(typed.free_over_subtotal, currency);
    const lowered = before.ok && after.ok && after.amountMinor < before.amountMinor;
    const set = baseline.free_over_subtotal.trim() === '' && typed.free_over_subtotal.trim() !== '';
    const everyCart = after.ok && after.amountMinor === 0;
    if (set || lowered || everyCart) {
      out.push({ path: 'free_over_subtotal', to: typed.free_over_subtotal });
    }
  }

  if (typed.live !== baseline.live) {
    out.push({ path: 'live', to: typed.live ? 'on' : 'off' });
  }

  return out;
}

/** True when a save needs the confirm step. */
export const optionNeedsConfirmation = (
  changes: readonly { path: string; to: string }[],
): boolean => changes.length > 0;

// ---------------------------------------------------------------------------- forms

const name = z
  .string()
  .trim()
  .min(1, 'Give the option a name, e.g. Standard (2–4 days).')
  .max(120, 'At most 120 characters.');

/** "jp, kr  JP" → ["JP", "KR"]: upper-cased, distinct, in the order typed; commas or spaces. */
export function parseCountries(text: string): string[] {
  const out: string[] = [];
  for (const part of text.split(/[\s,]+/)) {
    const code = part.trim().toUpperCase();
    if (code !== '' && !out.includes(code)) out.push(code);
  }
  return out;
}

const countries = z
  .string()
  .transform(parseCountries)
  .pipe(
    z
      .array(z.string().regex(/^[A-Z]{2}$/, 'Two-letter country codes, e.g. JP, KR.'))
      .min(1, 'At least one country, e.g. JP.'),
  );

/** The amount as typed, checked against the currency's digits; `price_minor` on success. */
function withPrice<T extends { price: string; currency: string }>(
  values: T,
  ctx: z.RefinementCtx,
): (Omit<T, 'price'> & { price_minor: number }) | typeof z.NEVER {
  const parsed = parseMoney(values.price, values.currency);
  if (!parsed.ok) {
    ctx.addIssue({
      code: 'custom',
      path: ['price'],
      message: moneyErrorMessage(parsed.reason, values.currency, values.price),
    });
    return z.NEVER;
  }
  const { price: _price, ...rest } = values;
  return { ...rest, price_minor: parsed.amountMinor };
}

export const shippingOptionCreateSchema = z
  .object({
    code: z
      .string()
      .trim()
      .min(1, 'A short code, e.g. standard.')
      .max(64, 'At most 64 characters.'),
    name,
    price: z.string(),
    currency: z
      .string()
      .trim()
      .transform((value) => value.toUpperCase())
      .pipe(z.string().regex(/^[A-Z]{3}$/, "One of the store's currencies, e.g. JPY.")),
    carrier: z
      .string()
      .trim()
      .min(1, 'A carrier name, e.g. manual or easypost.')
      .max(60, 'At most 60 characters.'),
    /** Empty means no service: the option prices at its flat amount. */
    service: z
      .string()
      .trim()
      .max(60, 'At most 60 characters.')
      .transform((value) => (value === '' ? null : value)),
    /** Empty means every sales channel. */
    sales_channel_id: z
      .string()
      .trim()
      .transform((value) => (value === '' ? null : value))
      .refine(
        (value) =>
          value === null ||
          /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value),
        'Pick a sales channel, or leave it empty for all of them.',
      ),
    countries,
    is_active: z.boolean().default(true),
  })
  .transform(withPrice);

/**
 * An edit: `code` and `currency` are fixed (the currency only decides how the price is read), and
 * `is_active` is not here — see the note at the end of the object.
 */
export const shippingOptionUpdateSchema = z
  .object({
    name,
    price: z.string(),
    currency: z.string(),
    carrier: z
      .string()
      .trim()
      .min(1, 'A carrier name, e.g. manual or easypost.')
      .max(60, 'At most 60 characters.'),
    /** Empty means no service: the option prices at its flat amount. */
    service: z
      .string()
      .trim()
      .max(60, 'At most 60 characters.')
      .transform((value) => (value === '' ? null : value)),
    /** Empty means every sales channel. */
    sales_channel_id: z
      .string()
      .trim()
      .transform((value) => (value === '' ? null : value))
      .refine(
        (value) =>
          value === null ||
          /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value),
        'Pick a sales channel, or leave it empty for all of them.',
      ),
    countries,
    // NOT `is_active`: since the #977 review the edit form does not carry it at all — activating
    // and deactivating is its own action, which sends `is_active` alone. Leaving it required here
    // meant every Save failed zod on a field no input renders, so nothing saved and nothing was
    // said. The form's own tests could not see it: the fixture carried `is_active: true`, and the
    // screen tests mock the action. The fixture is `satisfies OptionFormValues` now, and a test
    // puts `optionFormValues(row)` through the real action.
  })
  .transform(withPrice);

/**
 * What the action accepts as `baseline` and `typed` (#977 review).
 *
 * A server action is a public endpoint: these arrive as JSON from the browser and may be anything
 * at all. Without this, a crafted payload reaches `changedFields` and the money parser as
 * `undefined` and the action answers 500 instead of refusing.
 */
export const optionFormValuesSchema = z.object({
  name: z.string(),
  price: z.string(),
  countries: z.string(),
  carrier: z.string(),
  service: z.string(),
  sales_channel_id: z.string(),
  min_subtotal: z.string(),
  max_weight_g: z.string(),
  free_over_subtotal: z.string(),
  live: z.boolean(),
}) satisfies z.ZodType<OptionFormValues>;

/** The `{ path, to }` entries a confirmation may carry. */
export const confirmedChangesSchema = z.array(
  z.object({ path: z.string(), to: z.string() }).strict(),
);

export type ShippingOptionCreateValues = z.input<typeof shippingOptionCreateSchema>;
export type ShippingOptionUpdateValues = z.input<typeof shippingOptionUpdateSchema>;
export type ShippingOptionCreateInput = z.output<typeof shippingOptionCreateSchema>;
export const SHIPPING_OPTION_FIELDS = [
  'code',
  'name',
  'price',
  'currency',
  'carrier',
  'service',
  'sales_channel_id',
  'countries',
  'is_active',
  // The rules, which the form reads as their own inputs and `parseRuleValues` turns into the four
  // keys the core reads.
  'min_subtotal',
  'max_weight_g',
  'free_over_subtotal',
  'live',
] as const;

/** What an option already is, for the patch. */
export interface ShippingOptionCurrent {
  name: string;
  price: { amount_minor: number; currency: string };
  carrier: string;
  service: string | null;
  sales_channel_id: string | null;
  /** The whole jsonb, not only the four keys: a patch has to send back what it did not touch. */
  rules: Record<string, unknown>;
  countries: string[];
  is_active: boolean;
}

export interface ShippingOptionPatch {
  name?: string;
  price_minor?: number;
  carrier?: string;
  service?: string | null;
  sales_channel_id?: string | null;
  rules?: Record<string, unknown>;
  countries?: string[];
  is_active?: boolean;
}

/**
 * Only what changed — the contract's patch needs at least one property, and a field sent unchanged
 * is still a write the audit would record. Null when nothing changed.
 *
 * **Every field is optional**, and that is the point (#977 review). A caller that only flips
 * `is_active` passes only `is_active`: it then cannot overwrite a field another admin changed since
 * the page was rendered, and it works on a legacy row whose stored values would not pass today's
 * form schema — such a row could otherwise never be deactivated at all.
 */
export function toShippingOptionPatch(
  current: ShippingOptionCurrent,
  next: {
    name?: string;
    price_minor?: number;
    carrier?: string;
    service?: string | null;
    sales_channel_id?: string | null;
    /** Omitted by a caller that does not edit rules, so the stored jsonb is left exactly as it is. */
    rules?: RulesPatch;
    countries?: string[];
    is_active?: boolean;
  },
): ShippingOptionPatch | null {
  const patch: ShippingOptionPatch = {};
  if (next.name !== undefined && next.name !== current.name) patch.name = next.name;
  if (next.price_minor !== undefined && next.price_minor !== current.price.amount_minor) {
    patch.price_minor = next.price_minor;
  }
  if (next.carrier !== undefined && next.carrier !== current.carrier) patch.carrier = next.carrier;
  if (next.service !== undefined && next.service !== current.service) patch.service = next.service;
  if (next.sales_channel_id !== undefined && next.sales_channel_id !== current.sales_channel_id) {
    patch.sales_channel_id = next.sales_channel_id;
  }
  if (next.countries !== undefined && next.countries.join(',') !== current.countries.join(',')) {
    patch.countries = next.countries;
  }
  if (next.is_active !== undefined && next.is_active !== current.is_active) {
    patch.is_active = next.is_active;
  }
  // Rules are sent as a whole object or not at all, because the column is replaced wholesale. The
  // merge keeps every key this app does not own, and the comparison is on the MERGED object, so a
  // form that re-submits the same rules is not a write.
  if (next.rules !== undefined) {
    const rules = withRules(current.rules, next.rules);
    if (JSON.stringify(sortedKeys(rules)) !== JSON.stringify(sortedKeys(current.rules))) {
      patch.rules = rules;
    }
  }
  return Object.keys(patch).length === 0 ? null : patch;
}

/** A stable key order, so "did the rules change?" is not answered by how the API serialised them. */
function sortedKeys(value: Record<string, unknown>): Array<[string, unknown]> {
  return Object.entries(value).sort(([a], [b]) => a.localeCompare(b));
}

// ---------------------------------------------------------------------------- words

function details(error: AdminError): Record<string, unknown> {
  return (error.details as Record<string, unknown> | undefined) ?? {};
}

function countryList(value: unknown): string[] {
  return Array.isArray(value)
    ? value.filter((c): c is string => typeof c === 'string' && /^[A-Z]{2}$/.test(c)).sort()
    : [];
}

/**
 * Every refusal of create and update, in words: 409 `missing_shipping_countries` (an active store
 * would be left unable to ship to a market country in its currency); 409 duplicate code
 * (`details.shipping_option_id`); 404; 400 under the field it names (`price_minor` → the price input).
 */
export function describeShippingOptionError(
  failure: { status: number; error: AdminError },
  knownFields: readonly string[] = SHIPPING_OPTION_FIELDS,
): FormErrors {
  const { status, error } = failure;
  const d = details(error);
  const uncovered = countryList(d['missing_shipping_countries']);
  if (status === 409 && uncovered.length > 0) {
    const list = uncovered.join(', ');
    return {
      fieldErrors: {},
      formError: `Not saved: the store is live, and this would leave ${list} without an active shipping option in the store's currency — carts to ${list} could not check out. Add or keep another active option for ${list} first.`,
    };
  }
  if (status === 409) {
    return {
      fieldErrors: { code: 'This store already has an option with this code.' },
      formError: 'An option with this code already exists — edit that one instead.',
    };
  }
  if (status === 404) {
    return {
      fieldErrors: {},
      formError: 'That shipping option was not found — it may belong to another store.',
    };
  }
  // A 400 names fields two ways: the request validator as JSON pointers (`/price_minor`), the
  // registry's own checks by plain name (`price_minor`). Both become pointers, and the API's
  // `price_minor` is the form's `price` (typed text).
  if (status === 400 && error.details !== undefined) {
    const pointed: Record<string, unknown> = {};
    for (const [key, value] of Object.entries(d)) {
      const [head = '', ...tail] = key.replace(/^\//, '').split('/');
      const name = head === 'price_minor' ? 'price' : head;
      pointed[`/${[name, ...tail].join('/')}`] = value;
    }
    return mapServerError({ status, error: { ...error, details: pointed } }, knownFields);
  }
  return mapServerError(failure, knownFields);
}

/** The activation 409's `details.missing_shipping_countries`, read safely and sorted. */
export function readMissingShippingCountries(d: Record<string, unknown> | undefined): string[] {
  return countryList(d?.['missing_shipping_countries']);
}
