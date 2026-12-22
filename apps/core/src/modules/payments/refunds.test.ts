// Refunds (issue #126) on FakeStripe + a seeded throwaway database: partial and full refunds (rows, events,
// order payment_status), the ceiling (409 with the contract body), Idempotency-Key replay (same refund, one
// provider call; other refund → 409), a Stripe failure (refund.failed + 402, order consistent, a new key may
// retry), the support limit, return-driven refunds through the returns module's seam, webhook settlement of
// pending / failed refunds, and the Admin API route with dev tokens (permission, limit, validation).
import { randomUUID } from 'node:crypto';
import express from 'express';
import request from 'supertest';
import { createOrganizationClient, createTenantClient, SEED_IDS, seed } from '@platform/db';
import { createTestDatabase, type TestDatabase } from '@platform/db/testing';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { DevTokenVerifier } from '../../http';
import { closePool, initDb } from '../../lib/db';
import { mountCoreMiddleware } from '../../server';
import { addLineItem, createCart, updateCart } from '../cart';
import { completeCart, createPaymentSession, setPaymentProvider } from '../checkout';
import { getAdminOrder } from '../orders';
import { getReturn, receiveReturn, requestReturn, setRefundRequester } from '../returns';
import {
  capturePayment,
  createRefund,
  createStripePaymentProvider,
  FakeStripe,
  getWebhookEvent,
  handleStripeWebhook,
  paymentsAdminRouter,
  paymentsRefundRequester,
  signStripePayload,
} from './index';
import { supportRefundLimits } from './refunds';

const ORG = SEED_IDS.organization;
const A = SEED_IDS.stores.brandA;
const customer = { id: null, type: 'customer' as const, requestId: 'req-refunds' };
const staff = { id: SEED_IDS.users.storeAdmin, type: 'staff' as const, requestId: 'req-refunds' };
const SECRET_A = 'whsec_test_brand_a_secret';
const env = {
  STRIPE_SECRET_KEY: 'sk_test_fake_global',
  STRIPE_WEBHOOK_SECRET_BRAND_A: SECRET_A,
} as NodeJS.ProcessEnv;
const address = {
  first_name: 'Jane',
  last_name: 'Doe',
  line1: 'Keizersgracht 1',
  city: 'Amsterdam',
  postal_code: '1015 CJ',
  country: 'NL',
};

let db: TestDatabase;
let a: ReturnType<typeof createTenantClient>;
let owner: ReturnType<typeof createOrganizationClient>;
let codeA: string;
let scopeA: { organizationId: string; storeId: string; salesChannelId: string | null };
let variants: { id: string }[];
let standardOptionId: string;
let warehouseId: string;
let fake: FakeStripe;

beforeAll(async () => {
  db = await createTestDatabase('core_refunds');
  await seed(db.owner, { log: () => {} });
  owner = createOrganizationClient(db.owner, { organizationId: ORG });
  a = createTenantClient(db.app, { organizationId: ORG, storeIds: [A] });
  codeA = (await owner.query<{ code: string }>(`SELECT code FROM store WHERE id = $1`, [A]))
    .rows[0]!.code;
  const channel = await owner.query<{ id: string }>(
    `SELECT id FROM sales_channel WHERE store_id = $1 AND code = 'web'`,
    [A],
  );
  scopeA = { organizationId: ORG, storeId: A, salesChannelId: channel.rows[0]!.id };
  const vs = await owner.query<{ id: string }>(
    `SELECT v.id
     FROM product_variant v JOIN product p ON p.id = v.product_id AND p.status = 'published'
     JOIN price pr ON pr.variant_id = v.id AND pr.currency = 'EUR' AND pr.min_quantity = 1
     WHERE v.store_id = $1 AND v.manage_inventory AND NOT v.allow_backorder
       AND coalesce((SELECT sum(il.available) FROM inventory_level il WHERE il.stock_item_id = v.stock_item_id), 0) >= 10
     ORDER BY v.sku`,
    [A],
  );
  variants = vs.rows;
  const opt = await owner.query<{ id: string }>(
    `SELECT id FROM shipping_option WHERE store_id = $1 AND code = 'standard'`,
    [A],
  );
  standardOptionId = opt.rows[0]!.id;
  const wh = await owner.query<{ id: string }>(`SELECT id FROM warehouse ORDER BY code LIMIT 1`);
  warehouseId = wh.rows[0]!.id;
  // Dev tokens for the Admin API route tests (explicit opt-in, as src/server.ts requires).
  process.env.CORE_DEV_TOKENS = '1';
  process.env.CORE_ORGANIZATION_ID = ORG;
  await initDb({ connectionString: db.app.options.connectionString! });
}, 180_000);

afterAll(async () => {
  await closePool();
  await db?.drop();
});

beforeEach(() => {
  fake = new FakeStripe();
  setPaymentProvider(createStripePaymentProvider({ apiFactory: () => fake, env }));
  setRefundRequester(paymentsRefundRequester);
});

let counter = 0;
async function capturedOrder(): Promise<{
  orderId: string;
  paymentId: string;
  intentId: string;
  amount: number;
}> {
  const n = counter++;
  const cart = await createCart(a, scopeA, {});
  await addLineItem(a, cart.id, { variant_id: variants[n % variants.length]!.id, quantity: 2 });
  await updateCart(a, cart.id, {
    email: `jane.doe+${n}@example.com`,
    shipping_address: address,
    billing_address: { ...address, country: 'NL' },
    shipping_option_id: standardOptionId,
  });
  const session = await createPaymentSession(a, cart.id, { provider: 'stripe' });
  fake.clientConfirm(session.session_id);
  const { order } = await completeCart(a, {
    cartId: cart.id,
    idempotencyKey: `place-${randomUUID()}`,
    actor: customer,
  });
  const p = await owner.query<{ id: string; provider_payment_id: string; amount_minor: string }>(
    `SELECT id, provider_payment_id, amount_minor::text FROM payment WHERE order_id = $1`,
    [order.id],
  );
  const paymentId = p.rows[0]!.id;
  await capturePayment(a, paymentId, { actor: staff, apiFactory: () => fake, env });
  return {
    orderId: order.id,
    paymentId,
    intentId: p.rows[0]!.provider_payment_id,
    amount: Number(p.rows[0]!.amount_minor),
  };
}

async function orderStatus(orderId: string): Promise<{ status: string; payment_status: string }> {
  const r = await owner.query<{ status: string; payment_status: string }>(
    `SELECT status, payment_status FROM "order" WHERE id = $1`,
    [orderId],
  );
  return r.rows[0]!;
}

async function eventsFor(
  aggregateId: string,
): Promise<{ topic: string; payload: Record<string, unknown> }[]> {
  const r = await owner.query<{ topic: string; payload: Record<string, unknown> }>(
    `SELECT topic, payload FROM outbox WHERE aggregate_id = $1 ORDER BY occurred_at, seq`,
    [aggregateId],
  );
  return r.rows;
}

const refundInput = (orderId: string, amountMinor: number, key = `k-${randomUUID()}`) => ({
  orderId,
  amountMinor,
  reason: 'goodwill' as const,
  idempotencyKey: key,
  actor: staff,
  requestedBy: SEED_IDS.users.storeAdmin,
});

// ---------------------------------------------------------------------------------------------- use case

describe('createRefund', () => {
  it('partial then full: rows, refund.issued with legal entity, order partially_refunded → refunded', async () => {
    const { orderId, paymentId, amount } = await capturedOrder();
    const part = Math.floor(amount / 3);
    const key = `first-${randomUUID()}`;

    const first = await createRefund(a, refundInput(orderId, part, key));
    expect(first.replayed).toBe(false);
    expect(first.refund).toMatchObject({
      order_id: orderId,
      payment_id: paymentId,
      return_id: null,
      amount: { amount_minor: part, currency: 'EUR' },
      reason: 'goodwill',
      status: 'succeeded',
      provider_refund_id: expect.stringMatching(/^re_/),
    });
    expect(await orderStatus(orderId)).toMatchObject({ payment_status: 'partially_refunded' });
    const issued = await eventsFor(first.refund.id);
    expect(issued.map((e) => e.topic)).toEqual(['refund.issued']);
    expect(issued[0]!.payload).toMatchObject({
      refund_id: first.refund.id,
      payment_id: paymentId,
      order_id: orderId,
      return_id: null,
      legal_entity_id: expect.stringMatching(/^[0-9a-f-]{36}$/),
      amount_minor: part,
      currency: 'EUR',
      reason: 'goodwill',
      provider_refund_id: first.refund.provider_refund_id,
    });
    // The provider got the store-scoped key, the intent and the amount — never a card or an email.
    const call = fake.callsOf('createRefund')[0]!;
    expect(call.params).toMatchObject({ amount: part });
    expect(call.idempotencyKey).toBe(`refund_${A}:${key}`); // store-scoped key, passed through to Stripe
    expect(JSON.stringify(call.params)).not.toMatch(/@|card/);

    const rest = await createRefund(a, refundInput(orderId, amount - part));
    expect(rest.refund.status).toBe('succeeded');
    expect(await orderStatus(orderId)).toMatchObject({ payment_status: 'refunded' });
    // The Admin order read model shows both.
    const admin = await getAdminOrder(a, orderId);
    expect(admin!.refunds.map((r) => r.amount.amount_minor).sort((x, y) => x - y)).toEqual(
      [part, amount - part].sort((x, y) => x - y),
    );
    // Written by whom: the requesting staff user.
    const row = await owner.query<{ requested_by: string }>(
      `SELECT requested_by FROM refund WHERE id = $1`,
      [first.refund.id],
    );
    expect(row.rows[0]!.requested_by).toBe(SEED_IDS.users.storeAdmin);
  });

  it('ceiling: a refund above captured minus refunded is 409 with the contract body; exactly the rest is fine', async () => {
    const { orderId, amount } = await capturedOrder();
    await createRefund(a, refundInput(orderId, 100));
    await expect(createRefund(a, refundInput(orderId, amount - 99))).rejects.toMatchObject({
      code: 'conflict',
      details: {
        field: 'amount_minor',
        captured_minor: amount,
        refunded_minor: 100,
        available_minor: amount - 100,
        requested_minor: amount - 99,
      },
    });
    expect(await orderStatus(orderId)).toMatchObject({ payment_status: 'partially_refunded' });
    const rest = await createRefund(a, refundInput(orderId, amount - 100));
    expect(rest.refund.status).toBe('succeeded');
    expect(await orderStatus(orderId)).toMatchObject({ payment_status: 'refunded' });
    await expect(createRefund(a, refundInput(orderId, 1))).rejects.toMatchObject({
      code: 'conflict',
      details: { available_minor: 0 },
    });
  });

  it('Idempotency-Key replay returns the same refund with ONE provider call; the key on another refund is 409', async () => {
    const { orderId } = await capturedOrder();
    const key = `replay-${randomUUID()}`;
    const first = await createRefund(a, refundInput(orderId, 250, key));
    const again = await createRefund(a, refundInput(orderId, 250, key));
    expect(again.replayed).toBe(true);
    expect(again.refund).toEqual(first.refund);
    expect(fake.callsOf('createRefund')).toHaveLength(1);
    expect((await eventsFor(first.refund.id)).map((e) => e.topic)).toEqual(['refund.issued']);
    await expect(createRefund(a, refundInput(orderId, 300, key))).rejects.toMatchObject({
      code: 'conflict',
      details: { refund_id: first.refund.id },
    });
    // Same key, same order and amount, but another REASON / payment: a different request, never a silent replay.
    await expect(
      createRefund(a, { ...refundInput(orderId, 250, key), reason: 'chargeback' }),
    ).rejects.toMatchObject({
      code: 'conflict',
      details: { differs: ['reason'], refund_id: first.refund.id },
    });
    await expect(
      createRefund(a, { ...refundInput(orderId, 250, key), paymentId: randomUUID() }),
    ).rejects.toMatchObject({ code: 'conflict', details: { differs: ['payment_id'] } });
    expect(fake.callsOf('createRefund')).toHaveLength(1);
    const { orderId: other } = await capturedOrder();
    await expect(createRefund(a, refundInput(other, 250, key))).rejects.toMatchObject({
      code: 'conflict',
    });
  });

  it('a Stripe failure: row failed + refund.failed, 402, order untouched; the same key replays the 402, a new key may retry', async () => {
    const { orderId, amount } = await capturedOrder();
    const key = `fail-${randomUUID()}`;
    fake.failNextRefund = 'charge_already_refunded';
    await expect(createRefund(a, refundInput(orderId, 400, key))).rejects.toMatchObject({
      code: 'payment_failed',
      details: { refund_id: expect.any(String), replayed: false },
    });
    const failedRow = await owner.query<{ id: string; status: string }>(
      `SELECT id, status FROM refund WHERE order_id = $1`,
      [orderId],
    );
    expect(failedRow.rows).toHaveLength(1);
    expect(failedRow.rows[0]!.status).toBe('failed');
    const ev = await eventsFor(failedRow.rows[0]!.id);
    expect(ev.map((e) => e.topic)).toEqual(['refund.failed']);
    expect(ev[0]!.payload).toMatchObject({
      failure_reason: 'charge_already_refunded',
      amount_minor: 400,
    });
    expect(await orderStatus(orderId)).toMatchObject({ payment_status: 'captured' });
    // Same key → the same failed refund, no second provider call.
    await expect(createRefund(a, refundInput(orderId, 400, key))).rejects.toMatchObject({
      code: 'payment_failed',
      details: { refund_id: failedRow.rows[0]!.id, replayed: true },
    });
    expect(fake.callsOf('createRefund')).toHaveLength(1);
    // A failed row does not hold money: a new key can refund the full amount.
    const retry = await createRefund(a, refundInput(orderId, amount));
    expect(retry.refund.status).toBe('succeeded');
    expect(await orderStatus(orderId)).toMatchObject({ payment_status: 'refunded' });
  });

  it('support limit: above the limit is 403 and nothing is written; no limit for admins', async () => {
    const { orderId } = await capturedOrder();
    await expect(
      createRefund(a, { ...refundInput(orderId, 300), limitByCurrency: { EUR: 200 } }),
    ).rejects.toMatchObject({
      code: 'forbidden',
      details: { limit_minor: 200, requested_minor: 300, currency: 'EUR' },
    });
    const rows = await owner.query(`SELECT 1 FROM refund WHERE order_id = $1`, [orderId]);
    expect(rows.rows).toHaveLength(0);
    expect(fake.callsOf('createRefund')).toHaveLength(0);
    // #969: a map WITHOUT the payment's currency refuses — a missing entry never means unlimited; so does {}
    for (const limitByCurrency of [{ JPY: 1_000_000 }, {}]) {
      await expect(
        createRefund(a, { ...refundInput(orderId, 1), limitByCurrency }),
      ).rejects.toMatchObject({ code: 'forbidden', details: { currency: 'EUR' } });
    }
    expect(
      (await owner.query(`SELECT 1 FROM refund WHERE order_id = $1`, [orderId])).rows,
    ).toHaveLength(0);
    expect(fake.callsOf('createRefund')).toHaveLength(0);
    // at the ceiling exactly is allowed
    const atLimit = await createRefund(a, {
      ...refundInput(orderId, 200),
      limitByCurrency: { EUR: 200 },
    });
    expect(atLimit.refund.status).toBe('succeeded');
    const ok = await createRefund(a, { ...refundInput(orderId, 300), limitByCurrency: null });
    expect(ok.refund.status).toBe('succeeded');
  });

  it('supportRefundLimits: absent = no ceiling; a map = its valid entries; anything unreadable fails CLOSED', () => {
    expect(supportRefundLimits(undefined)).toBeNull();
    expect(supportRefundLimits({ EUR: 5000, JPY: 0 })).toEqual({ EUR: 5000, JPY: 0 });
    expect(supportRefundLimits({ EUR: 5000, USD: -1, GBP: 1.5, CHF: '100' })).toEqual({
      EUR: 5000,
    });
    // a bare integer from before migration 0211, null, a string, an array: support is refused everywhere
    for (const unreadable of [5000, null, '5000', [5000]]) {
      expect(supportRefundLimits(unreadable)).toEqual({});
    }
  });

  it('refuses an uncaptured payment (409), an unknown order (404) and an unknown payment id (404)', async () => {
    // authorized, not captured
    const n = counter++;
    const cart = await createCart(a, scopeA, {});
    await addLineItem(a, cart.id, { variant_id: variants[n % variants.length]!.id, quantity: 1 });
    await updateCart(a, cart.id, {
      email: `jane.doe+${n}@example.com`,
      shipping_address: address,
      billing_address: address,
      shipping_option_id: standardOptionId,
    });
    const session = await createPaymentSession(a, cart.id, { provider: 'stripe' });
    fake.clientConfirm(session.session_id);
    const { order } = await completeCart(a, {
      cartId: cart.id,
      idempotencyKey: `place-${randomUUID()}`,
      actor: customer,
    });
    await expect(createRefund(a, refundInput(order.id, 1))).rejects.toMatchObject({
      code: 'conflict',
      details: { field: 'payment_status', from: 'authorized', to: 'captured' },
    });
    await expect(createRefund(a, refundInput(randomUUID(), 1))).rejects.toMatchObject({
      code: 'not_found',
    });
    const { orderId } = await capturedOrder();
    await expect(
      createRefund(a, { ...refundInput(orderId, 1), paymentId: randomUUID() }),
    ).rejects.toMatchObject({ code: 'not_found' });
  });
});

// ---------------------------------------------------------------------------------------------- returns seam

describe('return-driven refunds through the returns module', () => {
  it('receiveReturn → the requester writes the refund row + refund.issued, the return stores the id, the order moves', async () => {
    const { orderId, paymentId, amount } = await capturedOrder();
    const line = await owner.query<{ id: string; quantity: number }>(
      `SELECT id, quantity FROM order_line_item WHERE order_id = $1`,
      [orderId],
    );
    // A return needs a shipped order (the orders module refuses otherwise: "cancel the order instead"). The
    // shipping path is window 8's; put the order in the shipped state directly for this test.
    await owner.query(
      `UPDATE "order" SET status = 'processing', fulfillment_status = 'fulfilled' WHERE id = $1`,
      [orderId],
    );
    await owner.query(
      `UPDATE order_line_item SET fulfilled_quantity = quantity WHERE order_id = $1`,
      [orderId],
    );
    const ret = await requestReturn(a, orderId, {
      items: [{ order_line_item_id: line.rows[0]!.id, quantity: 1 }],
      reason: 'wrong size',
      actor: staff,
    });
    const received = await receiveReturn(a, ret.id, {
      warehouseId,
      items: [{ order_line_item_id: line.rows[0]!.id, quantity: 1, condition: 'resellable' }],
      actor: staff,
    });
    expect(received.status).toBe('refunded');
    expect(received.refund_id).toEqual(expect.any(String));
    const row = await owner.query<{
      id: string;
      status: string;
      reason: string;
      return_id: string;
      amount_minor: string;
      idempotency_key: string;
    }>(
      `SELECT id, status, reason, return_id, amount_minor::text, idempotency_key FROM refund WHERE order_id = $1`,
      [orderId],
    );
    expect(row.rows).toHaveLength(1);
    expect(row.rows[0]).toMatchObject({
      id: received.refund_id,
      status: 'succeeded',
      reason: 'return',
      return_id: ret.id,
      idempotency_key: `${A}:return:${ret.id}`,
    });
    const refunded = Number(row.rows[0]!.amount_minor);
    expect(refunded).toBeGreaterThan(0);
    expect(refunded).toBeLessThan(amount); // one of two units
    const ev = await eventsFor(received.refund_id!);
    expect(ev.map((e) => e.topic)).toEqual(['refund.issued']);
    expect(ev[0]!.payload).toMatchObject({
      return_id: ret.id,
      reason: 'return',
      payment_id: paymentId,
    });
    // The returns module moved the order (one writer of payment_status in that transaction).
    expect(await orderStatus(orderId)).toMatchObject({ payment_status: 'partially_refunded' });
    expect((await getReturn(a, ret.id))!.refund_id).toBe(received.refund_id);
  });
});

// ---------------------------------------------------------------------------------------------- webhooks

describe('refund settlement through the webhook receiver', () => {
  function refundEvent(
    type: string,
    refund: { id: string; amount: number; status: string; intent: string; failure_reason?: string },
  ): { id: string; raw: Buffer } {
    const id = `evt_${randomUUID().replace(/-/g, '')}`;
    const body = {
      id,
      object: 'event',
      created: Math.floor(Date.now() / 1000),
      livemode: false,
      type,
      data: {
        object: {
          id: refund.id,
          object: 'refund',
          amount: refund.amount,
          currency: 'eur',
          status: refund.status,
          payment_intent: refund.intent,
          failure_reason: refund.failure_reason ?? null,
          receipt_number: '1234-5678',
          metadata: { reason: 'goodwill' },
        },
      },
    };
    return { id, raw: Buffer.from(JSON.stringify(body), 'utf8') };
  }
  const deliver = (raw: Buffer) =>
    handleStripeWebhook({
      client: a,
      storeCode: codeA,
      rawBody: raw,
      signatureHeader: signStripePayload(raw, SECRET_A),
      env,
      log: () => {},
    });

  it('refund.updated failed on a succeeded refund → row failed + refund.failed (order stays, manual action)', async () => {
    const { orderId, intentId } = await capturedOrder();
    const { refund } = await createRefund(a, refundInput(orderId, 200));
    const r = await deliver(
      refundEvent('refund.updated', {
        id: refund.provider_refund_id!,
        amount: 200,
        status: 'failed',
        intent: intentId,
        failure_reason: 'lost_or_stolen_card',
      }).raw,
    );
    expect(r).toMatchObject({ kind: 'processed' });
    const row = await owner.query<{ status: string }>(`SELECT status FROM refund WHERE id = $1`, [
      refund.id,
    ]);
    expect(row.rows[0]!.status).toBe('failed');
    const ev = await eventsFor(refund.id);
    expect(ev.map((e) => e.topic)).toEqual(['refund.issued', 'refund.failed']);
    expect(ev[1]!.payload).toMatchObject({ failure_reason: 'lost_or_stolen_card' });
    expect(await orderStatus(orderId)).toMatchObject({ payment_status: 'partially_refunded' });
    // Again → skipped; a later "succeeded" for a failed row is a conflict for a human.
    expect(
      await deliver(
        refundEvent('refund.updated', {
          id: refund.provider_refund_id!,
          amount: 200,
          status: 'failed',
          intent: intentId,
        }).raw,
      ),
    ).toMatchObject({ kind: 'skipped', reason: 'already failed' });
    const conflict = await deliver(
      refundEvent('refund.updated', {
        id: refund.provider_refund_id!,
        amount: 200,
        status: 'succeeded',
        intent: intentId,
      }).raw,
    );
    expect(conflict).toMatchObject({
      kind: 'failed',
      reason: expect.stringContaining('state_conflict'),
    });
    expect((await getWebhookEvent(a, conflict.eventId))!.status).toBe('failed');
  });

  it('a refund Stripe only ACCEPTS stays pending: no refund.issued, order untouched, ceiling held; the webhook issues it', async () => {
    const { orderId, intentId, amount } = await capturedOrder();
    fake.pendingNextRefund = true;
    const { refund } = await createRefund(a, refundInput(orderId, amount));
    expect(refund).toMatchObject({
      status: 'pending',
      provider_refund_id: expect.stringMatching(/^re_/),
    });
    // Accounting sees NOTHING yet, and the order has not moved.
    expect(await eventsFor(refund.id)).toEqual([]);
    expect(await orderStatus(orderId)).toMatchObject({ payment_status: 'captured' });
    // The pending row holds its money: nothing more can be refunded meanwhile.
    await expect(createRefund(a, refundInput(orderId, 1))).rejects.toMatchObject({
      code: 'conflict',
      details: { available_minor: 0, refunded_minor: amount },
    });
    // Stripe settles it → the webhook path is the one and only emitter of refund.issued.
    const settled = await deliver(
      refundEvent('refund.updated', {
        id: refund.provider_refund_id!,
        amount,
        status: 'succeeded',
        intent: intentId,
      }).raw,
    );
    expect(settled).toMatchObject({ kind: 'processed' });
    expect((await eventsFor(refund.id)).map((e) => e.topic)).toEqual(['refund.issued']);
    expect(await orderStatus(orderId)).toMatchObject({ payment_status: 'refunded' });
  });

  it('settled money drives the order status, reserved money drives the ceiling: a pending remainder does not make the order refunded', async () => {
    const { orderId, intentId, amount } = await capturedOrder();
    const settledPart = await createRefund(a, refundInput(orderId, 300));
    expect(settledPart.refund.status).toBe('succeeded');
    fake.pendingNextRefund = true;
    const rest = await createRefund(a, refundInput(orderId, amount - 300));
    expect(rest.refund.status).toBe('pending');
    // Everything is RESERVED (nothing more can be refunded) …
    await expect(createRefund(a, refundInput(orderId, 1))).rejects.toMatchObject({
      code: 'conflict',
      details: { available_minor: 0 },
    });
    // … but only 300 has SETTLED: the order is partially refunded, not refunded.
    expect(await orderStatus(orderId)).toMatchObject({ payment_status: 'partially_refunded' });
    await deliver(
      refundEvent('refund.updated', {
        id: rest.refund.provider_refund_id!,
        amount: amount - 300,
        status: 'succeeded',
        intent: intentId,
      }).raw,
    );
    expect(await orderStatus(orderId)).toMatchObject({ payment_status: 'refunded' });
  });

  it('a pending refund that FAILS at Stripe: refund.failed only — accounting never saw an issued refund', async () => {
    const { orderId, intentId } = await capturedOrder();
    fake.pendingNextRefund = true;
    const { refund } = await createRefund(a, refundInput(orderId, 300));
    expect(refund.status).toBe('pending');
    const r = await deliver(
      refundEvent('refund.failed', {
        id: refund.provider_refund_id!,
        amount: 300,
        status: 'failed',
        intent: intentId,
        failure_reason: 'expired_or_canceled_card',
      }).raw,
    );
    expect(r).toMatchObject({ kind: 'processed' });
    const ev = await eventsFor(refund.id);
    expect(ev.map((e) => e.topic)).toEqual(['refund.failed']);
    expect(ev[0]!.payload).toMatchObject({ failure_reason: 'expired_or_canceled_card' });
    expect(await orderStatus(orderId)).toMatchObject({ payment_status: 'captured' });
    // The failed row released its money: the full amount is refundable again.
    const retry = await createRefund(a, refundInput(orderId, 300));
    expect(retry.refund.status).toBe('succeeded');
  });

  it('return-driven + pending: the return stays received until the webhook settles, then it is refunded and the order moves', async () => {
    const { orderId, intentId } = await capturedOrder();
    await owner.query(
      `UPDATE "order" SET status = 'processing', fulfillment_status = 'fulfilled' WHERE id = $1`,
      [orderId],
    );
    await owner.query(
      `UPDATE order_line_item SET fulfilled_quantity = quantity WHERE order_id = $1`,
      [orderId],
    );
    const line = await owner.query<{ id: string }>(
      `SELECT id FROM order_line_item WHERE order_id = $1`,
      [orderId],
    );
    const ret = await requestReturn(a, orderId, {
      items: [{ order_line_item_id: line.rows[0]!.id, quantity: 1 }],
      reason: 'wrong size',
      actor: staff,
    });
    fake.pendingNextRefund = true;
    const received = await receiveReturn(a, ret.id, {
      warehouseId,
      items: [{ order_line_item_id: line.rows[0]!.id, quantity: 1, condition: 'resellable' }],
      actor: staff,
    });
    expect(received.status).toBe('received'); // not refunded yet
    const row = await owner.query<{
      id: string;
      status: string;
      provider_refund_id: string;
      amount_minor: string;
    }>(
      `SELECT id, status, provider_refund_id, amount_minor::text FROM refund WHERE order_id = $1`,
      [orderId],
    );
    expect(row.rows[0]).toMatchObject({ status: 'pending' });
    expect(await eventsFor(row.rows[0]!.id)).toEqual([]);
    expect(await orderStatus(orderId)).toMatchObject({ payment_status: 'captured' });
    const settled = await deliver(
      refundEvent('refund.updated', {
        id: row.rows[0]!.provider_refund_id,
        amount: Number(row.rows[0]!.amount_minor),
        status: 'succeeded',
        intent: intentId,
      }).raw,
    );
    expect(settled).toMatchObject({ kind: 'processed' });
    expect((await eventsFor(row.rows[0]!.id)).map((e) => e.topic)).toEqual(['refund.issued']);
    const after = await getReturn(a, ret.id);
    expect(after).toMatchObject({ status: 'refunded', refund_id: row.rows[0]!.id });
    expect(await orderStatus(orderId)).toMatchObject({ payment_status: 'partially_refunded' });
  });

  it('refund.updated succeeded on a pending refund → row succeeded + refund.issued + order transition; then a duplicate is skipped', async () => {
    const { orderId, intentId, amount } = await capturedOrder();
    const { refund } = await createRefund(a, refundInput(orderId, amount));
    // A row left `pending` (here forced, to cover settling a row whatever produced it).
    await owner.query(`UPDATE refund SET status = 'pending' WHERE id = $1`, [refund.id]);
    await owner.query(`DELETE FROM outbox WHERE aggregate_id = $1`, [refund.id]);
    await owner.query(`UPDATE "order" SET payment_status = 'captured' WHERE id = $1`, [orderId]);
    const r = await deliver(
      refundEvent('refund.updated', {
        id: refund.provider_refund_id!,
        amount,
        status: 'succeeded',
        intent: intentId,
      }).raw,
    );
    expect(r).toMatchObject({ kind: 'processed' });
    const row = await owner.query<{ status: string }>(`SELECT status FROM refund WHERE id = $1`, [
      refund.id,
    ]);
    expect(row.rows[0]!.status).toBe('succeeded');
    expect((await eventsFor(refund.id)).map((e) => e.topic)).toEqual(['refund.issued']);
    expect(await orderStatus(orderId)).toMatchObject({ payment_status: 'refunded' });
    expect(
      await deliver(
        refundEvent('refund.updated', {
          id: refund.provider_refund_id!,
          amount,
          status: 'succeeded',
          intent: intentId,
        }).raw,
      ),
    ).toMatchObject({ kind: 'skipped', reason: 'already succeeded' });
    // Unknown refund id and the informational charge.refunded are skipped, never errors.
    expect(
      await deliver(
        refundEvent('refund.updated', {
          id: 're_unknown',
          amount: 1,
          status: 'succeeded',
          intent: intentId,
        }).raw,
      ),
    ).toMatchObject({ kind: 'skipped', reason: expect.stringContaining('no refund row') });
  });
});

// ---------------------------------------------------------------------------------------------- Admin API

describe('POST /admin/stores/:storeId/orders/:orderId/refunds', () => {
  function app() {
    const e = express();
    mountCoreMiddleware(e, new DevTokenVerifier(), { moduleRouters: [paymentsAdminRouter()] });
    return e;
  }
  const post = (
    subject: string,
    orderId: string,
    body: unknown,
    key: string | null = `k-${randomUUID()}`,
  ) => {
    let r = request(app())
      .post(`/admin/stores/${A}/orders/${orderId}/refunds`)
      .set('Authorization', `Bearer dev:${subject}`);
    if (key) r = r.set('Idempotency-Key', key);
    return r.send(body);
  };

  it('201 for support within the store limit, 403 above it, 201 for a store admin above it, 403 for staff', async () => {
    const { orderId, amount } = await capturedOrder();
    expect(amount).toBeGreaterThan(5000); // the seeded support_refund_limit_minor
    const ok = await post('seed-support', orderId, { amount_minor: 500, reason: 'goodwill' });
    expect(ok.status).toBe(201);
    expect(ok.body).toMatchObject({
      order_id: orderId,
      amount: { amount_minor: 500, currency: 'EUR' },
      reason: 'goodwill',
      status: 'succeeded',
      provider_refund_id: expect.stringMatching(/^re_/),
    });
    const tooMuch = await post('seed-support', orderId, { amount_minor: 5001, reason: 'goodwill' });
    expect(tooMuch.status).toBe(403);
    expect(tooMuch.body).toMatchObject({ code: 'forbidden', details: { limit_minor: 5000 } });
    const admin = await post('seed-store-admin', orderId, {
      amount_minor: 5001,
      reason: 'goodwill',
    });
    expect(admin.status).toBe(201);
    const staffRes = await post('seed-store-staff', orderId, {
      amount_minor: 1,
      reason: 'goodwill',
    });
    expect(staffRes.status).toBe(403);
    expect(staffRes.body).toMatchObject({ code: 'forbidden' });
  });

  it('exemption: organization finance and owner refund above the limit; support is capped; staff has no permission', async () => {
    const { orderId, amount } = await capturedOrder();
    // Independent of the order's size: a small limit for this test only (restored below).
    expect(amount).toBeGreaterThan(1000);
    await owner.query(
      `UPDATE store SET settings = jsonb_set(settings, '{support_refund_limit_minor}', '{"EUR": 100}') WHERE id = $1`,
      [A],
    );
    // Under the contract, createRefund needs `support` on the store, and finance alone does not hold it (FGA
    // model and ADR 0002 stub agree): a finance-only user is refused by the permission check, nothing written.
    const financeOnly = await post('seed-finance', orderId, {
      amount_minor: 1,
      reason: 'goodwill',
    });
    expect(financeOnly.status).toBe(403);
    expect(fake.callsOf('createRefund')).toHaveLength(0);
    // A finance user who ALSO holds support passes the gate and is exempt from the support limit through
    // `finance` on the organization — finance is NOT a store admin in the model, hence the second check.
    await owner.query(
      `INSERT INTO role_assignment (organization_id, staff_user_id, relation, object_type, object_id)
       VALUES ($1, $2, 'support', 'organization', $1)`,
      [ORG, SEED_IDS.users.finance],
    );
    const finance = await post('seed-finance', orderId, { amount_minor: 101, reason: 'goodwill' });
    expect(finance.status).toBe(201);
    const ownerRes = await post('seed-owner', orderId, { amount_minor: 101, reason: 'goodwill' });
    expect(ownerRes.status).toBe(201);
    const support = await post('seed-support', orderId, { amount_minor: 101, reason: 'goodwill' });
    expect(support.status).toBe(403);
    expect(support.body).toMatchObject({
      code: 'forbidden',
      details: { limit_minor: 100, requested_minor: 101 },
    });
    const supportOk = await post('seed-support', orderId, {
      amount_minor: 100,
      reason: 'goodwill',
    });
    expect(supportOk.status).toBe(201);
    const staffRes = await post('seed-store-staff', orderId, {
      amount_minor: 1,
      reason: 'goodwill',
    });
    expect(staffRes.status).toBe(403);
    const rows = await owner.query<{ requested_by: string }>(
      `SELECT requested_by FROM refund WHERE order_id = $1 ORDER BY created_at`,
      [orderId],
    );
    expect(rows.rows.map((r) => r.requested_by)).toEqual([
      SEED_IDS.users.finance,
      SEED_IDS.users.owner,
      SEED_IDS.users.support,
    ]);
    await owner.query(
      `UPDATE store SET settings = jsonb_set(settings, '{support_refund_limit_minor}', '{"EUR": 5000}') WHERE id = $1`,
      [A],
    );
  });

  it('#969 per-currency limit: a currency missing from the map refuses support (403 naming it), {} refuses every support refund, a value nobody can read is never "no ceiling"; store admin, owner and finance are not limited', async () => {
    const { orderId } = await capturedOrder(); // an EUR payment
    const setLimit = (json: string) =>
      owner.query(
        `UPDATE store SET settings = jsonb_set(settings, '{support_refund_limit_minor}', $2::jsonb) WHERE id = $1`,
        [A, json],
      );
    // finance holds `support` too in this test (as in the exemption test above); idempotent
    await owner.query(
      `INSERT INTO role_assignment (organization_id, staff_user_id, relation, object_type, object_id)
       SELECT $1, $2, 'support', 'organization', $1
        WHERE NOT EXISTS (SELECT 1 FROM role_assignment WHERE staff_user_id = $2 AND relation = 'support')`,
      [ORG, SEED_IDS.users.finance],
    );
    try {
      // a map without EUR; an empty map; a bare integer the migration has not rewritten; a string
      for (const limits of ['{"USD": 100000}', '{}', '5000', '"no limit"']) {
        await setLimit(limits);
        const support = await post('seed-support', orderId, {
          amount_minor: 1,
          reason: 'goodwill',
        });
        expect(support.status, limits).toBe(403);
        expect(support.body, limits).toMatchObject({
          code: 'forbidden',
          details: { currency: 'EUR' },
        });
        expect(String(support.body.message)).toContain('EUR');
        for (const subject of ['seed-store-admin', 'seed-owner', 'seed-finance']) {
          const res = await post(subject, orderId, { amount_minor: 1, reason: 'goodwill' });
          expect(res.status, `${subject} with ${limits}`).toBe(201);
        }
      }
      // nothing was written for the refused requests: only the twelve allowed refunds exist
      const rows = await owner.query(`SELECT 1 FROM refund WHERE order_id = $1`, [orderId]);
      expect(rows.rows).toHaveLength(12);
      // the currency listed: support is capped at that amount, in that currency
      await setLimit('{"EUR": 50, "USD": 100000}');
      expect(
        (await post('seed-support', orderId, { amount_minor: 51, reason: 'goodwill' })).status,
      ).toBe(403);
      expect(
        (await post('seed-support', orderId, { amount_minor: 50, reason: 'goodwill' })).status,
      ).toBe(201);
      // the setting ABSENT: no ceiling, as before #969
      await owner.query(
        `UPDATE store SET settings = settings - 'support_refund_limit_minor' WHERE id = $1`,
        [A],
      );
      expect(
        (await post('seed-support', orderId, { amount_minor: 60, reason: 'goodwill' })).status,
      ).toBe(201);
    } finally {
      await setLimit('{"EUR": 5000}');
    }
  });

  it('a PSP failure is a literal 402 with the refund id, and the same key answers the same 402; pending is a 201', async () => {
    const { orderId } = await capturedOrder();
    const key = `http-fail-${randomUUID()}`;
    fake.failNextRefund = 'charge_already_refunded';
    const failed = await post(
      'seed-store-admin',
      orderId,
      { amount_minor: 10, reason: 'goodwill' },
      key,
    );
    expect(failed.status).toBe(402);
    expect(failed.body).toMatchObject({
      code: 'payment_failed',
      details: { refund_id: expect.any(String), replayed: false },
    });
    const again = await post(
      'seed-store-admin',
      orderId,
      { amount_minor: 10, reason: 'goodwill' },
      key,
    );
    expect(again.status).toBe(402);
    expect(again.body.details).toMatchObject({
      refund_id: failed.body.details.refund_id,
      replayed: true,
    });
    fake.pendingNextRefund = true;
    const pending = await post('seed-store-admin', orderId, {
      amount_minor: 10,
      reason: 'goodwill',
    });
    expect(pending.status).toBe(201);
    expect(pending.body).toMatchObject({ status: 'pending' });
  });

  it('400 without Idempotency-Key or with a body the spec rejects; 409 ceiling renders the contract error', async () => {
    const { orderId, amount } = await capturedOrder();
    const noKey = await post(
      'seed-store-admin',
      orderId,
      { amount_minor: 1, reason: 'goodwill' },
      null,
    );
    expect(noKey.status).toBe(400);
    expect(noKey.body).toMatchObject({ code: 'validation_error' });
    const badBody = await post('seed-store-admin', orderId, { amount_minor: 0, reason: 'because' });
    expect(badBody.status).toBe(400);
    const over = await post('seed-store-admin', orderId, {
      amount_minor: amount + 1,
      reason: 'goodwill',
    });
    expect(over.status).toBe(409);
    expect(over.body).toMatchObject({ code: 'conflict', details: { field: 'amount_minor' } });
    // Replay through HTTP: same key → same refund, 201.
    const key = `http-${randomUUID()}`;
    const one = await post(
      'seed-store-admin',
      orderId,
      { amount_minor: 10, reason: 'goodwill' },
      key,
    );
    const two = await post(
      'seed-store-admin',
      orderId,
      { amount_minor: 10, reason: 'goodwill' },
      key,
    );
    expect(one.status).toBe(201);
    expect(two.status).toBe(201);
    expect(two.body.id).toBe(one.body.id);
  });
});
