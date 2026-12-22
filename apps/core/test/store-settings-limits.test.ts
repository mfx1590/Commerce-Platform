// #969 + #972 over HTTP: what `updateStore` refuses in `settings` since the support refund limit became a map of
// currency → minor units and `shipping.services` was removed. The real middleware chain, dev tokens, bodies validated
// against admin-api.yaml, a seeded throwaway database. (The shapes themselves: registry/settings-schema.test.ts; the
// limit applied to a refund: payments/refunds.test.ts.)
import express from 'express';
import request from 'supertest';
import { SEED_IDS, seed } from '@platform/db';
import { createTestDatabase, type TestDatabase } from '@platform/db/testing';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { DevTokenVerifier, moduleAdminRouters } from '../src/http';
import { closePool, initDb } from '../src/lib/db';
import { mountCoreMiddleware } from '../src/server';
import { specValidator } from './helpers/openapi';

const ORG = SEED_IDS.organization;
const A = SEED_IDS.stores.brandA;
const spec = specValidator('admin-api.yaml');
const path = `/admin/stores/${A}`;
const LIMIT = 'support_refund_limit_minor';

let db: TestDatabase;
let app: express.Express;

type Store = Record<string, unknown> & {
  updated_at: string;
  currencies: string[];
  default_currency: string;
  settings: Record<string, unknown>;
};

const get = async (): Promise<Store> => {
  const res = await request(app).get(path).set('Authorization', 'Bearer dev:seed-store-admin');
  expect(res.status).toBe(200);
  return res.body as Store;
};
const patch = (body: unknown) =>
  request(app).patch(path).set('Authorization', 'Bearer dev:seed-store-admin').send(body);

async function auditRows(): Promise<number> {
  const r = await db.owner.query<{ n: number }>(
    `SELECT count(*)::int AS n FROM audit_log WHERE entity_id = $1`,
    [A],
  );
  return r.rows[0]!.n;
}

beforeAll(async () => {
  db = await createTestDatabase('core_store_settings_limits');
  await seed(db.owner, { productsPerStore: 2, log: () => {} });
  process.env.CORE_DEV_TOKENS = '1';
  process.env.CORE_ORGANIZATION_ID = ORG;
  await initDb({ connectionString: db.app.options.connectionString! });
  app = express();
  mountCoreMiddleware(app, new DevTokenVerifier(), { moduleRouters: moduleAdminRouters() });
}, 180_000);

afterAll(async () => {
  await closePool();
  await db?.drop();
});

describe('support_refund_limit_minor is a map of the store’s currencies (#969)', () => {
  it('the seed is in the new shape: the limit of the store’s default currency', async () => {
    const store = await get();
    spec.assertSchema('Store', store);
    expect(store.settings[LIMIT]).toEqual({ [store.default_currency]: 5000 });
  });

  it('the old bare integer, and every other shape, is a 422 naming the path — nothing is written', async () => {
    const before = await get();
    const audits = await auditRows();
    for (const bad of [5000, '5000', null, [5000], { EUR: -1 }, { EUR: 1.5 }, { eur: 5000 }]) {
      const res = await patch({ settings: { ...before.settings, [LIMIT]: bad } });
      expect(res.status, JSON.stringify(bad)).toBe(422);
      spec.assertSchema('Error', res.body);
      expect(res.body).toMatchObject({
        code: 'validation_error',
        details: { settings: { [LIMIT]: 'object of store currency → integer >= 0' } },
      });
    }
    const after = await get();
    expect(after.settings).toEqual(before.settings);
    expect(after.updated_at).toBe(before.updated_at);
    expect(await auditRows()).toBe(audits);
  });

  it('a key that is not a currency of the store is a 422 on its own path; one entry per store currency is accepted; {} is accepted', async () => {
    const before = await get();
    expect(before.currencies).not.toContain('JPY');
    const stranger = await patch({
      settings: { ...before.settings, [LIMIT]: { [before.default_currency]: 5000, JPY: 500000 } },
    });
    expect(stranger.status).toBe(422);
    expect(stranger.body).toMatchObject({
      code: 'validation_error',
      details: {
        settings: {
          [`${LIMIT}.JPY`]: `a currency of the store (${[...before.currencies].sort().join(', ')})`,
        },
      },
    });
    expect((await get()).settings).toEqual(before.settings);

    const every = Object.fromEntries(before.currencies.map((currency) => [currency, 4000]));
    const ok = await patch({ settings: { ...before.settings, [LIMIT]: every } });
    expect(ok.status, JSON.stringify(ok.body)).toBe(200);
    spec.assertSchema('Store', ok.body);
    expect((ok.body as Store).settings[LIMIT]).toEqual(every);

    // present and empty: valid — it means "support may not refund at all"
    const empty = await patch({ settings: { ...before.settings, [LIMIT]: {} } });
    expect(empty.status).toBe(200);
    expect((empty.body as Store).settings[LIMIT]).toEqual({});

    expect((await patch({ settings: before.settings })).status).toBe(200);
  });

  it('removing a currency that still has a limit entry is refused in that request; with the entry removed in the same request it goes through', async () => {
    const before = await get();
    // give the store a second currency with its own limit
    const withChf = await patch({
      currencies: [...before.currencies, 'CHF'],
      settings: { ...before.settings, [LIMIT]: { [before.default_currency]: 5000, CHF: 6000 } },
    });
    expect(withChf.status, JSON.stringify(withChf.body)).toBe(200);

    // only the currency set in the patch: the stored settings still name CHF
    const dangling = await patch({ currencies: before.currencies });
    expect(dangling.status).toBe(422);
    expect(dangling.body).toMatchObject({
      code: 'validation_error',
      details: {
        settings: { [`${LIMIT}.CHF`]: expect.stringContaining('a currency of the store') },
      },
    });
    const still = await get();
    expect(still.currencies).toContain('CHF');
    expect(still.settings[LIMIT]).toEqual({ [before.default_currency]: 5000, CHF: 6000 });

    // the set and the settings together
    const together = await patch({ currencies: before.currencies, settings: before.settings });
    expect(together.status, JSON.stringify(together.body)).toBe(200);
    const after = await get();
    expect(after.currencies).not.toContain('CHF');
    expect(after.settings).toEqual(before.settings);
  });
});

describe('shipping.services is refused (#972)', () => {
  it('a write of it is a 422 naming the path; its siblings are still accepted', async () => {
    const before = await get();
    const res = await patch({
      settings: { ...before.settings, shipping: { provider: 'manual', services: ['UPSGround'] } },
    });
    expect(res.status).toBe(422);
    expect(res.body).toMatchObject({
      code: 'validation_error',
      details: { settings: { 'shipping.services': 'removed (never stored)' } },
    });
    expect((await get()).settings).toEqual(before.settings);

    const ok = await patch({ settings: { ...before.settings, shipping: { provider: 'manual' } } });
    expect(ok.status, JSON.stringify(ok.body)).toBe(200);
    expect((await patch({ settings: before.settings })).status).toBe(200);
  });
});
