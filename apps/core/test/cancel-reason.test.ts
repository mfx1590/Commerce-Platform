// #922: an order is cancelled with a reason CODE and an optional note of at most 500 characters. The code goes
// everywhere the cancel is recorded — the order, the append-only audit log, the `order.cancelled` event; the note
// lives on the order ONLY (`cancel_reason`), is never copied to the audit log, an event or a payment provider, and
// customer erasure removes it. Over HTTP with dev tokens, a seeded throwaway database (setup as order-audit.test.ts).
import { randomUUID } from 'node:crypto';
import express from 'express';
import request from 'supertest';
import { SEED_IDS, seed } from '@platform/db';
import { createTestDatabase, type TestDatabase } from '@platform/db/testing';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { DevTokenVerifier, moduleAdminRouters } from '../src/http';
import { closePool, initDb, tenantClient } from '../src/lib/db';
import { addLineItem, createCart, updateCart } from '../src/modules/cart';
import { completeCart, createPaymentSession } from '../src/modules/checkout';
import { eraseCustomer } from '../src/modules/customers';
import { cancelOrder, getStoreOrder } from '../src/modules/orders';
import { mountCoreMiddleware } from '../src/server';
import { specValidator } from './helpers/openapi';

const ORG = SEED_IDS.organization;
const A = SEED_IDS.stores.brandA;
const spec = specValidator('admin-api.yaml');
const customer = { id: null, type: 'customer' as const, requestId: 'req-922' };
const staffActor = { id: SEED_IDS.users.storeAdmin, type: 'staff' as const, requestId: 'req-922' };
const ADDRESS = {
  first_name: 'Nota',
  last_name: 'Bene',
  line1: 'Prinsengracht 922',
  city: 'Amsterdam',
  postal_code: '1016 HT',
  country: 'NL',
};
// what a member of staff might type — exactly what must not travel
const PHONE = '0612345678';
const NOTE = `customer phoned, wants the money on another card; call back on ${PHONE}`;

let db: TestDatabase;
let app: express.Express;
const client = () => tenantClient({ organizationId: ORG, storeIds: [A] });

const cancel = (orderId: string, body: unknown, subject = 'seed-store-admin') =>
  request(app)
    .post(`/admin/stores/${A}/orders/${orderId}/cancel`)
    .set('Authorization', `Bearer dev:${subject}`)
    .send(body);

/** One placed brand-A order (manual provider: authorised at placement), for `email`. */
async function place(email = `cancel-922-${randomUUID().slice(0, 8)}@example.com`) {
  const c = client();
  const channel = await db.owner.query<{ id: string }>(
    `SELECT id FROM sales_channel WHERE store_id = $1 AND code = 'web'`,
    [A],
  );
  const variant = await db.owner.query<{ id: string }>(
    `SELECT v.id FROM product_variant v JOIN product p ON p.id = v.product_id AND p.status = 'published'
     JOIN price pr ON pr.variant_id = v.id AND pr.currency = 'EUR' AND pr.min_quantity = 1
     WHERE v.store_id = $1 AND v.manage_inventory AND NOT v.allow_backorder
       AND (SELECT sum(il.available) FROM inventory_level il WHERE il.stock_item_id = v.stock_item_id) >= 10
     GROUP BY v.id, v.sku ORDER BY v.sku LIMIT 1`,
    [A],
  );
  const cart = await createCart(c, {
    organizationId: ORG,
    storeId: A,
    salesChannelId: channel.rows[0]!.id,
  });
  await addLineItem(c, cart.id, { variant_id: variant.rows[0]!.id, quantity: 1 });
  const option = await db.owner.query<{ id: string }>(
    `SELECT id FROM shipping_option WHERE store_id = $1 AND code = 'standard'`,
    [A],
  );
  await updateCart(c, cart.id, {
    email,
    shipping_address: ADDRESS,
    billing_address: ADDRESS,
    shipping_option_id: option.rows[0]!.id,
  });
  await createPaymentSession(c, cart.id, { provider: 'manual' });
  const { order } = await completeCart(c, {
    cartId: cart.id,
    idempotencyKey: `cancel-922-${cart.id}`,
    actor: customer,
  });
  return { orderId: order.id, email };
}

async function orderRow(orderId: string) {
  const r = await db.owner.query<{
    status: string;
    payment_status: string;
    cancel_reason_code: string | null;
    cancel_reason: string | null;
  }>(
    `SELECT status, payment_status, cancel_reason_code, cancel_reason FROM "order" WHERE id = $1`,
    [orderId],
  );
  return r.rows[0]!;
}

async function auditOf(orderId: string) {
  const r = await db.owner.query<{ action: string; after: Record<string, unknown> | null }>(
    `SELECT action, after FROM audit_log WHERE entity_type = 'order' AND entity_id = $1
      ORDER BY created_at, id`,
    [orderId],
  );
  return r.rows;
}

async function eventsOf(orderId: string) {
  const r = await db.owner.query<{ topic: string; payload: Record<string, unknown> }>(
    `SELECT topic, payload FROM outbox WHERE aggregate_type = 'order' AND aggregate_id = $1 ORDER BY seq`,
    [orderId],
  );
  return r.rows;
}

/** Everything that leaves the order row: the whole audit log and the whole outbox of this database. */
async function everythingRecorded(): Promise<string> {
  const audit = await db.owner.query(`SELECT before, after FROM audit_log`);
  const outbox = await db.owner.query(`SELECT payload, headers FROM outbox`);
  return JSON.stringify([audit.rows, outbox.rows]);
}

beforeAll(async () => {
  db = await createTestDatabase('core_cancel_reason');
  await seed(db.owner, { productsPerStore: 4, log: () => {} });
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

describe('cancelOrder takes a reason code and an optional note (#922)', () => {
  it('the code is on the order, in the audit row and in order.cancelled; the note is on the order and NOWHERE else', async () => {
    const { orderId, email } = await place();
    const res = await cancel(orderId, { reason_code: 'customer_request', note: `  ${NOTE}  ` });
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    spec.assertSchema('Order', res.body);
    expect(res.body).toMatchObject({
      status: 'cancelled',
      cancel_reason_code: 'customer_request',
      cancel_reason: NOTE, // trimmed
    });
    expect(await orderRow(orderId)).toMatchObject({
      status: 'cancelled',
      cancel_reason_code: 'customer_request',
      cancel_reason: NOTE,
    });

    // the audit row: the code, and THAT a note was given
    const row = (await auditOf(orderId)).find((r) => r.action === 'order.cancel')!;
    expect(row.after).toMatchObject({
      status: 'cancelled',
      reason_code: 'customer_request',
      note_present: true,
    });
    expect(row.after).not.toHaveProperty('reason');
    expect(row.after).not.toHaveProperty('note');

    // the event: `reason` is the code
    const cancelled = (await eventsOf(orderId)).find((e) => e.topic === 'order.cancelled')!;
    expect(cancelled.payload.reason).toBe('customer_request');

    // and the note's text is in no audit row and no outbox row of this database, under any key
    const recorded = await everythingRecorded();
    expect(recorded).not.toContain(PHONE);
    expect(recorded).not.toContain('another card');

    // the customer's own order read has neither the code nor the note
    const storeRead = await getStoreOrder(client(), orderId, { email });
    expect(storeRead).not.toHaveProperty('cancel_reason');
    expect(storeRead).not.toHaveProperty('cancel_reason_code');
    expect(JSON.stringify(storeRead)).not.toContain(PHONE);
  });

  it('without a note: the order has the code, cancel_reason is null, the audit row says note_present false', async () => {
    const { orderId } = await place();
    for (const body of [
      { reason_code: 'out_of_stock' },
      { reason_code: 'out_of_stock', note: '   ' },
    ]) {
      const res = await cancel(orderId, body);
      expect(res.status).toBe(200); // the second is the idempotent re-cancel
      expect(res.body).toMatchObject({ cancel_reason_code: 'out_of_stock', cancel_reason: null });
    }
    const rows = (await auditOf(orderId)).filter((r) => r.action === 'order.cancel');
    expect(rows).toHaveLength(1);
    expect(rows[0]!.after).toMatchObject({ reason_code: 'out_of_stock', note_present: false });
    expect(rows[0]!.after!.changed_fields).toEqual([
      'cancel_reason_code',
      'cancelled_at',
      'status',
    ]);
  });

  it('every code of the contract is accepted; a blank note is no note', async () => {
    for (const code of [
      'customer_request',
      'payment_failed',
      'fraud',
      'out_of_stock',
      'duplicate',
      'other',
    ]) {
      const { orderId } = await place();
      const res = await cancel(orderId, { reason_code: code });
      expect(res.status, code).toBe(200);
      expect((await orderRow(orderId)).cancel_reason_code).toBe(code);
    }
  });

  it('the body is closed and bounded: the old `reason`, an unknown code, an unknown key and a 501-character note are 400s that cancel nothing; 500 characters are fine', async () => {
    const { orderId } = await place();
    for (const bad of [
      {},
      { reason: 'customer request' },
      { reason_code: 'changed mind' },
      { reason_code: 'other', comment: 'x' },
      { reason_code: 'other', note: 'x'.repeat(501) },
      { reason_code: 'other', note: 42 },
    ]) {
      const res = await cancel(orderId, bad);
      expect(res.status, JSON.stringify(bad).slice(0, 60)).toBe(400);
    }
    expect(await orderRow(orderId)).toMatchObject({
      status: 'confirmed',
      cancel_reason_code: null,
    });
    const ok = await cancel(orderId, { reason_code: 'other', note: 'x'.repeat(500) });
    expect(ok.status).toBe(200);
    expect((await orderRow(orderId)).cancel_reason).toHaveLength(500);
  });

  it('a caller that skips HTTP is held to the same rules, BEFORE the payment is voided', async () => {
    const { orderId } = await place();
    await expect(
      cancelOrder(client(), orderId, {
        reasonCode: 'changed mind' as never,
        actor: staffActor,
      }),
    ).rejects.toMatchObject({ code: 'validation_error' });
    await expect(
      cancelOrder(client(), orderId, {
        reasonCode: 'other',
        note: 'x'.repeat(501),
        actor: staffActor,
      }),
    ).rejects.toMatchObject({ code: 'validation_error' });
    // nothing happened: the order is as it was, its payment still authorised
    expect(await orderRow(orderId)).toMatchObject({
      status: 'confirmed',
      payment_status: 'authorized',
      cancel_reason_code: null,
    });
    expect((await auditOf(orderId)).map((r) => r.action)).not.toContain('order.cancel');
  });
});

describe('customer erasure removes the cancel note (#922)', () => {
  it('the customer’s cancelled orders keep their code and lose their note — one order.updated and one empty audit row each; a guest order is not reached; a second erasure does nothing', async () => {
    const email = `erase-922-${randomUUID().slice(0, 8)}@example.com`;
    const withNote1 = await place(email);
    const withNote2 = await place(email);
    const withoutNote = await place(email);
    const guest = await place(email); // same person, checked out as a guest: no customer_id
    for (const [o, body] of [
      [withNote1, { reason_code: 'customer_request', note: NOTE }],
      [withNote2, { reason_code: 'fraud', note: `second note, ${PHONE}` }],
      [withoutNote, { reason_code: 'duplicate' }],
      [guest, { reason_code: 'customer_request', note: NOTE }],
    ] as const) {
      expect((await cancel(o.orderId, body)).status).toBe(200);
    }
    // the first three orders belong to a registered customer
    const customerRow = await db.owner.query<{ id: string }>(
      `INSERT INTO customer (organization_id, store_id, email, status)
       VALUES ($1, $2, $3, 'registered') RETURNING id`,
      [ORG, A, `registered-${email}`],
    );
    const customerId = customerRow.rows[0]!.id;
    await db.owner.query(`UPDATE "order" SET customer_id = $1 WHERE id = ANY($2)`, [
      customerId,
      [withNote1.orderId, withNote2.orderId, withoutNote.orderId],
    ]);
    const eventsBefore = (await eventsOf(withNote1.orderId)).length;

    expect(await eraseCustomer(client(), A, customerId, staffActor)).toEqual({ erased: true });

    // the notes are gone, the codes stay
    expect(await orderRow(withNote1.orderId)).toMatchObject({
      status: 'cancelled',
      cancel_reason_code: 'customer_request',
      cancel_reason: null,
    });
    expect(await orderRow(withNote2.orderId)).toMatchObject({
      cancel_reason_code: 'fraud',
      cancel_reason: null,
    });
    expect(await orderRow(withoutNote.orderId)).toMatchObject({
      cancel_reason_code: 'duplicate',
      cancel_reason: null,
    });
    // a guest order has no customer to be erased through (#1012): its note stays
    expect((await orderRow(guest.orderId)).cancel_reason).toBe(NOTE);

    // one order.updated and one audit row per order that HAD a note — with no content
    for (const o of [withNote1, withNote2]) {
      const erasedRows = (await auditOf(o.orderId)).filter(
        (r) => r.action === 'order.cancel_note_erase',
      );
      expect(erasedRows).toHaveLength(1);
      expect(erasedRows[0]!.after).toEqual({ changed_fields: ['cancel_reason'] });
    }
    const events = await eventsOf(withNote1.orderId);
    expect(events).toHaveLength(eventsBefore + 1);
    expect(events.at(-1)).toMatchObject({
      topic: 'order.updated',
      payload: { status: 'cancelled', changed_fields: ['cancel_reason'] },
    });
    expect((await auditOf(withoutNote.orderId)).map((r) => r.action)).not.toContain(
      'order.cancel_note_erase',
    );
    // the customer's own erasure row counts them
    const erase = await db.owner.query<{ after: Record<string, unknown> }>(
      `SELECT after FROM audit_log WHERE action = 'customer.erase' AND entity_id = $1`,
      [customerId],
    );
    expect(erase.rows[0]!.after).toMatchObject({ order_cancel_notes_erased: 2 });

    // replay: nothing more
    const audits = (await auditOf(withNote1.orderId)).length;
    expect(await eraseCustomer(client(), A, customerId, staffActor)).toEqual({ erased: false });
    expect((await auditOf(withNote1.orderId)).length).toBe(audits);
    expect(await eventsOf(withNote1.orderId)).toHaveLength(eventsBefore + 1);
  });
});
