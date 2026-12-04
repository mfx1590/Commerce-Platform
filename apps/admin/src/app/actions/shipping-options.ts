'use server';

import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { createShippingOption, listShippingOptions, updateShippingOption } from '@/lib/api/admin';
import type { AdminComponents } from '@/lib/api/admin-client';
import { actionError, type ActionResult } from '@/lib/forms/action-result';
import { refuseUnlessPermitted } from '@/lib/permissions/guard';
import {
  describeShippingOptionError,
  shippingOptionCreateSchema,
  shippingOptionUpdateSchema,
  toShippingOptionPatch,
  type ShippingOptionCreateValues,
  LIVE_WITHOUT_SERVICE,
  liveNeedsService,
  parseRuleValues,
  type RuleFormValues,
  changedFields,
  consequentialOptionChanges,
  optionFormValues,
  type OptionFormValues,
  confirmedChangesSchema,
  optionFormValuesSchema,
} from '@/lib/shipping-options';

/**
 * Store shipping options (#809). Each action refuses server-side, before the API, unless the principal
 * is `store_admin` on the store (`refuseUnlessPermitted`, `SHIPPING_PERMISSIONS`); ids must be uuids;
 * the bodies are re-validated with the forms' schemas, the price parsed with the option currency's own
 * digits. Refusals come back in words (`describeShippingOptionError`).
 */

type ShippingOption = AdminComponents['ShippingOption'];

const UUID = z.string().uuid();

function invalid(message = 'Some fields are not valid.'): ActionResult<never> {
  return { status: 'error', fieldErrors: {}, formError: message };
}

function refusalOf(status: number, error: AdminComponents['Error']) {
  return status === 401 || status === 403 ? { status, error } : undefined;
}

function fieldErrorsOf(error: z.ZodError): ActionResult<never> {
  const fieldErrors: Record<string, string> = {};
  for (const issue of error.issues) {
    const key = String(issue.path[0] ?? '');
    if (key !== '' && fieldErrors[key] === undefined) fieldErrors[key] = issue.message;
  }
  return { status: 'error', fieldErrors, formError: null };
}

/** Options show on the store's settings and decide the HQ readiness panel. */
function revalidateOptions(storeId: string): void {
  revalidatePath(`/${storeId}/settings`);
  revalidatePath(`/onboarding/${storeId}`);
}

/**
 * A create payload with nothing in it that only repeats a default.
 *
 * On create, `service: null`, `sales_channel_id: null` and `rules: {}` are exactly what the row
 * would hold anyway, and every property sent is a property the audit trail records as set. On an
 * UPDATE the opposite holds: an explicit `null` is how a service or a channel is cleared, so the
 * patch keeps them.
 */
function leanCreate<T extends { service: string | null; sales_channel_id: string | null }>(
  parsed: T,
  rules: Record<string, unknown> = {},
): Omit<T, 'service' | 'sales_channel_id'> & {
  service?: string;
  sales_channel_id?: string;
  rules?: Record<string, unknown>;
} {
  const { service, sales_channel_id: channel, ...rest } = parsed;
  return {
    ...rest,
    ...(service === null ? {} : { service }),
    ...(channel === null ? {} : { sales_channel_id: channel }),
    ...(Object.keys(rules).length === 0 ? {} : { rules }),
  };
}

export async function createShippingOptionAction(
  storeId: string,
  values: ShippingOptionCreateValues & RuleFormValues,
): Promise<ActionResult<ShippingOption>> {
  const refused = await refuseUnlessPermitted('createShippingOption', storeId);
  if (refused !== null) return refused;
  const parsed = shippingOptionCreateSchema.safeParse(values);
  if (!parsed.success) return fieldErrorsOf(parsed.error);
  // The thresholds are in the option's OWN currency — the one being created here, not the store
  // default: the core only ever offers an option to a cart in its own currency.
  const rules = parseRuleValues(values, parsed.data.currency);
  if (!rules.ok) return { status: 'error', fieldErrors: rules.errors, formError: null };
  if (liveNeedsService({ service: parsed.data.service, rules: rules.rules })) {
    return { status: 'error', fieldErrors: { service: LIVE_WITHOUT_SERVICE }, formError: null };
  }
  const result = await createShippingOption(storeId, leanCreate(parsed.data, { ...rules.rules }));
  if (!result.ok) {
    return actionError(describeShippingOptionError(result), refusalOf(result.status, result.error));
  }
  revalidateOptions(storeId);
  return { status: 'success', data: result.data };
}

/** The store's options as the core has them now; an API failure is returned in words. */
async function currentOptions(
  storeId: string,
): Promise<{ ok: true; options: ShippingOption[] } | { ok: false; result: ActionResult<never> }> {
  const list = await listShippingOptions(storeId);
  if (list.ok) return { ok: true, options: list.data.items };
  return {
    ok: false,
    result: actionError(describeShippingOptionError(list), refusalOf(list.status, list.error)),
  };
}

/**
 * Sends only what differs from the option AS THE CORE HAS IT, re-read here: the client's copy is not
 * trusted, and the stored currency is what decides how the price's digits are read (a page held open
 * while the option changed would otherwise parse ¥ as €-cents). Deactivating is this action with
 * `is_active: false`; on a live store the core refuses one that would leave a market country without an
 * option in the store currency, and that 409 is said in words.
 */
export async function updateShippingOptionAction(
  storeId: string,
  optionId: string,
  /** What the form was rendered with, so a concurrent change can be detected. */
  baseline: OptionFormValues,
  /** What is in the boxes now. */
  typed: OptionFormValues,
  /** The `{ path, to }` entries the reader was shown and agreed to; `[]` when none were needed. */
  confirmed: readonly { path: string; to: string }[] = [],
): Promise<ActionResult<ShippingOption | null>> {
  const refused = await refuseUnlessPermitted('updateShippingOption', storeId);
  if (refused !== null) return refused;
  if (!UUID.safeParse(optionId).success) return invalid('That shipping option is not valid.');
  // A server action is a public endpoint: these two arrive as JSON and may be anything at all.
  // Without this a crafted payload reaches the money parser as `undefined` and the answer is a 500
  // rather than a refusal (#977 review).
  const shapes = z
    .object({
      baseline: optionFormValuesSchema,
      typed: optionFormValuesSchema,
      confirmed: confirmedChangesSchema,
    })
    .safeParse({ baseline, typed, confirmed });
  if (!shapes.success)
    return invalid('That form could not be read. Reload the page and try again.');
  const read = await currentOptions(storeId);
  if (!read.ok) return read.result;
  const current = read.options.find((option) => option.id === optionId);
  if (current === undefined) {
    return invalid('That shipping option was not found — it may belong to another store.');
  }

  /*
   * The lost-update check (#977 review). `ShippingOption` carries no version token in the contract,
   * so the baseline the form was rendered with IS the token: if the option has moved since, this
   * save would write fields nobody looked at — which is exactly what the old payload did when it
   * sent a rules snapshot back. Field-wise #968.
   */
  const now = optionFormValues(current);
  const moved = changedFields(now, baseline);
  if (moved.length > 0) {
    return invalid(
      'This option changed since you opened it, so nothing was saved: somebody else edited it, or another tab did. Reload and make the change again.',
    );
  }

  const edited = changedFields(baseline, typed);
  if (edited.length === 0) return { status: 'success', data: null };

  // `is_active` is deliberately absent from both the form and this schema: switching an option on
  // or off is `setShippingOptionActiveAction`, which sends that field alone.
  const parsed = shippingOptionUpdateSchema.safeParse({
    ...typed,
    currency: current.price.currency,
  });
  if (!parsed.success) return fieldErrorsOf(parsed.error);
  // In the STORED currency, like the price: a page held open while the option changed must not read
  // a threshold with the wrong number of digits.
  const rules = parseRuleValues(typed, current.price.currency);
  if (!rules.ok) return { status: 'error', fieldErrors: rules.errors, formError: null };
  if (liveNeedsService({ service: parsed.data.service, rules: rules.rules })) {
    return { status: 'error', fieldErrors: { service: LIVE_WITHOUT_SERVICE }, formError: null };
  }

  // The confirmation names what was confirmed, and is recomputed here from the baseline this
  // action just validated — a dialog that said "free over €0" cannot authorise anything else.
  const needed = consequentialOptionChanges(baseline, typed, current.price.currency);
  if (needed.length > 0) {
    const asked = JSON.stringify(
      [...needed].sort((a, b) => a.path.localeCompare(b.path)).map((c) => [c.path, c.to]),
    );
    const agreed = JSON.stringify(
      [...confirmed].sort((a, b) => a.path.localeCompare(b.path)).map((c) => [c.path, c.to]),
    );
    if (asked !== agreed) {
      return invalid(
        'This change is not the one that was confirmed — it may have moved since you were asked. Nothing was saved; reload and try again.',
      );
    }
  }

  // Only the fields the reader actually typed into: `rules` only when a rule field was edited, so
  // an unrelated save never rewrites the jsonb.
  const touchedRules = edited.some((field) => RULE_FORM_FIELDS.includes(field as never));
  const patch = toShippingOptionPatch(current, {
    ...(edited.includes('name') ? { name: parsed.data.name } : {}),
    ...(edited.includes('price') ? { price_minor: parsed.data.price_minor } : {}),
    ...(edited.includes('countries') ? { countries: parsed.data.countries } : {}),
    ...(edited.includes('carrier') ? { carrier: parsed.data.carrier } : {}),
    ...(edited.includes('service') ? { service: parsed.data.service } : {}),
    ...(edited.includes('sales_channel_id')
      ? { sales_channel_id: parsed.data.sales_channel_id }
      : {}),
    ...(touchedRules ? { rules: rules.rules } : {}),
  });
  if (patch === null) return { status: 'success', data: null };
  const result = await updateShippingOption(storeId, optionId, patch);
  if (!result.ok) {
    return actionError(describeShippingOptionError(result), refusalOf(result.status, result.error));
  }
  revalidateOptions(storeId);
  return { status: 'success', data: result.data };
}

/** The rule inputs, so a save can tell "a rule was edited" from "something else was". */
const RULE_FORM_FIELDS = [
  'min_subtotal',
  'max_weight_g',
  'free_over_subtotal',
  'live',
] as const satisfies ReadonlyArray<keyof OptionFormValues>;

/**
 * Activate or deactivate, and **nothing else** (#977 review).
 *
 * It sends `is_active` alone, so it cannot overwrite a field another admin changed since this page
 * was rendered — the old payload re-sent the whole option, including a snapshot of its rules. It
 * also works on a row whose stored values would not pass the form's schema today: such a row could
 * otherwise never be deactivated, which is the one thing you always want to be able to do.
 */
export async function setShippingOptionActiveAction(
  storeId: string,
  optionId: string,
  isActive: boolean,
): Promise<ActionResult<ShippingOption | null>> {
  const refused = await refuseUnlessPermitted('updateShippingOption', storeId);
  if (refused !== null) return refused;
  if (!UUID.safeParse(optionId).success) return invalid('That shipping option is not valid.');
  const result = await updateShippingOption(storeId, optionId, { is_active: isActive });
  if (!result.ok) {
    return actionError(describeShippingOptionError(result), refusalOf(result.status, result.error));
  }
  revalidateOptions(storeId);
  return { status: 'success', data: result.data };
}

export interface CountryOptionValues {
  country: string;
  currency: string;
  name: string;
  price: string;
}

export type CountryOptionOutcome =
  | { outcome: 'created'; option: ShippingOption }
  | { outcome: 'reactivated'; option: ShippingOption };

/**
 * The readiness panel's "Create a shipping option for XX" (#815 review). Its code is
 * `standard-<cc>`, and options are never deleted — so after a deactivation that code is taken by an
 * inactive row and a plain create would 409. Decided here, on the core's current list:
 * - no `standard-<cc>`: create it;
 * - an INACTIVE `standard-<cc>` in the same currency: REACTIVATE it with the typed name and price, and
 *   the country added to its list if it was dropped — one row per country stays one row;
 * - otherwise (it is active, or in another currency, which cannot change): create the next free code,
 *   `standard-<cc>-2`, `-3`, ….
 * Both writes are store_admin, refused server-side first.
 */
export async function createCountryShippingOptionAction(
  storeId: string,
  values: CountryOptionValues,
): Promise<ActionResult<CountryOptionOutcome>> {
  const refused =
    (await refuseUnlessPermitted('createShippingOption', storeId)) ??
    (await refuseUnlessPermitted('updateShippingOption', storeId));
  if (refused !== null) return refused;
  const country = values.country.trim().toUpperCase();
  if (!/^[A-Z]{2}$/.test(country)) return invalid('That country is not valid.');
  const read = await currentOptions(storeId);
  if (!read.ok) return read.result;
  const base = `standard-${country.toLowerCase()}`;
  const codes = new Set(read.options.map((option) => option.code));
  const existing = read.options.find((option) => option.code === base);
  const currency = values.currency.trim().toUpperCase();

  if (existing !== undefined && !existing.is_active && existing.price.currency === currency) {
    const parsed = shippingOptionUpdateSchema.safeParse({
      name: values.name,
      price: values.price,
      currency,
      countries: [...new Set([...existing.countries, country])].join(', '),
      is_active: true,
      // This path only re-opens an option for one more country: carrier, service and channel stay
      // as they are, and `rules` is left out of the patch entirely so the stored jsonb is untouched.
      carrier: existing.carrier,
      service: existing.service ?? '',
      sales_channel_id: existing.sales_channel_id ?? '',
    });
    if (!parsed.success) return fieldErrorsOf(parsed.error);
    // Name, price, countries and `is_active` only: the three carrier fields are passed back as they
    // are read, so they are never part of the patch even if the row has moved since.
    const patch = toShippingOptionPatch(existing, {
      name: parsed.data.name,
      price_minor: parsed.data.price_minor,
      countries: parsed.data.countries,
      is_active: true,
    }) ?? { is_active: true };
    const result = await updateShippingOption(storeId, existing.id, patch);
    if (!result.ok) {
      return actionError(
        describeShippingOptionError(result, ['name', 'price', 'countries', 'is_active']),
        refusalOf(result.status, result.error),
      );
    }
    revalidateOptions(storeId);
    return { status: 'success', data: { outcome: 'reactivated', option: result.data } };
  }

  let code = base;
  for (let n = 2; codes.has(code); n += 1) code = `${base}-${n}`;
  const parsed = shippingOptionCreateSchema.safeParse({
    code,
    name: values.name,
    price: values.price,
    currency,
    countries: country,
    is_active: true,
    // The readiness quick create stays a flat price on the contract's default carrier: no service,
    // every channel, no rules. All of those are edited per option on the settings page.
    carrier: 'manual',
    service: '',
    sales_channel_id: '',
  });
  if (!parsed.success) return fieldErrorsOf(parsed.error);
  const result = await createShippingOption(storeId, leanCreate(parsed.data));
  if (!result.ok) {
    return actionError(describeShippingOptionError(result), refusalOf(result.status, result.error));
  }
  revalidateOptions(storeId);
  return { status: 'success', data: { outcome: 'created', option: result.data } };
}
