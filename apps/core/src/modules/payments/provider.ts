// The `stripe` PaymentProvider (checkout module seam, #124): manual-capture PaymentIntents carrying only ids and
// amounts — card data never reaches this process (hosted fields / Payment Element, ADR 0004). Registered next to
// the built-in `manual` provider by `registerPaymentProviders()` (called by src/server.ts at boot, REQUEST #176).
import { createHash } from 'node:crypto';
import type { Queryable } from '@platform/db';
import type {
  AuthorizeInput,
  AuthorizeResult,
  CreatePaymentSessionInput,
  PaymentProvider,
  PaymentSessionResult,
  PaymentSessionStatus,
  RefundInput,
  RefundResult,
  VoidInput,
  VoidResult,
  StorePaymentSession,
} from '../checkout';
import { conflict, validationError } from '../../lib/errors';
import { stripeCredentialsFor, type StripeCredentials } from './credentials';
import {
  StripeClient,
  StripeError,
  type StripeApi,
  type StripePaymentIntent,
  type StripeRefund,
} from './stripe-client';

export interface StripeProviderOptions {
  /** Injectable for tests; default a real StripeClient per credential set. */
  apiFactory?: (credentials: StripeCredentials) => StripeApi;
  /** Injectable for tests; default process.env. */
  env?: NodeJS.ProcessEnv;
}

/** Stripe statuses that mean "the money is authorized (or already captured)". */
const AUTHORIZED_STATUSES: ReadonlyArray<StripePaymentIntent['status']> = [
  'requires_capture',
  'succeeded',
];

/** Stripe's code when an operation does not match the intent's current state (cancel of a canceled intent). */
const UNEXPECTED_STATE = 'payment_intent_unexpected_state';

/** Stripe refund metadata names (#918): our refund idempotency key (stored form, `<store_id>:<key>`) and return. */
export const REFUND_METADATA_KEY = 'idempotency_key';
export const REFUND_METADATA_RETURN = 'return_id';
const STRIPE_METADATA_VALUE_MAX = 500;

function sessionStatus(intent: StripePaymentIntent): PaymentSessionStatus {
  return AUTHORIZED_STATUSES.includes(intent.status) ? 'authorized' : 'pending';
}

/**
 * `RefundResult` of the core seam (succeeded | failed — window 1's interface, not edited here) plus Stripe's own
 * refund status, carried INSIDE this module: accounting must never see `refund.issued` for a refund Stripe has
 * only accepted (`pending`, `requires_action`) and may still fail.
 */
export interface StripeRefundResult extends RefundResult {
  providerStatus: StripeRefund['status'] | null;
}

/** True when the provider accepted the refund but has not settled it yet (row stays `pending`, no event). */
export function refundPendingAtProvider(result: RefundResult): boolean {
  const status = (result as Partial<StripeRefundResult>).providerStatus;
  return result.status === 'succeeded' && (status === 'pending' || status === 'requires_action');
}

/** The Stripe idempotency key for the server-side confirm, derived from the placement `Idempotency-Key`. */
export function confirmIdempotencyKey(placementKey: string): string {
  return `confirm_${createHash('sha256').update(placementKey).digest('hex')}`;
}

/**
 * The Stripe idempotency key for the cancel, derived from the void key the orders module passes
 * (`<payment.idempotency_key>:void`): a retried cancel replays Stripe's recorded response instead of erroring.
 */
export function voidIdempotencyKey(voidKey: string): string {
  return `void_${createHash('sha256').update(voidKey).digest('hex')}`;
}

async function storeCodeFor(tx: Queryable, storeId: string): Promise<string> {
  const r = await tx.query<{ code: string }>(`SELECT code FROM store WHERE id = $1`, [storeId]);
  const code = r.rows[0]?.code;
  if (!code) throw new Error(`store ${storeId} not found while resolving stripe credentials`);
  return code;
}

function declineReason(err: StripeError): string {
  return err.declineCode ?? err.code ?? err.message;
}

export function createStripePaymentProvider(opts: StripeProviderOptions = {}): PaymentProvider {
  const apiFor = async (tx: Queryable, storeId: string): Promise<StripeApi> => {
    const code = await storeCodeFor(tx, storeId);
    let credentials: StripeCredentials;
    try {
      credentials = stripeCredentialsFor(code, opts.env ?? process.env);
    } catch (err) {
      // Fail closed at first use with the variable names (never values); the route renders it as a 400.
      throw validationError((err as Error).message, { provider: 'stripe' });
    }
    return opts.apiFactory
      ? opts.apiFactory(credentials)
      : new StripeClient({ secretKey: credentials.secretKey });
  };

  return {
    name: 'stripe',

    /**
     * Creates a manual-capture PaymentIntent for the cart's current total, or updates the intent already on
     * `cart.payment_session` (the storefront re-creates the session right before completing: reusing the intent
     * keeps the mounted Payment Element valid). Metadata carries ids only — no email, no address.
     */
    async createSession({ tx, cart }: CreatePaymentSessionInput): Promise<PaymentSessionResult> {
      const api = await apiFor(tx, cart.storeId);
      const existing = await tx.query<{ payment_session: StorePaymentSession | null }>(
        `SELECT payment_session FROM cart WHERE id = $1`,
        [cart.cartId],
      );
      const session = existing.rows[0]?.payment_session;
      const currency = cart.currency.toLowerCase();

      if (session?.provider === 'stripe' && session.session_id.startsWith('pi_')) {
        try {
          const updated = await api.updatePaymentIntent(session.session_id, {
            amount: cart.amountMinor,
            currency,
          });
          return {
            sessionId: updated.id,
            clientSecret: updated.client_secret,
            status: sessionStatus(updated),
          };
        } catch (err) {
          if (!(err instanceof StripeError) || !err.definitive) throw err;
          // Not updatable (already confirmed or canceled): reuse when it already matches, replace otherwise.
          const intent = await api.retrievePaymentIntent(session.session_id).catch(() => null);
          if (
            intent &&
            AUTHORIZED_STATUSES.includes(intent.status) &&
            intent.amount === cart.amountMinor &&
            intent.currency === currency
          ) {
            return {
              sessionId: intent.id,
              clientSecret: intent.client_secret,
              status: 'authorized',
            };
          }
          if (intent && intent.status !== 'canceled') {
            await api.cancelPaymentIntent(intent.id).catch(() => undefined); // best effort, never blocks
          }
        }
      }

      const created = await api.createPaymentIntent({
        amount: cart.amountMinor,
        currency,
        capture_method: 'manual',
        automatic_payment_methods: { enabled: true, allow_redirects: 'never' },
        metadata: {
          cart_id: cart.cartId,
          store_id: cart.storeId,
          organization_id: cart.organizationId,
        },
      });
      return {
        sessionId: created.id,
        clientSecret: created.client_secret,
        status: sessionStatus(created),
      };
    },

    /**
     * Inside the placement transaction: retrieve the intent, verify amount and currency against the cart
     * BEFORE any confirm — a stale session must never place an authorization hold for the wrong total — then
     * confirm server-side only when the intent still awaits confirmation (Stripe idempotency key derived from
     * the placement key: a retried placement can never create a second authorization). Definitive declines →
     * `failed` (402 upstream, nothing written); outages/5xx are rethrown so the placement aborts as retryable.
     */
    async authorize({
      tx,
      cart,
      session,
      idempotencyKey,
    }: AuthorizeInput): Promise<AuthorizeResult> {
      const api = await apiFor(tx, cart.storeId);
      let intent: StripePaymentIntent;
      try {
        intent = await api.retrievePaymentIntent(session.session_id);
      } catch (err) {
        if (err instanceof StripeError && err.definitive) {
          return {
            status: 'failed',
            providerPaymentId: session.session_id,
            failureReason: declineReason(err),
          };
        }
        throw err;
      }
      // The check runs on the retrieved intent, before confirming: an amount can only change while the intent
      // is unconfirmed, so a mismatch caught here is caught before any money is held.
      if (intent.amount !== cart.amountMinor || intent.currency !== cart.currency.toLowerCase()) {
        return {
          status: 'failed',
          providerPaymentId: intent.id,
          failureReason: 'amount mismatch: create a new payment session for the current total',
        };
      }
      if (intent.status === 'requires_confirmation') {
        try {
          intent = await api.confirmPaymentIntent(
            intent.id,
            {},
            { idempotencyKey: confirmIdempotencyKey(idempotencyKey) },
          );
        } catch (err) {
          if (err instanceof StripeError && err.definitive) {
            return {
              status: 'failed',
              providerPaymentId: intent.id,
              failureReason: declineReason(err),
            };
          }
          throw err;
        }
      }
      if (!AUTHORIZED_STATUSES.includes(intent.status)) {
        const reason =
          intent.status === 'requires_payment_method'
            ? (intent.last_payment_error?.decline_code ??
              intent.last_payment_error?.code ??
              'no payment method attached')
            : intent.status === 'requires_action'
              ? 'authentication required (requires_action)'
              : intent.status === 'processing'
                ? 'payment is still processing'
                : `payment intent is ${intent.status}`;
        return { status: 'failed', providerPaymentId: intent.id, failureReason: reason };
      }
      return { status: 'authorized', providerPaymentId: intent.id };
    },

    /**
     * `POST /v1/payment_intents/{id}/cancel` — releases the authorisation hold when an order with an authorised,
     * uncaptured payment is cancelled (orders module 2.3) or a placement fails after authorising. Idempotency key
     * derived from the orders module's `<payment.idempotency_key>:void`, so a retried cancel replays.
     *
     * Already-cancelled is a no-op success: the hold is gone, which is all the caller wants, and a retry after a
     * lost response must not turn into a 402. Already-captured (`succeeded`) is NOT voided — the money left the
     * customer's account and only a refund returns it, which is what window 1's own `cancelOrder` doc says
     * ("a captured payment is window 7's to refund"). It comes back as `failed` with an explicit reason so the
     * cancel is refused loudly instead of cancelling an order that was charged.
     */
    async void({ tx, providerPaymentId, idempotencyKey, reason }: VoidInput): Promise<VoidResult> {
      const payment = await tx.query<{ store_id: string }>(
        `SELECT store_id FROM payment WHERE provider = 'stripe' AND provider_payment_id = $1`,
        [providerPaymentId],
      );
      const storeId = payment.rows[0]?.store_id;
      if (!storeId) return { status: 'failed', failureReason: 'unknown stripe payment' };
      const api = await apiFor(tx, storeId);
      try {
        await api.cancelPaymentIntent(providerPaymentId, {
          idempotencyKey: voidIdempotencyKey(idempotencyKey),
        });
        return { status: 'voided' };
      } catch (err) {
        if (!(err instanceof StripeError) || !err.definitive) throw err; // outage → retryable, abort the cancel
        if (err.code !== UNEXPECTED_STATE)
          return { status: 'failed', failureReason: declineReason(err) };
        // The intent refused the cancel because of its state: ask what that state is before deciding.
        const intent = await api.retrievePaymentIntent(providerPaymentId);
        if (intent.status === 'canceled') return { status: 'voided' }; // already released
        if (intent.status === 'succeeded') {
          return {
            status: 'failed',
            failureReason: `payment was captured (${reason} needs a refund, not a void)`,
          };
        }
        return { status: 'failed', failureReason: `payment intent is ${intent.status}` };
      }
    },

    /**
     * `POST /v1/refunds` on the PaymentIntent with the refund's own idempotency key. The store is resolved from
     * the `payment` row (the input carries only the provider payment id). Stripe's `pending` /
     * `requires_action` come back as the seam's `succeeded` (= accepted) WITH `providerStatus` set, and
     * `refundPendingAtProvider()` tells the refund use case not to issue yet: the row stays `pending` and the
     * webhook receiver emits `refund.issued` only when Stripe settles it.
     */
    async refund({
      tx,
      providerPaymentId,
      amountMinor,
      idempotencyKey,
      reason,
      returnId,
    }: RefundInput): Promise<RefundResult> {
      const payment = await tx.query<{ store_id: string }>(
        `SELECT store_id FROM payment WHERE provider = 'stripe' AND provider_payment_id = $1`,
        [providerPaymentId],
      );
      const storeId = payment.rows[0]?.store_id;
      if (!storeId) {
        return {
          status: 'failed',
          providerRefundId: null,
          failureReason: 'unknown stripe payment',
        };
      }
      const api = await apiFor(tx, storeId);
      try {
        // #918: `order_id` + `reason` on the refund, so an orphan (the PSP refunded, our transaction did not commit)
        // can be reconciled with its reason; Stripe keeps metadata on the refund object. Our idempotency key and
        // the return ride along too: the reconcile records the orphan under its ORIGINAL key and return link, so
        // the caller's retry of that key replays the row instead of recording the same money twice.
        const order = await tx.query<{ order_id: string }>(
          `SELECT order_id FROM payment WHERE provider = 'stripe' AND provider_payment_id = $1`,
          [providerPaymentId],
        );
        const metadata: Record<string, string> = {
          reason,
          order_id: order.rows[0]?.order_id ?? '',
        };
        // Stripe caps a metadata value at 500 characters; a longer key is left out (the reconcile then falls back)
        if (idempotencyKey.length <= STRIPE_METADATA_VALUE_MAX) {
          metadata[REFUND_METADATA_KEY] = idempotencyKey;
        }
        if (returnId) metadata[REFUND_METADATA_RETURN] = returnId;
        const refund = await api.createRefund(
          {
            payment_intent: providerPaymentId,
            amount: amountMinor,
            metadata,
          },
          { idempotencyKey: `refund_${idempotencyKey}` },
        );
        if (
          refund.status === 'succeeded' ||
          refund.status === 'pending' ||
          refund.status === 'requires_action'
        ) {
          // The core seam knows succeeded/failed only: `succeeded` here means "accepted by Stripe". Stripe's OWN
          // status rides along for this module — a `pending` refund is NOT issued yet (see refunds.ts).
          const accepted: StripeRefundResult = {
            status: 'succeeded',
            providerRefundId: refund.id,
            providerStatus: refund.status,
          };
          return accepted;
        }
        return {
          status: 'failed',
          providerRefundId: refund.id,
          failureReason: refund.failure_reason ?? refund.status,
        };
      } catch (err) {
        // An answer ABOUT THE KEY is not a refusal of the refund (#918 review). Stripe says 409
        // `idempotency_key_in_use` while the FIRST request under this key is still running — exactly the retry
        // after our own timeout — and 400 `idempotency_error` for this key with other parameters. In both the
        // first request's outcome stands and we do not know it: recording `failed` here would tell an operator
        // the money did not move while Stripe completes the refund. Nothing is written; the caller retries the
        // same request, and the reconcile records whatever Stripe did.
        if (err instanceof StripeError && isIdempotencyAnswer(err)) {
          throw conflict(
            err.code === IDEMPOTENCY_KEY_IN_USE
              ? 'the payment provider is still processing a refund under this key; nothing was recorded — retry the same request'
              : 'this key was already sent to the payment provider with other parameters; nothing was recorded — retry the original request',
            { stripe_type: err.type, stripe_code: err.code },
          );
        }
        if (err instanceof StripeError && err.definitive) {
          return { status: 'failed', providerRefundId: null, failureReason: declineReason(err) };
        }
        throw err;
      }
    },
  };
}

const IDEMPOTENCY_KEY_IN_USE = 'idempotency_key_in_use';

/** Stripe answering about the idempotency key itself (in use, or reused with other parameters): an UNKNOWN outcome. */
export function isIdempotencyAnswer(err: StripeError): boolean {
  return err.type === 'idempotency_error' || err.code === IDEMPOTENCY_KEY_IN_USE;
}
