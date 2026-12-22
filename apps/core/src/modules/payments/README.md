# payments — Stripe provider, capture, credentials, webhooks, refunds (window 7, tasks 2.1 #124, 2.2 #125, 2.3 #126, Integration 2a #355)

The `stripe` implementation of the checkout module's `PaymentProvider` seam (hosted fields / Payment Element:
card data NEVER touches this process, ADR 0004), the capture-on-confirm use case, and the per-store credential
loader, (2.2) the signed Stripe webhook receiver with exactly-once processing and replay, and (2.3) refunds —
the Admin API `createRefund`, the returns module's `RefundRequester`, webhook settlement, and (Integration 2a,
#355) the Admin API `capturePayment` route with partial capture. Test mode only (decisions.md #10): live-mode keys
are refused. Contracts: contracts-v0.4.11 (Admin API 0.4.9; v0.3 at 2.1).

## Public API (`index.ts`)

| Export                                                                    | Purpose                                                                                                                                                                                                                                                                |
| ------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `registerPaymentProviders()`                                              | registers `stripe` with the checkout registry; src/server.ts calls it at boot (REQUEST #176)                                                                                                                                                                           |
| `createStripePaymentProvider(opts?)`                                      | the `PaymentProvider`; `opts.apiFactory` / `opts.env` are test seams                                                                                                                                                                                                   |
| `capturePayment(client, paymentId, { actor, amountMinor?, orderId? })`    | capture, full or partial (`amountMinor`), scoped to an order (`orderId`); see below                                                                                                                                                                                    |
| `renderPayment(row)`                                                      | a `payment` row as the contract `Payment` (the shape `Order.payments[]` uses)                                                                                                                                                                                          |
| `PROVIDER_UNSUPPORTED` / `providerUnsupported(provider)`                  | the 422 `provider_unsupported` error of Admin API 0.4.9 (`ERROR_CODES` + the core status map since contracts 0.4.12)                                                                                                                                                   |
| `stripeCredentialsFor(storeCode, env?)`                                   | per-store credentials, fail-closed; see below                                                                                                                                                                                                                          |
| `StripeClient` / `StripeError` / `StripeApi`                              | thin fetch-based REST client (no `stripe` npm dependency — apps/core/package.json is window 1's; same precedent as search's Algolia client)                                                                                                                            |
| `FakeStripe`                                                              | in-memory `StripeApi` for tests: idempotency map, call log, scriptable declines                                                                                                                                                                                        |
| `confirmIdempotencyKey(placementKey)`                                     | `confirm_<sha256(placement Idempotency-Key)>` — exported for tests                                                                                                                                                                                                     |
| `voidIdempotencyKey(voidKey)`                                             | `void_<sha256(orders' `<payment.idempotency_key>:void`)>` — exported for tests                                                                                                                                                                                         |
| `paymentsWebhookRouter()`                                                 | `POST /webhooks/stripe/:storeCode` (2.2); mounted by src/server.ts outside `/store` and `/admin` (REQUEST #176 part 3)                                                                                                                                                 |
| `handleStripeWebhook(input)`                                              | the receiver behind the router (signature → extract → exactly-once → process); see below                                                                                                                                                                               |
| `replayWebhookEvent(client, evt_id)`                                      | reprocess a stored event idempotently; refuses a tampered extract (seal ≠ `payload_hash`)                                                                                                                                                                              |
| `getWebhookEvent(client, evt_id)`                                         | one stored event (runbook / tests)                                                                                                                                                                                                                                     |
| `verifyStripeSignature` / `signStripePayload`                             | Stripe-Signature verification (constant time, raw body, secret-roll aware) and the header builder tests use                                                                                                                                                            |
| `redactStripeEvent` / `sealExtract` / `verifySeal`                        | the redacted extract of an event and its integrity seal                                                                                                                                                                                                                |
| `stripeWebhookSecretFor(storeCode, env?)`                                 | `STRIPE_WEBHOOK_SECRET_<CODE>`, else `STRIPE_WEBHOOK_SECRET`, else null (receiver fails closed)                                                                                                                                                                        |
| `stripeWebhookSecretsFor(storeCode, env?)`                                | `[current, previous]` — the `_PREVIOUS` variable keeps pre-roll rows verifiable during a secret roll                                                                                                                                                                   |
| `createRefund(client, input)` / `createRefundIn(tx, input)`               | the refund use case (2.3): own transaction, or the caller's (returns module); see below                                                                                                                                                                                |
| `paymentsRefundRequester`                                                 | the returns module's `RefundRequester`, registered by `registerPaymentProviders()`                                                                                                                                                                                     |
| `paymentsAdminRouter(opts?)`                                              | Admin API `createRefund` (`POST …/orders/:orderId/refunds`) and `capturePayment` (`POST …/orders/:orderId/payments/:paymentId/capture`, #355); mounted through `moduleAdminRouters()` (REQUEST #176 part 4); `opts.stripe` = the capture route's Stripe seam for tests |
| `getRefund` / `renderRefund` / `refundedMinor` / `syncOrderPaymentStatus` | refund read helpers and the order `payment_status` sync used by the use case and the webhook receiver                                                                                                                                                                  |
| `storeSecretFor(storeCode, name, env?)` / `requireStoreSecret(…)`         | THE per-store credential loader shared by payments, tax and fraud (2.5): `NAME_<CODE>` over `NAME`, read per call, fail-closed form names the variables                                                                                                                |
| `registerWebhookHandler(eventType, handler)`                              | lets another module own an event type inside this receiver (fraud: `review.opened` / `review.closed`)                                                                                                                                                                  |

## The provider

- **`createSession`** (`POST /store/carts/{cartId}/payment-session` with `provider: stripe`): creates a
  manual-capture PaymentIntent for the cart's current total (`automatic_payment_methods` with redirects off;
  metadata carries `cart_id` / `store_id` / `organization_id` — ids only, never an email or address). If the cart
  already holds a stripe session, the SAME intent is updated to the new amount so the storefront's mounted
  Payment Element stays valid; an intent that can no longer be updated is reused when it already matches the
  total, otherwise cancelled (best effort) and replaced. The storefront renders hosted fields with
  `client_secret`.
- **`authorize`** (inside window 1's placement transaction): retrieves the intent and checks its amount and
  currency against the cart BEFORE anything else — a mismatch fails without confirming, so no authorization
  hold is ever placed for a total the order does not have (mismatch → `failed`: "create a new payment
  session"). Then it confirms server-side only when the intent is `requires_confirmation`, with Stripe
  idempotency key `confirmIdempotencyKey(placement key)` — a retried placement can never create a second
  authorization — and `requires_capture` / `succeeded` counts as authorized.
  Declines map to `failed` with `decline_code` (else `code`) as the reason →
  402 upstream, nothing written. Stripe outages (5xx / 429 / network) are RETHROWN so the placement aborts as
  retryable instead of telling the shopper their card failed. `requires_action` and `processing` map to `failed`
  in Phase 2 (redirect-less card flows; documented trade-off, revisit with async payment methods).
- **`void`** (orders module 2.3: `cancelOrder`, and the placement failure path): cancels the PaymentIntent so
  the authorisation hold is released, idempotency key `void_<sha256(<payment.idempotency_key>:void)>` — the key
  the orders module passes — so a retried cancel replays Stripe's recorded response. An intent Stripe refuses to
  cancel (`payment_intent_unexpected_state`) is retrieved and judged on its real state: `canceled` → `voided`
  (the hold is already gone, and a retry must not become a 402); `succeeded` → `failed` naming the capture,
  because captured money comes back only through a refund — window 1's own `cancelOrder` says the same ("a
  captured payment is window 7's to refund"), so the cancel is refused loudly instead of cancelling a charged
  order. Outages rethrow, leaving the hold in place for the retry.
  `void` resolves the store (and so the credentials) from the `payment` row by `provider_payment_id`; the
  checkout inserts that row before any step that can throw, and core 2.6 (#213) closed the remaining gap
  between `authorize` and the insert, so every hold a placement takes can be released.
- **`refund`** (task 2.3's entry point): `POST /v1/refunds` on the intent with idempotency key
  `refund_<refund Idempotency-Key>`. Stripe `pending` counts as succeeded (funds are on their way; the 2.2
  webhook receiver picks up a later `refund.failed`). The store — and so the credentials — is resolved from the
  `payment` row by `provider_payment_id` (RLS-scoped, so a tenant client can only refund its own payments).

## Capture — `capturePayment(client, paymentId, { actor, amountMinor?, orderId? })` and the Admin route (#355)

One transaction on the scoped client: `payment` row locked `FOR UPDATE` (with `orderId` the row must belong to that
order, else 404) → must be `stripe` (**422 `provider_unsupported`** `{ provider }` otherwise — the built-in
`manual` provider has nothing to capture) and `authorized` (409 `{ field, from, to }` otherwise; `captured` →
replay, see below) → Stripe capture with idempotency key `capture_<payment_id>` and
`latest_charge.balance_transaction` expanded → row `captured` with `captured_at` and `fee_minor` (null when
Stripe does not return the balance transaction) → `payment.captured` v1 through `withEvents` → one `audit_log` row
(`payment.capture`, ids and amounts only), same transaction. Then, in its own transaction, the orders module's
`markPaymentCaptured` (idempotent on the target state; emits its `order.updated`).

- **Partial capture** (`amountMinor`, the route's `amount_minor`): Stripe's `amount_to_capture`; the rest of the
  hold is released by Stripe. More than the authorised amount → 409 `conflict`
  `{ field: 'amount_minor', requested_minor, authorized_minor }`, nothing sent; below one minor unit → 400. After
  a capture the row's `amount_minor` **is the captured amount** — the refund ceiling (2.3) and `Order.payments[]
.amount` read it — and `metadata.capture = { authorized_minor, captured_minor, partial }` keeps the authorised
  one on record; `payment.captured.amount_minor` is what was captured ("source of truth for cash").
- **A refusal is re-checked first (#914).** Before a definitive refusal (other than `idempotency_error`) is recorded,
  the PaymentIntent is re-read (`latest_charge.balance_transaction` expanded). Stripe remembers an idempotency key
  for ~24 h, so a retry after an unknown outcome that outlived it is a fresh request for an intent that IS captured,
  and Stripe answers `payment_intent_unexpected_state`. When the re-read says `succeeded`, the row converges to
  `captured` with Stripe's `amount_received` and fee (`metadata.capture` from those), `payment.captured`, and the
  audit row with `converged: true` + the Stripe code — never `failed`. A converged capture is dated **when Stripe
  captured** (the balance transaction's `created`, else the charge's), not at the retry: `captured_at` and the
  event's `occurred_at` / `captured_at`, so the ledger books it in the period it happened. A re-read that fails writes nothing (the
  outcome is unknown again; the next retry converges).
- A **definitive** Stripe failure (4xx, not 429) on an intent Stripe does not hold as captured writes row `failed` + `failure_reason` + `payment.failed` + an
  audit row in the same transaction, then `markPaymentFailed`, then throws 402 `payment_failed`. An outage writes
  NOTHING and rethrows: retry later, the idempotency key makes the retry safe. Stripe's `idempotency_error` (the
  same key with another amount — a retry after a lost response) is a 409 with nothing written: the first request's
  parameters stand; retry with the same amount or let the webhook settle it.
- **Held for fraud**: a payment whose `metadata.fraud.status` is `review` or `confirmed_fraud` (fraud module, 2.5)
  is never captured — 409 `conflict` with the reason code; the authorization hold stays until a human clears
  the review or cancels the order.
- **Replay**: a `captured` row makes no Stripe call and emits nothing new, but still calls
  `markPaymentCaptured` — so a crash between the payment transaction and the order transition is healed by
  calling `capturePayment` again. Returns `{ payment, replayed: true }`.
- **Route and webhook agree**: after a capture by the route the row is `captured`, so Stripe's
  `payment_intent.succeeded` for it is a `skipped` ("already captured") — one state, one `payment.captured`,
  whatever the order of arrival (the webhook waits at the row lock while the route's transaction runs). A partial
  capture made at Stripe WITHOUT us (dashboard) stays a `failed amount_conflict` event: a money discrepancy a human
  must look at, never silently adopted.
- `./orders-seam.ts` re-exports `markPaymentCaptured` / `markPaymentFailed` from `../orders` (window 1's orders
  module, #174, on main since merge round 8). It stays as the module's single import point for the orders seam,
  so the webhook receiver (2.2) and any later caller share one place where that boundary is documented.

### Admin API `capturePayment` — `POST /admin/stores/{storeId}/orders/{orderId}/payments/{paymentId}/capture`

Admin API 0.4.9 (contracts-v0.4.11, CONTRACT CHANGE #354). Part of `paymentsAdminRouter()` (`./capture-route.ts`),
so it is already mounted through `moduleAdminRouters()`. Permission = the operation's `x-permission`
(`store_admin` on `store:{storeId}`) through `requirePermission` (`./admin-permission.ts`, shared with the refund
route — never a hard-coded relation); the store scope is the tenant client plus the payment's `order_id`. The body
is optional and validated against the spec: no body = the whole authorisation, `{ amount_minor }` = partial.

| Answer                     | When                                                                                                                                                                                                                         |
| -------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 200 `Payment` (`captured`) | captured now; `amount` is what was captured, `fee_minor` from the balance transaction                                                                                                                                        |
| 409 `conflict`             | payment not `authorized` — **including already `captured`** (the use case replays and heals the order, the route says 409: never a second charge) — or `amount_minor` above the authorisation, or Stripe `idempotency_error` |
| 422 `provider_unsupported` | the payment's provider cannot capture (`manual`): `{ provider }` in `details`, message names the provider                                                                                                                    |
| 402 `payment_failed`       | Stripe refused the capture definitively (row `failed`, `payment.failed` emitted)                                                                                                                                             |
| 404 / 403 / 400            | payment not on this order (or unknown); no `store_admin`; invalid body                                                                                                                                                       |

**`provider_unsupported`** is in `ERROR_CODES` and the core's status map (422) since contracts 0.4.12 (manager landing
2026-10-06); the route carried the code locally for one day between 0.4.11 and 0.4.12 — nothing of that remains.

**Live run** (`capture-live.test.ts`): the whole chain through the module against Stripe TEST mode — our provider
creates the PaymentIntent at session time, Stripe's own test token `pm_card_visa` is attached (never a card number),
`completeCart` authorises, `capturePayment` captures (full on one order, partial on another), `createRefund` refunds
the captured amount. Needs `STRIPE_SECRET_KEY_BRAND_A` (or `STRIPE_SECRET_KEY`) in the repo-root `.env` and a
Postgres; without a key it skips and prints a warning naming the variables; a live-mode key is refused.

## Webhooks — `POST /webhooks/stripe/:storeCode` (task 2.2, #125)

One Stripe endpoint per store (`https://<core>/webhooks/stripe/brand-a`), signed with that store's secret.
`webhook-router.ts` parses the RAW body (`express.raw`, 512 kB cap) and hands it to `handleStripeWebhook`:

1. **Signature first, before any parsing or database work.** `Stripe-Signature: t=…,v1=…[,v1=…]` → HMAC-SHA256
   of `"<t>.<raw body>"` with `STRIPE_WEBHOOK_SECRET_<CODE>` (else `STRIPE_WEBHOOK_SECRET`; none → 400 naming the
   variables). Timestamp within ±300 s, constant-time compare against EVERY `v1` entry (Stripe signs with both
   secrets during a roll). Rejection → 400 `validation_error` `{ reason }`, nothing written, nothing logged.
2. **Redacted extract + seal.** `redactStripeEvent` keeps ids, amounts, statuses, `last_payment_error.code /
decline_code` and our three metadata ids — never billing details, receipt email, shipping, description or
   foreign metadata. `payload_hash = sha256(raw body)`; the extract is sealed with
   `seal = HMAC-SHA256(webhook secret, "<payload_hash>.<canonical extract>")` — keyed on the store's endpoint
   secret, so a row edited in the database, or copied from another environment, cannot carry a valid seal (a
   plain hash could simply be recomputed by the editor). Verification accepts `[current, previous]` secrets.
3. **Exactly once.** `INSERT … ON CONFLICT (provider, provider_event_id) DO NOTHING RETURNING id` (#187). A
   redelivery of a finished event answers 200 `{ duplicate: true, status }` and moves nothing. A redelivery of an
   event whose row is still `received` (its first delivery is between its commit and its order follow-ups, or it
   crashed there) **waits at the unique index while the first transaction is open**, then gets 409 `conflict` —
   unless the row is older than `IN_FLIGHT_TAKEOVER_SECONDS` (60 s), in which case the redelivery takes it over
   and finishes it. Never a silent 200 for work that is not done.
4. **Processing in the same transaction as the insert**: the payment row (`FOR UPDATE`) and the payment events
   through the outbox commit together with the `webhook_event` row. Order transitions (`markPaymentCaptured`,
   `markPaymentFailed`, `cancelOrder` — the orders module's idempotent wrappers) run after that commit in their own
   transactions, then the row gets its final status. A database failure rolls the whole delivery back → 5xx →
   Stripe retries; the idempotency of every step makes the retry safe.
5. **Out-of-order convergence is by state guard, never by `occurred_at`.** Each handler reads the payment row's
   CURRENT status and decides: already there / an earlier-state event after a later one → `skipped` with the
   reason; a claim that contradicts a terminal state of ours (Stripe says captured, our row says cancelled) →
   `failed` with `state_conflict: …` and nothing moves — a money discrepancy for a human. `occurred_at` is stored
   for audit only (carriers omit or backdate it; window 8's requirement on #187).

| Event                                                                                                           | Row `authorized`                                                                                                                                                                                                                                                                                                             | Row `captured`               | Row `cancelled` / `failed`   | No row                                |
| --------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------- | ---------------------------- | ------------------------------------- |
| `payment_intent.succeeded`                                                                                      | → `captured` + `payment.captured` (fee null) → `markPaymentCaptured`; amount ≠ ours → `failed amount_conflict`                                                                                                                                                                                                               | `skipped` (+ converge order) | `failed state_conflict`      | `failed` (captured without an order)  |
| `payment_intent.canceled`                                                                                       | → `cancelOrder` (voids via provider — already cancelled at Stripe → no-op; marks the row; `order.cancelled`)                                                                                                                                                                                                                 | `failed state_conflict`      | `skipped`                    | `skipped`                             |
| `payment_intent.payment_failed`                                                                                 | → `failed` + `payment.failed` → `markPaymentFailed`                                                                                                                                                                                                                                                                          | `failed state_conflict`      | `skipped` / `state_conflict` | `skipped` (placement never completed) |
| `payment_intent.amount_capturable_updated`                                                                      | `skipped` (rows are inserted authorized)                                                                                                                                                                                                                                                                                     | `skipped`                    | `skipped`                    | `skipped`                             |
| `refund.updated` / `refund.failed` / `charge.refund.updated` (object `refund`, matched by `provider_refund_id`) | `failed`/`canceled` → refund row `failed` + `refund.failed` (the order's `payment_status` has no way back: manual action) · `succeeded` on a `pending` row → `succeeded` + `refund.issued` + order sync (return-driven: `markReturnRefunded`) · already there → `skipped` · succeeded after failed → `failed state_conflict` |                              |                              | `skipped` (no refund row)             |
| `charge.refunded`                                                                                               | `skipped` (informational; the `refund.*` events carry the id)                                                                                                                                                                                                                                                                | same                         | same                         | same                                  |
| anything else                                                                                                   | `skipped unhandled_type` (stored, replayable)                                                                                                                                                                                                                                                                                | same                         | same                         | same                                  |

**Handlers owned by other modules**: `registerWebhookHandler(eventType, handler)` lets a module process an event
type this receiver does not handle itself, inside the delivery's transaction and under the same exactly-once,
replay and state-guard rules (the fraud module registers Radar's `review.opened` / `review.closed`). A registry
rather than an import keeps the modules acyclic: fraud imports payments, never the reverse.

`webhook_event.status`: `received` (in flight) → `processed` | `skipped` | `failed` (+ `failure_reason`);
`replay_count` counts CLI replays; `aggregate_type/id` point at our payment row once resolved.

### Runbook

- **Register the endpoint** (test mode): Stripe Dashboard → Developers → Webhooks → add
  `https://<core>/webhooks/stripe/<store_code>`, events `payment_intent.*` (and `charge.refunded`, `refund.*` for
  2.3). Put the signing secret in `STRIPE_WEBHOOK_SECRET_<CODE>` (deployed: the store's
  `<env>/stores/<store_code>/stripe` secret, ADR 0006; locally `.env`). Local development: `stripe listen
--forward-to localhost:9000/webhooks/stripe/brand-a` prints a `whsec_…` to use the same way.
- **Rotate the secret**: Dashboard → the endpoint → "Roll secret" (choose an overlap up to 24 h; Stripe signs with
  both during it). Set the new value in `STRIPE_WEBHOOK_SECRET_<CODE>` and move the old one to
  `STRIPE_WEBHOOK_SECRET_<CODE>_PREVIOUS` (env/secret store; the receiver reads them per delivery, no restart).
  Deliveries verify under either; rows already stored keep their seal under the old secret and stay replayable
  while `_PREVIOUS` is set. Drop `_PREVIOUS` once the overlap has ended and every pre-roll event is settled —
  after that a pre-roll row cannot be replayed from the CLI (re-deliver it from the Stripe dashboard instead).
  Never paste a secret into a ticket or a log.
- **Replay**: `pnpm --filter @platform/core exec tsx src/modules/payments/replay-webhook.ts evt_…` — reprocesses
  the stored extract with the same guards (idempotent; a processed event moves nothing and emits nothing),
  bumps `replay_count`. Exit 0 processed/skipped, 2 refused (the extract no longer matches `payload_hash` —
  someone edited the row; re-deliver from the Stripe dashboard instead) or failed after reprocessing (reason
  printed), 1 otherwise. Use it to finish a `failed` event after its cause is fixed, an abandoned `received`
  one, or the `skipped unhandled_type` rows once a later task adds their handler.
- **Reading the table**: `SELECT provider_event_id, event_type, status, failure_reason, received_at FROM
webhook_event WHERE status IN ('received','failed') ORDER BY received_at` (the partial index serves it).
- **Nothing here logs a payload**: one line per delivery with the event id, type and outcome.

## Refunds — `createRefund` (task 2.3, #126)

Admin API `POST /admin/stores/{storeId}/orders/{orderId}/refunds` (`x-permission support` on the store,
`Idempotency-Key` ≥ 8, body `{ payment_id?, amount_minor, reason, return_id? }` → 201 `Refund`), and the
returns module's `RefundRequester` for return-driven refunds. `createRefundIn(tx, …)` is ONE transaction:

1. **Replay** — a `refund` row with this key (stored as `<store_id>:<key>`, like payments) is returned as is, no
   provider call — only when it is the SAME refund in every field the caller controls; the same key with another
   order, amount, reason, return or payment → 409 `conflict` with `details.differs`.
2. **The captured payment**, locked: `payment_id` when given (404 if it is not the order's), else the order's
   captured payment (409 `{ field: 'payment_status', from, to: 'captured' }` when there is none).
3. **Support limit, before the ceiling** (authorization first: a capped caller gets their 403, never a 409 that
   reveals the refundable amount). The route passes `store.settings.support_refund_limit_minor` (seed 5000)
   unless the caller holds `store_admin` on the store OR `finance` on the organization — two checks, because in
   the OpenFGA model finance is NOT a store admin (`store_admin: [user] or owner from organization`; finance
   reaches a store as `viewer` only); `owner` is implied by both. Above the limit → 403
   `{ limit_minor, requested_minor }`, nothing written. Note the contract's `x-permission` for this operation is
   `support` on the store, which finance alone does not hold: a finance-only user is refused by the permission
   check; the exemption applies to a user who holds finance AND passes that gate.
4. **Ceiling**: `amount ≤ captured − Σ(pending + succeeded refunds)`; above it → 409 `conflict`
   `{ field: 'amount_minor', captured_minor, refunded_minor, available_minor, requested_minor }`. Failed rows never
   hold money and never count; pending rows do (RESERVED money drives the ceiling). The order's `payment_status`
   counts SETTLED money only (`succeeded` refunds): an order is never `refunded` while part of it is still pending.
5. **Row first, then the PSP**: the row is inserted `pending` with the key, then `PaymentProvider.refund` runs with
   the same key (Stripe idempotency `refund_<store_id>:<key>`).
   - Stripe **settled** it (`succeeded`) → row `succeeded` + `provider_refund_id` + `refund.issued` (with
     `legal_entity_id`, `return_id`) + the order's `payment_status` (`partially_refunded`, or `refunded` once the
     total reaches the captured amount) through the orders module's `transition()` on the same transaction.
   - Stripe only **accepted** it (`pending` / `requires_action`) → the row STAYS `pending` with the provider id:
     no `refund.issued`, no order transition, 201 with `status: pending`. **`refund.issued` is emitted only when
     the webhook settles the refund** — accounting never sees a refund that can still fail. The core seam's
     `RefundResult` knows succeeded/failed only (window 1's interface, not edited); Stripe's own status travels
     inside this module (`StripeRefundResult.providerStatus`, `refundPendingAtProvider()`).
   - Failed → row `failed` + `refund.failed`, order untouched; the Admin route answers **402 `payment_failed`
     `{ refund_id }`**, and a replay of that key answers the same 402 — the PSP is never asked twice for one key; a
     new key may try again. An outage rethrows with nothing written.

**Return-driven refunds** (`paymentsRefundRequester`, registered by `registerPaymentProviders()`): the returns
module calls the requester inside its own transaction with `reason: 'return'`, the return id and its
`return:<id>` key; the requester writes the same row and events and hands the refund id back. It does NOT move
the order's `payment_status` there — the returns module does that itself after a succeeded refund (one writer
of that field per transaction).

**Settlement by webhook**: `refund.updated` / `refund.failed` for a `pending` row → `succeeded` +
`refund.issued` + order sync (return-driven: `markReturnRefunded`, the returns module moves the order), or
`failed` + `refund.failed` with no `refund.issued` ever written. A refund Stripe had already settled and later
reverses (rare) → row `failed` + `refund.failed` after its `refund.issued` — the "needs manual action" signal
(docs/domain.md); the order's `payment_status` has no transition back from `(partially_)refunded`.

## Credentials (ADR 0006)

**One loader for payments, tax and fraud** (task 2.5): `storeSecretFor(storeCode, NAME, env)` — `NAME_<CODE>`
(`brand-a` → `_BRAND_A`) wins over the global `NAME`; values are read from the environment on EVERY call, so a
rotated secret is picked up without a restart, and nothing is cached, logged or put in an error.
`requireStoreSecret(storeCode, NAME, provider)` is the fail-closed form: a missing secret throws at first use
with an error naming both variables and the secret-store path (`<env>/stores/<store_code>/<provider>`), never a
value. `stripeCredentialsFor` and `stripeWebhookSecretsFor` are built on it; the tax and fraud modules reach
Stripe through `stripeCredentialsFor`.

`stripeCredentialsFor(storeCode)` reads, in order: `STRIPE_SECRET_KEY_<CODE>` (per store; `brand-a` →
`_BRAND_A`), else `STRIPE_SECRET_KEY`. Webhook secret the same way (`STRIPE_WEBHOOK_SECRET[_<CODE>]`, used by
task 2.2). Deployed, these env variables are Vault/Secrets-Manager-injected from `<env>/stores/<store_code>/stripe`
(the chart's `externalSecrets.remoteKeys`); locally they come from the repo-root `.env` (rows exist in
`.env.example` since b9baf84). Behaviour:

- **Fail closed at first use**: no key → an error naming the VARIABLES (never a value) → 400 on
  `createPaymentSession`. A store without keys keeps using the `manual` provider; nothing breaks at boot.
- **Test mode only**: `sk_live_` / `rk_live_` keys are refused outright in Phase 2.
- Values are read from the environment on every call (no cache), so rotation needs no restart. Nothing in this
  module logs a credential, an email, or a payload — ids, amounts and status codes only.

## Setup and test cards

```bash
# repo-root .env (test mode only)
STRIPE_SECRET_KEY=sk_test_…          # per-store override: STRIPE_SECRET_KEY_BRAND_A=…
STRIPE_WEBHOOK_SECRET=whsec_…        # task 2.2
STRIPE_PUBLISHABLE_KEY=pk_test_…     # storefront's Payment Element (window 3)
```

Stripe test payment methods (never raw card numbers server-side): `pm_card_visa` (authorizes),
`pm_card_chargeDeclined` (declines), `pm_card_chargeDeclinedInsufficientFunds`. The live integration test
(`stripe-live.test.ts`) skips itself without `STRIPE_SECRET_KEY`; with a key it creates, confirms, captures and
refunds a real test-mode PaymentIntent.

## Decisions (ADR-style)

- **2026-09-08 · Fetch-based client, no `stripe` npm package**: the dependency would need window 1's
  package.json; the REST surface we use is small; the client is injectable so tests run on `FakeStripe`
  (accepted by the manager with the 2.1 plan).
- **2026-09-08 · Manual capture**: authorize at placement, capture at confirm (order flow owns the timing);
  `capture_method: 'manual'` on every intent.
- **2026-09-08 · Session reuse over re-create**: `createSession` on a cart with a stripe session updates the
  existing intent so the storefront's Payment Element keeps working across total changes.
- **2026-09-08 · Outage ≠ decline**: only definitive Stripe rejections mark a payment `failed`; 5xx/429/network
  rethrow so nothing is written and the action is retried.
- **2026-09-15 · Refund row before the PSP call, key-scoped per store**: the `refund` row is inserted `pending`
  under `<store_id>:<key>` BEFORE `PaymentProvider.refund`, so a retry after a crash finds the row and replays
  instead of refunding twice; failed rows are kept (402 replays) and never count against the ceiling.
- **2026-09-15 · Return-driven refunds do not touch the order's payment_status**: the returns module owns that
  transition after its refund (`finishRefund`); the requester only writes the row + events and returns the id.
- **2026-09-19 · `refund.issued` only at settlement** (review of #219): a refund Stripe has only accepted stays
  a `pending` row; the webhook receiver is the emitter when it settles. Stripe's raw status is carried inside
  this module because the core seam's `RefundResult` has no pending state.
- **2026-09-19 · Support-limit exemption = `store_admin` on the store OR `finance` on the organization**, and
  the limit is checked before the ceiling (review of #219; finance is not a store admin in the FGA model).
- **2026-09-15 · Seal keyed on the webhook secret** (review nit on #215): HMAC instead of a plain hash, with
  `_PREVIOUS` so a secret roll keeps stored rows replayable.
- **2026-09-15 · Webhook extract is sealed, not the raw body stored**: `payload_hash` stays sha256 of the raw
  body (#187's column meaning, shared with window 8); the extract carries `seal = sha256(payload_hash + "." +
canonical extract)`, so "payload no longer matches payload_hash" is checkable without ever storing the body.
- **2026-09-15 · In-flight duplicates: wait at the unique index, then 409; takeover after 60 s**. The insert is in
  the processing transaction, so a concurrent redelivery blocks on `(provider, provider_event_id)` until the
  first commits or rolls back; a row left `received` by a crash is finished by the next redelivery (or the CLI).
- **2026-09-15 · Conflicts are `failed`, replays are `skipped`**: a webhook that contradicts a terminal state of
  ours is a money discrepancy and stays visible in the failed listing; a harmless late/duplicate event is
  `skipped` with its reason. `payment_intent.canceled` goes through `cancelOrder` (the orders module owns the
  cancel and voids through the provider — a no-op on an already-cancelled intent), so a shipped order refuses
  it with 409 and the event lands as `failed` for a human.
- **2026-09-09 · A captured payment is never "voided"**: `void` reports `failed` when Stripe says the intent
  already succeeded, rather than a silent no-op success — a no-op would let `cancelOrder` cancel an order the
  customer was charged for. Already-`canceled` stays a no-op success (idempotent retry).
- **2026-09-08 · Events split with window 1**: placement's `payment.authorized` is emitted by the checkout
  module right after it inserts the `payment` row (REQUEST #176 — only that code shares the row's transaction);
  this module emits `payment.captured` / `payment.failed` (capture) and `refund.*` (2.3) in its own transactions.

## Refund reconciliation (#918, window 1 on an integration branch)

- **Refused cancel refund, recorded (#918).** The provider key of a cancel's refund is per ATTEMPT:
  `cancel_refund_<sha256(<payment key>:cancel-refund:<n>)>`, n = the payment's recorded failed cancellation attempts + 1
  (hashed: Stripe's 255-character limit). A definitive refusal rolls the cancel back (402, the order stays
  uncancelled) and `cancelOrder` then records the attempt in its own transaction (`recordFailedRefundAttempt`: a
  `failed` refund row under that key + `refund.failed`, idempotent on the key). The next cancel is attempt n + 1 — a
  NEW request, not Stripe's saved refusal replayed for ~24 h. An unknown outcome (outage, timeout) records nothing:
  the next cancel is the same attempt and key, so the PSP returns the refund it may already have made. Two concurrent
  cancels never race for n: both lock the order row first, the second finds it cancelled (tested). The refund now
  happens BEFORE the reservations are released (the provider call holds fewer locks). `cancelOrderInTx` callers own
  their transaction: a refusal there rolls back with nothing recorded.
- **Orphan PSP refunds (#918).** Our Stripe refunds carry `metadata { reason, order_id }`. `charge.refunded` lists the
  intent's refunds (`StripeApi.listRefunds`) after its commit and `reconcilePaymentRefunds` records every SUCCEEDED
  refund with no row of ours: refund row + `refund.issued` + the order's `payment_status`, amount and currency FROM
  STRIPE, the reason from the metadata (else `goodwill` — a Dashboard refund). A row of ours is found by
  `provider_refund_id` whatever its status: a `pending` row is never duplicated. Idempotent. Missed webhooks:
  `pnpm --filter @platform/core refunds:reconcile -- --store <code> [--since <ISO>]` (a WRITE: on a shared database the
  owner runs it).
- **One provider refund, one row (#918 review).** The dangerous sequence is: a refund under key K reaches Stripe, our
  transaction does not commit, `charge.refunded` reconciles the orphan, and the caller retries K. Three things keep
  that at ONE row and ONE `refund.issued`:
  - Our Stripe refunds also carry `metadata.idempotency_key` (the stored key, `<store_id>:<key>`; left out above
    Stripe's 500-character value limit) and `metadata.return_id`. The reconcile records an orphan under its ORIGINAL
    key and return link, so the retry of K is the ordinary replay: no PSP call, nothing written, and a full-amount
    retry no longer stops at the ceiling. Metadata is PSP-side data (editable in the Dashboard): the key is used only
    when it belongs to this payment's store and no other row holds it, the return only when it is a return of this
    order; otherwise the row keeps the `reconciled_<provider refund id>` key and no return. A key that ANOTHER row
    of ours holds (a recorded failed attempt) is a collision: that row is never flipped, the orphan is recorded
    under the `reconciled_` key, and the order gets `metadata.refund_attention` with `refund_id` = the reconciled
    row and `reason` = `reconciled_refund_key_held_by:<the holder's refund id>` (audited, `order.refund_attention`),
    so finance sees both rows. What is sent to Stripe is ids and the key only — `reason` (the enum), `order_id`,
    `return_id`, `idempotency_key` — never customer data.
  - `createRefundIn` puts its row behind a savepoint. When the PSP answers with a `provider_refund_id` that already
    has a row (an orphan reconciled without a usable key — a refund made before the key rode along), the insert is
    undone and that row is ADOPTED: it takes the caller's key and return, the outcome is `replayed: true`, and no
    second `refund.issued` is written. A recorded refund on another payment or of another amount is a 409.
    Not covered: a FULL-amount retry of such a key-less orphan still stops at the ceiling (409) before the PSP is
    asked, because nothing ties it to the recorded refund.
  - `refund.provider_refund_id` is UNIQUE where present (migration 0209), the backstop under both writers. The
    built-in `manual` provider therefore returns one refund id per idempotency key (it returned one per payment).
- **Review round 2 (#918, 12-06).**
  - **A Stripe answer about the KEY is not a refusal.** 409 `idempotency_key_in_use` (the first request under the
    key is still running — the retry after our own timeout) and 400 `idempotency_error` (the key with other
    parameters) leave the first request's outcome standing and unknown to us. The provider throws a 409 `conflict`
    (`details.stripe_type` / `stripe_code`) and NOTHING is written: no `failed` row, no `refund.failed`, and a
    cancel records no failed attempt (its next try sends the same key). Before, they were recorded as refusals
    while Stripe completed the refund. Retry the same request; the reconcile records what Stripe did.
  - **Metadata must name the order.** The reconcile takes the key and the return from a refund's metadata only
    when `metadata.order_id` is the payment's own order — a refund crafted in the Dashboard on another order's
    payment cannot claim (and so block) a return's key.
  - **The collision flag is `manual`.** `refund_attention.manual: true` marks a flag no refund resolves: a later
    succeeded refund or a sibling orphan does not clear it, and an ordinary "a refund failed" flag does not replace
    it (that refund keeps its own `failed` row and event). The flag of a FAILED refund is still cleared by the
    next succeeded refund, as before. There is no operation yet for staff to clear a manual flag.
  - **Lock order: order → payment → refund row.** `reconcilePaymentRefunds` reads the payment and asks Stripe
    (`listRefunds`) before any transaction — no row lock is held across the network call — then locks the order
    row and the payment row in that order, like `createRefundIn` and the cancel. The list can be a moment old:
    a refund recorded meanwhile is found by `provider_refund_id` under the locks, one made after the list comes
    with the next `charge.refunded` or the CLI. Not changed here, and still the other way round (payment → order):
    `capturePayment` and the webhook receiver's payment handlers.
- **A refund that fails at the PSP on a cancelled order (#918).** The `refund.updated` / `refund.failed` webhook sets
  `order.metadata.refund_attention { refund_id, reason, at }` (orders `setRefundAttentionInTx`: one `order.updated`,
  one audit row `order.refund_attention`); `payment_status` stays `captured`. A later refund of that order that
  SUCCEEDS (Admin `createRefund`, the webhook, the reconcile) clears it (`clearRefundAttentionInTx`, audit
  `order.refund_attention_cleared`). Listing such orders needs CONTRACT CHANGE #930 (a `listOrders` filter).
- **Stripe client timeout (#918).** `StripeClient` aborts a request after `timeoutMs` (default `STRIPE_TIMEOUT_MS`,
  else 10 s) with a plain `TimeoutError` — never a `StripeError` — so every caller treats it as an UNKNOWN outcome
  (nothing written, the key reused), never as a definitive failure.

## Tests

`refunds.test.ts` (11): partial then full (rows, `refund.issued` with legal entity, order `partially_refunded` →
`refunded`, Admin order read model, `requested_by`), ceiling 409 with the contract body, replay (same refund, one
provider call; other refund → 409), Stripe failure (`refund.failed` + 402, order untouched, same key replays the
402, a new key retries), support limit 403 (nothing written) vs none for admins, uncaptured/unknown → 409/404,
return-driven through `requestReturn` + `receiveReturn` (row with `return_id`, `<store>:return:<id>` key, return
stores the id, order moved by the returns module), webhook settlement (failed → row + `refund.failed`, conflict
after failed, pending → succeeded + `refund.issued` + order, duplicates skipped, unknown ids skipped), the Admin
route with dev tokens (support within/above the seeded limit, store admin above it, staff 403, missing
`Idempotency-Key` 400, spec-rejected body 400, ceiling 409, HTTP replay).

`webhooks.test.ts` (21; FakeStripe + seeded throwaway database — `webhook_event` comes from migration 0140 in
@platform/db): signature parse/verify/roll/tolerance/tamper; extract redaction + seal
(tamper either side, key-order independence); gate (bad signature → 400 nothing written, store secret beats the
global one, missing secret names the variables, bad JSON / non-event, another store's client → 404);
`payment_intent.succeeded` end to end (row + `payment.captured` + order `captured`, row redacted, hash + seal
verified, log lines carry no PII); duplicate → no second transition; in-flight duplicate → 409, abandoned →
takeover; out-of-order (authorization after capture skipped; succeeded after canceled → `state_conflict`, row
stays cancelled); `payment_failed` (row + event + order); amount conflict and foreign intent → `failed` rows;
unhandled types skipped; replay (idempotent, `replay_count`, tampered extract refused, unknown → 404, finishing a
failed event); the router through supertest (200 processed / 200 duplicate / 400 / 404).

`payments.test.ts` (FakeStripe + seeded throwaway database): credential precedence / fail-closed / live-key
refusal / no-restart rotation; client form-encoding, headers, idempotency header, error mapping (no body echo);
session create + reuse + replace, metadata ids-only; authorize confirm path + idempotent replay (one confirm,
no second intent), declines, amount mismatch, outage rethrow; full `completeCart` with `stripe` registered
(payment row `stripe` / `pi_…`); capture happy path (row + fee + `payment.captured` + order `captured` +
`order.updated`), replay no-op, converging replay after a simulated crash, definitive failure (row `failed` +
`payment.failed` + order `failed` + 402), outage leaves everything untouched; refund mapping; PII scan of every
fake call. `stripe-live.test.ts`: real test-mode intent → confirm (`pm_card_visa`) → capture → refund; skips
without `STRIPE_SECRET_KEY`.

## Support refund limit per currency (#969, PR #1011)

`createRefund` over HTTP: store admins of the store and organization finance refund any amount; every other caller
(`support`) is capped by the store's `settings.support_refund_limit_minor`, a map of currency → minor units. The
router reads the setting and passes the map (`supportRefundLimits`); `createRefundIn` resolves it once it knows the
payment's currency — the limit is compared in THAT currency, never one integer against any currency:

- setting absent → no ceiling;
- the currency listed → 403 `forbidden` (`details: { limit_minor, requested_minor, currency }`) above the ceiling;
- the currency not listed, or `{}` → 403 naming the currency: a missing entry never means unlimited;
- a stored value that is not a map (a bare integer from before migration 0211, anything malformed) reads as `{}`.

The limit check still comes before the ceiling check, so a capped caller never learns the refundable amount.
