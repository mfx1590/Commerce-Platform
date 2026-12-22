import { describe, expect, it } from 'vitest';
import { AppError } from '../../lib/errors';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import {
  STORE_SETTINGS_SHAPES,
  currencyLimitProblems,
  settingsProblems,
  validateStoreSettings,
} from './settings-schema';

const valid = {
  payment: { invoice_allowed: true },
  support_refund_limit_minor: { EUR: 5000, JPY: 5000 },
  fulfillment: { provider: 'memory', routing: { default: 'wh-nl', countries: { DE: 'wh-de' } } },
  tax: { provider: 'stripe', prices_include_tax: true, shipping_taxable: false },
  shipping: {
    provider: 'easypost',
    carrier_account_ids: ['ca_x'],
    default_parcel: { length_cm: 30, width_cm: 20, height_cm: 10, weight_g: 1000 },
    label_format: 'pdf',
  },
  fraud: {
    providers: ['rules'],
    velocity: { max_orders: 3, window_minutes: 60 },
    country_mismatch: 'allow',
    radar_highest: 'review',
  },
};

describe('the support refund limit is per currency and fails closed (#969)', () => {
  const EXPECTED = 'object of store currency → integer >= 0';

  it('a map of currency → non-negative integer; the old bare integer and every other shape are refused', () => {
    for (const ok of [{ EUR: 5000 }, { EUR: 0, JPY: 500000 }, {}]) {
      expect(settingsProblems({ support_refund_limit_minor: ok }), JSON.stringify(ok)).toEqual({});
    }
    for (const bad of [
      5000,
      '5000',
      null,
      [5000],
      { EUR: -1 },
      { EUR: 12.5 },
      { EUR: '5000' },
      { eur: 5000 },
      { EURO: 5000 },
    ]) {
      expect(settingsProblems({ support_refund_limit_minor: bad }), JSON.stringify(bad)).toEqual({
        support_refund_limit_minor: EXPECTED,
      });
    }
  });

  it('its keys must be currencies of the store: each stranger is named on its own path', () => {
    const settings = { support_refund_limit_minor: { EUR: 5000, USD: 4000, JPY: 500000 } };
    expect(currencyLimitProblems(settings, ['EUR', 'USD', 'JPY'])).toEqual({});
    expect(currencyLimitProblems(settings, ['EUR', 'GBP'])).toEqual({
      'support_refund_limit_minor.USD': 'a currency of the store (EUR, GBP)',
      'support_refund_limit_minor.JPY': 'a currency of the store (EUR, GBP)',
    });
    // char(3) values from the database may carry no padding issue, but trimmed either way
    expect(currencyLimitProblems({ support_refund_limit_minor: { EUR: 1 } }, ['EUR '])).toEqual({});
    // nothing to say about an absent setting or one of the wrong shape (settingsProblems reports that)
    expect(currencyLimitProblems({}, ['EUR'])).toEqual({});
    expect(currencyLimitProblems({ support_refund_limit_minor: 5000 }, ['EUR'])).toEqual({});
  });

  it('validateStoreSettings checks the keys only when it is given the store’s currencies', () => {
    const settings = { support_refund_limit_minor: { USD: 100 } };
    expect(() => validateStoreSettings(settings)).not.toThrow();
    let caught: unknown;
    try {
      validateStoreSettings(settings, { currencies: ['EUR'] });
    } catch (e) {
      caught = e;
    }
    expect(caught).toMatchObject({
      code: 'validation_error',
      status: 422,
      details: {
        settings: { 'support_refund_limit_minor.USD': 'a currency of the store (EUR)' },
      },
    });
  });
});

describe('shipping.services is removed (#972)', () => {
  it('a write of it is refused, whatever its value — listed, so it is not an "unknown key, preserved"', () => {
    for (const value of [['UPSGround'], [], 'x', null]) {
      expect(settingsProblems({ shipping: { services: value } }), JSON.stringify(value)).toEqual({
        'shipping.services': 'removed (never stored)',
      });
    }
    expect(settingsProblems({ shipping: { provider: 'easypost' } })).toEqual({});
  });
});

describe('the contract lists exactly what the core checks (#967)', () => {
  // packages/contracts/openapi/admin-api.yaml, schema `StoreSettings`: one line per path, `<path>  <expectation>`.
  const yaml = readFileSync(
    resolve(__dirname, '../../../../../packages/contracts/openapi/admin-api.yaml'),
    'utf8',
  );
  const start = yaml.indexOf('\n    StoreSettings:\n');
  const block = yaml.slice(start, yaml.indexOf('\n    ExpectedUpdatedAt:\n', start));
  const listed = [...block.matchAll(/^ {12}([a-z][a-z_.]*) {2,}(\S.*)$/gm)].map(
    (m) => [m[1]!, m[2]!.trimEnd()] as const,
  );
  // what each check answers for a value that is wrong for all of them; groups (`object`) are not listed in the yaml
  const probe = Symbol('wrong for every check');
  const checked = Object.entries(STORE_SETTINGS_SHAPES)
    .map(([path, check]) => [path, check(probe)] as const)
    .filter(([, expectation]) => expectation !== 'object');

  it('found the list', () => {
    expect(start).toBeGreaterThan(-1);
    expect(listed.length).toBeGreaterThan(20);
  });

  it('every path the core checks is in the yaml with the SAME expectation text, and nothing else is', () => {
    expect(Object.fromEntries(listed)).toEqual(Object.fromEntries(checked));
    expect(listed.map(([path]) => path).sort()).toEqual(checked.map(([path]) => path).sort());
    expect(new Set(listed.map(([path]) => path)).size).toBe(listed.length); // no path twice
  });

  it('the two special cases read as the yaml says: derived and removed keys are refused when written', () => {
    const byPath = Object.fromEntries(listed);
    expect(byPath['payment.methods']).toBe('derived by the server (never stored)');
    expect(byPath['shipping.services']).toBe('removed (never stored)');
    expect(byPath.support_refund_limit_minor).toBe('object of store currency → integer >= 0');
  });
});

describe('store settings shape (#413)', () => {
  it('accepts every documented key with the right shape, and nothing to check at all', () => {
    expect(settingsProblems(valid)).toEqual({});
    expect(settingsProblems({})).toEqual({});
    expect(settingsProblems(undefined)).toEqual({});
  });

  it('names each offending key with what was expected', () => {
    expect(
      settingsProblems({
        payment: { invoice_allowed: 'yes' },
        support_refund_limit_minor: -1,
        fulfillment: { routing: { default: 7, countries: { Netherlands: 'wh' } } },
        tax: { provider: 'odoo', prices_include_tax: 1 },
        shipping: { carrier_account_ids: 'ca_x', default_parcel: { weight_g: 0 } },
        fraud: {
          providers: ['radar', 'ml'],
          velocity: { max_orders: 2.5 },
          radar_highest: 'allow',
        },
      }),
    ).toEqual({
      'payment.invoice_allowed': 'boolean',
      support_refund_limit_minor: 'object of store currency → integer >= 0',
      'fulfillment.routing.default': 'string or null',
      'fulfillment.routing.countries': 'object of ISO-3166-1 alpha-2 country → warehouse code',
      'tax.provider': 'one of table, stripe',
      'tax.prices_include_tax': 'boolean',
      'shipping.carrier_account_ids': 'array of strings',
      'shipping.default_parcel.weight_g': 'integer >= 1',
      'fraud.providers': 'array of rules | radar',
      'fraud.velocity.max_orders': 'integer >= 1',
      'fraud.radar_highest': 'one of block, review',
    });
  });

  it('reports a scalar where a group is expected once, at the group', () => {
    expect(settingsProblems({ tax: 5, fraud: [] })).toEqual({ tax: 'object', fraud: 'object' });
  });

  it('ignores keys it does not know (other modules add their own) and refuses the derived one', () => {
    expect(settingsProblems({ marketing: { anything: 1 }, payment: { gateway: 'x' } })).toEqual({});
    expect(settingsProblems({ payment: { methods: ['card'] } })).toEqual({
      'payment.methods': 'derived by the server (never stored)',
    });
  });

  it('content.brand_voice (1–500) and content.audience (1–200) for AI copy drafts (#608)', () => {
    expect(
      settingsProblems({ content: { brand_voice: 'Warm, short.', audience: 'home cooks' } }),
    ).toEqual({});
    expect(settingsProblems({ content: { brand_voice: ' ', audience: 'x'.repeat(201) } })).toEqual({
      'content.brand_voice': 'string of 1–500 characters',
      'content.audience': 'string of 1–200 characters',
    });
    expect(settingsProblems({ content: { brand_voice: 'x'.repeat(501) } })).toEqual({
      'content.brand_voice': 'string of 1–500 characters',
    });
    expect(settingsProblems({ content: 'warm' })).toEqual({ content: 'object' });
  });

  it('a non-object settings value is one problem', () => {
    expect(settingsProblems('nope')).toEqual({ settings: 'object' });
    expect(settingsProblems([])).toEqual({ settings: 'object' });
  });

  it('validateStoreSettings throws the contract 422 validation_error with details.settings', () => {
    expect(() => validateStoreSettings(valid)).not.toThrow();
    let caught: unknown;
    try {
      validateStoreSettings({ payment: { invoice_allowed: 'yes' } });
    } catch (e) {
      caught = e;
    }
    expect(caught).toBeInstanceOf(AppError);
    const err = caught as AppError;
    expect(err.code).toBe('validation_error');
    expect(err.status).toBe(422);
    expect(err.details).toEqual({ settings: { 'payment.invoice_allowed': 'boolean' } });
  });

  it('every group listed has its leaves listed under it (README and schema stay in step)', () => {
    const paths = Object.keys(STORE_SETTINGS_SHAPES);
    for (const p of paths) {
      const parent = p.split('.').slice(0, -1).join('.');
      if (parent) expect(paths, `${p} needs its group ${parent}`).toContain(parent);
    }
  });
});
