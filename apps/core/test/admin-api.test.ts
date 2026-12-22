// Admin API routes (issue #7): the exact chain src/server.ts mounts on a bare Express app over a fully seeded
// throwaway database. Permissions come from admin-api.yaml `x-permission` (Phase 1 stub over role_assignment),
// bodies are validated against the spec, responses are checked against the spec's components.
import express from 'express';
import request from 'supertest';
import {
  createAiGateway,
  createFakeTransport,
  createMemoryAuditSink,
  createMemoryLimiter,
} from '@platform/ai';
import { CONTRACTS_VERSION } from '@platform/contracts';
import { SEED_IDS, seed } from '@platform/db';
import { createTestDatabase, type TestDatabase } from '@platform/db/testing';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  adminNotFound,
  coreErrorHandler,
  DevTokenVerifier,
  hasPermission,
  loadSpec,
  requirePermission,
  resolveObject,
  resolveStaffPrincipal,
  moduleAdminRouters,
  moduleWebhookRouters,
} from '../src/http';
import { closePool, initDb, organizationClient, tenantClient } from '../src/lib/db';
import { addLineItem, createCart, taxOn, updateCart } from '../src/modules/cart';
import { setCopyDraftGatewayFactory, type CopyDraftGatewayFactory } from '../src/modules/catalog';
import { completeCart, createPaymentSession } from '../src/modules/checkout';
import {
  confirmOrder,
  listAdminOrders,
  markPaymentCaptured,
  markShipmentCreated,
  markShipped,
} from '../src/modules/orders';
import { inMemoryStoreRegistrar, marketCountries, storeReadiness } from '../src/modules/registry';
import { mountCoreMiddleware } from '../src/server';
import { specValidator } from './helpers/openapi';

const A = SEED_IDS.stores.brandA;
const B = SEED_IDS.stores.brandB;
const LE_A = SEED_IDS.legalEntities.brandA;
const spec = specValidator('admin-api.yaml');

let db: TestDatabase;
let app: express.Express;
const registrar = inMemoryStoreRegistrar(); // #413: the OpenFGA side of onboarding, faked (no OpenFGA here)

const as = (subject: string) => ({
  get: (path: string) => request(app).get(path).set('Authorization', `Bearer dev:${subject}`),
  post: (path: string, body?: unknown) =>
    request(app).post(path).set('Authorization', `Bearer dev:${subject}`).send(body),
  patch: (path: string, body?: unknown) =>
    request(app).patch(path).set('Authorization', `Bearer dev:${subject}`).send(body),
  delete: (path: string) => request(app).delete(path).set('Authorization', `Bearer dev:${subject}`),
});
const owner = as('seed-owner');
const analyst = as('seed-analyst');
const support = as('seed-support');
const finance = as('seed-finance');
const storeAdmin = as('seed-store-admin');
const storeStaff = as('seed-store-staff');

beforeAll(async () => {
  db = await createTestDatabase('core_admin_api');
  await seed(db.owner, { productsPerStore: 12, log: () => {} });
  process.env.CORE_DEV_TOKENS = '1';
  process.env.CORE_ORGANIZATION_ID = SEED_IDS.organization;
  await initDb({ connectionString: db.app.options.connectionString! });
  app = express();
  mountCoreMiddleware(app, new DevTokenVerifier(), {
    storeRegistrar: registrar,
    moduleRouters: moduleAdminRouters(),
    webhookRouters: moduleWebhookRouters(),
  });
  // The Admin API customers routes belong to window 13 and stay on the Prism mock in Phase 1; this probe
  // mounts the frozen `listCustomers` x-permission (support since contracts 0.2.1, issue #77) on our guard so
  // the PII gate is proven for everything window 1 owns.
  const customersPermission = loadSpec('admin-api.yaml').permission('listCustomers');
  app.get(
    '/admin/_probe/stores/:storeId/customers',
    requirePermission(customersPermission.relation, (req) =>
      resolveObject(customersPermission.object, { storeId: req.params.storeId }),
    ),
    (_req, res) => res.json({ items: [] }),
  );
  // What createServer() mounts between our chain and Medusa's loaders (#265).
  app.use('/admin', adminNotFound);
  app.use(coreErrorHandler);
}, 180_000);

afterAll(async () => {
  await closePool();
  await db?.drop();
});

describe('/admin/me', () => {
  it('returns the principal with stores[].relations (seeded store-admin sees brand-a and brand-b)', async () => {
    const res = await storeAdmin.get('/admin/me');
    expect(res.status).toBe(200);
    spec.assertSchema('Principal', res.body);
    expect(res.body.organization).toMatchObject({ id: SEED_IDS.organization, slug: 'hq' });
    expect(res.body.organization_relations).toEqual([]);
    expect(
      res.body.stores.map((s: { code: string; relations: string[] }) => [s.code, s.relations]),
    ).toEqual([
      ['brand-a', ['store_admin']],
      ['brand-b', ['store_admin']],
    ]);
    expect((await request(app).get('/admin/me')).status).toBe(401);
  });
});

describe('X-Contracts-Version (#284)', () => {
  it('travels on /health (body stays the bare OK) and on every /admin answer: 200, 401, 403, 404', async () => {
    const health = await request(app).get('/health');
    expect(health.status).toBe(200);
    expect(health.text).toBe('OK');
    expect(health.headers['x-contracts-version']).toBe(CONTRACTS_VERSION);

    const answers = [
      [200, await storeAdmin.get('/admin/me')],
      [401, await request(app).get('/admin/me')],
      [403, await storeStaff.post('/admin/stores', {})],
      [404, await owner.get('/admin/stores/00000000-0000-4000-8000-0000000000ff')],
    ] as const;
    for (const [status, res] of answers) {
      expect(res.status).toBe(status);
      expect(res.headers['x-contracts-version']).toBe(CONTRACTS_VERSION);
    }
    expect(CONTRACTS_VERSION).toMatch(/^\d+\.\d+\.\d+$/);
  });
});

describe('unmounted /admin paths (#265)', () => {
  it('answer the contract 404 to any authenticated staff user and 401 to everyone else; mounted routes keep their auth', async () => {
    // Window 4's original request was the customers list; since #414 that route is mounted, so a store-scoped path
    // that no router handles stands in for it (same shape: store id in the path, query string).
    const path = `/admin/stores/${A}/unmounted-probe`;
    const query = '?page=1&limit=20&sort=created_at&order=desc';
    // No permission is checked for a route that does not exist: every role gets the same 404, never a 403 —
    // store staff asking through a store they cannot see (brand-b) included.
    for (const res of [
      await storeAdmin.get(path + query),
      await analyst.get(path + query),
      await storeStaff.get(`/admin/stores/${B}/unmounted-probe`),
    ]) {
      expect(res.status).toBe(404);
      spec.assertSchema('Error', res.body);
      expect(res.body.code).toBe('not_found');
      expect(res.body.details).toEqual({});
      expect(res.headers['x-contracts-version']).toBe(CONTRACTS_VERSION);
    }
    // The message names method and path, never the query string.
    expect((await storeAdmin.get(path + query)).body.message).toBe(
      `GET /admin/stores/${A}/unmounted-probe is not implemented`,
    );
    const posted = await owner.post('/admin/nothing-here', { any: 'body' });
    expect(posted.status).toBe(404);
    expect(posted.body.message).toBe('POST /admin/nothing-here is not implemented');

    // Without a valid staff token our own auth answers first: the route table stays unknown to anonymous callers.
    const anonymous = await request(app).get(path);
    expect(anonymous.status).toBe(401);
    expect(anonymous.body.code).toBe('unauthorized');
    const badToken = await request(app).get(path).set('Authorization', 'Bearer not-a-staff-token');
    expect(badToken.status).toBe(401);

    // Mounted routes are untouched: 401 without a token, 403 without the permission.
    expect((await request(app).get('/admin/stores')).status).toBe(401);
    expect((await storeStaff.post('/admin/stores', {})).status).toBe(403);
    expect((await storeAdmin.get(`/admin/_probe/stores/${A}/customers`)).status).toBe(200);
  });
});

describe('registry routes', () => {
  it('GET /admin/stores lists what the principal may see; POST needs owner', async () => {
    const staff = await storeStaff.get('/admin/stores');
    expect(staff.status).toBe(200);
    spec.assertPage('Store', staff.body);
    expect(staff.body.items.map((s: { code: string }) => s.code)).toEqual(['brand-a']);

    const all = await owner.get('/admin/stores?limit=2&page=2');
    expect(all.body).toMatchObject({ page: 2, limit: 2, total: 4 }); // brands A–D (#832)
    expect(all.body.items).toHaveLength(2);

    // contracts 0.2.0: sort + order (order ignored without sort)
    const byCode = await owner.get('/admin/stores?sort=code&order=asc');
    expect(byCode.body.items.map((s: { code: string }) => s.code)).toEqual([
      'brand-a',
      'brand-b',
      'brand-c',
      'brand-d',
    ]);
    const byCodeDesc = await owner.get('/admin/stores?sort=code');
    expect(byCodeDesc.body.items.map((s: { code: string }) => s.code)).toEqual([
      'brand-d',
      'brand-c',
      'brand-b',
      'brand-a',
    ]);
    const byName = await owner.get('/admin/stores?sort=name&order=asc');
    expect(byName.body.items.map((s: { name: string }) => s.name)).toEqual([
      'Brand A',
      'Brand B',
      'Brand C',
      'Brand D',
    ]);
    const defaultOrder = await owner.get('/admin/stores');
    const orderOnly = await owner.get('/admin/stores?order=asc');
    expect(orderOnly.body.items.map((s: { id: string }) => s.id)).toEqual(
      defaultOrder.body.items.map((s: { id: string }) => s.id),
    );
    const badSort = await owner.get('/admin/stores?sort=colour&order=up');
    expect(badSort.status).toBe(400);
    expect(badSort.body).toMatchObject({
      code: 'validation_error',
      details: { sort: 'one of code, name, status, created_at', order: 'one of asc, desc' },
    });

    const denied = await storeStaff.post('/admin/stores', { code: 'brand-x' });
    expect(denied.status).toBe(403);
    spec.assertSchema('Error', denied.body);
    expect(denied.body).toEqual({
      code: 'forbidden',
      message: 'requires owner on organization:hq',
    });
  });

  it('POST /admin/stores validates the body against StoreInput (400 details) and creates with audit + event', async () => {
    const bad = await owner.post('/admin/stores', {
      legal_entity_id: 'nope',
      code: 'Brand X',
      default_currency: 'eur',
    });
    expect(bad.status).toBe(400);
    spec.assertSchema('Error', bad.body);
    expect(bad.body.code).toBe('validation_error');
    expect(Object.keys(bad.body.details).sort()).toEqual([
      'code',
      'default_currency',
      'legal_entity_id',
    ]);

    const created = await owner.post('/admin/stores', {
      legal_entity_id: LE_A,
      code: 'brand-x',
      name: 'Brand X',
      default_currency: 'EUR',
      default_locale: 'en-GB',
      default_country: 'NL',
      currencies: ['EUR', 'USD'],
    });
    expect(created.status).toBe(201);
    spec.assertSchema('Store', created.body);
    const storeX = created.body.id as string;

    const fetched = await owner.get(`/admin/stores/${storeX}`);
    expect(fetched.status).toBe(200);
    expect(fetched.body.code).toBe('brand-x');
    const patched = await owner.patch(`/admin/stores/${storeX}`, { name: 'Brand X!' });
    expect(patched.status).toBe(200);
    expect(patched.body).toMatchObject({ name: 'Brand X!', status: 'draft' });
    // #413: a status patch to `active` is activation — a bare store has no domain, key or OpenFGA object
    const activated = await owner.patch(`/admin/stores/${storeX}`, { status: 'active' });
    expect(activated.status).toBe(409);
    expect(activated.body).toMatchObject({
      code: 'conflict',
      details: {
        missing: [
          'primary_domain',
          'publishable_key',
          'fga_object',
          'tax_rates',
          'shipping_options',
          'payment_method', // #839: no card key, invoice not allowed
        ],
        missing_tax_countries: ['NL'],
        missing_shipping_countries: ['NL'],
      },
    });

    const events = await db.owner.query(
      `SELECT topic FROM outbox WHERE aggregate_id = $1 ORDER BY seq`,
      [storeX],
    );
    expect(events.rows.map((r) => r.topic)).toEqual(['store.created', 'store.updated']);
    const audit = await db.owner.query(
      `SELECT actor_id, action FROM audit_log WHERE entity_id = $1 ORDER BY created_at`,
      [storeX],
    );
    expect(audit.rows).toEqual([
      { actor_id: SEED_IDS.users.owner, action: 'store.create' },
      { actor_id: SEED_IDS.users.owner, action: 'store.update' },
    ]);

    expect((await owner.get('/admin/stores/not-a-uuid')).status).toBe(400);
    expect((await owner.get('/admin/stores/00000000-0000-4000-8000-0000000000ff')).status).toBe(
      404,
    );
  });

  it('domains (owner), sales channels and api keys (store_admin), warehouses and legal entities (HQ roles)', async () => {
    const domain = await owner.post(`/admin/stores/${A}/domains`, {
      hostname: 'shop.brand-a.example',
    });
    expect(domain.status).toBe(201);
    spec.assertSchema('Domain', domain.body);
    expect(
      (await storeAdmin.post(`/admin/stores/${A}/domains`, { hostname: 'x.example' })).status,
    ).toBe(403);
    const domains = await storeAdmin.get(`/admin/stores/${A}/domains`);
    spec.assertSchema('DomainList', domains.body);
    expect(domains.body.items.map((d: { hostname: string }) => d.hostname)).toContain(
      'shop.brand-a.example',
    );

    const channel = await storeAdmin.post(`/admin/stores/${A}/sales-channels`, {
      code: 'app',
      name: 'Mobile app',
      type: 'app',
    });
    expect(channel.status).toBe(201);
    spec.assertSchema('SalesChannel', channel.body);
    expect(
      (
        await storeStaff.post(`/admin/stores/${A}/sales-channels`, {
          code: 'pos-1',
          name: 'POS',
          type: 'pos',
        })
      ).status,
    ).toBe(403);
    const channels = await storeStaff.get(`/admin/stores/${A}/sales-channels`);
    expect(channels.body.items.map((c: { code: string }) => c.code)).toEqual(['app', 'web']);

    const key = await storeAdmin.post(`/admin/stores/${A}/api-keys`, {
      name: 'storefront 2',
      type: 'publishable',
      sales_channel_id: channel.body.id,
    });
    expect(key.status).toBe(201);
    spec.assertSchema('ApiKey', key.body);
    expect(key.body.key).toMatch(/^pk_brand-a_[0-9a-f]{40}$/);
    expect((await finance.get(`/admin/stores/${A}/api-keys`)).status).toBe(403);
    const keys = await storeAdmin.get(`/admin/stores/${A}/api-keys`);
    expect(keys.body.items).toHaveLength(2);
    expect(JSON.stringify(keys.body)).not.toContain(key.body.key);

    const warehouses = await finance.get('/admin/warehouses');
    expect(warehouses.status).toBe(200);
    spec.assertItems('Warehouse', warehouses.body);
    expect(warehouses.body.items.map((w: { code: string }) => w.code)).toEqual(['wh-eu', 'wh-us']);
    expect((await storeAdmin.get('/admin/warehouses')).status).toBe(403);

    const les = await finance.get('/admin/legal-entities');
    expect(les.status).toBe(200);
    spec.assertItems('LegalEntity', les.body);
    expect((await storeAdmin.get('/admin/legal-entities')).status).toBe(403);
    expect((await owner.get('/admin/legal-entities')).status).toBe(200);
  });

  it('Store.currencies / locales (0.4.7, #279): returned on every store read, replaced as a set by PATCH', async () => {
    const read = await storeStaff.get(`/admin/stores/${A}`);
    expect(read.status).toBe(200);
    spec.assertSchema('Store', read.body);
    expect(read.body.currencies).toEqual([read.body.default_currency]);
    expect(read.body.locales[0]).toBe(read.body.default_locale);
    const list = await owner.get('/admin/stores');
    for (const s of list.body.items as {
      default_currency: string;
      default_locale: string;
      currencies: string[];
      locales: string[];
    }[]) {
      expect(s.currencies).toContain(s.default_currency);
      expect(s.locales).toContain(s.default_locale);
    }

    const widened = await storeAdmin.patch(`/admin/stores/${A}`, {
      currencies: ['EUR', 'USD', 'CHF'],
    });
    expect(widened.status).toBe(200);
    spec.assertSchema('Store', widened.body);
    expect(widened.body.currencies).toEqual(['EUR', 'CHF', 'USD']);
    expect(widened.body.locales).toEqual(read.body.locales); // omitted = unchanged
    const narrowed = await storeAdmin.patch(`/admin/stores/${A}`, { currencies: ['USD'] });
    expect(narrowed.body.currencies).toEqual(['EUR', 'USD']); // the default is never removed
    const back = await storeAdmin.patch(`/admin/stores/${A}`, { currencies: [] });
    expect(back.body.currencies).toEqual(['EUR']);
    expect((await storeStaff.patch(`/admin/stores/${A}`, { currencies: ['USD'] })).status).toBe(
      403,
    );
    expect((await storeAdmin.patch(`/admin/stores/${A}`, { currencies: 'USD' })).status).toBe(400);
  });

  it('POST …/api-keys/{keyId}/revoke (0.4.7, #279): store_admin; idempotent 200; 409 last_live_key', async () => {
    const keys = (await storeAdmin.get(`/admin/stores/${A}/api-keys`)).body.items as {
      id: string;
      type: string;
      revoked_at: string | null;
    }[];
    const live = keys.filter((k) => k.type === 'publishable' && !k.revoked_at);
    expect(live).toHaveLength(2); // the seeded key and "storefront 2" from the test above
    const path = (id: string) => `/admin/stores/${A}/api-keys/${id}/revoke`;

    expect((await storeStaff.post(path(live[1]!.id))).status).toBe(403);
    expect((await request(app).post(path(live[1]!.id))).status).toBe(401);
    const revoked = await storeAdmin.post(path(live[1]!.id));
    expect(revoked.status).toBe(200);
    spec.assertSchema('ApiKey', revoked.body);
    expect(revoked.body.revoked_at).not.toBeNull();
    const again = await storeAdmin.post(path(live[1]!.id));
    expect(again.status).toBe(200);
    expect(again.body).toEqual(revoked.body); // same revoked_at

    const last = await storeAdmin.post(path(live[0]!.id));
    expect(last.status).toBe(409);
    spec.assertSchema('Error', last.body);
    expect(last.body).toMatchObject({ code: 'last_live_key', details: { key_id: live[0]!.id } });

    expect((await storeAdmin.post(path('not-a-uuid'))).status).toBe(400);
    expect((await storeAdmin.post(path('00000000-0000-4000-8000-0000000000ff'))).status).toBe(404);
    // brand-a's key through brand-b's path: not found there
    expect(
      (await storeAdmin.post(`/admin/stores/${B}/api-keys/${live[0]!.id}/revoke`)).status,
    ).toBe(404);
  });

  it('PATCH …/domains/{domainId} (0.4.7, #279): owner only; moves the primary; clearing it is a 409', async () => {
    const domains = (await owner.get(`/admin/stores/${A}/domains`)).body.items as {
      id: string;
      is_primary: boolean;
    }[];
    const primary = domains.find((d) => d.is_primary)!;
    const other = domains.find((d) => !d.is_primary)!;
    const path = (id: string) => `/admin/stores/${A}/domains/${id}`;

    expect((await storeAdmin.patch(path(other.id), { is_primary: true })).status).toBe(403);
    expect((await owner.patch(path(other.id), {})).status).toBe(400);
    expect((await owner.patch(path(other.id), { is_primary: 'yes' })).status).toBe(400);
    const cleared = await owner.patch(path(primary.id), { is_primary: false });
    expect(cleared.status).toBe(409);
    spec.assertSchema('Error', cleared.body);
    expect(cleared.body.code).toBe('conflict');

    const moved = await owner.patch(path(other.id), { is_primary: true });
    expect(moved.status).toBe(200);
    spec.assertSchema('Domain', moved.body);
    expect(moved.body).toMatchObject({ id: other.id, is_primary: true });
    const after = (await owner.get(`/admin/stores/${A}/domains`)).body.items as {
      id: string;
      is_primary: boolean;
    }[];
    expect(after.filter((d) => d.is_primary).map((d) => d.id)).toEqual([other.id]);

    expect(
      (await owner.patch(path('00000000-0000-4000-8000-0000000000ff'), { is_primary: true }))
        .status,
    ).toBe(404);
    expect(
      (await owner.patch(`/admin/stores/${B}/domains/${other.id}`, { is_primary: true })).status,
    ).toBe(404);
  });
});

describe('catalog routes', () => {
  it('finance gets 403 on product create; store-staff gets 201 in brand-a and 403 in brand-b', async () => {
    const body = {
      handle: 'admin-api-tee',
      title: 'Admin API Tee',
      options: [{ name: 'Size', values: ['S', 'M'] }],
    };
    const denied = await finance.post(`/admin/stores/${A}/products`, body);
    expect(denied.status).toBe(403);
    expect(denied.body).toEqual({
      code: 'forbidden',
      message: `requires store_staff on store:${A}`,
    });

    const outside = await storeStaff.post(`/admin/stores/${B}/products`, body);
    expect(outside.status).toBe(403);
    expect((await storeStaff.get(`/admin/stores/${B}/products`)).status).toBe(403);

    const created = await storeStaff.post(`/admin/stores/${A}/products`, body);
    expect(created.status).toBe(201);
    spec.assertSchema('Product', created.body);
    expect(created.body).toMatchObject({ status: 'draft', handle: 'admin-api-tee' });
    const productId = created.body.id as string;

    const badBody = await storeStaff.post(`/admin/stores/${A}/products`, {
      handle: 'Bad Handle',
      title: 1,
    });
    expect(badBody.status).toBe(400);
    expect(badBody.body.code).toBe('validation_error');
    expect(Object.keys(badBody.body.details).sort()).toEqual(['handle', 'title']);

    const variant = await storeStaff.post(`/admin/stores/${A}/products/${productId}/variants`, {
      sku: 'ADMIN-API-S',
      title: 'S',
      options: { Size: 'S' },
      prices: [{ currency: 'EUR', amount_minor: 2500 }],
    });
    expect(variant.status).toBe(201);
    spec.assertSchema('Variant', variant.body);
    expect(variant.body.prices[0]).toMatchObject({ currency: 'EUR', amount_minor: 2500 });
    const patchedVariant = await storeStaff.patch(
      `/admin/stores/${A}/variants/${variant.body.id}`,
      {
        barcode: '1234567890123',
      },
    );
    expect(patchedVariant.status).toBe(200);
    expect(patchedVariant.body.barcode).toBe('1234567890123');

    const published = await storeStaff.post(`/admin/stores/${A}/products/${productId}/publish`);
    expect(published.status).toBe(200);
    expect(published.body.status).toBe('published');

    const patched = await storeStaff.patch(`/admin/stores/${A}/products/${productId}`, {
      tags: ['x'],
    });
    expect(patched.status).toBe(200);
    expect(patched.body.tags).toEqual(['x']);

    // archive needs store_admin
    expect((await storeStaff.delete(`/admin/stores/${A}/products/${productId}`)).status).toBe(403);
    const archived = await storeAdmin.delete(`/admin/stores/${A}/products/${productId}`);
    expect(archived.status).toBe(204);
    const after = await storeStaff.get(`/admin/stores/${A}/products/${productId}`);
    expect(after.body.status).toBe('archived');
    spec.assertSchema('Product', after.body);
  });

  it('lists products with filters and categories; unknown product → 404', async () => {
    const list = await storeStaff.get(`/admin/stores/${A}/products?status=published&limit=5`);
    expect(list.status).toBe(200);
    spec.assertPage('Product', list.body);
    expect(list.body.total).toBe(12);
    expect(list.body.items).toHaveLength(5);
    expect(list.body.items[0].variants[0].inventory.length).toBeGreaterThan(0);

    expect((await storeStaff.get(`/admin/stores/${A}/products?status=bogus`)).status).toBe(400);

    // contracts 0.2.0: sort + order on products
    const byTitle = await storeStaff.get(
      `/admin/stores/${A}/products?sort=title&order=asc&limit=100`,
    );
    const titles = byTitle.body.items.map((p: { title: string }) => p.title);
    expect(titles).toEqual([...titles].sort((x, y) => (x < y ? -1 : x > y ? 1 : 0)));
    const byHandleDesc = await storeStaff.get(`/admin/stores/${A}/products?sort=handle&limit=100`);
    const handles = byHandleDesc.body.items.map((p: { handle: string }) => p.handle);
    expect(handles).toEqual([...handles].sort((x, y) => (x < y ? 1 : x > y ? -1 : 0)));
    expect((await storeStaff.get(`/admin/stores/${A}/products?sort=price`)).status).toBe(400);
    spec.assertPage('Product', byTitle.body);
    expect(
      (await storeStaff.get(`/admin/stores/${A}/products/00000000-0000-4000-8000-0000000000ff`))
        .status,
    ).toBe(404);

    const cats = await storeStaff.get(`/admin/stores/${A}/categories`);
    spec.assertItems('Category', cats.body);
    const tops = cats.body.items.find((c: { handle: string }) => c.handle === 'tops');
    const created = await storeStaff.post(`/admin/stores/${A}/categories`, {
      handle: 'tank-tops',
      name: 'Tank tops',
      parent_id: tops.id,
    });
    expect(created.status).toBe(201);
    spec.assertSchema('Category', created.body);
    expect(
      (await storeStaff.post(`/admin/stores/${A}/categories`, { handle: 'tank-tops', name: 'dup' }))
        .status,
    ).toBe(409);
  });
});

describe('customer PII gate (contracts 0.2.1, issue #77)', () => {
  const customersPath = `/admin/_probe/stores/${A}/customers`;

  it('the frozen spec gates the customer reads with `support`, not `viewer`', () => {
    const spec = loadSpec('admin-api.yaml');
    for (const op of ['listCustomers', 'getCustomer', 'updateCustomer']) {
      expect(spec.permission(op)).toEqual({ relation: 'support', object: 'store:{storeId}' });
    }
    expect(spec.permission('listProducts').relation).toBe('viewer');
  });

  it('analyst gets 403 on the customers routes but keeps the viewer-gated aggregates', async () => {
    const denied = await analyst.get(customersPath);
    expect(denied.status).toBe(403);
    spec.assertSchema('Error', denied.body);
    expect(denied.body).toEqual({ code: 'forbidden', message: `requires support on store:${A}` });

    // …while the same analyst is a viewer on every store: aggregates stay readable (ADR 0002 data minimisation).
    const products = await analyst.get(`/admin/stores/${A}/products?limit=1`);
    expect(products.status).toBe(200);
    spec.assertPage('Product', products.body);
  });

  it('support, store_admin and owner may read customers; finance may not', async () => {
    expect((await support.get(customersPath)).status).toBe(200);
    expect((await storeAdmin.get(customersPath)).status).toBe(200);
    expect((await owner.get(customersPath)).status).toBe(200);
    expect((await finance.get(customersPath)).status).toBe(403);
  });

  it('the permission stub itself denies analyst `support` on every store', async () => {
    const principal = await resolveStaffPrincipal(
      'Bearer dev:seed-analyst',
      new DevTokenVerifier(),
      'test',
    );
    expect(principal.organizationRelations).toEqual(['analyst']);
    expect(hasPermission(principal, 'viewer', `store:${A}`)).toBe(true);
    expect(hasPermission(principal, 'support', `store:${A}`)).toBe(false);
    expect(hasPermission(principal, 'support', `store:${B}`)).toBe(false);
    expect(hasPermission(principal, 'support', 'store:*')).toBe(false);
  });
});

describe('orders (task 2.3): listOrders, getOrder, cancelOrder', () => {
  const customer = { id: null, type: 'customer' as const, requestId: 'req-admin-orders' };
  let orderId: string;
  let displayId: number;

  beforeAll(async () => {
    // Place one brand-a order through the cart + checkout modules (the Admin API has no "create order").
    const client = tenantClient({ organizationId: SEED_IDS.organization, storeIds: [A] });
    const channel = await client.query<{ id: string }>(
      `SELECT id FROM sales_channel WHERE store_id = $1 AND code = 'web'`,
      [A],
    );
    const cart = await createCart(client, {
      organizationId: SEED_IDS.organization,
      storeId: A,
      salesChannelId: channel.rows[0]!.id,
    });
    const variant = await client.query<{ id: string }>(
      `SELECT v.id FROM product_variant v JOIN product p ON p.id = v.product_id AND p.status = 'published'
       JOIN price pr ON pr.variant_id = v.id AND pr.currency = 'EUR' AND pr.min_quantity = 1
       JOIN inventory_level il ON il.stock_item_id = v.stock_item_id AND il.available >= 5
       WHERE v.store_id = $1 ORDER BY v.sku LIMIT 1`,
      [A],
    );
    await addLineItem(client, cart.id, { variant_id: variant.rows[0]!.id, quantity: 1 });
    const option = await client.query<{ id: string }>(
      `SELECT id FROM shipping_option WHERE store_id = $1 AND code = 'standard'`,
      [A],
    );
    const address = {
      first_name: 'Ada',
      last_name: 'Admin',
      line1: 'Dam 1',
      city: 'Amsterdam',
      postal_code: '1012 JS',
      country: 'NL',
    };
    await updateCart(client, cart.id, {
      email: 'ada.admin@example.com',
      shipping_address: address,
      billing_address: address,
      shipping_option_id: option.rows[0]!.id,
    });
    await createPaymentSession(client, cart.id, { provider: 'manual' });
    const { order } = await completeCart(client, {
      cartId: cart.id,
      idempotencyKey: `admin-api-${cart.id}`,
      actor: customer,
    });
    orderId = order.id;
    displayId = order.display_id;
  });

  it('GET /admin/stores/{storeId}/orders → Page<OrderSummary> (viewer); filters, q, sort/order; 400 on bad params', async () => {
    const res = await storeStaff.get(`/admin/stores/${A}/orders?sort=display_id&order=asc`);
    expect(res.status).toBe(200);
    spec.assertPage('OrderSummary', res.body);
    expect(res.body.items.map((o: { id: string }) => o.id)).toContain(orderId);
    const byId = await storeStaff.get(`/admin/stores/${A}/orders?q=${displayId}`);
    expect(byId.body.items.map((o: { id: string }) => o.id)).toEqual([orderId]);
    const filtered = await storeStaff.get(`/admin/stores/${A}/orders?status=cancelled`);
    expect(filtered.body.items.map((o: { id: string }) => o.id)).not.toContain(orderId);
    const bad = await storeStaff.get(
      `/admin/stores/${A}/orders?status=shipped&sort=email&placed_from=yesterday`,
    );
    expect(bad.status).toBe(400);
    spec.assertSchema('Error', bad.body);
    expect(Object.keys(bad.body.details).sort()).toEqual(['placed_from', 'sort', 'status']);
    // another store's admin scope → 403 from the permission stub (brand-c is outside store-staff's stores)
    const foreign = await storeStaff.get(`/admin/stores/${SEED_IDS.stores.brandC}/orders`);
    expect(foreign.status).toBe(403);
  });

  it('GET /admin/stores/{storeId}/orders/{orderId} → Order; 404 through another store; 400 non-uuid', async () => {
    const res = await storeStaff.get(`/admin/stores/${A}/orders/${orderId}`);
    expect(res.status).toBe(200);
    spec.assertSchema('Order', res.body);
    expect(res.body).toMatchObject({
      id: orderId,
      display_id: displayId,
      status: 'confirmed', // #350
      payment_status: 'authorized',
      payments: [{ provider: 'manual', status: 'authorized' }],
      shipments: [],
      returns: [],
      refunds: [],
    });
    const viaB = await storeAdmin.get(`/admin/stores/${B}/orders/${orderId}`);
    expect(viaB.status).toBe(404);
    const notUuid = await storeStaff.get(`/admin/stores/${A}/orders/not-a-uuid`);
    expect(notUuid.status).toBe(400);
  });

  it('POST /admin/stores/{storeId}/orders/{orderId}/cancel: store_admin only; body validated; 200 Order cancelled; idempotent', async () => {
    const forbidden = await storeStaff.post(`/admin/stores/${A}/orders/${orderId}/cancel`, {
      reason_code: 'other',
    });
    expect(forbidden.status).toBe(403);
    const noReason = await storeAdmin.post(`/admin/stores/${A}/orders/${orderId}/cancel`, {});
    expect(noReason.status).toBe(400);
    // #922: the body is closed — the old free-text `reason`, a code outside the enum and an over-long note are 400s
    for (const bad of [
      { reason: 'customer request' },
      { reason_code: 'customer_request', reason: 'customer request' },
      { reason_code: 'changed mind' },
      { reason_code: 'other', note: 'x'.repeat(501) },
    ]) {
      const refused = await storeAdmin.post(`/admin/stores/${A}/orders/${orderId}/cancel`, bad);
      expect(refused.status, JSON.stringify(bad).slice(0, 80)).toBe(400);
    }
    const res = await storeAdmin.post(`/admin/stores/${A}/orders/${orderId}/cancel`, {
      reason_code: 'customer_request',
      note: 'customer request',
    });
    expect(res.status).toBe(200);
    spec.assertSchema('Order', res.body);
    expect(res.body).toMatchObject({
      status: 'cancelled',
      cancel_reason_code: 'customer_request',
      cancel_reason: 'customer request',
      payments: [{ status: 'cancelled' }],
    });
    const again = await storeAdmin.post(`/admin/stores/${A}/orders/${orderId}/cancel`, {
      reason_code: 'duplicate',
      note: 'again',
    });
    expect(again.status).toBe(200);
    // idempotent: the first cancel's code and note stand
    expect(again.body.cancel_reason).toBe('customer request');
    expect(again.body.cancel_reason_code).toBe('customer_request');
    const list = await storeStaff.get(`/admin/stores/${A}/orders?status=cancelled`);
    expect(list.body.items.map((o: { id: string }) => o.id)).toContain(orderId);
  });
});

describe('inventory (task 2.4): listInventoryLevels, createStockMovement', () => {
  const operations = as('seed-operations');

  it('GET /admin/inventory/levels: with store_id → that store (viewer); without → visible stores; sort/filters; 403 for a foreign store', async () => {
    const res = await storeStaff.get(
      `/admin/inventory/levels?store_id=${A}&sort=available&order=asc&limit=5`,
    );
    expect(res.status).toBe(200);
    spec.assertPage('InventoryLevel', res.body);
    expect(res.body.items).toHaveLength(5);
    for (const i of res.body.items) expect(i.store_id).toBe(A);
    // #475: the store principal reads the warehouse's code with every level (required by the spec component)
    expect(
      res.body.items.every((i: { warehouse_code: string }) => /^wh-/.test(i.warehouse_code)),
    ).toBe(true);
    const avail = res.body.items.map((i: { available: number }) => i.available);
    expect([...avail].sort((x, y) => x - y)).toEqual(avail);

    // no store_id: store:* → the caller's visible stores only (store-staff = brand-a and brand-b)
    const mine = await storeStaff.get(
      '/admin/inventory/levels?limit=100&warehouse_id=' + SEED_IDS.warehouses.eu,
    );
    expect(mine.status).toBe(200);
    expect(
      mine.body.items.every((i: { warehouse_code: string }) => i.warehouse_code === 'wh-eu'),
    ).toBe(true);
    const stores = new Set(mine.body.items.map((i: { store_id: string }) => i.store_id));
    expect(stores.has(SEED_IDS.stores.brandC)).toBe(false);
    // HQ operations sees every store
    const all = await operations.get(
      '/admin/inventory/levels?limit=100&warehouse_id=' + SEED_IDS.warehouses.eu,
    );
    expect(all.status).toBe(200);
    expect(all.body.total).toBeGreaterThan(mine.body.total);

    const foreign = await storeStaff.get(
      `/admin/inventory/levels?store_id=${SEED_IDS.stores.brandC}`,
    );
    expect(foreign.status).toBe(403);
    const badStore = await storeStaff.get(`/admin/inventory/levels?store_id=nope`);
    expect(badStore.status).toBe(400);
    expect(badStore.body.details).toEqual({ store_id: 'uuid' });
    const bad = await storeStaff.get(
      `/admin/inventory/levels?store_id=${A}&sort=price&below_available=x`,
    );
    expect(bad.status).toBe(400);
    expect(Object.keys(bad.body.details).sort()).toEqual(['below_available', 'sort']);
  });

  it('POST /admin/inventory/movements: operations only; body validated; 201 InventoryLevel; stock.moved written', async () => {
    const levels = await operations.get(
      `/admin/inventory/levels?store_id=${A}&limit=1&sort=sku&order=asc`,
    );
    const lvl = levels.body.items[0] as {
      variant_id: string;
      warehouse_id: string;
      warehouse_code: string;
      on_hand: number;
      sku: string;
    };
    const forbidden = await storeAdmin.post('/admin/inventory/movements', {
      variant_id: lvl.variant_id,
      warehouse_id: lvl.warehouse_id,
      delta: 1,
      reason: 'receipt',
    });
    expect(forbidden.status).toBe(403);
    const badReason = await operations.post('/admin/inventory/movements', {
      variant_id: lvl.variant_id,
      warehouse_id: lvl.warehouse_id,
      delta: 1,
      reason: 'sale',
    });
    expect(badReason.status).toBe(400);
    const res = await operations.post('/admin/inventory/movements', {
      variant_id: lvl.variant_id,
      warehouse_id: lvl.warehouse_id,
      delta: 5,
      reason: 'receipt',
      note: 'PO-42',
    });
    expect(res.status).toBe(201);
    spec.assertSchema('InventoryLevel', res.body);
    expect(res.body).toMatchObject({
      variant_id: lvl.variant_id,
      sku: lvl.sku,
      warehouse_id: lvl.warehouse_id,
      warehouse_code: lvl.warehouse_code,
      on_hand: lvl.on_hand + 5,
    });
    const negative = await operations.post('/admin/inventory/movements', {
      variant_id: lvl.variant_id,
      warehouse_id: lvl.warehouse_id,
      delta: -(lvl.on_hand + 100),
      reason: 'adjustment',
    });
    expect(negative.status).toBe(409);
    spec.assertSchema('Error', negative.body);
  });
});

describe('module routers mounted by the server (wiring batch #162 / #181)', () => {
  it('moduleAdminRouters() carries the merchandising and marketing routers and both answer behind our staff auth', async () => {
    expect(moduleAdminRouters()).toHaveLength(11);
    const rules = await storeStaff.get(`/admin/stores/${A}/merchandising/rules`);
    expect(rules.status).toBe(200); // window 9: store_staff read
    expect(rules.body).toHaveProperty('items');
    const campaigns = await storeStaff.get(`/admin/stores/${A}/marketing/campaigns`);
    expect(campaigns.status).toBe(200); // window 17: viewer read
    expect(campaigns.body).toHaveProperty('items');
    const anonymous = await request(app).get(`/admin/stores/${A}/marketing/campaigns`);
    expect(anonymous.status).toBe(401); // our middleware still fronts them
  });

  it('quiet-state batch (#179): media, price-list and promotion routers answer behind our staff auth, never 404', async () => {
    const lists = await storeAdmin.get(`/admin/stores/${A}/price-lists`);
    expect(lists.status).toBe(200); // window 9: pricingRouter
    expect(lists.body).toHaveProperty('items');
    const promotions = await storeAdmin.get(`/admin/stores/${A}/promotions`);
    expect(promotions.status).toBe(200); // window 9: promotionsRouter
    expect(promotions.body).toHaveProperty('items');
    // window 9: mediaRouter — the route exists (validation / configuration answers, not the Medusa fall-through)
    const media = await storeAdmin.post(`/admin/stores/${A}/media/upload-params`, {});
    expect(media.status).not.toBe(404);
    expect([200, 201, 400, 409]).toContain(media.status); // 409 = no Cloudinary credentials for the store
    expect(
      (await request(app).post(`/admin/stores/${A}/media/upload-params`).send({})).status,
    ).toBe(401);
    // window 8: shippingAdminRouter — operations on the HQ; a store admin is refused, an unknown order is a 404
    const orderId = '00000000-0000-4000-8000-00000000dead';
    const shipmentBody = { items: [{ order_line_item_id: orderId, quantity: 1 }] };
    const refused = await storeStaff.post(
      `/admin/stores/${A}/orders/${orderId}/shipments`,
      shipmentBody,
    );
    expect(refused.status).toBe(403);
    const missing = await as('seed-operations').post(
      `/admin/stores/${A}/orders/${orderId}/shipments`,
      shipmentBody,
    );
    expect([400, 404]).toContain(missing.status); // the route answers (spec validation or unknown order)
    // window 7: paymentsAdminRouter (#126) — support may refund, the key is required, store staff may not
    const refundPath = `/admin/stores/${A}/orders/${orderId}/refunds`;
    const refundBody = { amount_minor: 1, reason: 'goodwill' };
    const unknownOrder = await request(app)
      .post(refundPath)
      .set('Authorization', 'Bearer dev:seed-support')
      .set('Idempotency-Key', 'idem-refund-mount-check')
      .send(refundBody);
    expect(unknownOrder.status).toBe(404);
    const noKey = await support.post(refundPath, refundBody);
    expect(noKey.status).toBe(400);
    // With the key: the 403 is the permission, whichever of the two the route validates first.
    const staffRefund = await request(app)
      .post(refundPath)
      .set('Authorization', 'Bearer dev:seed-store-staff')
      .set('Idempotency-Key', 'idem-refund-staff-check')
      .send(refundBody);
    expect(staffRefund.status).toBe(403);
    // window 8: fulfillmentAdminRouter (#133) — pick lists answer behind staff auth; an unknown shipment is a 404
    const pickLists = await as('seed-operations').get(`/admin/stores/${A}/pick-lists`);
    expect(pickLists.status).toBe(200);
    const pick = await as('seed-operations').post(`/admin/shipments/${orderId}/pick`, {});
    expect(pick.status).toBe(404);
    expect((await request(app).get(`/admin/stores/${A}/pick-lists`)).status).toBe(401);
    for (const path of ['price-lists', 'promotions']) {
      const anonymous = await request(app).get(`/admin/stores/${A}/${path}`);
      expect(anonymous.status).toBe(401);
    }
  });

  it('consent ledger (#471, REQUEST #492): the customers router answers behind our staff auth, support on the store', async () => {
    // window 13: customersAdminRouter — listCustomerConsents is `support` on store:{storeId} in the spec
    const customerId = '00000000-0000-4000-8000-00000000c492';
    await db.owner.query(
      `INSERT INTO customer (id, organization_id, store_id, email, status)
       VALUES ($1, $2, $3, 'consent-mount@example.com', 'registered') ON CONFLICT (id) DO NOTHING`,
      [customerId, SEED_IDS.organization, A],
    );
    const path = `/admin/stores/${A}/customers/${customerId}/consents`;
    const read = await support.get(path);
    expect(read.status).toBe(200);
    expect(read.body).toHaveProperty('items');
    expect(Array.isArray(read.body.items)).toBe(true);
    // a store admin satisfies `support` on its own store (ADR 0002 stub); store staff does not
    expect((await storeAdmin.get(path)).status).toBe(200);
    expect((await storeStaff.get(path)).status).toBe(403);
    expect((await request(app).get(path)).status).toBe(401);
    // the route answers itself — an unknown customer is its 404, not the terminal "not implemented" one
    const unknown = await support.get(
      `/admin/stores/${A}/customers/00000000-0000-4000-8000-00000000dead/consents`,
    );
    expect(unknown.status).toBe(404);
    expect(unknown.body.message).not.toMatch(/is not implemented/);
  });

  it('reports (#479, REQUEST #494): the reporting router answers behind our staff auth, analyst on the HQ', async () => {
    // window 12: reportingAdminRouter — getHqSalesReport is `analyst` on organization:hq in the spec
    const path = '/admin/hq/reports/sales?from=2026-10-01&to=2026-10-18';
    const sales = await analyst.get(path);
    expect(sales.status).toBe(200);
    spec.assertSchema('SalesReport', sales.body);
    expect((await storeAdmin.get(path)).status).toBe(403);
    expect((await request(app).get(path)).status).toBe(401);
  });

  it('cycle counts (#436): the hq-warehouse router answers behind our staff auth, HQ operations only', async () => {
    // window 11: cycleCountsAdminRouter — every operation is `operations` on organization:hq in the spec
    const list = await as('seed-operations').get('/admin/cycle-counts');
    expect(list.status).toBe(200);
    expect(list.body).toHaveProperty('items');
    expect((await request(app).get('/admin/cycle-counts')).status).toBe(401);
    const id = '00000000-0000-4000-8000-00000000dead';
    // a store role is refused on all three BEFORE anything is read: the body of the refused calls is not even valid
    expect((await storeAdmin.get('/admin/cycle-counts')).status).toBe(403);
    expect((await storeAdmin.post('/admin/cycle-counts', {})).status).toBe(403);
    expect((await storeAdmin.post(`/admin/cycle-counts/${id}/reconcile`, {})).status).toBe(403);
    // with the permission the routes answer themselves: validation, and an unknown count is a 404 — never the
    // terminal "not implemented" 404 of an unmounted path
    expect((await as('seed-operations').post('/admin/cycle-counts', {})).status).toBe(400);
    const unknown = await as('seed-operations').post(`/admin/cycle-counts/${id}/reconcile`, {});
    expect(unknown.status).toBe(404);
    expect(unknown.body.message).not.toMatch(/is not implemented/);
  });

  it('moduleWebhookRouters() (#176 part 3): the Stripe webhook answers outside /store and /admin, on the raw body', async () => {
    expect(moduleWebhookRouters()).toHaveLength(2);
    const previous = process.env.STRIPE_WEBHOOK_SECRET;
    process.env.STRIPE_WEBHOOK_SECRET = 'words-only-test-secret';
    try {
      // no staff token, no publishable key: the signature is the authentication — a stale one is a 400, not a 401
      const stale = await request(app)
        .post('/webhooks/stripe/brand-a')
        .set('Stripe-Signature', 't=1,v1=00')
        .set('Content-Type', 'application/json')
        .send('{}');
      expect(stale.status).toBe(400);
      expect(stale.body).toMatchObject({
        code: 'validation_error',
        details: { reason: 'timestamp_out_of_tolerance' },
      });
      const unknown = await request(app)
        .post('/webhooks/stripe/no-such-store')
        .set('Stripe-Signature', 't=1,v1=00')
        .send('{}');
      expect(unknown.status).toBe(404);
      spec.assertSchema('Error', unknown.body);
      // window 8's tracking webhook sits at the same mount point: reachable without a staff token, never a 401
      const tracking = await request(app)
        .post('/webhooks/easypost/no-such-store')
        .set('Content-Type', 'application/json')
        .send('{}');
      expect(tracking.status).toBe(404); // the router answered (unknown store) — a 401 would mean staff auth fronts it
      expect(tracking.body).toHaveProperty('code');
    } finally {
      if (previous === undefined) delete process.env.STRIPE_WEBHOOK_SECRET;
      else process.env.STRIPE_WEBHOOK_SECRET = previous;
    }
  });
});

describe('returns (task 2.5): createReturn, receiveReturn', () => {
  const customer = { id: null, type: 'customer' as const, requestId: 'req-admin-returns' };
  const system = { id: null, type: 'system' as const, requestId: 'req-admin-returns' };
  const operations = as('seed-operations');
  let orderId: string;
  let lineId: string;

  beforeAll(async () => {
    const client = tenantClient({ organizationId: SEED_IDS.organization, storeIds: [A] });
    const channel = await client.query<{ id: string }>(
      `SELECT id FROM sales_channel WHERE store_id = $1 AND code = 'web'`,
      [A],
    );
    const cart = await createCart(client, {
      organizationId: SEED_IDS.organization,
      storeId: A,
      salesChannelId: channel.rows[0]!.id,
    });
    const variant = await client.query<{ id: string }>(
      `SELECT v.id FROM product_variant v JOIN product p ON p.id = v.product_id AND p.status = 'published'
       JOIN price pr ON pr.variant_id = v.id AND pr.currency = 'EUR' AND pr.min_quantity = 1
       JOIN inventory_level il ON il.stock_item_id = v.stock_item_id AND il.available >= 5
       WHERE v.store_id = $1 ORDER BY v.sku DESC LIMIT 1`,
      [A],
    );
    await addLineItem(client, cart.id, { variant_id: variant.rows[0]!.id, quantity: 2 });
    const option = await client.query<{ id: string }>(
      `SELECT id FROM shipping_option WHERE store_id = $1 AND code = 'standard'`,
      [A],
    );
    const address = {
      first_name: 'Ret',
      last_name: 'Urn',
      line1: 'Dam 1',
      city: 'Amsterdam',
      postal_code: '1012 JS',
      country: 'NL',
    };
    await updateCart(client, cart.id, {
      email: 'ret.urn@example.com',
      shipping_address: address,
      billing_address: address,
      shipping_option_id: option.rows[0]!.id,
    });
    await createPaymentSession(client, cart.id, { provider: 'manual' });
    const { order } = await completeCart(client, {
      cartId: cart.id,
      idempotencyKey: `admin-returns-${cart.id}`,
      actor: customer,
    });
    orderId = order.id;
    lineId = order.items[0]!.id;
    await confirmOrder(client, orderId, system);
    await markPaymentCaptured(client, orderId, system);
    await db.owner.query(
      `UPDATE payment SET status = 'captured', captured_at = now() WHERE order_id = $1`,
      [orderId],
    );
    await markShipmentCreated(client, orderId, system);
    await markShipped(client, orderId, [{ lineItemId: lineId, quantity: 2 }], system);
  });

  it('POST …/orders/{orderId}/returns: support; body validated; 201 Return; over the shipped quantity → 409', async () => {
    const forbidden = await analyst.post(`/admin/stores/${A}/orders/${orderId}/returns`, {
      items: [{ order_line_item_id: lineId, quantity: 1 }],
    });
    expect(forbidden.status).toBe(403);
    const bad = await support.post(`/admin/stores/${A}/orders/${orderId}/returns`, { items: [] });
    expect(bad.status).toBe(400);
    const over = await support.post(`/admin/stores/${A}/orders/${orderId}/returns`, {
      items: [{ order_line_item_id: lineId, quantity: 5 }],
    });
    expect(over.status).toBe(409);
    spec.assertSchema('Error', over.body);
    const res = await support.post(`/admin/stores/${A}/orders/${orderId}/returns`, {
      items: [{ order_line_item_id: lineId, quantity: 1 }],
      reason: 'wrong size',
    });
    expect(res.status).toBe(201);
    spec.assertSchema('Return', res.body);
    expect(res.body).toMatchObject({
      order_id: orderId,
      status: 'requested',
      reason: 'wrong size',
      items: [{ order_line_item_id: lineId, quantity: 1, condition: null }],
    });
    const viaB = await support.post(`/admin/stores/${B}/orders/${orderId}/returns`, {
      items: [{ order_line_item_id: lineId, quantity: 1 }],
    });
    expect(viaB.status).toBe(404);
  });

  it('POST …/returns/{returnId}/receive: operations only; store path must match; 200 Return refunded (manual)', async () => {
    const created = await support.post(`/admin/stores/${A}/orders/${orderId}/returns`, {
      items: [{ order_line_item_id: lineId, quantity: 1 }],
    });
    expect(created.status).toBe(201);
    const returnId = created.body.id as string;
    const forbidden = await storeAdmin.post(`/admin/stores/${A}/returns/${returnId}/receive`, {
      warehouse_id: SEED_IDS.warehouses.eu,
      items: [{ order_line_item_id: lineId, quantity: 1, condition: 'resellable' }],
    });
    expect(forbidden.status).toBe(403);
    const wrongStore = await operations.post(`/admin/stores/${B}/returns/${returnId}/receive`, {
      warehouse_id: SEED_IDS.warehouses.eu,
      items: [{ order_line_item_id: lineId, quantity: 1, condition: 'resellable' }],
    });
    expect(wrongStore.status).toBe(404);
    const badBody = await operations.post(`/admin/stores/${A}/returns/${returnId}/receive`, {
      warehouse_id: SEED_IDS.warehouses.eu,
      items: [{ order_line_item_id: lineId, quantity: 1, condition: 'meh' }],
    });
    expect(badBody.status).toBe(400);
    const res = await operations.post(`/admin/stores/${A}/returns/${returnId}/receive`, {
      warehouse_id: SEED_IDS.warehouses.eu,
      items: [{ order_line_item_id: lineId, quantity: 1, condition: 'resellable' }],
    });
    expect(res.status).toBe(200);
    spec.assertSchema('Return', res.body);
    expect(res.body).toMatchObject({
      status: 'refunded',
      warehouse_id: SEED_IDS.warehouses.eu,
      items: [{ order_line_item_id: lineId, quantity: 1, condition: 'resellable' }],
    });
    const order = await storeStaff.get(`/admin/stores/${A}/orders/${orderId}`);
    expect(order.body.returns.map((r: { id: string }) => r.id)).toContain(returnId);
    expect(order.body.items[0].returned_quantity).toBe(1);
  });
});

describe('store onboarding (#413, Admin API 0.4.11): onboardStore, activateStore', () => {
  const input = {
    legal_entity: { code: 'brand-z-bv', name: 'Brand Z B.V.', country: 'NL', currency: 'EUR' },
    code: 'brand-z',
    name: 'Brand Z',
    default_currency: 'EUR',
    default_locale: 'en-GB',
    default_country: 'NL',
    currencies: ['EUR', 'GBP'],
    locales: ['en-GB', 'nl-NL'],
    domain: { hostname: 'brand-z.localhost' },
    settings: { payment: { invoice_allowed: true } },
  };

  it('owner only: store-admin and finance get 403, a missing domain is a 400 from the contract schema', async () => {
    expect((await storeAdmin.post('/admin/onboarding/stores', input)).status).toBe(403);
    expect((await finance.post('/admin/onboarding/stores', input)).status).toBe(403);
    const { domain: _omit, ...noDomain } = input;
    const bad = await owner.post('/admin/onboarding/stores', noDomain);
    expect(bad.status).toBe(400);
    expect(bad.body.code).toBe('validation_error');
    expect(Object.keys(bad.body.details)).toContain('domain');
  });

  it('201 with the key shown once; the same input again is 200 with publishable_key null; the key works on the Store API', async () => {
    const created = await owner.post('/admin/onboarding/stores', input);
    expect(created.status).toBe(201);
    spec.assertSchema('StoreOnboarded', created.body);
    expect(created.body.store).toMatchObject({
      code: 'brand-z',
      status: 'draft',
      content_space_id: 'brand-z',
      search_index: 'brand-z_products',
      currencies: ['EUR', 'GBP'],
      locales: ['en-GB', 'nl-NL'],
    });
    const key = created.body.publishable_key.key as string;
    expect(key).toMatch(/^pk_brand-z_/);
    expect(registrar.registered.has(created.body.store.id)).toBe(true);

    const again = await owner.post('/admin/onboarding/stores', input);
    expect(again.status).toBe(200);
    spec.assertSchema('StoreOnboarded', again.body);
    expect(again.body.store.id).toBe(created.body.store.id);
    expect(again.body.publishable_key).toBeNull();

    const differs = await owner.post('/admin/onboarding/stores', { ...input, name: 'Brand Z!' });
    expect(differs.status).toBe(409);
    expect(differs.body.details).toMatchObject({ field: 'code', differs: ['name'] });

    // the publishable key works immediately: the Store API answers the new store, its payment methods from its settings
    const storeApi = await request(app).get('/store').set('X-Publishable-Key', key);
    expect(storeApi.status).toBe(200);
    expect(storeApi.body.code).toBe('brand-z');
    expect(storeApi.body.payment.methods).toContain('invoice');
  });

  it('wrong-shape settings are a 422 on onboarding and on updateStore', async () => {
    const bad = await owner.post('/admin/onboarding/stores', {
      ...input,
      code: 'brand-d',
      domain: { hostname: 'brand-d.localhost' },
      legal_entity: { ...input.legal_entity, code: 'brand-d-bv' },
      settings: { payment: { invoice_allowed: 'yes' } },
    });
    expect(bad.status).toBe(422);
    expect(bad.body).toMatchObject({
      code: 'validation_error',
      details: { settings: { 'payment.invoice_allowed': 'boolean' } },
    });
    const patched = await owner.patch(`/admin/stores/${A}`, {
      settings: { tax: { provider: 'odoo' } },
    });
    expect(patched.status).toBe(422);
    expect(patched.body.details).toEqual({ settings: { 'tax.provider': 'one of table, stripe' } });
  });

  it('activateStore: 200 for a complete, registered store (idempotent), 409 listing what a bare store lacks, 404 unknown', async () => {
    const onboarded = await owner.post('/admin/onboarding/stores', {
      ...input,
      code: 'brand-e',
      domain: { hostname: 'brand-e.localhost' },
      legal_entity: { ...input.legal_entity, code: 'brand-e-bv' },
    });
    expect(onboarded.status).toBe(201);
    const id = onboarded.body.store.id as string;
    expect((await storeAdmin.post(`/admin/stores/${id}/activate`)).status).toBe(403);
    // #520: an onboarded store has no tax rate yet — readiness names the rule and the countries
    const untaxed = await owner.post(`/admin/stores/${id}/activate`);
    expect(untaxed.status).toBe(409);
    spec.assertSchema('Error', untaxed.body);
    expect(untaxed.body.details).toEqual({
      missing: ['tax_rates', 'shipping_options'],
      missing_tax_countries: ['NL'],
      missing_shipping_countries: ['NL'],
    });
    const rate = await owner.post(`/admin/stores/${id}/tax-rates`, {
      country: 'NL',
      name: 'VAT 21%',
      rate_bp: 2100,
    });
    expect(rate.status).toBe(201);
    // #809: still no way to ship to NL — the shipping-option route closes the gap
    const unshippable = await owner.post(`/admin/stores/${id}/activate`);
    expect(unshippable.status).toBe(409);
    expect(unshippable.body.details).toEqual({
      missing: ['shipping_options'],
      missing_shipping_countries: ['NL'],
    });
    const option = await owner.post(`/admin/stores/${id}/shipping-options`, {
      code: 'nl-standard',
      name: 'Standard',
      price_minor: 495,
      currency: 'EUR',
      countries: ['NL'],
    });
    expect(option.status).toBe(201);
    spec.assertSchema('ShippingOption', option.body);
    const active = await owner.post(`/admin/stores/${id}/activate`);
    expect(active.status).toBe(200);
    spec.assertSchema('Store', active.body);
    expect(active.body.status).toBe('active');
    expect((await owner.post(`/admin/stores/${id}/activate`)).body.status).toBe('active');

    const bare = await owner.post('/admin/stores', {
      legal_entity_id: LE_A,
      code: 'brand-f',
      name: 'Brand F',
      default_currency: 'EUR',
      default_locale: 'en-GB',
      default_country: 'NL',
    });
    const refused = await owner.post(`/admin/stores/${bare.body.id}/activate`);
    expect(refused.status).toBe(409);
    expect(refused.body).toMatchObject({
      code: 'conflict',
      details: {
        missing: [
          'primary_domain',
          'publishable_key',
          'fga_object',
          'tax_rates',
          'shipping_options',
          'payment_method', // #839: no card key, invoice not allowed
        ],
        missing_tax_countries: ['NL'],
        missing_shipping_countries: ['NL'],
      },
    });
    expect(
      (await owner.post('/admin/stores/00000000-0000-4000-8000-00000000ffff/activate')).status,
    ).toBe(404);
  });
});

describe('the shared stock pool (#456, CONTRACT CHANGE #453): listStockItems, mapVariantToStockItem', () => {
  const operations = as('seed-operations');
  const put = (subject: string, path: string) =>
    request(app).put(path).set('Authorization', `Bearer dev:${subject}`).send();

  /** A brand A and a brand B variant, each on its own item (never the first: a seed may already share those). */
  async function pair(offset: number) {
    const pick = async (storeId: string) =>
      (
        await db.owner.query<{ id: string; sku: string; item: string }>(
          `SELECT id, sku, stock_item_id AS item FROM product_variant
           WHERE store_id = $1 AND manage_inventory ORDER BY sku OFFSET $2 LIMIT 1`,
          [storeId, offset],
        )
      ).rows[0]!;
    return { a: await pick(A), b: await pick(B) };
  }

  it('GET /admin/stock-items: HQ roles list the pool as a contract Page (viewer on organization:hq); a store admin gets 403; filters', async () => {
    const res = await analyst.get('/admin/stock-items?limit=5');
    expect(res.status).toBe(200);
    spec.assertPage('StockItem', res.body);
    expect(res.body).toMatchObject({ page: 1, limit: 5 });
    expect(res.body.total).toBeGreaterThan(5);
    expect(res.body.items.some((i: { levels: unknown[] }) => i.levels.length > 0)).toBe(true);
    expect((await storeAdmin.get('/admin/stock-items')).status).toBe(403);
    expect((await storeStaff.get('/admin/stock-items')).status).toBe(403);
    expect((await request(app).get('/admin/stock-items')).status).toBe(401);

    const { a } = await pair(3);
    const bySku = await operations.get(`/admin/stock-items?sku=${encodeURIComponent(a.sku)}`);
    expect(bySku.body.items.map((i: { id: string }) => i.id)).toEqual([a.item]);
    expect(bySku.body.items[0].variants).toEqual([{ variant_id: a.id, store_id: A, sku: a.sku }]);
    const ofB = await operations.get(`/admin/stock-items?store_id=${B}&limit=100`);
    expect(
      ofB.body.items.every((i: { variants: { store_id: string }[] }) =>
        i.variants.some((v) => v.store_id === B),
      ),
    ).toBe(true);
    const bad = await operations.get('/admin/stock-items?store_id=x&shared=maybe');
    expect(bad.status).toBe(400);
    expect(Object.keys(bad.body.details).sort()).toEqual(['shared', 'store_id']);
  });

  it('PUT /admin/stock-items/{id}/variants/{id}: operations only; 409 with stock; 200 StockItem and idempotent; the level list shows one pool row for both variants', async () => {
    const { a, b } = await pair(4);
    const path = `/admin/stock-items/${a.item}/variants/${b.id}`;
    expect((await put('seed-store-admin', path)).status).toBe(403);
    expect((await put('seed-analyst', path)).status).toBe(403);
    expect((await request(app).put(path)).status).toBe(401);

    // brand B's own item still holds the seeded stock: quantities are never merged silently
    await db.owner.query(
      `UPDATE inventory_level SET on_hand = 3, reserved = 0 WHERE stock_item_id = $1`,
      [b.item],
    );
    const refused = await put('seed-operations', path);
    expect(refused.status).toBe(409);
    spec.assertSchema('Error', refused.body);
    expect(refused.body).toMatchObject({
      code: 'conflict',
      details: { stock_item_id: b.item, on_hand: 6, open_reservations: 0 },
    });

    await db.owner.query(`UPDATE inventory_level SET on_hand = 0 WHERE stock_item_id = $1`, [
      b.item,
    ]);
    const mapped = await put('seed-operations', path);
    expect(mapped.status).toBe(200);
    spec.assertSchema('StockItem', mapped.body);
    expect(mapped.body.id).toBe(a.item);
    expect(mapped.body.variants.map((v: { variant_id: string }) => v.variant_id).sort()).toEqual(
      [a.id, b.id].sort(),
    );
    const again = await put('seed-operations', path);
    expect(again.status).toBe(200);
    expect(again.body).toEqual(mapped.body);
    const events = await db.owner.query(
      `SELECT 1 FROM outbox WHERE topic = 'stock_item.mapped' AND payload->>'variant_id' = $1`,
      [b.id],
    );
    expect(events.rowCount).toBe(1);

    expect(
      (
        await put(
          'seed-operations',
          `/admin/stock-items/${a.item}/variants/00000000-0000-4000-8000-00000000ffff`,
        )
      ).status,
    ).toBe(404);
    expect(
      (await put('seed-operations', `/admin/stock-items/not-a-uuid/variants/${b.id}`)).status,
    ).toBe(400);

    // InventoryLevel: one row per (variant, warehouse); the two variants carry the same pool row
    const levelOf = async (variantId: string) => {
      const res = await operations.get(`/admin/inventory/levels?variant_id=${variantId}&limit=10`);
      spec.assertPage('InventoryLevel', res.body);
      return res.body.items as {
        id: string;
        stock_item_id: string;
        store_id: string;
        on_hand: number;
        warehouse_id: string;
      }[];
    };
    const la = await levelOf(a.id);
    const lb = await levelOf(b.id);
    expect(lb.map((l) => l.id).sort()).toEqual(la.map((l) => l.id).sort());
    expect(lb.every((l) => l.stock_item_id === a.item && l.store_id === B)).toBe(true);
    expect(la.every((l) => l.stock_item_id === a.item && l.store_id === A)).toBe(true);
  });

  it('GET /admin/stock-items/{id}/movements and …/reservations (#469): HQ viewer reads, contract Pages, newest first; store roles 403; filters; 404 / 400', async () => {
    const { a, b } = await pair(6);
    // brand B's variant joins brand A's item (its own item emptied first, as the mapping requires)
    await db.owner.query(
      `UPDATE inventory_level SET on_hand = 0, reserved = 0 WHERE stock_item_id = $1`,
      [b.item],
    );
    expect(
      (await put('seed-operations', `/admin/stock-items/${a.item}/variants/${b.id}`)).status,
    ).toBe(200);
    const EU = SEED_IDS.warehouses.eu;
    const US = SEED_IDS.warehouses.us;
    const cartOf = async (storeId: string) => {
      const client = tenantClient({ organizationId: SEED_IDS.organization, storeIds: [storeId] });
      const channel = await client.query<{ id: string }>(
        `SELECT id FROM sales_channel WHERE store_id = $1 AND code = 'web'`,
        [storeId],
      );
      return (
        await createCart(client, {
          organizationId: SEED_IDS.organization,
          storeId,
          salesChannelId: channel.rows[0]!.id,
        })
      ).id;
    };
    const reserve = (
      storeId: string,
      variantId: string,
      cartId: string,
      quantity: number,
      rule: string,
      at: string,
      released: boolean,
    ) =>
      db.owner.query(
        `INSERT INTO reservation (organization_id, store_id, variant_id, stock_item_id, warehouse_id, cart_id,
                                  quantity, allocation_rule, created_at, released_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, CASE WHEN $10 THEN now() END)`,
        [
          SEED_IDS.organization,
          storeId,
          variantId,
          a.item,
          EU,
          cartId,
          quantity,
          rule,
          at,
          released,
        ],
      );
    await reserve(A, a.id, await cartOf(A), 2, 'same_country', '2026-10-15T08:00:00Z', false);
    await reserve(B, b.id, await cartOf(B), 1, 'same_region', '2026-10-15T09:00:00Z', false);
    await reserve(A, a.id, await cartOf(A), 3, 'priority', '2026-10-15T07:00:00Z', true);
    // expired, never released: a hold whose expiry has passed counts as released, not open (#476 review)
    await db.owner.query(
      `INSERT INTO reservation (organization_id, store_id, variant_id, stock_item_id, warehouse_id, cart_id,
                                quantity, allocation_rule, created_at, expires_at, released_at)
       VALUES ($1, $2, $3, $4, $5, $6, 4, 'priority', '2026-10-15T06:00:00Z', now() - interval '1 minute', NULL)`,
      [SEED_IDS.organization, B, b.id, a.item, EU, await cartOf(B)],
    );
    await db.owner.query(
      `INSERT INTO stock_movement (organization_id, stock_item_id, warehouse_id, store_id, variant_id, delta, reason, created_at)
       VALUES ($1, $2, $3, NULL, NULL, 7, 'receipt', '2026-10-15T10:00:00Z'),
              ($1, $2, $3, $4, $5, -1, 'sale', '2026-10-15T11:00:00Z')`,
      [SEED_IDS.organization, a.item, EU, A, a.id],
    );

    const movementsPath = `/admin/stock-items/${a.item}/movements`;
    const movements = await analyst.get(movementsPath); // viewer on organization:hq
    expect(movements.status).toBe(200);
    spec.assertPage('StockMovement', movements.body);
    const recent = movements.body.items.slice(0, 2) as {
      store_id: string | null;
      reason: string;
      delta: number;
    }[];
    expect(recent.map((m) => [m.store_id, m.reason, m.delta])).toEqual([
      [A, 'sale', -1],
      [null, 'receipt', 7],
    ]);
    expect((await operations.get(`${movementsPath}?warehouse_id=${US}`)).body.total).toBe(0);

    const reservationsPath = `/admin/stock-items/${a.item}/reservations`;
    const open = await analyst.get(reservationsPath);
    expect(open.status).toBe(200);
    spec.assertPage('StockReservation', open.body);
    expect(
      open.body.items.map((r: { store_id: string; quantity: number; allocation_rule: string }) => [
        r.store_id,
        r.quantity,
        r.allocation_rule,
      ]),
    ).toEqual([
      [B, 1, 'same_region'],
      [A, 2, 'same_country'],
    ]);
    const released = await operations.get(`${reservationsPath}?status=released`);
    spec.assertPage('StockReservation', released.body);
    expect(
      released.body.items.map((r: { quantity: number; released_at: string | null }) => [
        r.quantity,
        r.released_at === null,
      ]),
    ).toEqual([
      [3, false], // released
      [4, true], // expired, never released
    ]);
    expect((await operations.get(`${reservationsPath}?status=all&limit=2`)).body).toMatchObject({
      total: 4,
      limit: 2,
    });
    expect((await operations.get(`${reservationsPath}?warehouse_id=${US}`)).body.total).toBe(0);

    for (const path of [movementsPath, reservationsPath]) {
      expect((await storeAdmin.get(path)).status).toBe(403);
      expect((await storeStaff.get(path)).status).toBe(403);
      expect((await request(app).get(path)).status).toBe(401);
    }
    const unknown = '00000000-0000-4000-8000-00000000ffff';
    for (const tail of ['movements', 'reservations']) {
      const missing = await operations.get(`/admin/stock-items/${unknown}/${tail}`);
      expect(missing.status).toBe(404);
      spec.assertSchema('Error', missing.body);
      expect((await operations.get(`/admin/stock-items/not-a-uuid/${tail}`)).status).toBe(400);
    }
    const bad = await operations.get(`${reservationsPath}?status=maybe&warehouse_id=x`);
    expect(bad.status).toBe(400);
    expect(Object.keys(bad.body.details).sort()).toEqual(['status', 'warehouse_id']);
  });
});

describe('tax rates for a store (#520, CONTRACT CHANGE #522): list / create / update / delete', () => {
  const A_KEY = SEED_IDS.publishableKeys.brandA;
  const storeApi = {
    post: (path: string, body?: unknown) =>
      request(app).post(path).set('X-Publishable-Key', A_KEY).send(body),
  };
  const put = (subject: string, method: 'patch' | 'delete', path: string, body?: unknown) =>
    request(app)[method](path).set('Authorization', `Bearer dev:${subject}`).send(body);

  it('viewer lists, store_admin writes; one row per (country, region, category); a cart to DE carries the new rate; the delete guard', async () => {
    const path = `/admin/stores/${A}/tax-rates`;
    // the seeded brand A covers its four market countries (default NL + the shipping countries DE, BE, FR)
    const list = await storeStaff.get(path);
    expect(list.status).toBe(200);
    for (const r of list.body.items) spec.assertSchema('TaxRate', r);
    expect(
      list.body.items.map((r: { country: string; rate_bp: number }) => [r.country, r.rate_bp]),
    ).toEqual([
      ['BE', 2100],
      ['DE', 1900],
      ['FR', 2000],
      ['NL', 2100],
    ]);
    expect((await storeStaff.get(`${path}?country=DE`)).body.items).toHaveLength(1);
    expect((await storeStaff.get(`${path}?country=de`)).status).toBe(400);
    expect((await request(app).get(path)).status).toBe(401);

    // a reduced rate for one product category of brand A, shipped to DE
    const product = await db.owner.query<{ category_id: string; variant_id: string }>(
      `SELECT p.category_id, v.id AS variant_id
       FROM product p JOIN product_variant v ON v.product_id = p.id
       JOIN price pr ON pr.variant_id = v.id AND pr.currency = 'EUR' AND pr.min_quantity = 1
       JOIN inventory_level il ON il.stock_item_id = v.stock_item_id AND il.available >= 2
       WHERE p.store_id = $1 AND p.status = 'published' AND p.category_id IS NOT NULL
       ORDER BY v.sku LIMIT 1`,
      [A],
    );
    const { category_id: categoryId, variant_id: variantId } = product.rows[0]!;
    const reduced = {
      country: 'DE',
      name: 'Reduced VAT 7%',
      rate_bp: 700,
      product_category_id: categoryId,
    };
    expect((await storeStaff.post(path, reduced)).status).toBe(403);
    const created = await storeAdmin.post(path, reduced);
    expect(created.status).toBe(201);
    spec.assertSchema('TaxRate', created.body);
    expect(created.body).toMatchObject({ ...reduced, region: null });

    // the identity is the database's (0201, NULLS NOT DISTINCT): a second row is 409 naming the existing one
    const twice = await storeAdmin.post(path, { ...reduced, name: 'again' });
    expect(twice.status).toBe(409);
    spec.assertSchema('Error', twice.body);
    expect(twice.body.details).toEqual({ tax_rate_id: created.body.id });
    const countryWide = await storeAdmin.post(path, { country: 'DE', name: 'dup', rate_bp: 1900 });
    expect(countryWide.status).toBe(409); // NULL region + NULL category counts as a value
    expect(countryWide.body.details.tax_rate_id).toBe(
      list.body.items.find((r: { country: string }) => r.country === 'DE').id,
    );
    // a category of another store, a bad body
    const foreign = await db.owner.query<{ id: string }>(
      `SELECT id FROM product_category WHERE store_id = $1 LIMIT 1`,
      [B],
    );
    const notOurs = await storeAdmin.post(path, {
      ...reduced,
      product_category_id: foreign.rows[0]!.id,
    });
    expect(notOurs.status).toBe(400);
    expect(notOurs.body.details).toEqual({
      product_category_id: 'a product category of this store',
    });
    expect((await storeAdmin.post(path, { country: 'DE', name: 'x', rate_bp: 10001 })).status).toBe(
      400,
    );
    expect((await storeAdmin.post(path, { ...reduced, country: 'XX', extra: 1 })).status).toBe(400);

    // a Store API cart to DE prices the line at the new rate (category over store-wide), through the provider
    const cart = await storeApi.post('/store/carts', { country: 'DE' });
    expect(cart.status).toBe(201);
    const withLine = await storeApi.post(`/store/carts/${cart.body.id}/line-items`, {
      variant_id: variantId,
      quantity: 2,
    });
    expect(withLine.status).toBe(200);
    const line = withLine.body.items.find(
      (l: { variant_id: string }) => l.variant_id === variantId,
    );
    const base = line.subtotal.amount_minor - line.discount.amount_minor;
    expect(line.tax.amount_minor).toBe(taxOn(base, 700));

    // update: name and rate only; the next mutation re-prices the cart
    const patched = await put('seed-store-admin', 'patch', `${path}/${created.body.id}`, {
      rate_bp: 500,
    });
    expect(patched.status).toBe(200);
    spec.assertSchema('TaxRate', patched.body);
    expect(patched.body).toMatchObject({ id: created.body.id, rate_bp: 500, name: reduced.name });
    expect((await put('seed-store-admin', 'patch', `${path}/${created.body.id}`, {})).status).toBe(
      400,
    );
    expect(
      (await put('seed-store-admin', 'patch', `${path}/${created.body.id}`, { country: 'NL' }))
        .status,
    ).toBe(400);
    expect(
      (await put('seed-store-staff', 'patch', `${path}/${created.body.id}`, { rate_bp: 1 })).status,
    ).toBe(403);

    // delete: the extra DE row goes (204); BE's only row of an ACTIVE store cannot (409); unknown → 404
    expect((await put('seed-store-admin', 'delete', `${path}/${created.body.id}`)).status).toBe(
      204,
    );
    expect((await put('seed-store-admin', 'delete', `${path}/${created.body.id}`)).status).toBe(
      404,
    );
    const be = list.body.items.find((r: { country: string }) => r.country === 'BE');
    const guarded = await put('seed-store-admin', 'delete', `${path}/${be.id}`);
    expect(guarded.status).toBe(409);
    expect(guarded.body.details).toEqual({ country: 'BE', reason: 'last_rate_of_market_country' });
    // another store's rate through brand A's path is not found (the row is not brand A's)
    const bRate = await db.owner.query<{ id: string }>(
      `SELECT id FROM tax_rate WHERE store_id = $1 LIMIT 1`,
      [B],
    );
    expect((await put('seed-store-admin', 'delete', `${path}/${bRate.rows[0]!.id}`)).status).toBe(
      404,
    );

    // every write: an audit row and one store.updated (changed_fields: [tax_rates]) without any rate in it
    const updates = await db.owner.query<{ payload: { changed_fields: string[] } }>(
      `SELECT payload FROM outbox WHERE topic = 'store.updated' AND aggregate_id = $1
         AND payload->'changed_fields' = '["tax_rates"]'::jsonb`,
      [A],
    );
    expect(updates.rows).toHaveLength(3); // create, update, delete
    expect(JSON.stringify(updates.rows)).not.toContain('700');
    const audit = await db.owner.query<{ action: string }>(
      `SELECT action FROM audit_log WHERE entity_id = $1 ORDER BY created_at`,
      [created.body.id],
    );
    expect(audit.rows.map((r) => r.action)).toEqual([
      'tax_rate.create',
      'tax_rate.update',
      'tax_rate.delete',
    ]);
  });
});

describe('readiness with tax rates (#520): the seeded stores stay ready', () => {
  it('every seeded store has a tax rate for each of its market countries', async () => {
    const hq = organizationClient({ organizationId: SEED_IDS.organization });
    const registered = { hasStoreObject: async () => true, ensureStoreObject: async () => {} };
    for (const id of [A, B, SEED_IDS.stores.brandC, SEED_IDS.stores.brandD]) {
      const readiness = await hq.transaction(async (tx) => {
        const s = await tx.query<{
          id: string;
          code: string;
          settings: Record<string, unknown>;
          legal_entity_id: string;
          default_country: string;
          default_currency: string;
        }>(
          'SELECT id, code, settings, legal_entity_id, default_country, default_currency FROM store WHERE id = $1',
          [id],
        );
        return {
          markets: await marketCountries(tx, s.rows[0]!),
          ...(await storeReadiness(tx, s.rows[0]!, registered)),
        };
      });
      expect(readiness.missing).toEqual([]);
      expect(readiness.missing_tax_countries).toEqual([]);
      expect(readiness.missing_shipping_countries).toEqual([]); // #809: every seeded market can be shipped to
      expect(readiness.payment_methods).toContain('invoice'); // #839: the seed allows invoice for A–D
      expect(readiness.markets.length).toBeGreaterThan(0);
    }
  });
});

describe('listOrders customer_id (CONTRACT CHANGE #569)', () => {
  const guest = { id: null, type: 'customer' as const, requestId: 'req-admin-569' };
  const C = {
    a1: '00000000-0000-4000-8000-00000000a569',
    a2: '00000000-0000-4000-8000-00000000b569',
    b1: '00000000-0000-4000-8000-00000000c569',
  };
  const ids: Record<string, string[]> = { a1: [], a2: [], b1: [] };

  /** One placed order in `storeId` (cart + checkout modules), then linked to `customerId` by the owner role. */
  async function placeFor(storeId: string, currency: string, country: string, customerId: string) {
    const client = tenantClient({ organizationId: SEED_IDS.organization, storeIds: [storeId] });
    const channel = await client.query<{ id: string }>(
      `SELECT id FROM sales_channel WHERE store_id = $1 AND code = 'web'`,
      [storeId],
    );
    const cart = await createCart(client, {
      organizationId: SEED_IDS.organization,
      storeId,
      salesChannelId: channel.rows[0]!.id,
    });
    const variant = await client.query<{ id: string }>(
      `SELECT v.id FROM product_variant v JOIN product p ON p.id = v.product_id AND p.status = 'published'
       JOIN price pr ON pr.variant_id = v.id AND pr.currency = $2 AND pr.min_quantity = 1
       JOIN inventory_level il ON il.stock_item_id = v.stock_item_id AND il.available >= 5
       WHERE v.store_id = $1 ORDER BY v.sku DESC LIMIT 1`,
      [storeId, currency],
    );
    await addLineItem(client, cart.id, { variant_id: variant.rows[0]!.id, quantity: 1 });
    const option = await client.query<{ id: string }>(
      `SELECT id FROM shipping_option WHERE store_id = $1 AND code = 'standard'`,
      [storeId],
    );
    const address = {
      first_name: 'Order',
      last_name: 'Filter',
      line1: 'Main Street 1',
      city: country === 'GB' ? 'London' : 'Amsterdam',
      postal_code: country === 'GB' ? 'N1 9GU' : '1015 CJ',
      country,
    };
    await updateCart(client, cart.id, {
      email: `filter-569@example.com`,
      shipping_address: address,
      billing_address: address,
      shipping_option_id: option.rows[0]!.id,
    });
    await createPaymentSession(client, cart.id, { provider: 'manual' });
    const { order } = await completeCart(client, {
      cartId: cart.id,
      idempotencyKey: `admin-569-${cart.id}`,
      actor: guest,
    });
    await db.owner.query(`UPDATE "order" SET customer_id = $2 WHERE id = $1`, [
      order.id,
      customerId,
    ]);
    return order.id;
  }

  beforeAll(async () => {
    for (const [key, storeId] of [
      ['a1', A],
      ['a2', A],
      ['b1', B],
    ] as const) {
      await db.owner.query(
        `INSERT INTO customer (id, organization_id, store_id, email, status)
         VALUES ($1, $2, $3, $4, 'registered')`,
        [C[key], SEED_IDS.organization, storeId, `customer-569-${key}@example.com`],
      );
    }
    ids.a1!.push(await placeFor(A, 'EUR', 'NL', C.a1), await placeFor(A, 'EUR', 'NL', C.a1));
    ids.a2!.push(await placeFor(A, 'EUR', 'NL', C.a2));
    ids.b1!.push(await placeFor(B, 'GBP', 'GB', C.b1));
    // one of a1's two orders is cancelled, so the filter can be combined with `status`
    await db.owner.query(`UPDATE "order" SET status = 'cancelled' WHERE id = $1`, [ids.a1![1]]);
  }, 120_000);

  const orderIds = (body: { items: { id: string }[] }) => body.items.map((o) => o.id).sort();

  it('returns only that customer’s orders, combines with status, an unknown uuid is an empty page', async () => {
    const mine = await storeStaff.get(`/admin/stores/${A}/orders?customer_id=${C.a1}&limit=100`);
    expect(mine.status).toBe(200);
    spec.assertPage('OrderSummary', mine.body);
    expect(orderIds(mine.body)).toEqual([...ids.a1!].sort());
    expect(mine.body.total).toBe(2);
    expect(
      orderIds((await storeStaff.get(`/admin/stores/${A}/orders?customer_id=${C.a2}`)).body),
    ).toEqual(ids.a2);

    const cancelled = await storeStaff.get(
      `/admin/stores/${A}/orders?customer_id=${C.a1}&status=cancelled`,
    );
    expect(orderIds(cancelled.body)).toEqual([ids.a1![1]]);
    const confirmed = await storeStaff.get(
      `/admin/stores/${A}/orders?customer_id=${C.a1}&status=confirmed`,
    );
    expect(orderIds(confirmed.body)).toEqual([ids.a1![0]]);

    const unknown = await storeStaff.get(
      `/admin/stores/${A}/orders?customer_id=00000000-0000-4000-8000-00000000dead`,
    );
    expect(unknown.status).toBe(200);
    expect(unknown.body).toMatchObject({ total: 0, items: [] });
  });

  it('a customer of another store finds nothing — RLS, not only the WHERE — and a malformed value is 400', async () => {
    // through the HTTP route: brand A's path, brand B's customer
    const foreign = await storeStaff.get(`/admin/stores/${A}/orders?customer_id=${C.b1}`);
    expect(foreign.status).toBe(200);
    expect(foreign.body).toMatchObject({ total: 0, items: [] });
    // the same query with the WHERE pointed at brand B, on a client scoped to brand A only: row security hides it
    const scopedToA = tenantClient({ organizationId: SEED_IDS.organization, storeIds: [A] });
    expect((await listAdminOrders(scopedToA, B, { customer_id: C.b1 })).total).toBe(0);
    // … while brand B's own scope sees it (the fixture is real)
    const scopedToB = tenantClient({ organizationId: SEED_IDS.organization, storeIds: [B] });
    expect(
      (await listAdminOrders(scopedToB, B, { customer_id: C.b1 })).items.map((o) => o.id),
    ).toEqual(ids.b1);

    const bad = await storeStaff.get(`/admin/stores/${A}/orders?customer_id=not-a-uuid`);
    expect(bad.status).toBe(400);
    spec.assertSchema('Error', bad.body);
    expect(bad.body).toMatchObject({ code: 'validation_error', details: { customer_id: 'uuid' } });
  });
});

describe('draftProductCopy (#608, CONTRACT CHANGE #664): POST …/products/{productId}/copy-drafts', () => {
  let restore: CopyDraftGatewayFactory;
  const useFake = (
    env: NodeJS.ProcessEnv,
    limits?: { monthlyTokens: number; perMinute: number },
  ) => {
    const transport = createFakeTransport(() => ({
      text: JSON.stringify({ description: 'Pure linen.', bullets: ['100% linen', '50 x 70 cm'] }),
    }));
    const limiter = createMemoryLimiter();
    const audit = createMemoryAuditSink();
    setCopyDraftGatewayFactory((ctx) =>
      createAiGateway({
        ...ctx,
        purpose: 'drafting',
        transport,
        limiter,
        audit,
        env,
        ...(limits ? { limits } : {}),
      }),
    );
    return { transport, audit };
  };
  const productOf = async (storeId: string) =>
    (
      await db.owner.query<{ id: string }>(
        `SELECT id FROM product WHERE store_id = $1 ORDER BY handle LIMIT 1`,
        [storeId],
      )
    ).rows[0]!.id;

  beforeAll(() => {
    restore = setCopyDraftGatewayFactory(() => {
      throw new Error('no test may reach the real gateway');
    });
  });
  afterAll(() => {
    setCopyDraftGatewayFactory(restore);
  });

  it('store staff gets a draft (spec shape) that is never saved; viewer-only roles 403; 400 / 404', async () => {
    const { transport, audit } = useFake({ AI_ENABLED: '1' });
    const product = await productOf(A);
    const path = `/admin/stores/${A}/products/${product}/copy-drafts`;
    const before = (await storeStaff.get(`/admin/stores/${A}/products/${product}`)).body;

    const res = await storeStaff.post(path, {
      locale: 'de-DE',
      fields: ['description', 'bullets'],
    });
    expect(res.status).toBe(200);
    spec.assertSchema('ProductCopyDraft', res.body);
    expect(res.body).toMatchObject({
      product_id: product,
      locale: 'de-DE',
      draft: { description: 'Pure linen.', bullets: ['100% linen', '50 x 70 cm'] },
      model: 'claude-sonnet-5-5',
      template: { id: 'product-copy-draft', version: 2 },
    });
    expect(transport.calls).toHaveLength(1);
    expect(audit.records).toHaveLength(1);
    expect((await storeStaff.get(`/admin/stores/${A}/products/${product}`)).body).toEqual(before);

    expect((await analyst.post(path, { locale: 'de-DE', fields: ['description'] })).status).toBe(
      403,
    );
    expect(
      (
        await request(app)
          .post(path)
          .send({ locale: 'de-DE', fields: ['description'] })
      ).status,
    ).toBe(401);
    expect((await storeStaff.post(path, { locale: 'de-DE', fields: [] })).status).toBe(400);
    expect(
      (await storeStaff.post(path, { locale: 'de-DE', fields: ['description'], extra: 1 })).status,
    ).toBe(400);
    expect((await storeStaff.post(path, { locale: 'ja-JP', fields: ['description'] })).status).toBe(
      400,
    );
    const foreign = await storeStaff.post(
      `/admin/stores/${A}/products/${await productOf(B)}/copy-drafts`,
      {
        locale: 'en-GB',
        fields: ['description'],
      },
    );
    expect(foreign.status).toBe(404);
    expect(transport.calls).toHaveLength(1); // none of the refused requests reached the model
  });

  it('the typed results: 503 ai_disabled, 429 ai_rate_limited with Retry-After, 502 ai_invalid_draft', async () => {
    const product = await productOf(A);
    const path = `/admin/stores/${A}/products/${product}/copy-drafts`;
    useFake({ AI_ENABLED: '0' });
    const off = await storeStaff.post(path, { locale: 'de-DE', fields: ['description'] });
    expect(off.status).toBe(503);
    spec.assertSchema('Error', off.body);
    expect(off.body.code).toBe('ai_disabled');

    useFake({ AI_ENABLED: '1' }, { monthlyTokens: 1_000_000, perMinute: 1 });
    expect((await storeStaff.post(path, { locale: 'de-DE', fields: ['description'] })).status).toBe(
      200,
    );
    const limited = await storeStaff.post(path, { locale: 'de-DE', fields: ['description'] });
    expect(limited.status).toBe(429);
    expect(limited.headers['retry-after']).toBe('60');
    expect(limited.body).toMatchObject({
      code: 'ai_rate_limited',
      details: { limit_per_minute: 1 },
    });

    useFake({ AI_ENABLED: '1' });
    const noTitle = await storeStaff.post(path, { locale: 'de-DE', fields: ['title'] });
    expect(noTitle.status).toBe(502);
    expect(noTitle.body).toMatchObject({
      code: 'ai_invalid_draft',
      details: { reason: 'missing_fields', missing: ['title'] },
    });
  });
});
