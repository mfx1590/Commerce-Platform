// Refund reconciliation (#918, window 1 on an integration branch; window 7's module).
//
// 1. `recordFailedRefundAttempt` — a refund the PSP REFUSED while the caller's transaction rolled back (an order
//    cancel: the order stays uncancelled) is still recorded, in its own transaction: a `failed` refund row under the
//    attempt's key + `refund.failed`. Idempotent on the key. The cancel's next attempt then derives the NEXT key, so a
//    deliberate retry is a new PSP request instead of Stripe replaying the saved refusal for ~24 h.
// 2. `reconcilePaymentRefunds` — a refund that HAPPENED at the PSP with no row of ours (the transaction did not
//    commit after the PSP answered and nobody retried; a Dashboard refund) is recorded from Stripe: refund row +
//    `refund.issued` + the order's `payment_status`. Amount and currency from STRIPE, never from the order; the reason
//    from the refund's metadata (ours carry it), else `goodwill`. A row of ours is found by `provider_refund_id`
//    whatever its status — a `pending` row is never duplicated. Idempotent: a second run finds the row it made.
//    An orphan of OURS is recorded under its original idempotency key and return link (both ride in the refund's
//    metadata): the caller's retry of that key then replays this row — one row, one `refund.issued`.
//    Called by the `charge.refunded` webhook (after its commit) and by `pnpm --filter @platform/core refunds:reconcile`.
import type { Queryable, ScopedClient } from '@platform/db';
import { buildEvent, eventActor, withEvents } from '../../outbox';
import type { Actor } from '../../lib/audit';
import { loadOrder } from '../orders';
import { clearRefundAttentionInTx, setRefundAttentionInTx } from './orders-seam';
import { REFUND_METADATA_KEY, REFUND_METADATA_RETURN } from './provider';
import { refundIdempotencyKey, syncOrderPaymentStatus, type RefundReason } from './refunds';
import type { StripeApi, StripeRefund } from './stripe-client';

const REASONS: readonly RefundReason[] = ['return', 'cancellation', 'goodwill', 'chargeback'];

export interface FailedRefundAttempt {
  orderId: string;
  paymentId: string;
  amountMinor: number;
  /** The attempt's key, as the caller sent it (stored with the store prefix, like every refund key). */
  idempotencyKey: string;
  reason: RefundReason;
  failureReason: string;
  actor: Actor;
}

/** Records a refused attempt in its own transaction (see above). Returns the row id, or null when already recorded. */
export async function recordFailedRefundAttempt(
  client: ScopedClient,
  input: FailedRefundAttempt,
): Promise<string | null> {
  return client.transaction(async (tx) => {
    const p = await tx.query<{ organization_id: string; store_id: string; currency: string }>(
      `SELECT organization_id, store_id, currency FROM payment WHERE id = $1 AND order_id = $2 FOR UPDATE`,
      [input.paymentId, input.orderId],
    );
    const payment = p.rows[0];
    if (!payment) return null;
    const key = refundIdempotencyKey(payment.store_id, input.idempotencyKey);
    const inserted = await tx.query<{ id: string }>(
      `INSERT INTO refund (organization_id, store_id, order_id, payment_id, amount_minor, currency, reason, status,
         requested_by, idempotency_key)
       VALUES ($1, $2, $3, $4, $5, $6, $7, 'failed', $8, $9)
       ON CONFLICT (idempotency_key) DO NOTHING RETURNING id`,
      [
        payment.organization_id,
        payment.store_id,
        input.orderId,
        input.paymentId,
        input.amountMinor,
        payment.currency,
        input.reason,
        input.actor.type === 'staff' ? input.actor.id : null,
        key,
      ],
    );
    const id = inserted.rows[0]?.id;
    if (!id) return null;
    const now = new Date();
    await withEvents(tx, [
      await buildEvent({
        topic: 'refund.failed',
        organizationId: payment.organization_id,
        storeId: payment.store_id,
        aggregateType: 'refund',
        aggregateId: id,
        actor: eventActor(input.actor),
        occurredAt: now,
        payload: {
          refund_id: id,
          payment_id: input.paymentId,
          order_id: input.orderId,
          amount_minor: input.amountMinor,
          currency: payment.currency,
          failure_reason: input.failureReason,
          failed_at: now.toISOString(),
        },
      }),
    ]);
    return id;
  });
}

interface PaymentForReconcile {
  id: string;
  organization_id: string;
  store_id: string;
  order_id: string;
  provider: string;
  provider_payment_id: string | null;
  amount_minor: string;
  status: string;
}

/**
 * `refund_attention.reason` prefix when a reconciled refund's metadata key is held by another row of ours; the
 * holder's refund id follows the colon (`refund_attention.refund_id` is the reconciled row).
 */
export const KEY_COLLISION_REASON = 'reconciled_refund_key_held_by';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * The key an orphan is recorded under. Our own refunds carry their idempotency key in the PSP metadata (stored
 * form, `<store_id>:<key>`): the orphan takes that ORIGINAL key, so the caller's retry of it replays this row instead
 * of recording the same money a second time. Metadata is PSP-side data (anyone with Dashboard access can edit it),
 * so it is used only when it is a key of this payment's store and no other row of ours holds it; anything else — a
 * Dashboard refund, a refund made before the key was stored, a key over the PSP's metadata limit — keeps the
 * `reconciled_<provider refund id>` key. A key that ANOTHER row of ours already holds (a recorded failed attempt)
 * is a collision: that row is never flipped, the orphan keeps the `reconciled_` key, and `heldBy` names the holder
 * so the caller can flag the order for a human.
 */
async function originalKeyOf(
  tx: Queryable,
  storeId: string,
  r: StripeRefund,
): Promise<{ key: string; heldBy: string | null }> {
  const fallback = refundIdempotencyKey(storeId, `reconciled_${r.id}`);
  const fromMetadata = r.metadata?.[REFUND_METADATA_KEY];
  if (!fromMetadata || !fromMetadata.startsWith(`${storeId}:`)) {
    return { key: fallback, heldBy: null };
  }
  const holder = await tx.query<{ id: string }>(
    `SELECT id FROM refund WHERE idempotency_key = $1`,
    [fromMetadata],
  );
  const heldBy = holder.rows[0]?.id ?? null;
  return heldBy ? { key: fallback, heldBy } : { key: fromMetadata, heldBy: null };
}

/** The return an orphan settles, from the PSP metadata — only when it is a return of this very order. */
async function returnOf(tx: Queryable, orderId: string, r: StripeRefund): Promise<string | null> {
  const fromMetadata = r.metadata?.[REFUND_METADATA_RETURN];
  if (!fromMetadata || !UUID.test(fromMetadata)) return null;
  const found = await tx.query<{ id: string }>(
    `SELECT id FROM "return" WHERE id = $1 AND order_id = $2`,
    [fromMetadata, orderId],
  );
  return found.rows[0]?.id ?? null;
}

const PAYMENT_FOR_RECONCILE = `SELECT id, organization_id, store_id, order_id, provider, provider_payment_id,
  amount_minor::text, status FROM payment WHERE id = $1`;

/**
 * Records the PSP's succeeded refunds of one payment that have no row of ours (see above). Returns the new row ids.
 *
 * Locks (#918 review): the PSP is asked BEFORE any transaction — no row lock is ever held across the network call —
 * and the write transaction then locks in the one order every refund path uses: the ORDER row first, then the
 * PAYMENT row (`createRefundIn`, the cancel). The list may be a moment old by then; that is safe in both directions:
 * a refund recorded meanwhile is found by `provider_refund_id` under the locks, and one Stripe made after the list is
 * picked up by the next `charge.refunded` or the CLI.
 */
export async function reconcilePaymentRefunds(
  client: ScopedClient,
  input: { paymentId: string; api: StripeApi; actor: Actor },
): Promise<string[]> {
  const seen = await client.query<PaymentForReconcile>(PAYMENT_FOR_RECONCILE, [input.paymentId]);
  const unlocked = seen.rows[0];
  if (!unlocked || unlocked.provider !== 'stripe' || !unlocked.provider_payment_id) return [];
  if (unlocked.status !== 'captured') return []; // only captured money can have been refunded
  const list = await input.api.listRefunds({
    payment_intent: unlocked.provider_payment_id,
    limit: 100,
  });
  // pending: not money yet; failed: nothing moved
  const succeeded = list.data.filter((r) => r.status === 'succeeded');
  if (succeeded.length === 0) return [];

  return client.transaction(async (tx) => {
    await loadOrder(tx, unlocked.order_id, true); // the order row first…
    const p = await tx.query<PaymentForReconcile>(`${PAYMENT_FOR_RECONCILE} FOR UPDATE`, [
      input.paymentId,
    ]); // …then the payment row
    const payment = p.rows[0];
    if (!payment || payment.status !== 'captured') return [];
    const store = await tx.query<{ legal_entity_id: string }>(
      `SELECT legal_entity_id FROM store WHERE id = $1`,
      [payment.store_id],
    );
    const created: string[] = [];
    for (const r of succeeded) {
      const known = await tx.query(`SELECT 1 FROM refund WHERE provider_refund_id = $1`, [r.id]);
      if (known.rows.length > 0) continue; // ours, whatever its status (a pending row is never duplicated)
      const reason = REASONS.find((x) => x === r.metadata?.reason) ?? 'goodwill';
      const currency = r.currency.toUpperCase();
      // The key and the return are taken from the metadata only when the metadata names THIS order: a refund
      // made in the Dashboard on another order's payment cannot claim (and so block) this store's keys.
      const ours = r.metadata?.order_id === payment.order_id;
      const { key, heldBy } = ours
        ? await originalKeyOf(tx, payment.store_id, r)
        : { key: refundIdempotencyKey(payment.store_id, `reconciled_${r.id}`), heldBy: null };
      const returnId = ours ? await returnOf(tx, payment.order_id, r) : null;
      const row = await tx.query<{ id: string }>(
        `INSERT INTO refund (organization_id, store_id, order_id, payment_id, return_id, amount_minor, currency,
           reason, status, provider_refund_id, idempotency_key)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, 'succeeded', $9, $10) RETURNING id`,
        [
          payment.organization_id,
          payment.store_id,
          payment.order_id,
          payment.id,
          returnId,
          r.amount,
          currency,
          reason,
          r.id,
          key,
        ],
      );
      const refundId = row.rows[0]!.id;
      const now = new Date();
      await withEvents(tx, [
        await buildEvent({
          topic: 'refund.issued',
          organizationId: payment.organization_id,
          storeId: payment.store_id,
          aggregateType: 'refund',
          aggregateId: refundId,
          actor: eventActor(input.actor),
          occurredAt: now,
          payload: {
            refund_id: refundId,
            payment_id: payment.id,
            order_id: payment.order_id,
            return_id: returnId,
            legal_entity_id: store.rows[0]!.legal_entity_id,
            amount_minor: r.amount,
            currency,
            reason,
            provider_refund_id: r.id,
            issued_at: now.toISOString(),
          },
        }),
      ]);
      await syncOrderPaymentStatus(
        tx,
        payment.order_id,
        payment.id,
        Number(payment.amount_minor),
        input.actor,
      );
      await clearRefundAttentionInTx(tx, payment.order_id, { refundId }, input.actor);
      // The PSP says this refund was made under a key that another row of ours holds: two rows now tell one
      // story between them, and only a human can say which. Flag the order (audited), naming both rows — a
      // `manual` flag: no later refund clears it.
      if (heldBy) {
        await setRefundAttentionInTx(
          tx,
          payment.order_id,
          { refundId, reason: `${KEY_COLLISION_REASON}:${heldBy}`, manual: true },
          input.actor,
        );
      }
      created.push(refundId);
    }
    return created;
  });
}
