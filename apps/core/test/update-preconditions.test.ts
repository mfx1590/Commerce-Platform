// #975: the optional `expected_updated_at` precondition on the six wholesale Admin API PATCHes, over HTTP — the real
// middleware chain, dev tokens, bodies validated against admin-api.yaml, a seeded throwaway database.
//
// Per operation: a fresh precondition applies the write; a stale one answers 409 `stale` and writes NOTHING (the
// record, its audit trail); omitted = as before; the value survives the JSON round-trip a client makes (GET → PATCH
// with the rendered string); a value with finer digits than the API renders is not "the same instant"; two PATCHes
// racing with one precondition → exactly one wins.
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import express from 'express';
import request from 'supertest';
import { createOrganizationClient, SEED_IDS, seed } from '@platform/db';
import { createTestDatabase, type TestDatabase } from '@platform/db/testing';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { DevTokenVerifier, moduleAdminRouters } from '../src/http';
import { closePool, initDb } from '../src/lib/db';
import { FilesystemFeedStorage, resetFeedStorage, setFeedStorage } from '../src/modules/marketing';
import { addCurrency, addLocale } from '../src/modules/registry';
import { mountCoreMiddleware } from '../src/server';
import { specValidator } from './helpers/openapi';

const ORG = SEED_IDS.organization;
const A = SEED_IDS.stores.brandA;
const spec = specValidator('admin-api.yaml');
const marketing = `/admin/stores/${A}/marketing`;

let db: TestDatabase;
let app: express.Express;
let feedsDir: string;
let n = 0;
const next = () => ++n;

type Body = Record<string, unknown> & { id: string; updated_at: string };

const as = (subject: string) => ({
  get: (path: string) => request(app).get(path).set('Authorization', `Bearer dev:${subject}`),
  post: (path: string, body?: unknown) =>
    request(app).post(path).set('Authorization', `Bearer dev:${subject}`).send(body),
  patch: (path: string, body?: unknown) =>
    request(app).patch(path).set('Authorization', `Bearer dev:${subject}`).send(body),
});
const storeAdmin = as('seed-store-admin');
const owner = as('seed-owner');

interface Resource {
  /** The operation under test. */
  operation: string;
  /** The contract schema of the record. */
  schema: string;
  /** Who may PATCH it. */
  client: ReturnType<typeof as>;
  /** A record to work on (created, or the seeded one). */
  make(): Promise<string>;
  /** The record as a client reads it. */
  read(id: string): Promise<Body>;
  path(id: string): string;
  /** A valid PATCH body that changes the record (without the precondition). */
  change(): Record<string, unknown>;
}

const campaignBody = () => ({
  name: `Campaign ${next()}`,
  type: 'paid_social',
  utm_source: 'meta',
  utm_medium: 'paid_social',
  utm_campaign: `precondition-${next()}`,
  budget: { amount_minor: 250_000, currency: 'EUR' },
});
const feedBody = () => ({
  name: `Feed ${next()}`,
  channel: 'google_merchant',
  locale: 'en-GB',
  currency: 'EUR',
  filters: { in_stock_only: true },
  mapping: { brand: 'Brand A' },
});

async function created(res: request.Response): Promise<string> {
  expect(res.status, JSON.stringify(res.body)).toBe(201);
  return (res.body as Body).id;
}
async function ok(res: request.Response): Promise<Body> {
  expect(res.status, JSON.stringify(res.body)).toBe(200);
  return res.body as Body;
}

const RESOURCES: Resource[] = [
  {
    operation: 'updateStore',
    schema: 'Store',
    client: storeAdmin,
    make: async () => A,
    read: async (id) => ok(await storeAdmin.get(`/admin/stores/${id}`)),
    path: (id) => `/admin/stores/${id}`,
    change: () => ({ name: `Brand A ${next()}` }),
  },
  {
    operation: 'updateShippingOption',
    schema: 'ShippingOption',
    client: storeAdmin,
    make: async () =>
      created(
        await storeAdmin.post(`/admin/stores/${A}/shipping-options`, {
          code: `pre-${next()}`,
          name: 'Precondition option',
          price_minor: 500,
          currency: 'EUR',
          countries: ['NL'],
        }),
      ),
    read: async (id) => {
      const list = await ok(await storeAdmin.get(`/admin/stores/${A}/shipping-options`));
      return (list.items as Body[]).find((o) => o.id === id)!;
    },
    path: (id) => `/admin/stores/${A}/shipping-options/${id}`,
    change: () => ({ name: `Option ${next()}` }),
  },
  {
    operation: 'updateCampaign',
    schema: 'Campaign',
    client: storeAdmin,
    make: async () => created(await storeAdmin.post(`${marketing}/campaigns`, campaignBody())),
    read: async (id) => ok(await storeAdmin.get(`${marketing}/campaigns/${id}`)),
    path: (id) => `${marketing}/campaigns/${id}`,
    change: campaignBody,
  },
  {
    operation: 'updateSegment',
    schema: 'Segment',
    client: storeAdmin,
    make: async () =>
      created(await storeAdmin.post(`${marketing}/segments`, { name: `Segment ${next()}` })),
    read: async (id) => ok(await storeAdmin.get(`${marketing}/segments/${id}`)),
    path: (id) => `${marketing}/segments/${id}`,
    change: () => ({ name: `Segment ${next()}` }),
  },
  {
    operation: 'updateSegmentTemplate',
    schema: 'Segment',
    client: owner,
    make: async () =>
      created(
        await owner.post(`/admin/marketing/segment-templates`, { name: `Template ${next()}` }),
      ),
    read: async (id) => {
      const list = await ok(await owner.get(`/admin/marketing/segment-templates`));
      return (list.items as Body[]).find((t) => t.id === id)!;
    },
    path: (id) => `/admin/marketing/segment-templates/${id}`,
    change: () => ({ name: `Template ${next()}` }),
  },
  {
    operation: 'updateFeed',
    schema: 'ProductFeed',
    client: storeAdmin,
    make: async () => created(await storeAdmin.post(`${marketing}/feeds`, feedBody())),
    read: async (id) => ok(await storeAdmin.get(`${marketing}/feeds/${id}`)),
    path: (id) => `${marketing}/feeds/${id}`,
    change: feedBody,
  },
];

async function auditRows(entityId: string): Promise<number> {
  const r = await db.owner.query<{ n: number }>(
    `SELECT count(*)::int AS n FROM audit_log WHERE entity_id = $1`,
    [entityId],
  );
  return r.rows[0]!.n;
}

/** Every outbox row, counted per aggregate: equal before and after = no event was written, for anything. */
async function outboxSnapshot(): Promise<unknown[]> {
  const r = await db.owner.query(
    `SELECT aggregate_type, aggregate_id, topic, count(*)::int AS n FROM outbox
      GROUP BY aggregate_type, aggregate_id, topic ORDER BY aggregate_type, aggregate_id, topic`,
  );
  return r.rows;
}

const staffActor = {
  id: SEED_IDS.users.storeAdmin,
  type: 'staff' as const,
  requestId: 'req-975',
};

beforeAll(async () => {
  db = await createTestDatabase('core_update_preconditions');
  await seed(db.owner, { productsPerStore: 4, log: () => {} });
  process.env.CORE_DEV_TOKENS = '1';
  process.env.CORE_ORGANIZATION_ID = ORG;
  await initDb({ connectionString: db.app.options.connectionString! });
  feedsDir = await mkdtemp(join(tmpdir(), 'feed-preconditions-'));
  setFeedStorage(
    new FilesystemFeedStorage({ dir: feedsDir, baseUrl: 'https://feeds.example/feeds' }),
  );
  app = express();
  mountCoreMiddleware(app, new DevTokenVerifier(), { moduleRouters: moduleAdminRouters() });
}, 180_000);

afterAll(async () => {
  resetFeedStorage();
  await rm(feedsDir, { recursive: true, force: true });
  await closePool();
  await db?.drop();
});

describe.each(RESOURCES)('$operation: expected_updated_at (#975)', (r) => {
  it('fresh → 200 and updated_at moves; the old value is then stale → 409 `stale`, nothing written; omitted → as before', async () => {
    const id = await r.make();
    const read = await r.read(id);
    spec.assertSchema(r.schema, read);
    // millisecond precision, exactly what JSON renders: the value a client sends back
    expect(read.updated_at).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/);

    // ---- fresh ----
    const first = r.change();
    const applied = await ok(
      await r.client.patch(r.path(id), { ...first, expected_updated_at: read.updated_at }),
    );
    spec.assertSchema(r.schema, applied);
    expect(applied.name).toBe(first.name);
    expect(applied.updated_at).not.toBe(read.updated_at);
    expect(Date.parse(applied.updated_at)).toBeGreaterThan(Date.parse(read.updated_at));
    expect(applied).not.toHaveProperty('expected_updated_at');

    // ---- stale: the value from before that write ----
    const audits = await auditRows(id);
    const events = await outboxSnapshot();
    const stale = await r.client.patch(r.path(id), {
      ...r.change(),
      expected_updated_at: read.updated_at,
    });
    expect(stale.status).toBe(409);
    spec.assertSchema('Error', stale.body);
    expect(stale.body).toMatchObject({
      code: 'stale',
      details: { expected_updated_at: read.updated_at, updated_at: applied.updated_at },
    });
    const untouched = await r.read(id);
    expect(untouched.name).toBe(first.name);
    expect(untouched.updated_at).toBe(applied.updated_at);
    expect(await auditRows(id)).toBe(audits);
    expect(await outboxSnapshot()).toEqual(events); // no event either, for this or any other aggregate

    // ---- omitted: no precondition, the write applies as it always did ----
    const third = r.change();
    const plain = await ok(await r.client.patch(r.path(id), third));
    expect(plain.name).toBe(third.name);
  });

  it('a malformed value is a 400; a value with finer digits than the API renders is not the same instant (409)', async () => {
    const id = await r.make();
    const read = await r.read(id);
    const malformed = await r.client.patch(r.path(id), {
      ...r.change(),
      expected_updated_at: 'yesterday',
    });
    expect(malformed.status).toBe(400);
    // `.123Z` → `.1234Z`: a tenth of a millisecond later is another instant (Postgres compares at microseconds)
    const finer = await r.client.patch(r.path(id), {
      ...r.change(),
      expected_updated_at: read.updated_at.replace('Z', '4Z'),
    });
    expect(finer.status).toBe(409);
    expect(finer.body.code).toBe('stale');
    expect((await r.read(id)).updated_at).toBe(read.updated_at);
  });

  it('two PATCHes racing with the same precondition: exactly one is applied', async () => {
    const id = await r.make();
    const read = await r.read(id);
    const [x, y] = [r.change(), r.change()];
    const answers = await Promise.all([
      r.client.patch(r.path(id), { ...x, expected_updated_at: read.updated_at }),
      r.client.patch(r.path(id), { ...y, expected_updated_at: read.updated_at }),
    ]);
    expect(answers.map((a) => a.status).sort()).toEqual([200, 409]);
    const loser = answers.find((a) => a.status === 409)!;
    const winner = answers.find((a) => a.status === 200)!;
    expect(loser.body.code).toBe('stale');
    expect((await r.read(id)).name).toBe((winner.body as Body).name);
  });
});

describe('what counts as a change (#975)', () => {
  const store = async () => ok(await storeAdmin.get(`/admin/stores/${A}`));

  it('addCurrency / addLocale (add-only, no default): a form opened before cannot write its old set back over them', async () => {
    const hq = createOrganizationClient(db.app, { organizationId: ORG });
    // ---- currency ----
    const read = await store();
    const currencies = read.currencies as string[];
    await addCurrency(hq, A, 'SEK', {}, staffActor); // another editor adds SEK
    const withSek = await store();
    expect(withSek.currencies).toContain('SEK');
    expect(withSek.updated_at).not.toBe(read.updated_at);
    // the first editor saves the set it saw, with the precondition it read
    const stale = await storeAdmin.patch(`/admin/stores/${A}`, {
      currencies,
      expected_updated_at: read.updated_at,
    });
    expect(stale.status).toBe(409);
    expect(stale.body.code).toBe('stale');
    expect((await store()).currencies).toContain('SEK'); // not removed silently

    // ---- locale ----
    const readLocales = await store();
    const locales = readLocales.locales as string[];
    await addLocale(hq, A, 'sv-SE', {}, staffActor);
    const withSv = await store();
    expect(withSv.locales).toContain('sv-SE');
    expect(withSv.updated_at).not.toBe(readLocales.updated_at);
    const staleLocales = await storeAdmin.patch(`/admin/stores/${A}`, {
      locales,
      expected_updated_at: readLocales.updated_at,
    });
    expect(staleLocales.status).toBe(409);
    expect((await store()).locales).toContain('sv-SE');

    // ---- one that is already enabled changes nothing, and moves nothing ----
    const settled = await store();
    await addCurrency(hq, A, 'SEK', {}, staffActor);
    await addLocale(hq, A, 'sv-SE', {}, staffActor);
    expect((await store()).updated_at).toBe(settled.updated_at);

    await ok(await storeAdmin.patch(`/admin/stores/${A}`, { currencies, locales }));
  });

  it('updateStore with nothing to change writes nothing: updated_at, the audit trail and the outbox stay; the precondition a client holds stays good', async () => {
    const read = await store();
    const audits = await auditRows(A);
    const events = await outboxSnapshot();
    const same = await ok(
      await storeAdmin.patch(`/admin/stores/${A}`, {
        name: read.name,
        timezone: read.timezone,
        default_currency: read.default_currency,
        theme: read.theme,
        settings: read.settings,
        currencies: read.currencies,
        locales: read.locales,
        expected_updated_at: read.updated_at,
      }),
    );
    expect(same.updated_at).toBe(read.updated_at);
    expect(await auditRows(A)).toBe(audits);
    expect(await outboxSnapshot()).toEqual(events);
    // the same precondition is still fresh: the no-op was not an edit
    const real = await ok(
      await storeAdmin.patch(`/admin/stores/${A}`, {
        name: `Brand A ${next()}`,
        expected_updated_at: read.updated_at,
      }),
    );
    expect(real.updated_at).not.toBe(read.updated_at);

    // unchanged columns together with a changed set: the row is not rewritten, but the store WAS edited
    const mixed = await ok(
      await storeAdmin.patch(`/admin/stores/${A}`, {
        name: real.name,
        currencies: [...(real.currencies as string[]), 'NOK'],
      }),
    );
    expect(mixed.currencies).toContain('NOK');
    expect(mixed.updated_at).not.toBe(real.updated_at);
    await ok(await storeAdmin.patch(`/admin/stores/${A}`, { currencies: real.currencies }));
  });

  it('updateStore: a patch of the currency SET alone moves updated_at, so another editor’s precondition is stale', async () => {
    const read = await ok(await storeAdmin.get(`/admin/stores/${A}`));
    const currencies = read.currencies as string[];
    const added = await ok(
      await storeAdmin.patch(`/admin/stores/${A}`, { currencies: [...currencies, 'CHF'] }),
    );
    expect(added.currencies).toContain('CHF');
    expect(added.updated_at).not.toBe(read.updated_at);
    const other = await storeAdmin.patch(`/admin/stores/${A}`, {
      name: 'from a form opened before',
      expected_updated_at: read.updated_at,
    });
    expect(other.status).toBe(409);
    expect(other.body.code).toBe('stale');
    await ok(await storeAdmin.patch(`/admin/stores/${A}`, { currencies }));
  });

  it('updateShippingOption: a body with only the precondition is a 400, like an empty one', async () => {
    const id = await RESOURCES[1]!.make();
    const read = await RESOURCES[1]!.read(id);
    const res = await storeAdmin.patch(`/admin/stores/${A}/shipping-options/${id}`, {
      expected_updated_at: read.updated_at,
    });
    expect(res.status).toBe(400);
    expect((await RESOURCES[1]!.read(id)).updated_at).toBe(read.updated_at);
  });

  it('updateFeed: a publish is a background change — a form opened before it is stale', async () => {
    const id = await RESOURCES[5]!.make();
    const read = await RESOURCES[5]!.read(id);
    await ok(await storeAdmin.post(`${marketing}/feeds/${id}/publish`));
    const res = await storeAdmin.patch(`${marketing}/feeds/${id}`, {
      ...feedBody(),
      expected_updated_at: read.updated_at,
    });
    expect(res.status).toBe(409);
    expect(res.body.code).toBe('stale');
  });

  it('a create ignores nothing it documents: the <X>Input schemas carry no precondition', async () => {
    // the contract keeps `expected_updated_at` off the Input schemas (creates and responses); a response never has it
    const id = await RESOURCES[2]!.make();
    expect(await RESOURCES[2]!.read(id)).not.toHaveProperty('expected_updated_at');
  });
});
