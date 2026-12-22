// #922: an order is cancelled with a reason CODE and an optional note of at most 500 characters. The code goes
// everywhere the cancel is recorded — the order, the append-only audit log, the `order.cancelled` event; the note
// lives on the order ONLY (`cancel_reason`), is never copied to the audit log, an event or a payment provider, and
// customer erasure removes it — and an order of a customer who is ALREADY erased never gets one, because erasure
// does not come round again. Over HTTP with dev tokens, a seeded throwaway database (setup as order-audit.test.ts).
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
import { eraseCustomer, eraseMe } from '../src/modules/customers';
import {
  cancelOrder,
  eraseCancelNotesForCustomer,
  getStoreOrder,
  transition,
} from '../src/modules/orders';
import { mountCoreMiddleware } from '../src/server';
import { specValidator } from './helpers/openapi';

const ORG = SEED_IDS.organization;
const A = SEED_IDS.stores.brandA;
const B = SEED_IDS.stores.brandB;
const spec = specValidator('admin-api.yaml');
const customer = { id: null, type: 'customer' as const, requestId: 'req-922' };
const staffActor = { id: SEED_IDS.users.storeAdmin, type: 'staff' as const, requestId: 'req-922' };
const systemActor = { id: null, type: 'system' as const, requestId: 'req-922' };
const NO_NOTE_FOR_ERASED = 'this customer was erased; no note can be kept';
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

/** A registered customer of brand A who owns the given orders (placed as a guest above, linked here). */
async function customerOwning(orderIds: string[], subject: string | null = null): Promise<string> {
  const row = await db.owner.query<{ id: string }>(
    `INSERT INTO customer (organization_id, store_id, email, status, keycloak_subject)
     VALUES ($1, $2, $3, 'registered', $4) RETURNING id`,
    [ORG, A, `registered-${randomUUID().slice(0, 8)}@example.com`, subject],
  );
  await db.owner.query(`UPDATE "order" SET customer_id = $1 WHERE id = ANY($2)`, [
    row.rows[0]!.id,
    orderIds,
  ]);
  return row.rows[0]!.id;
}

async function countOf(sql: string, params: unknown[]): Promise<number> {
  const r = await db.owner.query<{ n: number }>(`SELECT count(*)::int AS n FROM ${sql}`, params);
  return r.rows[0]!.n;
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

  it('the length is counted ONE way — code points, after trimming — by the contract and the core alike: 500 emoji are a note, 501 are not', async () => {
    const emoji = '📦'; // one code point, two UTF-16 units
    const { orderId } = await place();
    // 501: refused by both doors
    expect((await cancel(orderId, { reason_code: 'other', note: emoji.repeat(501) })).status).toBe(
      400,
    );
    await expect(
      cancelOrder(client(), orderId, {
        reasonCode: 'other',
        note: emoji.repeat(501),
        actor: staffActor,
      }),
    ).rejects.toMatchObject({ code: 'validation_error', details: { note: expect.any(String) } });
    expect((await orderRow(orderId)).status).toBe('confirmed');
    // 500 (a string of length 1000): the contract lets it in, and so does the core
    const ok = await cancel(orderId, { reason_code: 'other', note: emoji.repeat(500) });
    expect(ok.status, JSON.stringify(ok.body).slice(0, 200)).toBe(200);
    const stored = (await orderRow(orderId)).cancel_reason!;
    expect(stored).toBe(emoji.repeat(500));
    expect(
      await countOf(`"order" WHERE id = $1 AND char_length(cancel_reason) = 500`, [orderId]),
    ).toBe(1);

    // trimmed FIRST: 500 characters with blanks around them are 500 characters
    const second = await place();
    await cancelOrder(client(), second.orderId, {
      reasonCode: 'other',
      note: `  ${'é'.repeat(500)}\n`,
      actor: staffActor,
    });
    expect((await orderRow(second.orderId)).cancel_reason).toBe('é'.repeat(500));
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

describe('a customer who is already erased keeps no note (#922 review)', () => {
  it('an order still open at erasure and cancelled LATER: a staff note is refused, naming the field, before anything is voided — never dropped silently; without a note the cancel goes through', async () => {
    const open = await place();
    const customerId = await customerOwning([open.orderId]);
    expect(await eraseCustomer(client(), A, customerId, staffActor)).toEqual({ erased: true });

    const refused = await cancel(open.orderId, { reason_code: 'customer_request', note: NOTE });
    expect(refused.status).toBe(400);
    expect(refused.body).toMatchObject({
      code: 'validation_error',
      details: { note: NO_NOTE_FOR_ERASED },
    });
    await expect(
      cancelOrder(client(), open.orderId, {
        reasonCode: 'customer_request',
        note: NOTE,
        actor: staffActor,
      }),
    ).rejects.toMatchObject({ code: 'validation_error', details: { note: NO_NOTE_FOR_ERASED } });
    // nothing happened: not cancelled, the payment still authorised, no audit row, the text nowhere
    expect(await orderRow(open.orderId)).toMatchObject({
      status: 'confirmed',
      payment_status: 'authorized',
      cancel_reason_code: null,
      cancel_reason: null,
    });
    expect((await auditOf(open.orderId)).map((r) => r.action)).not.toContain('order.cancel');

    // the same cancel without the note is fine
    const ok = await cancel(open.orderId, { reason_code: 'customer_request', note: '   ' });
    expect(ok.status, JSON.stringify(ok.body).slice(0, 200)).toBe(200);
    expect(await orderRow(open.orderId)).toMatchObject({
      status: 'cancelled',
      cancel_reason_code: 'customer_request',
      cancel_reason: null,
    });
    expect(
      await countOf(`"order" WHERE customer_id = $1 AND cancel_reason IS NOT NULL`, [customerId]),
    ).toBe(0);
  });

  it('a caller that says `drop` (the payment webhook) cancels an erased customer’s order with the code ONLY; for anyone else the same call keeps its note', async () => {
    const erasedOrder = await place();
    const customerId = await customerOwning([erasedOrder.orderId]);
    expect(await eraseCustomer(client(), A, customerId, staffActor)).toEqual({ erased: true });
    await cancelOrder(client(), erasedOrder.orderId, {
      reasonCode: 'payment_failed',
      note: 'requested_by_customer',
      noteForErasedCustomer: 'drop',
      actor: systemActor,
    });
    expect(await orderRow(erasedOrder.orderId)).toMatchObject({
      status: 'cancelled',
      cancel_reason_code: 'payment_failed',
      cancel_reason: null,
    });
    const row = (await auditOf(erasedOrder.orderId)).find((r) => r.action === 'order.cancel')!;
    expect(row.after).toMatchObject({ reason_code: 'payment_failed', note_present: false });

    // a registered (not erased) customer, and a guest: the note is kept as before
    const registered = await place();
    await customerOwning([registered.orderId]);
    const guest = await place();
    for (const o of [registered, guest]) {
      await cancelOrder(client(), o.orderId, {
        reasonCode: 'payment_failed',
        note: 'requested_by_customer',
        noteForErasedCustomer: 'drop',
        actor: systemActor,
      });
      expect((await orderRow(o.orderId)).cancel_reason).toBe('requested_by_customer');
    }
  });

  it('the sweep runs again for a customer who is already erased: a note found on their order is removed by the next erasure call — staff’s or their own — which still answers erased: false and repeats nothing else', async () => {
    const subject = `kc-${randomUUID()}`;
    const cancelled = await place();
    expect(
      (await cancel(cancelled.orderId, { reason_code: 'customer_request', note: NOTE })).status,
    ).toBe(200);
    const customerId = await customerOwning([cancelled.orderId], subject);
    expect(await eraseCustomer(client(), A, customerId, staffActor)).toEqual({ erased: true });
    expect((await orderRow(cancelled.orderId)).cancel_reason).toBeNull();

    const erasedEvents = () =>
      countOf(`outbox WHERE topic = 'customer.erased' AND aggregate_id = $1`, [customerId]);
    const eraseAudits = () =>
      countOf(`audit_log WHERE action = 'customer.erase' AND entity_id = $1`, [customerId]);
    const noteErasures = async () =>
      (await auditOf(cancelled.orderId)).filter((r) => r.action === 'order.cancel_note_erase')
        .length;
    expect([await erasedEvents(), await eraseAudits(), await noteErasures()]).toEqual([1, 1, 1]);

    // A note that is on the erased customer's order all the same — what migration 0212 would have left before it
    // looked at the customer, or a restore: written here the only way it still can be, behind the application.
    for (const again of [
      () => eraseCustomer(client(), A, customerId, staffActor),
      () =>
        eraseMe(
          client(),
          { organizationId: ORG, storeId: A, requestId: 'req-922' },
          { subject, emailVerified: true },
        ),
    ]) {
      await db.owner.query(`UPDATE "order" SET cancel_reason = $2 WHERE id = $1`, [
        cancelled.orderId,
        NOTE,
      ]);
      const before = await noteErasures();
      expect(await again()).toEqual({ erased: false });
      expect((await orderRow(cancelled.orderId)).cancel_reason).toBeNull();
      expect(await noteErasures()).toBe(before + 1);
      // nothing else of the erasure was repeated
      expect([await erasedEvents(), await eraseAudits()]).toEqual([1, 1]);
    }
    // and with no note to find, the call writes nothing at all
    const audits = (await auditOf(cancelled.orderId)).length;
    const events = (await eventsOf(cancelled.orderId)).length;
    expect(await eraseCustomer(client(), A, customerId, staffActor)).toEqual({ erased: false });
    expect((await auditOf(cancelled.orderId)).length).toBe(audits);
    expect((await eventsOf(cancelled.orderId)).length).toBe(events);
    expect(await everythingRecorded()).not.toContain(PHONE);
  });

  it('the sweep is scoped to the customer’s store explicitly: on a client that sees every store, another store’s id reaches nothing', async () => {
    const cancelled = await place();
    expect(
      (await cancel(cancelled.orderId, { reason_code: 'customer_request', note: NOTE })).status,
    ).toBe(200);
    const customerId = await customerOwning([cancelled.orderId]);
    const everyStore = tenantClient({ organizationId: ORG, storeIds: [A, B] });
    expect(
      await everyStore.transaction((tx) =>
        eraseCancelNotesForCustomer(tx, { storeId: B, customerId }, staffActor),
      ),
    ).toBe(0);
    expect((await orderRow(cancelled.orderId)).cancel_reason).toBe(NOTE);
    expect(
      await everyStore.transaction((tx) =>
        eraseCancelNotesForCustomer(tx, { storeId: A, customerId }, staffActor),
      ),
    ).toBe(1);
    expect((await orderRow(cancelled.orderId)).cancel_reason).toBeNull();
  });
});

describe('a cancel with a note and an erasure at the same moment (#922 review)', () => {
  const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

  it('the erasure got there first and has not committed: the cancel WAITS on the customer row, then sees erased and refuses the note', async () => {
    const open = await place();
    const customerId = await customerOwning([open.orderId]);
    const erasing = await db.owner.connect();
    let settled = false;
    try {
      await erasing.query('BEGIN');
      // what the erasure does first: lock the customer row, then tombstone it — not committed yet
      await erasing.query(`SELECT id FROM customer WHERE id = $1 FOR NO KEY UPDATE`, [customerId]);
      await erasing.query(`UPDATE customer SET status = 'erased' WHERE id = $1`, [customerId]);
      const racing = cancelOrder(client(), open.orderId, {
        reasonCode: 'customer_request',
        note: NOTE,
        actor: staffActor,
      })
        .then(
          () => 'cancelled',
          (err: { code?: string }) => err.code ?? 'error',
        )
        .finally(() => {
          settled = true;
        });
      await pause(600);
      expect(settled).toBe(false);
      await erasing.query('COMMIT');
      // a cancel that had read "registered" without waiting would have stored the note on an erased customer's order
      expect(await racing).toBe('validation_error');
    } finally {
      await erasing.query('ROLLBACK').catch(() => undefined);
      erasing.release();
    }
    expect(await orderRow(open.orderId)).toMatchObject({
      status: 'confirmed',
      payment_status: 'authorized',
      cancel_reason: null,
    });
  });

  it('the cancel got there first and has not committed: the erasure WAITS for it, then removes the note it wrote', async () => {
    const open = await place();
    const customerId = await customerOwning([open.orderId]);
    const cancelling = await db.owner.connect();
    let settled = false;
    try {
      await cancelling.query('BEGIN');
      // what the cancel does: the order row, the customer row FOR SHARE, then the note — not committed yet
      await cancelling.query(`SELECT id FROM "order" WHERE id = $1 FOR UPDATE`, [open.orderId]);
      await cancelling.query(`SELECT status FROM customer WHERE id = $1 FOR SHARE`, [customerId]);
      await cancelling.query(
        `UPDATE "order" SET status = 'cancelled', cancel_reason_code = 'customer_request', cancel_reason = $2
          WHERE id = $1`,
        [open.orderId, NOTE],
      );
      const erasure = eraseCustomer(client(), A, customerId, staffActor).finally(() => {
        settled = true;
      });
      await pause(600);
      expect(settled).toBe(false);
      await cancelling.query('COMMIT');
      expect(await erasure).toEqual({ erased: true });
    } finally {
      await cancelling.query('ROLLBACK').catch(() => undefined);
      cancelling.release();
    }
    expect(await orderRow(open.orderId)).toMatchObject({
      status: 'cancelled',
      cancel_reason_code: 'customer_request',
      cancel_reason: null,
    });
  });
});

describe('the note is refused where it is WRITTEN, not only where it is asked for (#922 review)', () => {
  it('transition() itself — the one place cancel_reason is set — refuses a note for an erased customer’s order, whoever calls it', async () => {
    const open = await place();
    const customerId = await customerOwning([open.orderId]);
    expect(await eraseCustomer(client(), A, customerId, staffActor)).toEqual({ erased: true });
    await expect(
      client().transaction((tx) =>
        transition(tx, open.orderId, {
          status: 'cancelled',
          cancel: { reasonCode: 'other', note: NOTE },
          actor: staffActor,
        }),
      ),
    ).rejects.toMatchObject({ code: 'validation_error', details: { note: NO_NOTE_FOR_ERASED } });
    expect(await orderRow(open.orderId)).toMatchObject({
      status: 'confirmed',
      cancel_reason: null,
    });
  });

  it('fails closed: an order whose customer row cannot be read (it is not a customer of the order’s store) gets no note either', async () => {
    const open = await place();
    const elsewhere = await db.owner.query<{ id: string }>(
      `INSERT INTO customer (organization_id, store_id, email, status)
       VALUES ($1, $2, $3, 'registered') RETURNING id`,
      [ORG, B, `elsewhere-${randomUUID().slice(0, 8)}@example.com`],
    );
    await db.owner.query(`UPDATE "order" SET customer_id = $2 WHERE id = $1`, [
      open.orderId,
      elsewhere.rows[0]!.id,
    ]);
    const refused = await cancel(open.orderId, { reason_code: 'other', note: NOTE });
    expect(refused.status).toBe(400);
    expect(refused.body).toMatchObject({ details: { note: NO_NOTE_FOR_ERASED } });
    expect((await orderRow(open.orderId)).status).toBe('confirmed');
  });
});
