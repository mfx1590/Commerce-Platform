// #918: cancel-refund reconciliation, with window 7's real Stripe provider over FakeStripe. Orphan refunds (the PSP
// refunded, no row of ours) are recorded from Stripe — amount and currency from Stripe, once; a PENDING row of ours
// is never duplicated; `charge.refunded` reconciles through the signed webhook; a refund that FAILS at the PSP on a
// cancelled order flags `refund_attention` (audited) and a later successful refund clears it (audited); the Stripe
// client's timeout is an UNKNOWN outcome, never a definitive failure.
import { randomUUID } from 'node:crypto';
import express from 'express';
import request from 'supertest';
import { createOrganizationClient, createTenantClient, SEED_IDS, seed } from '@platform/db';
import { createTestDatabase, type TestDatabase } from '@platform/db/testing';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { DevTokenVerifier, moduleAdminRouters } from '../src/http';
import { closePool, initDb } from '../src/lib/db';
import { addLineItem, createCart, updateCart } from '../src/modules/cart';
import { completeCart, createPaymentSession, setPaymentProvider } from '../src/modules/checkout';
import { getStoreOrder, setCancelRefunder, setRefundAttentionInTx } from '../src/modules/orders';
import {
  capturePayment,
  createRefund,
  createRefundIn,
  createStripePaymentProvider,
  FakeStripe,
  handleStripeWebhook,
  reconcilePaymentRefunds,
  recordFailedRefundAttempt,
  signStripePayload,
  StripeClient,
  StripeError,
} from '../src/modules/payments';
import { mountCoreMiddleware } from '../src/server';
import { paymentsCancelRefunder } from '../src/wiring';

const ORG = SEED_IDS.organization;
const A = SEED_IDS.stores.brandA;
const customer = { id: null, type: 'customer' as const, requestId: 'req-918' };
const staff = { id: SEED_IDS.users.storeAdmin, type: 'staff' as const, requestId: 'req-918' };
const system = { id: null, type: 'system' as const, requestId: 'req-918' };
// fixture values no secret scanner rule matches; FakeStripe and the HMAC check never look at their shape
const WEBHOOK_SECRET = 'fixture-webhook-signing-value';
const env = {
  STRIPE_SECRET_KEY: 'fixture-not-a-key',
  STRIPE_WEBHOOK_SECRET: WEBHOOK_SECRET,
} as NodeJS.ProcessEnv;
const NL = {
  first_name: 'Jane',
  last_name: 'Doe',
  line1: 'Keizersgracht 1',
  city: 'Amsterdam',
  postal_code: '1015 CJ',
  country: 'NL',
};

let db: TestDatabase;
let owner: ReturnType<typeof createOrganizationClient>;
let a: ReturnType<typeof createTenantClient>;
let app: express.Express;
let fake: FakeStripe;
let codeA: string;

beforeAll(async () => {
  db = await createTestDatabase('core_refund_reconcile');
  await seed(db.owner, { log: () => {} });
  owner = createOrganizationClient(db.owner, { organizationId: ORG });
  a = createTenantClient(db.app, { organizationId: ORG, storeIds: [A] });
  codeA = (await owner.query<{ code: string }>(`SELECT code FROM store WHERE id = $1`, [A]))
    .rows[0]!.code;
  process.env.CORE_DEV_TOKENS = '1';
  process.env.CORE_ORGANIZATION_ID = ORG;
  await initDb({ connectionString: db.app.options.connectionString! });
  app = express();
  mountCoreMiddleware(app, new DevTokenVerifier(), { moduleRouters: moduleAdminRouters() });
}, 180_000);

afterAll(async () => {
  setCancelRefunder(null);
  await closePool();
  await db?.drop();
});

beforeEach(() => {
  fake = new FakeStripe();
  setPaymentProvider(createStripePaymentProvider({ apiFactory: () => fake, env }));
  setCancelRefunder(paymentsCancelRefunder);
});

async function capturedOrder() {
  const channel = await owner.query<{ id: string }>(
    `SELECT id FROM sales_channel WHERE store_id = $1 AND code = 'web'`,
    [A],
  );
  const variant = await owner.query<{ id: string }>(
    `SELECT v.id FROM product_variant v JOIN product p ON p.id = v.product_id AND p.status = 'published'
     JOIN price pr ON pr.variant_id = v.id AND pr.currency = 'EUR' AND pr.min_quantity = 1
     WHERE v.store_id = $1 AND v.manage_inventory AND NOT v.allow_backorder
       AND (SELECT sum(il.available) FROM inventory_level il WHERE il.stock_item_id = v.stock_item_id) >= 10
     ORDER BY v.sku LIMIT 1`,
    [A],
  );
  const cart = await createCart(a, {
    organizationId: ORG,
    storeId: A,
    salesChannelId: channel.rows[0]!.id,
  });
  await addLineItem(a, cart.id, { variant_id: variant.rows[0]!.id, quantity: 2 });
  const option = await owner.query<{ id: string }>(
    `SELECT id FROM shipping_option WHERE store_id = $1 AND code = 'standard'`,
    [A],
  );
  await updateCart(a, cart.id, {
    email: `reconcile-918+${randomUUID().slice(0, 8)}@example.com`,
    shipping_address: NL,
    billing_address: NL,
    shipping_option_id: option.rows[0]!.id,
  });
  const session = await createPaymentSession(a, cart.id, { provider: 'stripe' });
  fake.clientConfirm(session.session_id);
  const { order } = await completeCart(a, {
    cartId: cart.id,
    idempotencyKey: `place-${randomUUID()}`,
    actor: customer,
  });
  const p = await owner.query<{ id: string; amount_minor: string; provider_payment_id: string }>(
    `SELECT id, amount_minor::text, provider_payment_id FROM payment WHERE order_id = $1`,
    [order.id],
  );
  await capturePayment(a, p.rows[0]!.id, { actor: staff, apiFactory: () => fake, env });
  return {
    orderId: order.id,
    paymentId: p.rows[0]!.id,
    intentId: p.rows[0]!.provider_payment_id,
    captured: Number(p.rows[0]!.amount_minor),
  };
}

async function refundsOf(orderId: string) {
  const r = await owner.query<{
    amount_minor: string;
    currency: string;
    reason: string;
    status: string;
    provider_refund_id: string | null;
  }>(
    `SELECT amount_minor::text, currency, reason, status, provider_refund_id FROM refund
     WHERE order_id = $1 ORDER BY created_at`,
    [orderId],
  );
  return r.rows.map((x) => ({ ...x, amount_minor: Number(x.amount_minor) }));
}

async function issuedCount(orderId: string) {
  const r = await owner.query<{ n: number }>(
    `SELECT count(*)::int AS n FROM outbox WHERE topic = 'refund.issued' AND payload->>'order_id' = $1`,
    [orderId],
  );
  return r.rows[0]!.n;
}

async function orderOf(orderId: string) {
  const r = await owner.query<{
    status: string;
    payment_status: string;
    metadata: Record<string, unknown>;
  }>(`SELECT status, payment_status, metadata FROM "order" WHERE id = $1`, [orderId]);
  return r.rows[0]!;
}

function signed(body: unknown) {
  const raw = Buffer.from(JSON.stringify(body));
  return { raw, header: signStripePayload(raw, WEBHOOK_SECRET) };
}

async function deliver(body: Record<string, unknown>) {
  const { raw, header } = signed({
    id: `evt_${randomUUID().replace(/-/g, '')}`,
    object: 'event',
    api_version: '2024-06-20',
    created: Math.floor(Date.now() / 1000),
    livemode: false,
    request: { id: null, idempotency_key: null },
    ...body,
  });
  return handleStripeWebhook({
    client: a,
    storeCode: codeA,
    rawBody: raw,
    signatureHeader: header,
    env,
    apiFactory: () => fake,
    log: () => {},
  });
}

describe('orphan PSP refunds are reconciled from Stripe (#918)', () => {
  it('a refund made at Stripe without us: one row + one refund.issued, amount and currency FROM STRIPE; a second run adds nothing', async () => {
    const o = await capturedOrder();
    const outside = fake.refundOutsideUs(o.intentId, 123); // a Dashboard refund: no metadata of ours
    const created = await reconcilePaymentRefunds(a, {
      paymentId: o.paymentId,
      api: fake,
      actor: system,
    });
    expect(created).toHaveLength(1);
    expect(await refundsOf(o.orderId)).toEqual([
      {
        amount_minor: 123,
        currency: 'EUR',
        reason: 'goodwill',
        status: 'succeeded',
        provider_refund_id: outside.id,
      },
    ]);
    expect(await issuedCount(o.orderId)).toBe(1);
    expect((await orderOf(o.orderId)).payment_status).toBe('partially_refunded');
    expect(
      await reconcilePaymentRefunds(a, { paymentId: o.paymentId, api: fake, actor: system }),
    ).toEqual([]);
    expect(await issuedCount(o.orderId)).toBe(1);
  });

  it('our own refund whose answer was lost: reconciled with ITS reason from the metadata (cancellation)', async () => {
    const o = await capturedOrder();
    fake.refundOutsideUs(o.intentId, o.captured, { reason: 'cancellation', order_id: o.orderId });
    await reconcilePaymentRefunds(a, { paymentId: o.paymentId, api: fake, actor: system });
    expect(await refundsOf(o.orderId)).toEqual([
      expect.objectContaining({
        amount_minor: o.captured,
        reason: 'cancellation',
        status: 'succeeded',
      }),
    ]);
    expect((await orderOf(o.orderId)).payment_status).toBe('refunded');
  });

  it('a PENDING row of ours is never duplicated, even when Stripe already settled it', async () => {
    const o = await capturedOrder();
    fake.pendingNextRefund = true;
    expect(
      (
        await request(app)
          .post(`/admin/stores/${A}/orders/${o.orderId}/cancel`)
          .set('Authorization', 'Bearer dev:seed-store-admin')
          .send({ reason_code: 'customer_request' })
      ).status,
    ).toBe(200);
    const [row] = await refundsOf(o.orderId);
    expect(row).toMatchObject({ status: 'pending' });
    // Stripe settles it, our webhook has not arrived yet
    const stripeRefund = fake.refunds.get(row!.provider_refund_id!)!;
    stripeRefund.status = 'succeeded';
    expect(
      await reconcilePaymentRefunds(a, { paymentId: o.paymentId, api: fake, actor: system }),
    ).toEqual([]);
    expect(await refundsOf(o.orderId)).toHaveLength(1);
    expect(await issuedCount(o.orderId)).toBe(0);
  });

  it('charge.refunded through the signed webhook reconciles after its commit', async () => {
    const o = await capturedOrder();
    fake.refundOutsideUs(o.intentId, 77);
    const out = await deliver({
      type: 'charge.refunded',
      data: {
        object: {
          id: `ch_${randomUUID().slice(0, 8)}`,
          object: 'charge',
          payment_intent: o.intentId,
        },
      },
    });
    expect(out).toMatchObject({ kind: 'processed' });
    expect(await refundsOf(o.orderId)).toEqual([
      expect.objectContaining({ amount_minor: 77, reason: 'goodwill', status: 'succeeded' }),
    ]);
    expect(await issuedCount(o.orderId)).toBe(1);
  });
});

describe('a refund that fails at the PSP on a cancelled order (#918)', () => {
  it('flags refund_attention (order.updated + audit); a later successful refund clears it (audited)', async () => {
    const o = await capturedOrder();
    fake.pendingNextRefund = true;
    await request(app)
      .post(`/admin/stores/${A}/orders/${o.orderId}/cancel`)
      .set('Authorization', 'Bearer dev:seed-store-admin')
      .send({ reason_code: 'customer_request' });
    const [pending] = await refundsOf(o.orderId);
    const failed = fake.failRefund(pending!.provider_refund_id!);
    const out = await deliver({
      type: 'refund.updated',
      data: {
        object: {
          id: failed.id,
          object: 'refund',
          status: 'failed',
          failure_reason: 'expired_or_canceled_card',
          amount: failed.amount,
          currency: 'eur',
          payment_intent: o.intentId,
        },
      },
    });
    expect(out).toMatchObject({ kind: 'processed' });
    const flagged = await orderOf(o.orderId);
    expect(flagged).toMatchObject({ status: 'cancelled', payment_status: 'captured' });
    expect(flagged.metadata.refund_attention).toMatchObject({ reason: 'expired_or_canceled_card' });
    const audit = async () =>
      (
        await owner.query<{ action: string }>(
          `SELECT action FROM audit_log WHERE entity_type = 'order' AND entity_id = $1
             AND action LIKE 'order.refund_attention%' ORDER BY created_at`,
          [o.orderId],
        )
      ).rows.map((r) => r.action);
    expect(await audit()).toEqual(['order.refund_attention']);

    // the flag is ours: the customer's own order read never carries it (#932 review)
    const placed = await owner.query<{ email: string }>(`SELECT email FROM "order" WHERE id = $1`, [
      o.orderId,
    ]);
    const storeRead = await getStoreOrder(a, o.orderId, { email: placed.rows[0]!.email });
    expect(storeRead.id).toBe(o.orderId);
    expect(storeRead.metadata).not.toHaveProperty('refund_attention');

    // a human re-issues the refund (Admin createRefund, a fresh key): it succeeds → the flag goes
    await createRefund(a, {
      orderId: o.orderId,
      amountMinor: o.captured,
      reason: 'cancellation',
      idempotencyKey: `reissue-${randomUUID()}`,
      actor: staff,
      requestedBy: SEED_IDS.users.storeAdmin,
    });
    const cleared = await orderOf(o.orderId);
    expect(cleared.metadata.refund_attention).toBeUndefined();
    expect(cleared.payment_status).toBe('refunded');
    expect(await audit()).toEqual(['order.refund_attention', 'order.refund_attention_cleared']);
  });
});

describe('a reconciled orphan and the retry of its key are ONE refund (#932 review)', () => {
  type RefundInput = Parameters<typeof createRefundIn>[1];

  /** The request reaches Stripe and is refunded there; our transaction never commits. */
  async function lostAnswer(input: RefundInput) {
    await expect(
      a.transaction(async (tx) => {
        await createRefundIn(tx, input);
        throw new Error('the commit never happened');
      }),
    ).rejects.toThrow('the commit never happened');
  }

  async function rowsOf(orderId: string) {
    const r = await owner.query<{
      id: string;
      amount_minor: string;
      status: string;
      return_id: string | null;
      provider_refund_id: string | null;
      idempotency_key: string;
    }>(
      `SELECT id, amount_minor::text, status, return_id, provider_refund_id, idempotency_key FROM refund
       WHERE order_id = $1 ORDER BY created_at`,
      [orderId],
    );
    return r.rows.map((x) => ({ ...x, amount_minor: Number(x.amount_minor) }));
  }

  async function issuedPayloads(orderId: string) {
    const r = await owner.query<{ payload: { refund_id: string; return_id: string | null } }>(
      `SELECT payload FROM outbox WHERE topic = 'refund.issued' AND payload->>'order_id' = $1`,
      [orderId],
    );
    return r.rows.map((x) => x.payload);
  }

  const askedStripe = () => fake.calls.filter((c) => c.method === 'createRefund').length;

  async function failedEvents(orderId: string) {
    const r = await owner.query<{ n: number }>(
      `SELECT count(*)::int AS n FROM outbox WHERE topic = 'refund.failed' AND payload->>'order_id' = $1`,
      [orderId],
    );
    return r.rows[0]!.n;
  }

  it('PARTIAL refund: lost answer → reconciled under its own key → the same-key retry replays it: one row, one refund.issued, Stripe asked once', async () => {
    const o = await capturedOrder();
    const input: RefundInput = {
      orderId: o.orderId,
      amountMinor: 150,
      reason: 'goodwill',
      idempotencyKey: `partial-${randomUUID()}`,
      actor: staff,
      requestedBy: SEED_IDS.users.storeAdmin,
    };
    await lostAnswer(input);
    expect(await rowsOf(o.orderId)).toEqual([]); // nothing of ours…
    expect(fake.refunds.size).toBe(1); // …and the money has moved at Stripe

    const created = await reconcilePaymentRefunds(a, {
      paymentId: o.paymentId,
      api: fake,
      actor: system,
    });
    expect(created).toHaveLength(1);

    const retried = await createRefund(a, input);
    expect(retried.replayed).toBe(true);
    expect(retried.refund.id).toBe(created[0]);
    expect(await rowsOf(o.orderId)).toEqual([
      expect.objectContaining({
        id: created[0],
        amount_minor: 150,
        status: 'succeeded',
        idempotency_key: `${A}:${input.idempotencyKey}`,
      }),
    ]);
    expect(await issuedCount(o.orderId)).toBe(1);
    expect(askedStripe()).toBe(1); // the retry never reached the PSP
    expect((await orderOf(o.orderId)).payment_status).toBe('partially_refunded');
  });

  it('FULL refund of a return: the orphan keeps its return link, the retry is a replay (no 409), the order is refunded once', async () => {
    const o = await capturedOrder();
    const ret = await owner.query<{ id: string }>(
      `INSERT INTO "return" (organization_id, store_id, order_id, status, reason)
       VALUES ($1, $2, $3, 'received', 'does not fit') RETURNING id`,
      [ORG, A, o.orderId],
    );
    const returnId = ret.rows[0]!.id;
    const input: RefundInput = {
      orderId: o.orderId,
      amountMinor: o.captured,
      reason: 'return',
      returnId,
      idempotencyKey: `return:${returnId}`,
      actor: system,
    };
    await lostAnswer(input);
    const created = await reconcilePaymentRefunds(a, {
      paymentId: o.paymentId,
      api: fake,
      actor: system,
    });
    expect(created).toHaveLength(1);
    expect(await issuedPayloads(o.orderId)).toEqual([
      expect.objectContaining({ refund_id: created[0], return_id: returnId }),
    ]);

    const retried = await createRefund(a, input);
    expect(retried).toMatchObject({
      replayed: true,
      refund: { id: created[0], return_id: returnId },
    });
    expect(await rowsOf(o.orderId)).toEqual([
      expect.objectContaining({
        amount_minor: o.captured,
        status: 'succeeded',
        return_id: returnId,
      }),
    ]);
    expect(await issuedCount(o.orderId)).toBe(1);
    expect(askedStripe()).toBe(1);
    expect((await orderOf(o.orderId)).payment_status).toBe('refunded');
  });

  it('an orphan recorded WITHOUT its key (made before the key rode in the metadata): the retry adopts that row — still one row, one refund.issued', async () => {
    const o = await capturedOrder();
    const input: RefundInput = {
      orderId: o.orderId,
      amountMinor: 200,
      reason: 'goodwill',
      idempotencyKey: `legacy-${randomUUID()}`,
      actor: staff,
      requestedBy: SEED_IDS.users.storeAdmin,
    };
    await lostAnswer(input);
    const atStripe = [...fake.refunds.values()][0]!;
    delete atStripe.metadata!.idempotency_key;
    const created = await reconcilePaymentRefunds(a, {
      paymentId: o.paymentId,
      api: fake,
      actor: system,
    });
    expect(await rowsOf(o.orderId)).toEqual([
      expect.objectContaining({ idempotency_key: `${A}:reconciled_${atStripe.id}` }),
    ]);

    // the retry finds no row under its key, asks Stripe, and Stripe replays the refund we already recorded
    const retried = await createRefund(a, input);
    expect(retried).toMatchObject({ replayed: true, refund: { id: created[0] } });
    expect(askedStripe()).toBe(2);
    expect(await rowsOf(o.orderId)).toEqual([
      expect.objectContaining({
        id: created[0],
        amount_minor: 200,
        status: 'succeeded',
        provider_refund_id: atStripe.id,
        idempotency_key: `${A}:${input.idempotencyKey}`, // adopted: the next retry is a plain replay
      }),
    ]);
    expect(await issuedCount(o.orderId)).toBe(1);
    const again = await createRefund(a, input);
    expect(again).toMatchObject({ replayed: true, refund: { id: created[0] } });
    expect(askedStripe()).toBe(2);
  });

  it('metadata is the PSP’s, not ours: a key of another store or a return of another order is never adopted', async () => {
    const o = await capturedOrder();
    // a REAL return — of another order of the same store
    const other = await capturedOrder();
    const foreign = await owner.query<{ id: string }>(
      `INSERT INTO "return" (organization_id, store_id, order_id, status, reason)
       VALUES ($1, $2, $3, 'received', 'another order') RETURNING id`,
      [ORG, A, other.orderId],
    );
    const outside = fake.refundOutsideUs(o.intentId, 50, {
      order_id: o.orderId, // the metadata names this order: the key and the return are then checked on their own
      idempotency_key: `${SEED_IDS.stores.brandB}:someone-elses-key`,
      return_id: foreign.rows[0]!.id,
    });
    await reconcilePaymentRefunds(a, { paymentId: o.paymentId, api: fake, actor: system });
    expect(await rowsOf(o.orderId)).toEqual([
      expect.objectContaining({
        idempotency_key: `${A}:reconciled_${outside.id}`,
        return_id: null,
      }),
    ]);
  });

  it('a key too long for the PSP metadata is left out: the orphan keeps the reconciled_ key and the retry still adopts it', async () => {
    const o = await capturedOrder();
    const input: RefundInput = {
      orderId: o.orderId,
      amountMinor: 110,
      reason: 'goodwill',
      idempotencyKey: 'k'.repeat(500), // stored as `<store_id>:<key>` = over Stripe's 500-character value limit
      actor: staff,
      requestedBy: SEED_IDS.users.storeAdmin,
    };
    await lostAnswer(input);
    const atStripe = [...fake.refunds.values()][0]!;
    expect(atStripe.metadata).not.toHaveProperty('idempotency_key');
    expect(atStripe.metadata).toMatchObject({ reason: 'goodwill', order_id: o.orderId });
    const created = await reconcilePaymentRefunds(a, {
      paymentId: o.paymentId,
      api: fake,
      actor: system,
    });
    expect(await rowsOf(o.orderId)).toEqual([
      expect.objectContaining({ idempotency_key: `${A}:reconciled_${atStripe.id}` }),
    ]);
    const retried = await createRefund(a, input);
    expect(retried).toMatchObject({ replayed: true, refund: { id: created[0] } });
    expect(await rowsOf(o.orderId)).toHaveLength(1);
    expect(await issuedCount(o.orderId)).toBe(1);
  });

  it('a metadata key that ANOTHER row of ours holds: that row is never flipped, the orphan keeps reconciled_, the order is flagged naming both rows', async () => {
    const o = await capturedOrder();
    const heldKey = `held-${randomUUID()}`;
    const failedId = await recordFailedRefundAttempt(a, {
      orderId: o.orderId,
      paymentId: o.paymentId,
      amountMinor: 90,
      idempotencyKey: heldKey,
      reason: 'cancellation',
      failureReason: 'charge_already_refunded',
      actor: staff,
    });
    expect(failedId).toEqual(expect.any(String));
    const outside = fake.refundOutsideUs(o.intentId, 90, {
      reason: 'cancellation',
      order_id: o.orderId,
      idempotency_key: `${A}:${heldKey}`,
    });
    const created = await reconcilePaymentRefunds(a, {
      paymentId: o.paymentId,
      api: fake,
      actor: system,
    });
    expect(created).toHaveLength(1);
    expect(await rowsOf(o.orderId)).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          id: failedId,
          status: 'failed',
          provider_refund_id: null,
          idempotency_key: `${A}:${heldKey}`,
        }),
        expect.objectContaining({
          id: created[0],
          status: 'succeeded',
          provider_refund_id: outside.id,
          idempotency_key: `${A}:reconciled_${outside.id}`,
        }),
      ]),
    );
    expect(await issuedCount(o.orderId)).toBe(1);
    expect((await orderOf(o.orderId)).metadata.refund_attention).toMatchObject({
      refund_id: created[0],
      reason: `reconciled_refund_key_held_by:${failedId}`,
    });
    // a second run adds nothing and does not flag again
    expect(
      await reconcilePaymentRefunds(a, { paymentId: o.paymentId, api: fake, actor: system }),
    ).toEqual([]);
    const flags = await owner.query<{ n: number }>(
      `SELECT count(*)::int AS n FROM audit_log WHERE entity_type = 'order' AND entity_id = $1
         AND action = 'order.refund_attention'`,
      [o.orderId],
    );
    expect(flags.rows[0]!.n).toBe(1);

    // The collision flag is for a human: nothing else may take it away (#932 review, round 2).
    const collision = {
      refund_id: created[0],
      reason: `reconciled_refund_key_held_by:${failedId}`,
      manual: true,
    };
    // (i) a sibling orphan of the same payment is reconciled
    fake.refundOutsideUs(o.intentId, 10);
    expect(
      await reconcilePaymentRefunds(a, { paymentId: o.paymentId, api: fake, actor: system }),
    ).toHaveLength(1);
    expect((await orderOf(o.orderId)).metadata.refund_attention).toMatchObject(collision);
    // (ii) a later refund succeeds
    await createRefund(a, {
      orderId: o.orderId,
      amountMinor: 20,
      reason: 'goodwill',
      idempotencyKey: `later-${randomUUID()}`,
      actor: staff,
      requestedBy: SEED_IDS.users.storeAdmin,
    });
    expect((await orderOf(o.orderId)).metadata.refund_attention).toMatchObject(collision);
    // (iii) an ordinary "a refund failed" flag does not replace it
    await a.transaction((tx) =>
      setRefundAttentionInTx(
        tx,
        o.orderId,
        { refundId: randomUUID(), reason: 'some decline' },
        system,
      ),
    );
    expect((await orderOf(o.orderId)).metadata.refund_attention).toMatchObject(collision);
    const cleared = await owner.query<{ n: number }>(
      `SELECT count(*)::int AS n FROM audit_log WHERE entity_type = 'order' AND entity_id = $1
         AND action = 'order.refund_attention_cleared'`,
      [o.orderId],
    );
    expect(cleared.rows[0]!.n).toBe(0);
  });

  it('metadata that names ANOTHER order claims nothing: a crafted `<store>:return:<id>` cannot squat a return’s key', async () => {
    const o = await capturedOrder();
    const other = await capturedOrder();
    const ret = await owner.query<{ id: string }>(
      `INSERT INTO "return" (organization_id, store_id, order_id, status, reason)
       VALUES ($1, $2, $3, 'received', 'the real return') RETURNING id`,
      [ORG, A, other.orderId],
    );
    const returnId = ret.rows[0]!.id;
    // a Dashboard refund on order o, dressed up as the return refund of the OTHER order
    const crafted = fake.refundOutsideUs(o.intentId, 40, {
      reason: 'return',
      order_id: other.orderId,
      idempotency_key: `${A}:return:${returnId}`,
      return_id: returnId,
    });
    await reconcilePaymentRefunds(a, { paymentId: o.paymentId, api: fake, actor: system });
    expect(await rowsOf(o.orderId)).toEqual([
      expect.objectContaining({
        idempotency_key: `${A}:reconciled_${crafted.id}`,
        return_id: null,
      }),
    ]);
    // the real return's refund still goes through under its own key
    const real = await createRefund(a, {
      orderId: other.orderId,
      amountMinor: 70,
      reason: 'return',
      returnId,
      idempotencyKey: `return:${returnId}`,
      actor: system,
    });
    expect(real).toMatchObject({
      replayed: false,
      refund: { status: 'succeeded', return_id: returnId },
    });
  });

  it('Stripe is still processing the first request under the key (409 idempotency_key_in_use): a 409 and NOTHING recorded; the retry then records the one refund', async () => {
    const o = await capturedOrder();
    const input: RefundInput = {
      orderId: o.orderId,
      amountMinor: 130,
      reason: 'goodwill',
      idempotencyKey: `inuse-${randomUUID()}`,
      actor: staff,
      requestedBy: SEED_IDS.users.storeAdmin,
    };
    await lostAnswer(input); // our timeout: Stripe has the request, we rolled back…
    fake.keyInUseNextRefund = true; // …and Stripe has not finished it yet
    const refused = await createRefund(a, input).catch((e: unknown) => e);
    expect(refused).toMatchObject({
      code: 'conflict',
      details: { stripe_code: 'idempotency_key_in_use' },
    });
    expect(await rowsOf(o.orderId)).toEqual([]); // no `failed` row…
    expect(await failedEvents(o.orderId)).toBe(0); // …and no refund.failed
    const retried = await createRefund(a, input);
    expect(retried).toMatchObject({ replayed: false, refund: { status: 'succeeded' } });
    expect(await rowsOf(o.orderId)).toHaveLength(1);
    expect(await issuedCount(o.orderId)).toBe(1);
    expect(fake.refunds.size).toBe(1); // one refund at Stripe, whatever we were told in between
  });

  it('the same key with another amount (400 idempotency_error): a 409 and nothing recorded — never a `failed` refund', async () => {
    const o = await capturedOrder();
    const input: RefundInput = {
      orderId: o.orderId,
      amountMinor: 100,
      reason: 'goodwill',
      idempotencyKey: `terms-${randomUUID()}`,
      actor: staff,
      requestedBy: SEED_IDS.users.storeAdmin,
    };
    await lostAnswer(input);
    const refused = await createRefund(a, { ...input, amountMinor: 120 }).catch((e: unknown) => e);
    expect(refused).toMatchObject({
      code: 'conflict',
      details: { stripe_type: 'idempotency_error' },
    });
    expect(await rowsOf(o.orderId)).toEqual([]);
    expect(await failedEvents(o.orderId)).toBe(0);
    expect(fake.refunds.size).toBe(1);
  });

  it('a cancel whose refund is answered idempotency_key_in_use: 409, the order stays, no failed attempt is recorded — the next cancel sends the SAME key', async () => {
    const o = await capturedOrder();
    const cancel = () =>
      request(app)
        .post(`/admin/stores/${A}/orders/${o.orderId}/cancel`)
        .set('Authorization', 'Bearer dev:seed-store-admin')
        .send({ reason_code: 'customer_request' });
    fake.keyInUseNextRefund = true;
    expect((await cancel()).status).toBe(409);
    expect((await orderOf(o.orderId)).status).not.toBe('cancelled');
    expect(await rowsOf(o.orderId)).toEqual([]);
    expect(await failedEvents(o.orderId)).toBe(0);
    expect((await cancel()).status).toBe(200);
    const keys = fake.calls.filter((c) => c.method === 'createRefund').map((c) => c.idempotencyKey);
    expect(keys).toHaveLength(2);
    expect(keys[0]).toBe(keys[1]); // attempt 1 again: the first answer was not a refusal
    expect(await rowsOf(o.orderId)).toEqual([expect.objectContaining({ status: 'succeeded' })]);
  });

  it('locks: the PSP is asked with no row lock held, and the write locks the ORDER before the PAYMENT', async () => {
    const o = await capturedOrder();
    // (1) while Stripe is being asked, someone else can lock both rows
    fake.refundOutsideUs(o.intentId, 55);
    let probed = false;
    const probing = Object.assign(Object.create(fake) as FakeStripe, {
      listRefunds: async (params: Parameters<FakeStripe['listRefunds']>[0]) => {
        await owner.transaction(async (tx) => {
          await tx.query(`SELECT 1 FROM "order" WHERE id = $1 FOR UPDATE NOWAIT`, [o.orderId]);
          await tx.query(`SELECT 1 FROM payment WHERE id = $1 FOR UPDATE NOWAIT`, [o.paymentId]);
        });
        probed = true;
        return fake.listRefunds(params);
      },
    });
    expect(
      await reconcilePaymentRefunds(a, { paymentId: o.paymentId, api: probing, actor: system }),
    ).toHaveLength(1);
    expect(probed).toBe(true);

    // (2) another session holds the ORDER row: the reconcile waits for it and holds nothing else meanwhile
    fake.refundOutsideUs(o.intentId, 56);
    let release!: () => void;
    const gate = new Promise<void>((resolve) => (release = resolve));
    let held!: () => void;
    const isHeld = new Promise<void>((resolve) => (held = resolve));
    const holder = owner.transaction(async (tx) => {
      await tx.query(`SELECT 1 FROM "order" WHERE id = $1 FOR UPDATE`, [o.orderId]);
      held();
      await gate;
    });
    await isHeld;
    const run = reconcilePaymentRefunds(a, { paymentId: o.paymentId, api: fake, actor: system });
    try {
      await expect
        .poll(
          async () =>
            (
              await owner.query<{ n: number }>(
                `SELECT count(*)::int AS n FROM pg_locks l JOIN pg_stat_activity s ON s.pid = l.pid
                 WHERE NOT l.granted AND s.datname = current_database()`,
              )
            ).rows[0]!.n,
          { timeout: 10_000 },
        )
        .toBeGreaterThan(0);
      // blocked on the order — and the payment row is free (it would not be if the payment were locked first)
      await owner.transaction((tx) =>
        tx.query(`SELECT 1 FROM payment WHERE id = $1 FOR UPDATE NOWAIT`, [o.paymentId]),
      );
    } finally {
      release();
      await holder;
    }
    expect(await run).toHaveLength(1);
  });

  it('the database refuses a second row for one provider refund (0209)', async () => {
    const o = await capturedOrder();
    fake.refundOutsideUs(o.intentId, 60);
    const [id] = await reconcilePaymentRefunds(a, {
      paymentId: o.paymentId,
      api: fake,
      actor: system,
    });
    await expect(
      owner.query(
        `INSERT INTO refund (organization_id, store_id, order_id, payment_id, amount_minor, currency, reason,
           status, provider_refund_id, idempotency_key)
         SELECT organization_id, store_id, order_id, payment_id, amount_minor, currency, reason, status,
           provider_refund_id, idempotency_key || ':twin' FROM refund WHERE id = $1`,
        [id],
      ),
    ).rejects.toMatchObject({ code: '23505' });
  });
});

describe('the Stripe client timeout (#918)', () => {
  it('a request that does not answer in time is aborted with a TimeoutError — never a (definitive) StripeError', async () => {
    const hanging: typeof fetch = (_url, init) =>
      new Promise((_resolve, reject) => {
        init?.signal?.addEventListener('abort', () => reject(init.signal!.reason));
      });
    const client = new StripeClient({
      secretKey: 'fixture-not-a-key',
      fetch: hanging,
      timeoutMs: 30,
    });
    const err = await client.retrievePaymentIntent('pi_x').catch((e: unknown) => e);
    expect(err).not.toBeInstanceOf(StripeError);
    expect((err as Error).name).toBe('TimeoutError');
  });
});
