// Refunds (task 2.3, #126): `createRefund` behind the Admin API `createRefund` operation and behind the returns
// module's `RefundRequester` seam. One transaction: replay on the Idempotency-Key → captured payment locked →
// ceiling (captured − already refunded) → support limit → `PaymentProvider.refund` → `refund` row +
// `refund.issued` / `refund.failed` through the outbox → the order's `payment_status` through the orders
// module's `transition()` on the same transaction. A refund the PSP has only ACCEPTED (Stripe `pending`) stays a
// `pending` row with no event: `refund.issued` is emitted when the webhook settles it, never before. A provider
// failure keeps its row (`failed`) so the same key
// replays the failure instead of charging the PSP again; a new key may try again (failed rows do not count
// against the ceiling). Outages rethrow with nothing written. A provider refund is recorded ONCE (#918): when the
// PSP answers with a refund that already has a row (reconciled meanwhile), that row is adopted, not duplicated.
import type { Queryable, ScopedClient } from '@platform/db';
import type { AdminComponents } from '@platform/contracts';
import { buildEvent, eventActor, withEvents } from '../../outbox';
import type { Actor } from '../../lib/audit';
import { AppError, conflict, notFound } from '../../lib/errors';
import { paymentProvider } from '../checkout';
import { clearRefundAttentionInTx, loadOrder, transition, type PaymentStatus } from '../orders';
import { refundPendingAtProvider } from './provider';

export type RefundReason = 'return' | 'cancellation' | 'goodwill' | 'chargeback';
export type RefundStatus = 'pending' | 'succeeded' | 'failed';
/** The Admin API `Refund` schema. */
export type AdminRefund = AdminComponents['schemas']['Refund'];

export interface RefundRow {
  id: string;
  organization_id: string;
  store_id: string;
  order_id: string;
  payment_id: string;
  return_id: string | null;
  amount_minor: string;
  currency: string;
  reason: RefundReason;
  status: RefundStatus;
  provider_refund_id: string | null;
  requested_by: string | null;
  idempotency_key: string;
  created_at: Date;
}

export interface CreateRefundInput {
  orderId: string;
  /** Defaults to the order's captured payment. */
  paymentId?: string | null | undefined;
  amountMinor: number;
  reason: RefundReason;
  returnId?: string | null | undefined;
  /** The caller's `Idempotency-Key`; stored as `<store_id>:<key>` (per store by construction, like payments). */
  idempotencyKey: string;
  actor: Actor;
  /** `staff_user.id` of the operator (Admin API); null for system / return-driven refunds. */
  requestedBy?: string | null | undefined;
  /**
   * The store's `support_refund_limit_minor` (`supportRefundLimits`) for callers who are not store admins or
   * finance: currency → ceiling in that currency's minor units (#969). null / undefined = no ceiling. A map
   * WITHOUT the payment's currency refuses the refund — a missing entry never means unlimited.
   */
  limitByCurrency?: Record<string, number> | null | undefined;
  /** The returns module moves the order's `payment_status` itself after a return refund: set false there. */
  transitionOrder?: boolean | undefined;
}

export interface CreateRefundOutcome {
  refund: RefundRow;
  /** True when the Idempotency-Key had already produced this refund: no provider call, nothing written. */
  replayed: boolean;
  /** Provider reason when `refund.status === 'failed'` on this call. */
  failureReason: string | null;
}

const REFUND_COLS = `id, organization_id, store_id, order_id, payment_id, return_id, amount_minor::text, currency,
  reason, status, provider_refund_id, requested_by, idempotency_key, created_at`;

interface CapturedPayment {
  id: string;
  order_id: string;
  provider: string;
  provider_payment_id: string | null;
  amount_minor: string;
  currency: string;
  status: string;
}

/**
 * The store's `support_refund_limit_minor` as a refund reads it (#969). Absent → null: no ceiling. A map → its
 * entries that are non-negative integers. ANYTHING else — a bare integer from before migration 0211, a malformed
 * value — → {}: support is refused in every currency. A value we cannot read must never mean "no ceiling".
 */
export function supportRefundLimits(value: unknown): Record<string, number> | null {
  if (value === undefined) return null;
  if (value === null || typeof value !== 'object' || Array.isArray(value)) return {};
  // no prototype: `limits[currency]` can only ever answer an entry of the stored map, whatever the currency is
  const limits = Object.create(null) as Record<string, number>;
  for (const [currency, n] of Object.entries(value)) {
    if (typeof n === 'number' && Number.isInteger(n) && n >= 0) limits[currency] = n;
  }
  return limits;
}

export function refundIdempotencyKey(storeId: string, key: string): string {
  return `${storeId}:${key}`;
}

/** Contract `Refund` from a row. */
export function renderRefund(r: RefundRow): AdminRefund {
  return {
    id: r.id,
    order_id: r.order_id,
    payment_id: r.payment_id,
    return_id: r.return_id,
    amount: { amount_minor: Number(r.amount_minor), currency: r.currency },
    reason: r.reason,
    status: r.status,
    provider_refund_id: r.provider_refund_id,
    created_at: r.created_at.toISOString(),
  };
}

/**
 * RESERVED money: Σ refunds that hold or will hold money (`pending` + `succeeded`); failed ones never count.
 * Drives the CEILING — a pending refund may still settle, so its amount cannot be refunded a second time.
 */
export async function refundedMinor(tx: Queryable, paymentId: string): Promise<number> {
  const r = await tx.query<{ n: string }>(
    `SELECT coalesce(sum(amount_minor), 0)::text AS n FROM refund
     WHERE payment_id = $1 AND status IN ('pending', 'succeeded')`,
    [paymentId],
  );
  return Number(r.rows[0]!.n);
}

/**
 * SETTLED money: Σ `succeeded` refunds only. Drives the order's `payment_status` — an order is `refunded` when
 * the money has actually gone back, never while part of it is still pending at the PSP (and may fail).
 */
export async function settledRefundedMinor(tx: Queryable, paymentId: string): Promise<number> {
  const r = await tx.query<{ n: string }>(
    `SELECT coalesce(sum(amount_minor), 0)::text AS n FROM refund
     WHERE payment_id = $1 AND status = 'succeeded'`,
    [paymentId],
  );
  return Number(r.rows[0]!.n);
}

/** The order's target `payment_status` after `refundedTotal` of `capturedMinor` has been refunded. */
export function paymentStatusAfterRefund(
  refundedTotal: number,
  capturedMinor: number,
): Extract<PaymentStatus, 'partially_refunded' | 'refunded'> {
  return refundedTotal >= capturedMinor ? 'refunded' : 'partially_refunded';
}

/**
 * Moves the order's payment_status to where the SETTLED refunded total says it should be (settled money
 * drives status; reserved money drives the ceiling), through the orders module's `transition()` on the caller's
 * transaction (one `order.updated`); a no-op when already there.
 */
export async function syncOrderPaymentStatus(
  tx: Queryable,
  orderId: string,
  paymentId: string,
  capturedMinor: number,
  actor: Actor,
): Promise<void> {
  const order = await loadOrder(tx, orderId, true);
  const total = await settledRefundedMinor(tx, paymentId);
  if (total <= 0) return;
  const target = paymentStatusAfterRefund(total, capturedMinor);
  if (order.payment_status === target) return;
  await transition(tx, orderId, { payment_status: target, actor });
}

const REFUND_ROW_SAVEPOINT = 'refund_row';

/**
 * The row that already records `providerRefundId`, when it is not the one just inserted (#918): the insert is rolled
 * back to its savepoint and that row is returned, now under the caller's key and return. Null when the provider
 * refund is new to us. A recorded refund on another payment or of another amount is not this request's: 409.
 */
async function adoptRecordedRefund(
  tx: Queryable,
  args: {
    providerRefundId: string;
    insertedId: string;
    paymentId: string;
    key: string;
    input: CreateRefundInput;
  },
): Promise<RefundRow | null> {
  const found = await tx.query<RefundRow>(
    `SELECT ${REFUND_COLS} FROM refund WHERE provider_refund_id = $1 AND id <> $2 FOR UPDATE`,
    [args.providerRefundId, args.insertedId],
  );
  const recorded = found.rows[0];
  if (!recorded) return null;
  if (
    recorded.payment_id !== args.paymentId ||
    Number(recorded.amount_minor) !== args.input.amountMinor
  ) {
    throw conflict('the provider returned a refund that is already recorded with other terms', {
      refund_id: recorded.id,
      provider_refund_id: args.providerRefundId,
    });
  }
  await tx.query(`ROLLBACK TO SAVEPOINT ${REFUND_ROW_SAVEPOINT}`);
  await tx.query(`RELEASE SAVEPOINT ${REFUND_ROW_SAVEPOINT}`);
  const adopted = await tx.query<RefundRow>(
    `UPDATE refund SET idempotency_key = $2, return_id = coalesce(return_id, $3),
       requested_by = coalesce(requested_by, $4), updated_at = now()
     WHERE id = $1 RETURNING ${REFUND_COLS}`,
    [recorded.id, args.key, args.input.returnId ?? null, args.input.requestedBy ?? null],
  );
  return adopted.rows[0]!;
}

/**
 * The refund use case on the caller's transaction (the returns module calls it inside its own; the Admin API
 * through `createRefund`). Throws the contract's 404 (order / payment), 409 (ceiling, non-captured payment,
 * key reused for a different refund) and 403 (support limit); returns a `failed` outcome — never throws — for
 * a definitive provider refusal so the row and its event commit with the caller's transaction.
 */
export async function createRefundIn(
  tx: Queryable,
  input: CreateRefundInput,
): Promise<CreateRefundOutcome> {
  if (!Number.isInteger(input.amountMinor) || input.amountMinor < 1) {
    throw new AppError('validation_error', 'amount_minor must be a positive integer', {
      amount_minor: 'minimum 1',
    });
  }
  const order = await loadOrder(tx, input.orderId, true);
  const key = refundIdempotencyKey(order.store_id, input.idempotencyKey);

  // ---- replay ----
  const existing = await tx.query<RefundRow>(
    `SELECT ${REFUND_COLS} FROM refund WHERE idempotency_key = $1`,
    [key],
  );
  const prior = existing.rows[0];
  if (prior) {
    // A replay must be the SAME refund in every field the caller controls: a key reused with another reason,
    // return or payment is a different request, never a silent replay of the old one.
    const differs: string[] = [];
    if (prior.order_id !== order.id) differs.push('order_id');
    if (Number(prior.amount_minor) !== input.amountMinor) differs.push('amount_minor');
    if (prior.reason !== input.reason) differs.push('reason');
    if ((prior.return_id ?? null) !== (input.returnId ?? null)) differs.push('return_id');
    if (input.paymentId && prior.payment_id !== input.paymentId) differs.push('payment_id');
    if (differs.length > 0) {
      throw conflict('Idempotency-Key was already used for a different refund', {
        'Idempotency-Key': 'reuse with the same order, amount, reason, return and payment only',
        differs,
        refund_id: prior.id,
      });
    }
    return { refund: prior, replayed: true, failureReason: null };
  }

  // ---- the captured payment ----
  const payment = input.paymentId
    ? (
        await tx.query<CapturedPayment>(
          `SELECT id, order_id, provider, provider_payment_id, amount_minor::text, currency, status
           FROM payment WHERE id = $1 AND order_id = $2 FOR UPDATE`,
          [input.paymentId, order.id],
        )
      ).rows[0]
    : (
        await tx.query<CapturedPayment>(
          `SELECT id, order_id, provider, provider_payment_id, amount_minor::text, currency, status
           FROM payment WHERE order_id = $1 AND status = 'captured'
           ORDER BY captured_at NULLS LAST, created_at LIMIT 1 FOR UPDATE`,
          [order.id],
        )
      ).rows[0];
  if (!payment) {
    if (input.paymentId) throw notFound('payment', input.paymentId);
    throw conflict('no captured payment to refund against (capture first)', {
      field: 'payment_status',
      from: order.payment_status,
      to: 'captured',
    });
  }
  if (payment.status !== 'captured' || !payment.provider_payment_id) {
    throw conflict(`payment is ${payment.status}; only a captured payment can be refunded`, {
      field: 'status',
      from: payment.status,
      to: 'captured',
    });
  }

  // ---- support limit FIRST (authorization: a capped caller gets their 403, never a 409 that reveals the
  // refundable amount), then the ceiling ----
  if (input.limitByCurrency !== null && input.limitByCurrency !== undefined) {
    // #969: the ceiling is per currency, compared in the PAYMENT's currency — never one integer against any currency
    const currency = payment.currency.trim();
    const ceiling = input.limitByCurrency[currency];
    if (ceiling === undefined) {
      throw new AppError(
        'forbidden',
        `support may not refund in ${currency}: no support refund limit is set for that currency`,
        { currency },
      );
    }
    if (input.amountMinor > ceiling) {
      throw new AppError(
        'forbidden',
        `refund exceeds the support limit of ${ceiling} ${currency}`,
        {
          limit_minor: ceiling,
          requested_minor: input.amountMinor,
          currency,
        },
      );
    }
  }
  const captured = Number(payment.amount_minor);
  const refunded = await refundedMinor(tx, payment.id);
  const available = captured - refunded;
  if (input.amountMinor > available) {
    throw conflict('refund exceeds the refundable amount (captured minus already refunded)', {
      field: 'amount_minor',
      captured_minor: captured,
      refunded_minor: refunded,
      available_minor: available,
      requested_minor: input.amountMinor,
    });
  }

  const provider = paymentProvider(payment.provider);
  if (!provider) {
    throw new AppError(
      'internal',
      `payment provider ${payment.provider} is not registered`,
      undefined,
      503,
    );
  }

  // ---- row first (pending), then the provider: the UNIQUE key makes a retry after a crash replay, not repeat ----
  // The row sits behind a savepoint: when the PSP answers with a refund we have ALREADY recorded (see below), the
  // insert is undone and the recorded row is adopted.
  await tx.query(`SAVEPOINT ${REFUND_ROW_SAVEPOINT}`);
  const inserted = await tx.query<RefundRow>(
    `INSERT INTO refund (organization_id, store_id, order_id, payment_id, return_id, amount_minor, currency,
       reason, status, requested_by, idempotency_key)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, 'pending', $9, $10)
     RETURNING ${REFUND_COLS}`,
    [
      order.organization_id,
      order.store_id,
      order.id,
      payment.id,
      input.returnId ?? null,
      input.amountMinor,
      payment.currency,
      input.reason,
      input.requestedBy ?? null,
      key,
    ],
  );
  const row = inserted.rows[0]!;
  const result = await provider.refund({
    tx,
    organizationId: order.organization_id,
    storeId: order.store_id,
    providerPaymentId: payment.provider_payment_id,
    amountMinor: input.amountMinor,
    currency: payment.currency,
    idempotencyKey: key,
    reason: input.reason,
    returnId: input.returnId ?? null,
  });
  const now = new Date();

  // ---- the PSP answered with a refund that already has a row (#918) ----
  // This key's first request reached the PSP, our transaction did not commit, and the refund was recorded meanwhile
  // by the reconcile under another key (an orphan whose metadata carried no usable key). The PSP replays that same
  // refund: recording it again would show twice the money that moved. Undo the insert and adopt the recorded row —
  // it takes this key (the next retry is a plain replay) and the return link; no second `refund.issued`.
  if (result.providerRefundId && result.status !== 'failed') {
    const adopted = await adoptRecordedRefund(tx, {
      providerRefundId: result.providerRefundId,
      insertedId: row.id,
      paymentId: payment.id,
      key,
      input,
    });
    if (adopted) return { refund: adopted, replayed: true, failureReason: null };
  }
  await tx.query(`RELEASE SAVEPOINT ${REFUND_ROW_SAVEPOINT}`);

  // Accepted but not settled (Stripe `pending` / `requires_action`): the row stays `pending` with the provider
  // id, NO `refund.issued`, NO order transition — accounting must never see a refund that can still fail. The
  // webhook receiver settles it (`refund.updated` → succeeded + `refund.issued` + order / return; or failed +
  // `refund.failed`). A pending row already holds its money against the ceiling.
  if (refundPendingAtProvider(result)) {
    await tx.query(`UPDATE refund SET provider_refund_id = $2, updated_at = now() WHERE id = $1`, [
      row.id,
      result.providerRefundId,
    ]);
    const pending = await tx.query<RefundRow>(`SELECT ${REFUND_COLS} FROM refund WHERE id = $1`, [
      row.id,
    ]);
    return { refund: pending.rows[0]!, replayed: false, failureReason: null };
  }

  if (result.status === 'succeeded') {
    await tx.query(
      `UPDATE refund SET status = 'succeeded', provider_refund_id = $2, updated_at = now() WHERE id = $1`,
      [row.id, result.providerRefundId],
    );
    const store = await tx.query<{ legal_entity_id: string }>(
      `SELECT legal_entity_id FROM store WHERE id = $1`,
      [order.store_id],
    );
    await withEvents(tx, [
      await buildEvent({
        topic: 'refund.issued',
        organizationId: order.organization_id,
        storeId: order.store_id,
        aggregateType: 'refund',
        aggregateId: row.id,
        actor: eventActor(input.actor),
        occurredAt: now,
        payload: {
          refund_id: row.id,
          payment_id: payment.id,
          order_id: order.id,
          return_id: input.returnId ?? null,
          legal_entity_id: store.rows[0]!.legal_entity_id,
          amount_minor: input.amountMinor,
          currency: payment.currency,
          reason: input.reason,
          provider_refund_id: result.providerRefundId,
          issued_at: now.toISOString(),
        },
      }),
    ]);
    if (input.transitionOrder !== false) {
      await syncOrderPaymentStatus(tx, order.id, payment.id, captured, input.actor);
    }
    // #918: a refund that settles the order's money clears a `refund_attention` flag (audited); no flag, no-op
    await clearRefundAttentionInTx(tx, order.id, { refundId: row.id }, input.actor);
    const reloaded = await tx.query<RefundRow>(`SELECT ${REFUND_COLS} FROM refund WHERE id = $1`, [
      row.id,
    ]);
    return { refund: reloaded.rows[0]!, replayed: false, failureReason: null };
  }

  const reason = result.failureReason ?? 'refund failed';
  await tx.query(
    `UPDATE refund SET status = 'failed', provider_refund_id = $2, updated_at = now() WHERE id = $1`,
    [row.id, result.providerRefundId],
  );
  await withEvents(tx, [
    await buildEvent({
      topic: 'refund.failed',
      organizationId: order.organization_id,
      storeId: order.store_id,
      aggregateType: 'refund',
      aggregateId: row.id,
      actor: eventActor(input.actor),
      occurredAt: now,
      payload: {
        refund_id: row.id,
        payment_id: payment.id,
        order_id: order.id,
        amount_minor: input.amountMinor,
        currency: payment.currency,
        failure_reason: reason,
        failed_at: now.toISOString(),
      },
    }),
  ]);
  const reloaded = await tx.query<RefundRow>(`SELECT ${REFUND_COLS} FROM refund WHERE id = $1`, [
    row.id,
  ]);
  return { refund: reloaded.rows[0]!, replayed: false, failureReason: reason };
}

/**
 * Admin API `createRefund`: the use case in its own transaction on a store-scoped client; a provider refusal
 * commits the `failed` row + `refund.failed`, then answers 402 `payment_failed` carrying the refund id (a replay
 * of that key answers the same 402: the PSP is never asked twice for one key).
 */
export async function createRefund(
  client: ScopedClient,
  input: CreateRefundInput,
): Promise<{ refund: AdminRefund; replayed: boolean }> {
  const outcome = await client.transaction((tx) => createRefundIn(tx, input));
  if (outcome.refund.status === 'failed') {
    throw new AppError(
      'payment_failed',
      `refund failed${outcome.failureReason ? `: ${outcome.failureReason}` : ''}`,
      { refund_id: outcome.refund.id, replayed: outcome.replayed },
    );
  }
  return { refund: renderRefund(outcome.refund), replayed: outcome.replayed };
}

/** One refund by id (route helpers, tests). */
export async function getRefund(
  client: ScopedClient,
  refundId: string,
): Promise<AdminRefund | null> {
  const r = await client.query<RefundRow>(`SELECT ${REFUND_COLS} FROM refund WHERE id = $1`, [
    refundId,
  ]);
  return r.rows[0] ? renderRefund(r.rows[0]) : null;
}
