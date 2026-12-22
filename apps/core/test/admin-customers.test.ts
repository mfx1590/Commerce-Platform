// Admin API customer routes (#414, Admin API 0.4.11): list / get / update / addresses / groups through the full
// middleware chain with dev tokens (role_assignment stub), spec-validated responses, tenant isolation.
import express from 'express';
import request from 'supertest';
import { SEED_IDS, seed } from '@platform/db';
import { createTestDatabase, type TestDatabase } from '@platform/db/testing';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { adminNotFound, coreErrorHandler, DevTokenVerifier } from '../src/http';
import { closePool, initDb, tenantClient } from '../src/lib/db';
import {
  buildCustomerExport,
  customerEmailHash,
  customersAdminRouter,
} from '../src/modules/customers';
import { inMemoryStoreRegistrar } from '../src/modules/registry';
import { mountCoreMiddleware } from '../src/server';
import { specValidator } from './helpers/openapi';

const ORG = SEED_IDS.organization;
const A = SEED_IDS.stores.brandA;
const B = SEED_IDS.stores.brandB;
const spec = specValidator('admin-api.yaml');

// test-only rows (uuids in a range nothing else uses)
const JANE = '50000000-0000-4000-8000-000000000001'; // brand-a, registered, VIP
const JOHN = '50000000-0000-4000-8000-000000000002'; // brand-a, guest
const BOB = '50000000-0000-4000-8000-000000000003'; // brand-b
const VIP_A = '50000000-0000-4000-8000-000000000101';
const VIP_B = '50000000-0000-4000-8000-000000000102';
const A_ONLY_ADMIN = '50000000-0000-4000-8000-000000000201';

let db: TestDatabase;
let app: express.Express;

const as = (subject: string) => ({
  get: (path: string) => request(app).get(path).set('Authorization', `Bearer dev:${subject}`),
  patch: (path: string, body?: unknown) =>
    request(app).patch(path).set('Authorization', `Bearer dev:${subject}`).send(body),
});
const support = as('seed-support');
const storeAdmin = as('seed-store-admin');
const storeStaff = as('seed-store-staff');
const analyst = as('seed-analyst');
const aOnlyAdmin = as('test-a-only-admin');

beforeAll(async () => {
  db = await createTestDatabase('core_admin_customers');
  await seed(db.owner, { productsPerStore: 1, log: () => {} });
  await db.owner.query(
    `INSERT INTO customer_group (id, organization_id, store_id, code, name) VALUES
       ($1, $3, $4, 'vip', 'VIP'), ($2, $3, $5, 'vip', 'VIP')`,
    [VIP_A, VIP_B, ORG, A, B],
  );
  await db.owner.query(
    `INSERT INTO customer (id, organization_id, store_id, email, first_name, last_name, phone, status, customer_group_id, consent, created_at)
     VALUES ($1, $4, $5, 'jane@example.com', 'Jane', 'Doe', '+31600000001', 'registered', $7,
             '{"marketing_email": {"granted": true, "source": "storefront"}}', now() - interval '2 days'),
            ($2, $4, $5, 'john@example.com', 'John', 'Smith', NULL, 'guest', NULL, '{}', now() - interval '1 day'),
            ($3, $4, $6, 'bob@example.com', 'Bob', 'Brown', NULL, 'registered', NULL, '{}', now())`,
    [JANE, JOHN, BOB, ORG, A, B, VIP_A],
  );
  await db.owner.query(
    `INSERT INTO customer_address (organization_id, store_id, customer_id, first_name, last_name, line1, city, postal_code, country, is_default_shipping, is_default_billing)
     VALUES ($1, $2, $3, 'Jane', 'Doe', 'Main 1', 'Amsterdam', '1011AA', 'NL', true, true),
            ($1, $2, $3, 'Jane', 'Doe', 'Side 2', 'Utrecht', '3511AA', 'NL', false, false)`,
    [ORG, A, JANE],
  );
  // a store admin of brand-a ONLY (the seeded one has both brands)
  await db.owner.query(
    `INSERT INTO staff_user (id, organization_id, keycloak_subject, email, display_name)
     VALUES ($1, $2, 'test-a-only-admin', 'a-only@example.com', 'A only')`,
    [A_ONLY_ADMIN, ORG],
  );
  await db.owner.query(
    `INSERT INTO role_assignment (organization_id, staff_user_id, relation, object_type, object_id)
     VALUES ($1, $2, 'store_admin', 'store', $3)`,
    [ORG, A_ONLY_ADMIN, A],
  );

  process.env.CORE_DEV_TOKENS = '1';
  process.env.CORE_ORGANIZATION_ID = ORG;
  await initDb({ connectionString: db.app.options.connectionString! });
  app = express();
  mountCoreMiddleware(app, new DevTokenVerifier(), { storeRegistrar: inMemoryStoreRegistrar() });
  // #471: the module's own Admin router (mounted in production through src/http/module-routers.ts, window 1)
  app.use(customersAdminRouter());
  app.use('/admin', adminNotFound);
  app.use(coreErrorHandler);
}, 180_000);

afterAll(async () => {
  await closePool();
  await db?.drop();
});

describe('listCustomers / getCustomer (#414)', () => {
  it('support lists a store’s customers as a contract Page, newest first by default', async () => {
    const res = await support.get(`/admin/stores/${A}/customers`);
    expect(res.status).toBe(200);
    spec.assertPage('Customer', res.body);
    expect(res.body).toMatchObject({ page: 1, limit: 20, total: 2 });
    expect(res.body.items.map((c: { id: string }) => c.id)).toEqual([JOHN, JANE]);
    expect(res.body.items[1]).toMatchObject({
      email: 'jane@example.com',
      status: 'registered',
      customer_group_id: VIP_A,
      consent: { marketing_email: { granted: true } },
    });
  });

  it('filters by q (email or name, case-insensitive) and group_id; sorts and pages; 400 on bad params', async () => {
    expect(
      (await support.get(`/admin/stores/${A}/customers?q=SMITH`)).body.items.map(
        (c: { id: string }) => c.id,
      ),
    ).toEqual([JOHN]);
    expect((await support.get(`/admin/stores/${A}/customers?q=jane@`)).body.total).toBe(1);
    expect((await support.get(`/admin/stores/${A}/customers?q=50%25`)).body.total).toBe(0); // % is literal
    expect(
      (await support.get(`/admin/stores/${A}/customers?group_id=${VIP_A}`)).body.items.map(
        (c: { id: string }) => c.id,
      ),
    ).toEqual([JANE]);
    const byName = await support.get(
      `/admin/stores/${A}/customers?sort=last_name&order=asc&limit=1&page=2`,
    );
    expect(byName.body).toMatchObject({ page: 2, limit: 1, total: 2 });
    expect(byName.body.items.map((c: { id: string }) => c.id)).toEqual([JOHN]); // Doe, then Smith
    const bad = await support.get(`/admin/stores/${A}/customers?sort=phone&group_id=x`);
    expect(bad.status).toBe(400);
    expect(Object.keys(bad.body.details).sort()).toEqual(['group_id', 'sort']);
  });

  it('getCustomer: 200 Customer; another store’s customer through this store’s path is a 404', async () => {
    const res = await support.get(`/admin/stores/${A}/customers/${JANE}`);
    expect(res.status).toBe(200);
    spec.assertSchema('Customer', res.body);
    expect((await support.get(`/admin/stores/${A}/customers/${BOB}`)).status).toBe(404);
    expect((await support.get(`/admin/stores/${A}/customers/not-a-uuid`)).status).toBe(400);
  });

  it('permissions: support and store_admin read; store_staff and analyst get 403; a brand-a admin cannot reach brand-b', async () => {
    expect((await storeAdmin.get(`/admin/stores/${A}/customers`)).status).toBe(200);
    expect((await storeStaff.get(`/admin/stores/${A}/customers`)).status).toBe(403);
    expect((await analyst.get(`/admin/stores/${A}/customers/${JANE}`)).status).toBe(403);
    expect((await aOnlyAdmin.get(`/admin/stores/${A}/customers`)).status).toBe(200);
    expect((await aOnlyAdmin.get(`/admin/stores/${B}/customers`)).status).toBe(403);
    expect((await aOnlyAdmin.get(`/admin/stores/${B}/customers/${BOB}`)).status).toBe(403);
  });
});

describe('listCustomerAddresses / listCustomerGroups (#414)', () => {
  it('addresses: defaults first, contract shape; 404 for another store’s customer', async () => {
    const res = await support.get(`/admin/stores/${A}/customers/${JANE}/addresses`);
    expect(res.status).toBe(200);
    expect(res.body.items).toHaveLength(2);
    expect(res.body.items[0]).toMatchObject({
      line1: 'Main 1',
      is_default_shipping: true,
      is_default_billing: true,
    });
    for (const a of res.body.items) spec.assertSchema('Address', a);
    expect((await support.get(`/admin/stores/${A}/customers/${BOB}/addresses`)).status).toBe(404);
  });

  it('groups: viewer may list, only this store’s', async () => {
    const res = await analyst.get(`/admin/stores/${A}/customer-groups`);
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ items: [{ id: VIP_A, code: 'vip', name: 'VIP' }] });
  });
});

describe('updateCustomer (#414)', () => {
  const events = async (id: string) =>
    (
      await db.owner.query<{ topic: string; payload: Record<string, unknown> }>(
        `SELECT topic, payload FROM outbox WHERE aggregate_id = $1 ORDER BY seq`,
        [id],
      )
    ).rows;

  it('names, phone, group and status: one customer.updated with the sorted fields, no PII in audit or event', async () => {
    const res = await support.patch(`/admin/stores/${A}/customers/${JANE}`, {
      first_name: ' Janet ',
      phone: '',
      customer_group_id: null,
      status: 'disabled',
    });
    expect(res.status).toBe(200);
    spec.assertSchema('Customer', res.body);
    expect(res.body).toMatchObject({
      first_name: 'Janet',
      phone: null,
      customer_group_id: null,
      status: 'disabled',
    });

    const ev = await events(JANE);
    expect(ev.map((e) => e.topic)).toEqual(['customer.updated']);
    expect(ev[0]!.payload).toMatchObject({
      customer_id: JANE,
      email_hash: customerEmailHash('jane@example.com'),
      status: 'disabled',
      customer_group_id: null,
      marketing_consent: true,
      changed_fields: ['customer_group_id', 'first_name', 'phone', 'status'],
    });
    const audit = await db.owner.query(
      `SELECT action, before, after FROM audit_log WHERE entity_id = $1`,
      [JANE],
    );
    const text = JSON.stringify(audit.rows) + JSON.stringify(ev);
    for (const pii of ['jane@example.com', 'Janet', 'Jane', '+31600000001'])
      expect(text).not.toContain(pii);

    // the same patch again changes nothing and writes nothing
    await support.patch(`/admin/stores/${A}/customers/${JANE}`, {
      first_name: 'Janet',
      status: 'disabled',
    });
    expect(await events(JANE)).toHaveLength(1);
  });

  it('group of another store is a 400; a guest has no account to (dis)able (400); unknown / foreign customer 404; analyst 403', async () => {
    const foreignGroup = await support.patch(`/admin/stores/${A}/customers/${JOHN}`, {
      customer_group_id: VIP_B,
    });
    expect(foreignGroup.status).toBe(400);
    expect(foreignGroup.body.details).toEqual({ customer_group_id: 'not a group of this store' });
    expect(
      (await support.patch(`/admin/stores/${A}/customers/${JOHN}`, { status: 'registered' }))
        .status,
    ).toBe(400);
    expect(
      (await support.patch(`/admin/stores/${A}/customers/${BOB}`, { first_name: 'X' })).status,
    ).toBe(404);
    expect(
      (await support.patch(`/admin/stores/${A}/customers/${JOHN}`, { status: 'erased' })).status,
    ).toBe(400); // schema enum
    expect(
      (await analyst.patch(`/admin/stores/${A}/customers/${JOHN}`, { first_name: 'X' })).status,
    ).toBe(403);
    expect(await events(JOHN)).toEqual([]);
  });
});

describe('eraseCustomer / buildCustomerExport (#414, GDPR)', () => {
  const ERIN = '50000000-0000-4000-8000-000000000011'; // brand-a, identity shared with brand-b's Erin
  const ERIN_B = '50000000-0000-4000-8000-000000000012'; // brand-b, same person
  const OLLIE = '50000000-0000-4000-8000-000000000013'; // brand-a, identity only here
  const SHARED_ID = '50000000-0000-4000-8000-000000000301';
  const OWN_ID = '50000000-0000-4000-8000-000000000302';
  const post = (subject: string, path: string) =>
    request(app).post(path).set('Authorization', `Bearer dev:${subject}`).send({});
  const clientFor = (storeId: string) => tenantClient({ organizationId: ORG, storeIds: [storeId] });

  /** One placed order for a customer, with one line (a fixture: money columns only, no checkout). */
  async function order(storeId: string, customerId: string, email: string): Promise<string> {
    const channel = await db.owner.query<{ id: string }>(
      'SELECT id FROM sales_channel WHERE store_id = $1 ORDER BY code LIMIT 1',
      [storeId],
    );
    const addr = JSON.stringify({
      first_name: 'E',
      last_name: 'R',
      line1: 'Main 1',
      city: 'Amsterdam',
      postal_code: '1011AA',
      country: 'NL',
    });
    const o = await db.owner.query<{ id: string }>(
      `INSERT INTO "order" (organization_id, store_id, sales_channel_id, customer_id, email, currency, locale,
                            shipping_address, billing_address, subtotal_minor, total_minor)
       VALUES ($1, $2, $3, $4, $5, 'EUR', 'en-GB', $6, $6, 2500, 2500) RETURNING id`,
      [ORG, storeId, channel.rows[0]!.id, customerId, email, addr],
    );
    await db.owner.query(
      `INSERT INTO order_line_item (organization_id, store_id, order_id, sku, title, variant_title, quantity,
                                    unit_price_minor, total_minor)
       VALUES ($1, $2, $3, 'TEE-M', 'Tee', 'M', 1, 2500, 2500)`,
      [ORG, storeId, o.rows[0]!.id],
    );
    return o.rows[0]!.id;
  }

  beforeAll(async () => {
    await db.owner.query(
      'INSERT INTO customer_identity (id, organization_id, email_hash) VALUES ($1, $3, $4), ($2, $3, $5)',
      [
        SHARED_ID,
        OWN_ID,
        ORG,
        customerEmailHash('erin@example.com'),
        customerEmailHash('ollie@example.com'),
      ],
    );
    await db.owner.query(
      `INSERT INTO customer (id, organization_id, store_id, identity_id, keycloak_subject, email, first_name,
                             last_name, phone, status, consent, metadata)
       VALUES ($1, $4, $5, $7, 'kc-erin', 'erin@example.com', 'Erin', 'Rae', '+31611111111', 'registered',
               '{"marketing_email": {"granted": true}}', '{"tags": ["vip"]}'),
              ($2, $4, $6, $7, 'kc-erin', 'erin@example.com', 'Erin', 'Rae', NULL, 'registered', '{}', '{}'),
              ($3, $4, $5, $8, NULL, 'ollie@example.com', 'Ollie', 'Oak', NULL, 'guest', '{}', '{}')`,
      [ERIN, ERIN_B, OLLIE, ORG, A, B, SHARED_ID, OWN_ID],
    );
    await db.owner.query(
      `INSERT INTO customer_address (organization_id, store_id, customer_id, first_name, last_name, line1, city,
                                     postal_code, country, is_default_shipping, is_default_billing)
       VALUES ($1, $2, $3, 'Erin', 'Rae', 'Canal 9', 'Amsterdam', '1015AA', 'NL', true, true),
              ($1, $4, $5, 'Erin', 'Rae', 'Other 3', 'Rotterdam', '3011AA', 'NL', true, true)`,
      [ORG, A, ERIN, B, ERIN_B],
    );
  });

  it('export: only that customer in that store — the record, addresses, consent and orders with lines', async () => {
    const mine = await order(A, ERIN, 'erin@example.com');
    await order(B, ERIN_B, 'erin@example.com'); // the same person in brand-b: never in brand-a's export
    await order(A, OLLIE, 'ollie@example.com'); // another customer of the same store: never in Erin's export
    const bundle = await buildCustomerExport(clientFor(A), A, ERIN);
    expect(bundle).toMatchObject({
      format: 'customer-export/v1',
      store_id: A,
      customer: { id: ERIN, email: 'erin@example.com', first_name: 'Erin', phone: '+31611111111' },
      consent: { marketing_email: { granted: true } },
    });
    expect(bundle.addresses.map((a) => a.line1)).toEqual(['Canal 9']);
    expect(bundle.orders.map((o) => o.id)).toEqual([mine]);
    expect(bundle.orders[0]).toMatchObject({
      total_minor: 2500,
      lines: [{ sku: 'TEE-M', quantity: 1, total_minor: 2500 }],
    });
    const text = JSON.stringify(bundle);
    expect(text).not.toContain('Other 3');
    expect(text).not.toContain('ollie@example.com');
    // through brand-b's client the brand-a customer does not exist
    await expect(buildCustomerExport(clientFor(B), B, ERIN)).rejects.toMatchObject({
      code: 'not_found',
    });
  });

  it('erase (store_admin, 202): no PII left; orders kept; one customer.erased; replay is a no-op', async () => {
    expect((await post('seed-support', `/admin/stores/${A}/customers/${ERIN}/erase`)).status).toBe(
      403,
    );
    const res = await post('seed-store-admin', `/admin/stores/${A}/customers/${ERIN}/erase`);
    expect(res.status).toBe(202);
    expect(res.text).toBe('');

    const row = (await db.owner.query('SELECT * FROM customer WHERE id = $1', [ERIN])).rows[0];
    expect(row).toMatchObject({
      status: 'erased',
      email: `erased+${ERIN}@invalid`,
      first_name: null,
      last_name: null,
      phone: null,
      // the erasure tombstone (#470 / #482): the opaque IdP id stays so the same login is a 401 everywhere
      keycloak_subject: 'kc-erin',
      identity_id: null,
      consent: {},
      metadata: {},
    });
    const addresses = await db.owner.query(
      'SELECT 1 FROM customer_address WHERE customer_id = $1',
      [ERIN],
    );
    expect(addresses.rowCount).toBe(0);
    // the identity is still used by brand-b's Erin: unlinked here, kept there
    const shared = await db.owner.query('SELECT 1 FROM customer_identity WHERE id = $1', [
      SHARED_ID,
    ]);
    expect(shared.rowCount).toBe(1);
    const other = await db.owner.query('SELECT identity_id FROM customer WHERE id = $1', [ERIN_B]);
    expect(other.rows[0].identity_id).toBe(SHARED_ID);
    // orders untouched and still linked by customer id (legal retention, decision A)
    const orders = await db.owner.query(
      'SELECT email, total_minor FROM "order" WHERE customer_id = $1',
      [ERIN],
    );
    expect(orders.rows).toEqual([{ email: 'erin@example.com', total_minor: '2500' }]);

    const ev = await db.owner.query<{ topic: string; payload: Record<string, unknown> }>(
      'SELECT topic, payload FROM outbox WHERE aggregate_id = $1 ORDER BY seq',
      [ERIN],
    );
    expect(ev.rows.map((e) => e.topic)).toEqual(['customer.erased']);
    // v2 (#580): the hash of the e-mail as it was ('erin@example.com'), computed before the tombstone
    expect(ev.rows[0]!.payload).toEqual({
      customer_id: ERIN,
      identity_id: SHARED_ID,
      email_hash: customerEmailHash('erin@example.com'),
      erased_at: expect.any(String),
    });
    expect(ev.rows[0]!.payload.email_hash).not.toBe(customerEmailHash(`erased+${ERIN}@invalid`));
    const audit = await db.owner.query('SELECT action, after FROM audit_log WHERE entity_id = $1', [
      ERIN,
    ]);
    expect(audit.rows).toEqual([
      {
        action: 'customer.erase',
        after: {
          status: 'erased',
          addresses_deleted: 1,
          consents_deleted: 0,
          exports_deleted: 0,
          // #922: the free-text cancel notes on the customer's orders (none here); the orders themselves stay
          order_cancel_notes_erased: 0,
          identity_unlinked: true,
          identity_deleted: false,
        },
      },
    ]);
    const written = JSON.stringify(audit.rows) + JSON.stringify(ev.rows);
    for (const pii of ['erin@example.com', 'Erin', 'Rae', '+31611111111', 'kc-erin'])
      expect(written).not.toContain(pii);

    // replay: 202, nothing more written; the erased record stays readable, not updatable, not exportable
    expect(
      (await post('seed-store-admin', `/admin/stores/${A}/customers/${ERIN}/erase`)).status,
    ).toBe(202);
    const events = await db.owner.query('SELECT 1 FROM outbox WHERE aggregate_id = $1', [ERIN]);
    expect(events.rowCount).toBe(1);
    const read = await support.get(`/admin/stores/${A}/customers/${ERIN}`);
    expect(read.status).toBe(200);
    spec.assertSchema('Customer', read.body);
    expect(read.body).toMatchObject({
      status: 'erased',
      email: `erased+${ERIN}@invalid`,
      first_name: null,
    });
    expect(
      (await support.patch(`/admin/stores/${A}/customers/${ERIN}`, { first_name: 'X' })).status,
    ).toBe(404);
    await expect(buildCustomerExport(clientFor(A), A, ERIN)).rejects.toMatchObject({
      code: 'not_found',
    });
  });

  it('erase deletes an identity nothing else references; a brand-a admin cannot erase in brand-b; unknown → 404', async () => {
    expect(
      (await post('seed-store-admin', `/admin/stores/${A}/customers/${OLLIE}/erase`)).status,
    ).toBe(202);
    const own = await db.owner.query('SELECT 1 FROM customer_identity WHERE id = $1', [OWN_ID]);
    expect(own.rowCount).toBe(0);
    expect(
      (await post('test-a-only-admin', `/admin/stores/${B}/customers/${ERIN_B}/erase`)).status,
    ).toBe(403);
    expect(
      (await post('seed-store-admin', `/admin/stores/${A}/customers/${ERIN_B}/erase`)).status,
    ).toBe(404);
    const untouched = await db.owner.query('SELECT status FROM customer WHERE id = $1', [ERIN_B]);
    expect(untouched.rows[0].status).toBe('registered');
  });
});

describe('getCustomerIdentity (#473, Admin API HQ-only, support on organization:hq)', () => {
  const PERSON = '50000000-0000-4000-8000-000000000401';
  const MERGED = '50000000-0000-4000-8000-000000000402';
  const P_A = '50000000-0000-4000-8000-000000000051';
  const P_B = '50000000-0000-4000-8000-000000000052';
  const owner = as('seed-owner');
  beforeAll(async () => {
    await db.owner.query(
      `INSERT INTO customer_identity (id, organization_id, email_hash, keycloak_subject, merged_into_id)
       VALUES ($1, $3, $4, 'kc-person', NULL), ($2, $3, $4, NULL, $1)`,
      [PERSON, MERGED, ORG, customerEmailHash('person@example.com')],
    );
    await db.owner.query(
      `INSERT INTO customer (id, organization_id, store_id, identity_id, keycloak_subject, email, status)
       VALUES ($1, $3, $4, $6, 'kc-person', 'person@example.com', 'registered'),
              ($2, $3, $5, $6, 'kc-person', 'person@example.com', 'registered')`,
      [P_A, P_B, ORG, A, B, PERSON],
    );
  });

  it("an HQ principal reads ids only — both brands' rows, never a hash, a subject or an email; a merged identity answers its target; unknown → 404", async () => {
    const res = await owner.get(`/admin/customer-identities/${PERSON}`);
    expect(res.status).toBe(200);
    expect(res.body).toEqual({
      id: PERSON,
      customers: [
        { store_id: A, customer_id: P_A },
        { store_id: B, customer_id: P_B },
      ].sort((x, y) => (x.store_id < y.store_id ? -1 : 1)),
    });
    for (const secret of [
      'person@example.com',
      'kc-person',
      customerEmailHash('person@example.com'),
    ]) {
      expect(JSON.stringify(res.body)).not.toContain(secret);
    }
    expect((await owner.get(`/admin/customer-identities/${MERGED}`)).body.id).toBe(PERSON);
    expect(
      (await owner.get('/admin/customer-identities/50000000-0000-4000-8000-0000000004ee')).status,
    ).toBe(404);
    expect((await owner.get('/admin/customer-identities/not-a-uuid')).status).toBe(400);
  });

  it('a store-scoped principal never reaches it (403), whatever the store; a per-store customer read names no other store and no other customer (identity_id itself stays on the Admin Customer shape by contract — an opaque id only the HQ read resolves; addendum question on #504)', async () => {
    expect((await aOnlyAdmin.get(`/admin/customer-identities/${PERSON}`)).status).toBe(403);
    const read = await support.get(`/admin/stores/${A}/customers/${P_A}`);
    expect(read.status).toBe(200);
    expect(JSON.stringify(read.body)).not.toContain(P_B);
    expect(JSON.stringify(read.body)).not.toContain(B);
    expect(JSON.stringify(read.body)).not.toContain('kc-person');
  });
});

describe('listCustomerExports / getCustomerExport (#472, Admin API 0.4.20)', () => {
  const NED = '50000000-0000-4000-8000-000000000041'; // brand-a, registered
  const NED_EVENT = '50000000-0000-4000-8000-0000000000a1';
  const READY = '50000000-0000-4000-8000-000000000e01';
  const EXPIRED = '50000000-0000-4000-8000-000000000e02';
  const PENDING = '50000000-0000-4000-8000-000000000e03';
  const bundle = {
    format: 'customer-export/v1',
    store_id: A,
    customer: { id: NED, email: 'ned@example.com' },
  };
  beforeAll(async () => {
    const { gzipSync } = await import('node:zlib');
    const { createHash } = await import('node:crypto');
    const gz = gzipSync(Buffer.from(JSON.stringify(bundle), 'utf8'));
    await db.owner.query(
      `INSERT INTO customer (id, organization_id, store_id, keycloak_subject, email, status)
       VALUES ($1, $2, $3, 'kc-ned', 'ned@example.com', 'registered')`,
      [NED, ORG, A],
    );
    await db.owner.query(
      `INSERT INTO customer_export (id, organization_id, store_id, customer_id, event_id, requested_by, requested_by_type,
         requested_at, status, reason, format, bundle, bundle_sha256, bundle_size, ready_at, expires_at, purged_at, created_at)
       VALUES ($1, $4, $5, $6, $7, $6, 'customer', '2026-10-01T10:00:00Z', 'ready', NULL, 'customer-export/v1', $8, $9, $10,
               '2026-10-01T10:05:00Z', '2026-10-31T10:05:00Z', NULL, '2026-10-01T10:00:00Z'),
              ($2, $4, $5, $6, gen_random_uuid(), $6, 'customer', '2026-09-01T10:00:00Z', 'expired', NULL, 'customer-export/v1', NULL, NULL, NULL,
               '2026-09-01T10:05:00Z', '2026-10-01T10:05:00Z', '2026-10-01T10:05:00Z', '2026-09-01T10:00:00Z'),
              ($3, $4, $5, $6, gen_random_uuid(), '00000000-0000-4000-8000-000000000044', 'staff', '2026-10-02T10:00:00Z', 'pending', NULL, NULL, NULL, NULL, NULL,
               NULL, NULL, NULL, '2026-10-02T10:00:00Z')`,
      [
        READY,
        EXPIRED,
        PENDING,
        ORG,
        A,
        NED,
        NED_EVENT,
        gz,
        createHash('sha256').update(gz).digest('hex'),
        gz.length,
      ],
    );
  });

  it('store_admin lists newest first with who asked; downloads the ready bundle as an attachment (audited, counted); pending 404; expired 410; support 403', async () => {
    const list = await storeAdmin.get(`/admin/stores/${A}/customers/${NED}/exports`);
    expect(list.status).toBe(200);
    expect(list.body.items.map((x: { id: string }) => x.id)).toEqual([PENDING, READY, EXPIRED]);
    expect(list.body.items[1]).toEqual({
      id: READY,
      status: 'ready',
      requested_at: '2026-10-01T10:00:00.000Z',
      ready_at: '2026-10-01T10:05:00.000Z',
      expires_at: '2026-10-31T10:05:00.000Z',
      size_bytes: expect.any(Number),
      reason: null,
      requested_by: NED,
      requested_by_type: 'customer',
      download_count: 0,
    });
    expect(JSON.stringify(list.body)).not.toContain('ned@example.com');

    const file = await storeAdmin.get(`/admin/stores/${A}/customers/${NED}/exports/${READY}`);
    expect(file.status).toBe(200);
    expect(file.headers['content-disposition']).toBe(
      `attachment; filename="customer-export-${READY}.json"`,
    );
    expect(file.body).toEqual(bundle);
    const audit = await db.owner.query(
      `SELECT actor_type FROM audit_log WHERE action = 'customer_export.download' AND entity_id = $1`,
      [READY],
    );
    expect(audit.rows).toEqual([{ actor_type: 'staff' }]);
    expect(
      (await db.owner.query('SELECT download_count FROM customer_export WHERE id = $1', [READY]))
        .rows[0],
    ).toEqual({ download_count: 1 });

    expect(
      (await storeAdmin.get(`/admin/stores/${A}/customers/${NED}/exports/${PENDING}`)).status,
    ).toBe(404);
    const gone = await storeAdmin.get(`/admin/stores/${A}/customers/${NED}/exports/${EXPIRED}`);
    expect(gone.status).toBe(410);
    expect(gone.body).toMatchObject({
      code: 'expired',
      details: { expires_at: '2026-10-01T10:05:00.000Z' },
    });
    expect((await support.get(`/admin/stores/${A}/customers/${NED}/exports`)).status).toBe(403);
    expect((await support.get(`/admin/stores/${A}/customers/${NED}/exports/${READY}`)).status).toBe(
      403,
    );
  });

  it("store-scoped: through brand-b's path the customer is a 404; a brand-a-only admin cannot reach brand-b (403); an erased customer is a 404 and its exports are gone", async () => {
    expect((await storeAdmin.get(`/admin/stores/${B}/customers/${NED}/exports`)).status).toBe(404);
    expect(
      (await storeAdmin.get(`/admin/stores/${B}/customers/${NED}/exports/${READY}`)).status,
    ).toBe(404);
    expect((await aOnlyAdmin.get(`/admin/stores/${B}/customers/${NED}/exports`)).status).toBe(403);
    expect(
      (
        await request(app)
          .post(`/admin/stores/${A}/customers/${NED}/erase`)
          .set('Authorization', 'Bearer dev:seed-store-admin')
          .send({})
      ).status,
    ).toBe(202);
    expect((await storeAdmin.get(`/admin/stores/${A}/customers/${NED}/exports`)).status).toBe(404);
    expect(
      (await db.owner.query('SELECT 1 FROM customer_export WHERE customer_id = $1', [NED]))
        .rowCount,
    ).toBe(0);
    const erase = await db.owner.query<{ after: Record<string, unknown> }>(
      `SELECT after FROM audit_log WHERE action = 'customer.erase' AND entity_id = $1`,
      [NED],
    );
    expect(erase.rows[0]!.after).toMatchObject({ exports_deleted: 3 });
  });
});

describe('listCustomerConsents (#471, Admin API 0.4.18)', () => {
  const LIV = '50000000-0000-4000-8000-000000000031'; // brand-a, registered
  const LIV_B = '50000000-0000-4000-8000-000000000032'; // brand-b, same subject
  beforeAll(async () => {
    await db.owner.query(
      `INSERT INTO customer (id, organization_id, store_id, keycloak_subject, email, status)
       VALUES ($1, $3, $4, 'kc-liv', 'liv@example.com', 'registered'),
              ($2, $3, $5, 'kc-liv', 'liv@example.com', 'registered')`,
      [LIV, LIV_B, ORG, A, B],
    );
    await db.owner.query(
      `INSERT INTO customer_consent (organization_id, store_id, customer_id, purpose, granted, source, policy_version, recorded_at)
       VALUES ($1, $2, $3, 'marketing_email', true,  'storefront', 'v1', '2026-10-01T10:00:00Z'),
              ($1, $2, $3, 'marketing_email', false, 'admin',      'v2', '2026-10-02T10:00:00Z'),
              ($1, $4, $5, 'marketing_email', true,  'import',     'pre-ledger', '2026-09-01T10:00:00Z')`,
      [ORG, A, LIV, B, LIV_B],
    );
  });

  it("support: the ledger of THIS store's customer, newest first, contract shape; ?purpose filters; a bad purpose is a 400", async () => {
    const res = await support.get(`/admin/stores/${A}/customers/${LIV}/consents`);
    expect(res.status).toBe(200);
    expect(
      res.body.items.map((c: { granted: boolean; policy_version: string; source: string }) => [
        c.granted,
        c.policy_version,
        c.source,
      ]),
    ).toEqual([
      [false, 'v2', 'admin'],
      [true, 'v1', 'storefront'],
    ]);
    expect(res.body.items[0]).toEqual({
      id: expect.any(String),
      purpose: 'marketing_email',
      granted: false,
      source: 'admin',
      policy_version: 'v2',
      recorded_at: '2026-10-02T10:00:00.000Z',
    });
    expect(
      (await support.get(`/admin/stores/${A}/customers/${LIV}/consents?purpose=marketing_email`))
        .body.items,
    ).toHaveLength(2);
    expect(
      (await support.get(`/admin/stores/${A}/customers/${LIV}/consents?purpose=marketing_sms`))
        .status,
    ).toBe(400);
    expect(JSON.stringify(res.body)).not.toContain('liv@example.com');
  });

  it("store-scoped: brand-b's customer through brand-a's path is a 404 and vice versa; an erased customer is a 404; analyst 403; a brand-a-only admin cannot reach brand-b (403)", async () => {
    expect((await support.get(`/admin/stores/${A}/customers/${LIV_B}/consents`)).status).toBe(404);
    expect((await support.get(`/admin/stores/${B}/customers/${LIV}/consents`)).status).toBe(404);
    expect(
      (await support.get(`/admin/stores/${B}/customers/${LIV_B}/consents`)).body.items,
    ).toHaveLength(1);
    expect((await analyst.get(`/admin/stores/${A}/customers/${LIV}/consents`)).status).toBe(403);
    expect((await aOnlyAdmin.get(`/admin/stores/${B}/customers/${LIV_B}/consents`)).status).toBe(
      403,
    );
    expect(
      (
        await request(app)
          .post(`/admin/stores/${A}/customers/${LIV}/erase`)
          .set('Authorization', 'Bearer dev:seed-store-admin')
          .send({})
      ).status,
    ).toBe(202);
    expect((await support.get(`/admin/stores/${A}/customers/${LIV}/consents`)).status).toBe(404);
    expect(
      (await db.owner.query('SELECT 1 FROM customer_consent WHERE customer_id = $1', [LIV]))
        .rowCount,
    ).toBe(0);
  });
});

describe('exportCustomer (#414, customer.export_requested — v2 since #482: requested_by_type)', () => {
  const KIM = '50000000-0000-4000-8000-000000000021'; // brand-a, registered
  const post = (subject: string, path: string) =>
    request(app).post(path).set('Authorization', `Bearer dev:${subject}`).send({});
  const exportEvents = async (id: string) =>
    (
      await db.owner.query<{ topic: string; payload: Record<string, unknown> }>(
        `SELECT topic, payload FROM outbox WHERE aggregate_id = $1 AND topic = 'customer.export_requested' ORDER BY seq`,
        [id],
      )
    ).rows;

  beforeAll(async () => {
    await db.owner.query(
      `INSERT INTO customer (id, organization_id, store_id, email, first_name, last_name, status)
       VALUES ($1, $2, $3, 'kim@example.com', 'Kim', 'Lee', 'registered')`,
      [KIM, ORG, A],
    );
  });

  it('store_admin: 202, no body; one customer.export_requested per request (no dedupe), ids only', async () => {
    const first = await post('seed-store-admin', `/admin/stores/${A}/customers/${KIM}/export`);
    expect(first.status).toBe(202);
    expect(first.text).toBe('');
    expect(
      (await post('seed-store-admin', `/admin/stores/${A}/customers/${KIM}/export`)).status,
    ).toBe(202);

    const ev = await exportEvents(KIM);
    expect(ev).toHaveLength(2);
    const staff = await db.owner.query<{ id: string }>(
      `SELECT id FROM staff_user WHERE keycloak_subject = 'seed-store-admin'`,
    );
    expect(ev[0]!.payload).toEqual({
      customer_id: KIM,
      requested_by: staff.rows[0]!.id,
      requested_by_type: 'staff',
      requested_at: expect.any(String),
    });
    expect(JSON.stringify(ev)).not.toContain('kim@example.com');
    const audit = await db.owner.query(
      `SELECT action FROM audit_log WHERE entity_id = $1 AND action = 'customer.export_request'`,
      [KIM],
    );
    expect(audit.rowCount).toBe(2);
  });

  it('support 403; a brand-a admin cannot export in brand-b; unknown / another store / erased → 404, nothing written', async () => {
    expect((await post('seed-support', `/admin/stores/${A}/customers/${KIM}/export`)).status).toBe(
      403,
    );
    expect(
      (await post('test-a-only-admin', `/admin/stores/${B}/customers/${BOB}/export`)).status,
    ).toBe(403);
    expect(
      (await post('seed-store-admin', `/admin/stores/${A}/customers/${BOB}/export`)).status,
    ).toBe(404);
    expect(
      (
        await post(
          'seed-store-admin',
          `/admin/stores/${A}/customers/50000000-0000-4000-8000-0000000000ee/export`,
        )
      ).status,
    ).toBe(404);
    expect(await exportEvents(BOB)).toEqual([]);

    expect(
      (await post('seed-store-admin', `/admin/stores/${A}/customers/${KIM}/erase`)).status,
    ).toBe(202);
    const before = (await exportEvents(KIM)).length;
    expect(
      (await post('seed-store-admin', `/admin/stores/${A}/customers/${KIM}/export`)).status,
    ).toBe(404);
    expect(await exportEvents(KIM)).toHaveLength(before);
  });
});
