/**
 * Store shipping options (#809 / #815, Admin API 0.4.28): the table is the yaml's; each action refuses
 * server-side before the API below store_admin; the price is read in the option currency's own units
 * (JPY whole yen, #810's parser); an edit sends only what changed; every refusal is said in words; the
 * activation 409 carries the countries without a sellable option.
 */
import type { OptionFormValues } from '@/lib/shipping-options';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { PrincipalKey } from './fixtures/principals';
import { SEED } from './fixtures/principals';

vi.mock('server-only', () => ({}));
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }));

const principalOf = vi.hoisted(() => ({ current: 'storeAdmin' as string }));
vi.mock('@/lib/principal', () => ({
  loadPrincipal: async () => ({
    ok: true,
    status: 200,
    data: (await import('./fixtures/principals')).principals[principalOf.current as PrincipalKey],
  }),
}));

const api = vi.hoisted(() => ({
  createShippingOption: vi.fn(),
  updateShippingOption: vi.fn(),
  listShippingOptions: vi.fn(),
}));
vi.mock('@/lib/api/admin', () => api);

const actions = await import('@/app/actions/shipping-options');
const {
  SHIPPING_PERMISSIONS,
  SHIPPING_READS,
  parseCountries,
  readMissingShippingCountries,
  parseRuleValues,
  ruleFormValues,
  toShippingOptionPatch,
  optionFormValues,
} = await import('@/lib/shipping-options');
const { activationMessage, MISSING_LABELS } = await import('@/lib/onboarding');
const { moneyErrorMessage } = await import('@/lib/forms/money');

const STORE = SEED.stores.brandA;
const OPTION = '76000000-0000-4000-8000-000000000001';
const row = {
  id: OPTION,
  code: 'standard',
  name: 'Standard',
  carrier: 'manual',
  service: null,
  price: { amount_minor: 1980, currency: 'JPY' },
  countries: ['JP'],
  sales_channel_id: null,
  rules: {},
  is_active: true,
};
const current = {
  name: row.name,
  price: row.price,
  carrier: row.carrier,
  service: row.service,
  sales_channel_id: row.sales_channel_id,
  rules: row.rules,
  countries: row.countries,
  is_active: true,
};
/** The fields B2 added, at their "nothing set" values, so each case states only what it varies. */
const plain = {
  carrier: 'manual',
  service: '',
  sales_channel_id: '',
  min_subtotal: '',
  max_weight_g: '',
  free_over_subtotal: '',
  live: false,
} as const;
const create = {
  code: 'standard',
  name: 'Standard',
  price: '1980',
  currency: 'jpy',
  countries: 'jp',
  is_active: true,
  ...plain,
};
/**
 * The edit form's values, and `satisfies OptionFormValues` ON PURPOSE (#977 review).
 *
 * This fixture used to carry `is_active: true`, which the form does not send at all — so every
 * test passed while the real Save failed zod on a missing field no input renders, and nothing was
 * saved and nothing said. A fixture that is merely *compatible* with the real payload hides
 * exactly this; one that must match it cannot.
 */
const edit = {
  name: 'Standard',
  price: '1980',
  countries: 'JP',
  ...plain,
} satisfies OptionFormValues;

const ok = (data: unknown, status = 200) => ({ ok: true as const, status, data });
const fail = (status: number, code: string, message: string, details?: unknown) => ({
  ok: false as const,
  status,
  error: { code, message, ...(details === undefined ? {} : { details }) },
});

beforeEach(() => {
  vi.clearAllMocks();
  principalOf.current = 'storeAdmin';
  api.createShippingOption.mockResolvedValue(ok(row, 201));
  api.updateShippingOption.mockResolvedValue(ok(row));
  api.listShippingOptions.mockResolvedValue(ok({ items: [row] }));
});

const calls = {
  createShippingOption: () => actions.createShippingOptionAction(STORE, create),
  updateShippingOption: () =>
    actions.updateShippingOptionAction(STORE, OPTION, edit, { ...edit, name: 'Express' }),
} as const;

describe('the shipping-option table is the x-permission admin-api.yaml carries', () => {
  const spec = readFileSync(
    resolve(process.cwd(), '../../packages/contracts/openapi/admin-api.yaml'),
    'utf8',
  ).replace(/\r\n/g, '\n');
  // The operation's own block: up to the next operationId (these descriptions are long, #815).
  const permissionOf = (operation: string) => {
    const at = spec.indexOf(`operationId: ${operation}\n`);
    expect(at, operation).toBeGreaterThan(-1);
    const next = spec.indexOf('operationId: ', at + 1);
    return /x-permission: \{ relation: (\w+), object: '([^']+)' \}/.exec(
      spec.slice(at, next === -1 ? spec.length : next),
    );
  };

  it('every mutation is store_admin on the store', () => {
    for (const [operation, { relation }] of Object.entries(SHIPPING_PERMISSIONS)) {
      const permission = permissionOf(operation);
      expect(permission?.[1], operation).toBe(relation);
      expect(permission?.[2], operation).toBe('store:{storeId}');
    }
  });

  it('the read is viewer on the store', () => {
    const permission = permissionOf('listShippingOptions');
    expect(permission?.[1]).toBe(SHIPPING_READS.listShippingOptions.relation);
    expect(permission?.[2]).toBe(SHIPPING_READS.listShippingOptions.object);
  });
});

describe('each shipping-option action refuses, server-side, before the API', () => {
  it.each(['storeStaff', 'finance', 'operations', 'analyst', 'support'] as const)(
    '%s is refused every action',
    async (role) => {
      principalOf.current = role;
      for (const [name, call] of Object.entries(calls)) {
        expect(await call(), name).toMatchObject({
          status: 'error',
          refusal: { status: 403, error: { details: { relation: 'store_admin' } } },
        });
      }
      expect(api.createShippingOption).not.toHaveBeenCalled();
      expect(api.updateShippingOption).not.toHaveBeenCalled();
    },
  );

  it.each(['storeAdmin', 'owner'] as const)('%s reaches the API', async (role) => {
    principalOf.current = role;
    for (const [name, call] of Object.entries(calls)) {
      expect((await call()).status, name).toBe('success');
    }
  });

  it('non-uuid ids never reach the API', async () => {
    expect((await actions.updateShippingOptionAction(STORE, 'x', edit, edit)).status).toBe('error');
    expect((await actions.createShippingOptionAction('x', create)).status).toBe('error');
    expect(api.updateShippingOption).not.toHaveBeenCalled();
    expect(api.createShippingOption).not.toHaveBeenCalled();
  });
});

describe('createShippingOptionAction: money in the currency’s own units', () => {
  it('¥1,980 typed as 1980 for JPY is price_minor 1980 (zero decimals), manual carrier', async () => {
    await actions.createShippingOptionAction(STORE, create);
    expect(api.createShippingOption).toHaveBeenCalledWith(STORE, {
      code: 'standard',
      name: 'Standard',
      price_minor: 1980,
      currency: 'JPY',
      countries: ['JP'],
      is_active: true,
      carrier: 'manual',
    });
  });

  it('€19.90 typed for EUR is price_minor 1990; a comma decimal works too', async () => {
    await actions.createShippingOptionAction(STORE, { ...create, price: '19.90', currency: 'EUR' });
    await actions.createShippingOptionAction(STORE, { ...create, price: '4,95', currency: 'EUR' });
    expect(api.createShippingOption.mock.calls[0]?.[1]).toMatchObject({ price_minor: 1990 });
    expect(api.createShippingOption.mock.calls[1]?.[1]).toMatchObject({ price_minor: 495 });
  });

  it('decimals on yen are refused under the price, before the API', async () => {
    const result = await actions.createShippingOptionAction(STORE, { ...create, price: '19.5' });
    expect(result).toMatchObject({ status: 'error', fieldErrors: { price: expect.any(String) } });
    expect(api.createShippingOption).not.toHaveBeenCalled();
  });

  it('countries are upper-cased, de-duplicated and must be two letters', async () => {
    expect(parseCountries('jp, kr  JP,')).toEqual(['JP', 'KR']);
    const bad = await actions.createShippingOptionAction(STORE, { ...create, countries: 'JPN' });
    expect(bad).toMatchObject({ status: 'error', fieldErrors: { countries: expect.any(String) } });
    const none = await actions.createShippingOptionAction(STORE, { ...create, countries: ' ' });
    expect(none).toMatchObject({ status: 'error', fieldErrors: { countries: expect.any(String) } });
    expect(api.createShippingOption).not.toHaveBeenCalled();
  });

  it('a taken code is said under the code', async () => {
    api.createShippingOption.mockResolvedValue(
      fail(409, 'conflict', 'this store already has a shipping option with this code', {
        shipping_option_id: OPTION,
      }),
    );
    expect(await actions.createShippingOptionAction(STORE, create)).toMatchObject({
      status: 'error',
      fieldErrors: { code: expect.stringContaining('already has an option with this code') },
    });
  });

  it('the core’s price_minor 400 lands on the price field', async () => {
    api.createShippingOption.mockResolvedValue(
      fail(400, 'validation_failed', 'invalid shipping option', {
        price_minor: "integer ≥ 0 in the currency's minor unit",
      }),
    );
    const result = await actions.createShippingOptionAction(STORE, create);
    expect(result.status).toBe('error');
    if (result.status === 'error') expect(result.fieldErrors['price']).toBeDefined();
  });
});

describe('updateShippingOptionAction', () => {
  it('sends only what changed', async () => {
    await actions.updateShippingOptionAction(STORE, OPTION, edit, {
      ...edit,
      price: '2200',
      countries: 'jp, kr',
    });
    expect(api.updateShippingOption).toHaveBeenCalledWith(STORE, OPTION, {
      price_minor: 2200,
      countries: ['JP', 'KR'],
    });
  });

  it('deactivating sends is_active: false alone, through its own action', async () => {
    // `is_active` is not part of the edit form at all since the #977 review: the button has its own
    // action, so the request cannot carry anything else.
    await actions.setShippingOptionActiveAction(STORE, OPTION, false);
    expect(api.updateShippingOption).toHaveBeenCalledWith(STORE, OPTION, { is_active: false });
  });

  it('nothing changed: no write at all', async () => {
    expect(await actions.updateShippingOptionAction(STORE, OPTION, edit, edit)).toEqual({
      status: 'success',
      data: null,
    });
    expect(api.updateShippingOption).not.toHaveBeenCalled();
  });

  it('the price is read with the option’s own currency, whatever the form claims', async () => {
    const result = await actions.updateShippingOptionAction(STORE, OPTION, edit, {
      ...edit,
      price: '19.80',
    });
    expect(result).toMatchObject({ status: 'error', fieldErrors: { price: expect.any(String) } });
  });

  it('a live store’s 409 says which countries it would leave without shipping', async () => {
    api.updateShippingOption.mockResolvedValue(
      fail(409, 'conflict', 'this change would leave a market country …', {
        missing_shipping_countries: ['NL', 'JP'],
      }),
    );
    const result = await actions.setShippingOptionActiveAction(STORE, OPTION, false);
    expect(result).toMatchObject({ status: 'error', fieldErrors: {} });
    if (result.status === 'error') {
      expect(result.formError).toContain('the store is live');
      expect(result.formError).toContain('JP, NL without an active shipping option');
    }
  });

  it('pure patch: null when nothing differs', () => {
    expect(
      toShippingOptionPatch(current, {
        name: 'Standard',
        price_minor: 1980,
        carrier: 'manual',
        service: null,
        sales_channel_id: null,
        countries: ['JP'],
        is_active: true,
      }),
    ).toBeNull();
  });
});

describe('the rules, and the jsonb they live in (#870 item 7, B2)', () => {
  const next = (over: Partial<Parameters<typeof toShippingOptionPatch>[1]> = {}) => ({
    name: 'Standard',
    price_minor: 1980,
    carrier: 'manual',
    service: null,
    sales_channel_id: null,
    countries: ['JP'],
    is_active: true,
    ...over,
  });

  it('keeps a rules key this app does not own, because the column is REPLACED', () => {
    // `rules = CASE WHEN $15::boolean THEN $16::jsonb ELSE rules END` in the core: a patch that
    // sent only our four keys would delete anybody else's.
    const withExtra = { ...current, rules: { live: true, promo_badge: 'xmas' } };
    const patch = toShippingOptionPatch(withExtra, next({ service: 'UPSGround', rules: {} }));
    expect(patch?.rules).toEqual({ promo_badge: 'xmas' });
  });

  it('sends no rules at all when the caller does not edit them', () => {
    // The (de)activate path: `rules` is absent from `next`, so the stored jsonb is untouched.
    const withRulesStored = { ...current, rules: { free_over_subtotal_minor: 5000 } };
    const patch = toShippingOptionPatch(withRulesStored, next({ is_active: false }));
    expect(patch).toEqual({ is_active: false });
    expect(patch && 'rules' in patch).toBe(false);
  });

  it('is not a write when the same rules come back in another key order', () => {
    const stored = { ...current, rules: { max_weight_g: 2000, live: true } };
    const patch = toShippingOptionPatch(
      stored,
      next({ rules: { live: true, max_weight_g: 2000 } }),
    );
    expect(patch).toBeNull();
  });

  it('deletes a key that is no longer set, rather than storing a falsy value', () => {
    const stored = { ...current, rules: { min_subtotal_minor: 5000, live: true } };
    const patch = toShippingOptionPatch(stored, next({ rules: {} }));
    // Absent is how the core reads "no rule": `min_subtotal_minor: 0` would be every cart, and
    // `live: false` is a value the reader never needs.
    expect(patch?.rules).toEqual({});
  });

  it('reads the thresholds in the option’s own currency, and empty as no rule', () => {
    // JPY has no decimals: 1980 is ¥1,980, not 19.80.
    expect(parseRuleValues({ ...plain, min_subtotal: '1980' }, 'JPY')).toEqual({
      ok: true,
      rules: { min_subtotal_minor: 1980 },
    });
    expect(parseRuleValues({ ...plain, min_subtotal: '19.80' }, 'EUR')).toEqual({
      ok: true,
      rules: { min_subtotal_minor: 1980 },
    });
    expect(parseRuleValues(plain, 'EUR')).toEqual({ ok: true, rules: {} });
    // 0 is a rule, not the absence of one.
    expect(parseRuleValues({ ...plain, free_over_subtotal: '0' }, 'EUR')).toEqual({
      ok: true,
      rules: { free_over_subtotal_minor: 0 },
    });
  });

  it('refuses a weight the core would silently ignore', () => {
    // `nonNegativeInt` drops a negative or fractional value, so the rule would do nothing at all.
    for (const weight of ['-1', '1.5', 'heavy']) {
      const parsed = parseRuleValues({ ...plain, max_weight_g: weight }, 'EUR');
      expect(parsed.ok, weight).toBe(false);
      if (!parsed.ok) expect(parsed.errors['max_weight_g']).toMatch(/whole number of grams/);
    }
  });

  it('shows stored rules back in the option’s currency, and ignores a value the core would', () => {
    expect(
      ruleFormValues(
        {
          min_subtotal_minor: 5000,
          max_weight_g: 2000,
          free_over_subtotal_minor: 10_000,
          live: true,
        },
        'EUR',
      ),
    ).toEqual({
      min_subtotal: '50.00',
      max_weight_g: '2000',
      free_over_subtotal: '100.00',
      live: true,
    });
    // `live` is `=== true` in the core, and a negative threshold is dropped there, so neither is
    // shown as if it were in force.
    expect(ruleFormValues({ live: 'true', min_subtotal_minor: -5 }, 'EUR')).toEqual({
      min_subtotal: '',
      max_weight_g: '',
      free_over_subtotal: '',
      live: false,
    });
  });

  it('live pricing needs a service, and that is the action’s refusal not the form’s', async () => {
    const result = await actions.updateShippingOptionAction(STORE, OPTION, edit, {
      ...edit,
      live: true,
    });
    expect(result.status).toBe('error');
    if (result.status === 'error') {
      expect(result.fieldErrors?.['service']).toMatch(/needs a carrier service/);
    }
    expect(api.updateShippingOption).not.toHaveBeenCalled();
  });

  it('accepts live pricing once a service is named', async () => {
    const result = await actions.updateShippingOptionAction(
      STORE,
      OPTION,
      edit,
      { ...edit, service: 'UPSGround', live: true },
      // Toggling `live` is confirmed since the #977 review.
      [{ path: 'live', to: 'on' }],
    );
    expect(result.status).toBe('success');
    expect(api.updateShippingOption).toHaveBeenCalledWith(STORE, OPTION, {
      service: 'UPSGround',
      rules: { live: true },
    });
  });

  it('a threshold is parsed in the STORED currency, not the one a stale page carried', async () => {
    // The option is JPY. "1980" must be ¥1,980 — a page that thought it was EUR would have sent
    // 198000. Same reason the price is parsed from the stored currency.
    const result = await actions.updateShippingOptionAction(STORE, OPTION, edit, {
      ...edit,
      min_subtotal: '1980',
    });
    expect(result.status).toBe('success');
    expect(api.updateShippingOption).toHaveBeenCalledWith(STORE, OPTION, {
      rules: { min_subtotal_minor: 1980 },
    });
  });
});

describe('the activation 409', () => {
  it('reads missing_shipping_countries safely and sorted', () => {
    expect(
      readMissingShippingCountries({ missing_shipping_countries: ['NL', 'JP', 'x', 3] }),
    ).toEqual(['JP', 'NL']);
    expect(readMissingShippingCountries(undefined)).toEqual([]);
  });

  it('names the countries in the activation message, and labels the prerequisite', () => {
    expect(
      activationMessage({
        missing: ['tax_rates', 'shipping_options'],
        missing_tax_countries: ['NL'],
        missing_shipping_countries: ['NL'],
      }),
    ).toBe('Cannot activate: a tax rate for NL, a shipping option for NL missing.');
    expect(MISSING_LABELS['shipping_options']).toContain('shipping option');
  });
});

describe('updateShippingOptionAction re-reads the option on the server (#815 review)', () => {
  it('parses the price with the STORED currency, not the one the form was built with', async () => {
    // Only the core's row decides how the digits are read: this one is EUR, so 19.80 is 1980 — as
    // JPY it would have been refused outright. (A baseline that does NOT match the stored row is a
    // different matter, and has its own refusal since the #977 review.)
    api.listShippingOptions.mockResolvedValue(
      ok({ items: [{ ...row, price: { amount_minor: 495, currency: 'EUR' }, name: 'Old' }] }),
    );
    const baseline = { ...edit, name: 'Old', price: '4.95' };
    await actions.updateShippingOptionAction(STORE, OPTION, baseline, {
      ...baseline,
      price: '19.80',
    });
    expect(api.updateShippingOption).toHaveBeenCalledWith(STORE, OPTION, { price_minor: 1980 });
  });

  it('an option the store does not list is refused before any write', async () => {
    api.listShippingOptions.mockResolvedValue(ok({ items: [] }));
    const result = await actions.updateShippingOptionAction(STORE, OPTION, edit, edit);
    expect(result).toMatchObject({
      status: 'error',
      formError: expect.stringContaining('not found'),
    });
    expect(api.updateShippingOption).not.toHaveBeenCalled();
  });

  it('a failed re-read is said in words, and nothing is written', async () => {
    api.listShippingOptions.mockResolvedValue(fail(503, 'unavailable', 'core unavailable'));
    expect((await actions.updateShippingOptionAction(STORE, OPTION, edit, edit)).status).toBe(
      'error',
    );
    expect(api.updateShippingOption).not.toHaveBeenCalled();
  });
});

describe('createCountryShippingOptionAction: the readiness panel quick create (#815 review)', () => {
  const quick = { country: 'jp', currency: 'JPY', name: 'Standard', price: '1980' };
  const created = (code: string) => ok({ ...row, code }, 201);

  it('no standard-jp yet: creates it', async () => {
    api.listShippingOptions.mockResolvedValue(ok({ items: [] }));
    api.createShippingOption.mockResolvedValue(created('standard-jp'));
    const result = await actions.createCountryShippingOptionAction(STORE, quick);
    expect(api.createShippingOption).toHaveBeenCalledWith(STORE, {
      code: 'standard-jp',
      name: 'Standard',
      price_minor: 1980,
      currency: 'JPY',
      countries: ['JP'],
      is_active: true,
      carrier: 'manual',
    });
    expect(result).toMatchObject({ status: 'success', data: { outcome: 'created' } });
  });

  it('an INACTIVE standard-jp in the same currency is reactivated with the typed price, not a 409', async () => {
    api.listShippingOptions.mockResolvedValue(
      ok({
        items: [
          {
            ...row,
            code: 'standard-jp',
            is_active: false,
            countries: ['KR'],
            price: { amount_minor: 900, currency: 'JPY' },
          },
        ],
      }),
    );
    const result = await actions.createCountryShippingOptionAction(STORE, quick);
    expect(api.createShippingOption).not.toHaveBeenCalled();
    expect(api.updateShippingOption).toHaveBeenCalledWith(STORE, OPTION, {
      price_minor: 1980,
      countries: ['KR', 'JP'],
      is_active: true,
    });
    expect(result).toMatchObject({ status: 'success', data: { outcome: 'reactivated' } });
  });

  it('an active standard-jp is left alone: the next free code', async () => {
    api.listShippingOptions.mockResolvedValue(
      ok({
        items: [
          { ...row, id: 'a', code: 'standard-jp', is_active: true },
          {
            ...row,
            id: 'b',
            code: 'standard-jp-2',
            is_active: false,
            price: { amount_minor: 495, currency: 'EUR' },
          },
        ],
      }),
    );
    api.createShippingOption.mockResolvedValue(created('standard-jp-3'));
    await actions.createCountryShippingOptionAction(STORE, quick);
    expect(api.updateShippingOption).not.toHaveBeenCalled();
    expect(api.createShippingOption.mock.calls[0]?.[1]).toMatchObject({ code: 'standard-jp-3' });
  });

  it('an inactive standard-jp in ANOTHER currency is not reactivated (currency is immutable)', async () => {
    api.listShippingOptions.mockResolvedValue(
      ok({
        items: [
          {
            ...row,
            code: 'standard-jp',
            is_active: false,
            price: { amount_minor: 4, currency: 'USD' },
          },
        ],
      }),
    );
    api.createShippingOption.mockResolvedValue(created('standard-jp-2'));
    await actions.createCountryShippingOptionAction(STORE, quick);
    expect(api.updateShippingOption).not.toHaveBeenCalled();
    expect(api.createShippingOption.mock.calls[0]?.[1]).toMatchObject({ code: 'standard-jp-2' });
  });

  it.each(['storeStaff', 'finance', 'analyst'] as const)(
    '%s is refused before the API',
    async (role) => {
      principalOf.current = role;
      expect(await actions.createCountryShippingOptionAction(STORE, quick)).toMatchObject({
        status: 'error',
        refusal: { status: 403 },
      });
      expect(api.listShippingOptions).not.toHaveBeenCalled();
    },
  );
});

describe('a zero-decimal amount typed with separators (#815 review)', () => {
  it('says exactly what to type: 1980, without separators', () => {
    expect(moneyErrorMessage('too_many_decimals', 'JPY', '1,980')).toBe(
      'Type 1980 without separators: JPY amounts are whole units',
    );
    expect(moneyErrorMessage('not_a_number', 'JPY', '1.980.000')).toBe(
      'Type 1980000 without separators: JPY amounts are whole units',
    );
    // A real decimal keeps the decimal message; two-decimal currencies are unchanged.
    expect(moneyErrorMessage('too_many_decimals', 'JPY', '19.5')).toBe(
      'JPY amounts have no decimal places',
    );
    expect(moneyErrorMessage('too_many_decimals', 'EUR', '1,980')).toBe(
      'EUR amounts have at most 2 decimal places',
    );
  });

  it('the shipping form puts it under the price', async () => {
    const result = await actions.createShippingOptionAction(STORE, { ...create, price: '1,980' });
    expect(result).toMatchObject({
      status: 'error',
      fieldErrors: { price: 'Type 1980 without separators: JPY amounts are whole units' },
    });
  });
});

describe('the lost update, and the confirmation (#977 review)', () => {
  it('a save built from optionFormValues really reaches the API (#977 review)', async () => {
    /*
     * The regression test for the whole class: the form's baseline comes from `optionFormValues`,
     * so this builds it the same way, changes one box, and asserts the CORE call. Nothing here is
     * hand-written, so a field the form does not send cannot be smuggled in by the fixture — which
     * is how a Save that never wrote once passed every test in this file.
     */
    const baseline = optionFormValues(row);
    const result = await actions.updateShippingOptionAction(STORE, OPTION, baseline, {
      ...baseline,
      name: 'Express',
    });
    expect(result.status).toBe('success');
    expect(api.updateShippingOption).toHaveBeenCalledWith(STORE, OPTION, { name: 'Express' });
  });

  it('and the same for a rule, in the option’s own currency', async () => {
    const baseline = optionFormValues(row);
    const result = await actions.updateShippingOptionAction(
      STORE,
      OPTION,
      baseline,
      { ...baseline, free_over_subtotal: '10000' },
      [{ path: 'free_over_subtotal', to: '10000' }],
    );
    expect(result.status).toBe('success');
    // JPY: 10000 is ¥10,000, and the jsonb keeps every key it already had.
    expect(api.updateShippingOption).toHaveBeenCalledWith(STORE, OPTION, {
      rules: { free_over_subtotal_minor: 10_000 },
    });
  });

  it('refuses a payload that is not a form at all, instead of throwing', async () => {
    const result = await actions.updateShippingOptionAction(
      STORE,
      OPTION,
      // A crafted request: the money parser would have been handed `undefined`.
      { name: 'x' } as never,
      { name: 'x' } as never,
    );
    expect(result.status).toBe('error');
    if (result.status === 'error') expect(result.formError).toMatch(/could not be read/);
    expect(api.updateShippingOption).not.toHaveBeenCalled();
  });

  it('deactivating sends is_active and NOTHING else', async () => {
    const result = await actions.setShippingOptionActiveAction(STORE, OPTION, false);
    expect(result.status).toBe('success');
    // Not the name, not the price, and above all not a snapshot of the rules: this request cannot
    // overwrite a field somebody else changed since the page was rendered.
    expect(api.updateShippingOption).toHaveBeenCalledWith(STORE, OPTION, { is_active: false });
  });

  it('deactivating works on a row the form schema would reject', async () => {
    // A legacy row with a name today's schema refuses: it must still be possible to switch it off.
    api.listShippingOptions.mockResolvedValue(ok({ items: [{ ...row, name: '' }] }));
    const result = await actions.setShippingOptionActiveAction(STORE, OPTION, false);
    expect(result.status).toBe('success');
    expect(api.updateShippingOption).toHaveBeenCalledWith(STORE, OPTION, { is_active: false });
  });

  it('refuses a save when the option moved since the form was rendered', async () => {
    // The re-read says the price is now 2500; the form was rendered at 1980.
    api.listShippingOptions.mockResolvedValue(
      ok({ items: [{ ...row, price: { amount_minor: 2500, currency: 'JPY' } }] }),
    );
    const result = await actions.updateShippingOptionAction(STORE, OPTION, edit, {
      ...edit,
      name: 'Express',
    });
    expect(result.status).toBe('error');
    if (result.status === 'error') expect(result.formError).toMatch(/changed since you opened it/);
    expect(api.updateShippingOption).not.toHaveBeenCalled();
  });

  it('sends only the fields that differ from the baseline', async () => {
    const result = await actions.updateShippingOptionAction(STORE, OPTION, edit, {
      ...edit,
      name: 'Express',
    });
    expect(result.status).toBe('success');
    // No rules key at all: no rule input was touched, so the jsonb is not rewritten.
    expect(api.updateShippingOption).toHaveBeenCalledWith(STORE, OPTION, { name: 'Express' });
  });

  it('writes nothing when nothing was typed', async () => {
    const result = await actions.updateShippingOptionAction(STORE, OPTION, edit, edit);
    expect(result).toEqual({ status: 'success', data: null });
    expect(api.updateShippingOption).not.toHaveBeenCalled();
  });

  it.each([
    ['set from nothing', { free_over_subtotal: '5000' }, '5000'],
    ['zero, which is every cart', { free_over_subtotal: '0' }, '0'],
  ] as const)('needs a confirmation when free shipping is %s', async (_label, over, to) => {
    const unconfirmed = await actions.updateShippingOptionAction(STORE, OPTION, edit, {
      ...edit,
      ...over,
    });
    expect(unconfirmed.status).toBe('error');
    if (unconfirmed.status === 'error') {
      expect(unconfirmed.formError).toMatch(/not the one that was confirmed/);
    }
    expect(api.updateShippingOption).not.toHaveBeenCalled();

    const confirmed = await actions.updateShippingOptionAction(
      STORE,
      OPTION,
      edit,
      { ...edit, ...over },
      [{ path: 'free_over_subtotal', to }],
    );
    expect(confirmed.status).toBe('success');
  });

  it('needs a confirmation when free shipping is LOWERED, but not when it is raised', async () => {
    const base = { ...edit, free_over_subtotal: '5000' };
    const stored = { ...row, rules: { free_over_subtotal_minor: 5000 } };
    api.listShippingOptions.mockResolvedValue(ok({ items: [stored] }));

    const lowered = await actions.updateShippingOptionAction(STORE, OPTION, base, {
      ...base,
      free_over_subtotal: '2000',
    });
    expect(lowered.status).toBe('error');
    // The point of a confirmation is that nothing is written without it.
    expect(api.updateShippingOption).not.toHaveBeenCalled();

    const raised = await actions.updateShippingOptionAction(STORE, OPTION, base, {
      ...base,
      free_over_subtotal: '9000',
    });
    expect(raised.status).toBe('success');
    expect(api.updateShippingOption).toHaveBeenCalledWith(STORE, OPTION, {
      rules: { free_over_subtotal_minor: 9000 },
    });
  });

  it('needs a confirmation for live either way, and refuses one for a different value', async () => {
    const on = await actions.updateShippingOptionAction(
      STORE,
      OPTION,
      edit,
      { ...edit, service: 'UPSGround', live: true },
      // The dialog said "off" — it cannot authorise switching it on.
      [{ path: 'live', to: 'off' }],
    );
    expect(on.status).toBe('error');
    expect(api.updateShippingOption).not.toHaveBeenCalled();

    const agreed = await actions.updateShippingOptionAction(
      STORE,
      OPTION,
      edit,
      { ...edit, service: 'UPSGround', live: true },
      [{ path: 'live', to: 'on' }],
    );
    expect(agreed.status).toBe('success');
  });

  it('needs no confirmation for a weight limit or a minimum subtotal', async () => {
    const result = await actions.updateShippingOptionAction(STORE, OPTION, edit, {
      ...edit,
      min_subtotal: '5000',
      max_weight_g: '2000',
    });
    expect(result.status).toBe('success');
    expect(api.updateShippingOption).toHaveBeenCalledWith(STORE, OPTION, {
      rules: { min_subtotal_minor: 5000, max_weight_g: 2000 },
    });
  });

  it.each(['1e3', '0x10', 'Infinity', '12.0', '-0', '1_000'])(
    'refuses %s as a weight, because Number() would have taken it',
    async (weight) => {
      const result = await actions.updateShippingOptionAction(STORE, OPTION, edit, {
        ...edit,
        max_weight_g: weight,
      });
      expect(result.status).toBe('error');
      if (result.status === 'error') {
        expect(result.fieldErrors?.['max_weight_g']).toMatch(/whole number of grams/);
      }
      expect(api.updateShippingOption).not.toHaveBeenCalled();
    },
  );

  it('accepts a weight with spaces around it, because it is trimmed first', async () => {
    const result = await actions.updateShippingOptionAction(STORE, OPTION, edit, {
      ...edit,
      max_weight_g: ' 12 ',
    });
    expect(result.status).toBe('success');
    expect(api.updateShippingOption).toHaveBeenCalledWith(STORE, OPTION, {
      rules: { max_weight_g: 12 },
    });
  });
});
