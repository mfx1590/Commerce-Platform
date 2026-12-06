# Changelog — payments module (window 7)

The app-level `apps/core/CHANGELOG.md` and the module row in `apps/core/CLAUDE.md` belong to window 1; this
file is the module's own history (linked from the PRs).

## Integration 2a — payments/phase3 (contracts-v0.4.11)

### 2026-11-19 · #918 (window 1, integration/cancel-refund-reconcile-918) — refund reconciliation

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
- **A refund that fails at the PSP on a cancelled order (#918).** The `refund.updated` / `refund.failed` webhook sets
  `order.metadata.refund_attention { refund_id, reason, at }` (orders `setRefundAttentionInTx`: one `order.updated`,
  one audit row `order.refund_attention`); `payment_status` stays `captured`. A later refund of that order that
  SUCCEEDS (Admin `createRefund`, the webhook, the reconcile) clears it (`clearRefundAttentionInTx`, audit
  `order.refund_attention_cleared`). Listing such orders needs CONTRACT CHANGE #930 (a `listOrders` filter).
- **Stripe client timeout (#918).** `StripeClient` aborts a request after `timeoutMs` (default `STRIPE_TIMEOUT_MS`,
  else 10 s) with a plain `TimeoutError` — never a `StripeError` — so every caller treats it as an UNKNOWN outcome
  (nothing written, the key reused), never as a definitive failure.
- **One provider refund, one row (#918, review of PR #932).** A refund under key K that reached Stripe, was
  reconciled as an orphan, and was then retried under K was recorded twice (two rows, two `refund.issued`); a
  full-amount retry answered 409 and lost its return link. Now: `provider.ts` sends `metadata.idempotency_key` and
  `metadata.return_id` (`RefundInput.returnId`); `reconcilePaymentRefunds` records an orphan under its original key
  and return link (validated against the payment's store and the order), so the retry is a plain replay;
  `createRefundIn` adopts an already recorded row when the PSP answers with its `provider_refund_id` (savepoint
  around the insert, no second event, `replayed: true`); migration 0209 makes `refund.provider_refund_id` unique where
  present. A metadata key that another row holds is never adopted and never flips that row: the order is flagged
  (`refund_attention`, reason `reconciled_refund_key_held_by:<refund id>`). See the README, "One provider refund,
  one row".
- **Review round 2 (#918, 12-06).** `provider.ts`: Stripe's `idempotency_key_in_use` (409) and `idempotency_error`
  (400) on a refund are an UNKNOWN outcome — a 409 `conflict` is thrown and nothing is written (they were recorded
  as `failed` + `refund.failed` while Stripe completed the refund); `isIdempotencyAnswer` exported. `reconcile.ts`:
  the metadata key / return are used only when `metadata.order_id` is the payment's order; the collision flag is
  `manual` (never cleared by a refund, never replaced by an ordinary flag); the payment is read and Stripe is asked
  BEFORE the transaction, which then locks order → payment. `fake-stripe.ts`: `keyInUseNextRefund`, and the same
  refund key with other terms is refused like Stripe does.

### 2026-11-18 · #914 (window 1, integration/capture-converge-914) — a late capture retry converges to captured

- `capturePayment`: a definitive Stripe refusal is no longer proof the money was not taken. A retry after an unknown
  outcome that outlived Stripe's ~24 h key window gets `payment_intent_unexpected_state` for an intent that IS
  captured; the PaymentIntent is now re-read before anything is written and, when Stripe holds it as `succeeded`, the
  row converges to `captured` with Stripe's amount and fee (`payment.captured`, audit `converged: true`). Only an
  intent Stripe does not hold as captured becomes `failed`; a failing re-read writes nothing. The converged capture
  is dated at Stripe's capture time (balance transaction `created`, else charge `created`) — `captured_at`, the
  event's `occurred_at` / `captured_at` — so the ledger date does not drift across a period end (#923 review).
  `StripeCharge` / `StripeBalanceTransaction` gain `created`; FakeStripe sets them (`captureClock`).
- Tests (`capture.test.ts`, +5): full and partial captures made at Stripe under a forgotten key, a capture made on
  31 October converging in a later period (dated 31 October), a real refusal still failing (after the re-read), an
  outage on the re-read writing nothing then converging. `topicsFor` orders by `seq` (a converged event carries
  Stripe's whole-second time). Mutation-checked.

### 2026-10-06 · with #373 — contracts 0.4.12 on main: the local `provider_unsupported` cast is gone

- `capture.ts`: `PROVIDER_UNSUPPORTED` is a plain `ErrorCode`; `providerUnsupported()` lets `AppError` pick the 422 from the
  core's status map. Behaviour identical (the 422 tests are unchanged).

### 2026-10-06 · #355 Admin API `capturePayment` route, partial capture, 422 for the manual provider

- `capture-route.ts` (+ `admin-permission.ts`, the `x-permission` helper shared with the refund route):
  `POST /admin/stores/{storeId}/orders/{orderId}/payments/{paymentId}/capture` (Admin API 0.4.9), `store_admin`
  on the store, optional body `{ amount_minor }` validated against the spec, 200 = contract `Payment`; a second
  capture of a captured payment is 409 (the use case replays and heals the order transition, never a second
  charge). Part of `paymentsAdminRouter(opts?)` — already mounted; `opts.stripe` is the test seam (FakeStripe).
- `capture.ts`: `amountMinor` (partial capture via Stripe `amount_to_capture`; above the authorisation → 409
  `{ field: 'amount_minor', requested_minor, authorized_minor }`; after a capture the row's `amount_minor` is the
  CAPTURED amount, `metadata.capture` keeps the authorised one, `payment.captured.amount_minor` = captured);
  `orderId` (the payment must belong to the order → 404); a non-Stripe provider → **422 `provider_unsupported`**
  `{ provider }` (was 400; code carried locally until contracts 0.4.12 adds it to `ERROR_CODES`); `audit_log` row
  in the capture transaction (`payment.capture` / `payment.capture_failed`); Stripe `idempotency_error` → 409,
  nothing written. `renderPayment(row)` exported.
- `fake-stripe.ts`: `amount_to_capture` honoured (`amount_received`, `amount_too_large`), and — like Stripe — the
  same idempotency key with other params is an `idempotency_error`. `stripe-client.ts`: `amount_received?` on the
  intent type.
- Tests: `capture.test.ts` (13: partial capture + refund ceiling + audit, 409s, 422, 404 scope, idempotency_error,
  route-then-webhook agreement, the route with dev tokens) and `capture-live.test.ts` (Stripe test mode through the
  module: place → capture → refund; skips loudly without `STRIPE_SECRET_KEY_BRAND_A` / `STRIPE_SECRET_KEY`).

## Phase 2 — payments/phase2 (contracts-v0.3 → v0.4.1)

### 2026-09-19 · follow-up: refund replay match (nit from the #219 review)

- `refunds.ts`: an Idempotency-Key replay must be the same refund in EVERY field the caller controls — order,
  amount, `reason`, `return_id` and (when given) `payment_id`; a key reused with another reason used to replay the
  old refund silently, now it is 409 `conflict` with `details.differs`. Test added.

### 2026-09-19 · 2.5 shared credential loader + support for the fraud module (#128)

- `credentials.ts`: `storeSecretFor` / `requireStoreSecret` — the per-store credential loader shared by
  payments, tax and fraud (store-suffixed variable over the global one, read per call = rotation without a
  restart, fail-closed error naming variables and path, never a value); `stripeCredentialsFor` and
  `stripeWebhookSecretsFor` are built on it (behaviour unchanged, tests unchanged).
- `webhook-receiver.ts`: `registerWebhookHandler` (other modules' event types under this receiver's rules);
  `ProcessResult`, `WebhookHandler`, `WebhookStoreRow` exported. `webhook-extract.ts`: `reason`, `closed_reason`.
- `capture.ts`: refuses an order held for fraud (`review` / `confirmed_fraud`) with 409.
- `stripe-client.ts`: `StripeChargeOutcome` on `StripeCharge`; `fake-stripe.ts`: `setRadarOutcome`,
  `outageNextRetrieve`.

### 2026-09-19 · 2.4 support for the tax module (#127)

- Nits from the #219 re-review (manager-approved): the order's `payment_status` counts only SETTLED refunds
  (`settledRefundedMinor`, `succeeded` only) while the ceiling keeps counting RESERVED money (`pending` +
  `succeeded`) — an order is never `refunded` while part of the money is still pending at Stripe; the two
  OpenFGA exemption checks in `refund-router.ts` run in parallel.

- `stripe-client.ts` / `fake-stripe.ts`: `createTaxCalculation` (`POST /v1/tax/calculations`) on `StripeApi`,
  `StripeClient` and `FakeStripe` (`taxRateBp`, `outageNextTax`, `failNextTax`); `StripeTaxCalculation` /
  `StripeTaxLineItem` types. Used by `src/modules/tax` through this module's index.

### 2026-09-15 · 2.3 Refunds (#126)

- `refunds.ts`: `createRefundIn` / `createRefund` — replay on `<store_id>:<Idempotency-Key>`, captured payment
  locked, ceiling (409 with `captured_minor / refunded_minor / available_minor`), support limit (403), row
  inserted `pending` before `PaymentProvider.refund`, `refund.issued` / `refund.failed`, order `payment_status`
  through the orders module's `transition()` on the same transaction, 402 with the refund id on a PSP failure;
  `renderRefund`, `getRefund`, `refundedMinor`, `syncOrderPaymentStatus`, `paymentStatusAfterRefund`.
- `refund-requester.ts`: `paymentsRefundRequester` for the returns module's seam (`reason: 'return'`,
  `return_id`, no order transition — the returns module does it); registered by `registerPaymentProviders()`.
- `refund-router.ts`: `paymentsAdminRouter()` — Admin API `createRefund` with the spec's `x-permission`, body
  validation, `Idempotency-Key`, `store.settings.support_refund_limit_minor` for non-admins; mount line on #176.
- `webhook-receiver.ts`: `refund.updated` / `refund.failed` / `charge.refund.updated` settle refund rows
  (`failed` + `refund.failed`; `pending → succeeded` + `refund.issued` + order sync / `markReturnRefunded`);
  `charge.refunded` informational. `webhook-extract.ts`: `failure_reason` (code only).
- Review nits from #215 folded in: the extract seal is an HMAC under the webhook secret (`sealExtract` /
  `verifySeal` take the secret(s); `stripeWebhookSecretsFor` returns `[current, previous]` from
  `STRIPE_WEBHOOK_SECRET[_<CODE>]_PREVIOUS`; signatures verify under either); two real two-connection duplicate
  tests (409 while in flight, blocked at the unique index while the insert transaction is open).
- Tests: `refunds.test.ts` (11), `webhooks.test.ts` 18 → 21. README: refunds section, keyed seal, rotation.

#### 2026-09-19 · review fixes on #219

- `provider.ts` / `refunds.ts`: a refund Stripe only ACCEPTS (`pending`, `requires_action`) is no longer
  collapsed into succeeded — `StripeRefundResult.providerStatus` + `refundPendingAtProvider()` carry Stripe's
  status inside the module, the row stays `pending` (no `refund.issued`, no order transition, 201
  `status: pending`), and the existing webhook path emits `refund.issued` at settlement.
- `refund-router.ts`: support-limit exemption = `store_admin` on the store OR `finance` on the organization
  (finance is not a store admin in infra/openfga/model.fga); comment corrected.
- `refunds.ts`: the support limit is checked BEFORE the ceiling (a capped caller gets 403, not a 409 that
  reveals the refundable amount).
- `fake-stripe.ts`: `pendingNextRefund`. Tests: pending stays pending and holds the ceiling, webhook issues it;
  pending that fails → `refund.failed` only; return-driven pending (return stays `received` until settled);
  exemption (finance-only refused by the contract's `support` permission, finance + support exempt, owner
  exempt, support capped, staff 403); literal 402 + replayed 402 over HTTP; pending → 201.

### 2026-09-15 · 2.2 Signed webhook receiver with idempotency and replay protection (#125)

- `webhook-signature.ts`: `Stripe-Signature` parsing, HMAC-SHA256 over `"<t>.<raw body>"`, ±300 s tolerance,
  constant-time compare against every `v1` entry (secret roll), `signStripePayload` for tests/CLI parity.
- `webhook-extract.ts`: `redactStripeEvent` (ids, amounts, statuses, error codes, our metadata ids — no PII),
  `canonicalJson`, `sha256Hex`, `sealExtract` / `verifySeal` (extract bound to `payload_hash`).
- `webhook-receiver.ts`: `handleStripeWebhook` — signature before any parsing/DB work; insert-or-skip on
  `(provider, provider_event_id)` with processing in the same transaction; in-flight duplicate → wait then 409,
  takeover after 60 s; state-guarded handlers for `payment_intent.succeeded` / `canceled` / `payment_failed` /
  `amount_capturable_updated`, everything else stored as `skipped` (replayable); order transitions through the
  orders module (`markPaymentCaptured`, `markPaymentFailed`, `cancelOrder`); `replayWebhookEvent` (idempotent,
  refuses a tampered extract, counts replays); `getWebhookEvent`.
- `replay-webhook.ts`: the CLI (`tsx src/modules/payments/replay-webhook.ts evt_…`; exit 0/2/1).
- `webhook-router.ts`: `paymentsWebhookRouter()` — `POST /webhooks/stripe/:storeCode` on the raw body; mount line
  requested on #176 (part 3).
- `credentials.ts`: `stripeWebhookSecretFor` (the receiver verifies without needing the secret key).
- `proposed/0140_webhook_event.sql`: #187's DDL, applied by `webhooks.test.ts` only until migration 0140 lands.
- Tests: `webhooks.test.ts` (18). README: webhook section + runbook (register, rotate, replay, read the table).

### 2026-09-08 · 2.1 Stripe provider (hosted fields, test mode), capture on confirm, per-store credentials (#124)

- `credentials.ts`: `stripeCredentialsFor(storeCode, env)` — `STRIPE_SECRET_KEY_<CODE>` / `STRIPE_WEBHOOK_SECRET_<CODE>`
  win over the global pair (ADR 0006 `<env>/stores/<store_code>/stripe`); fail-closed error naming variables,
  never values; live-mode keys refused (Phase 2 test mode only); read per call → rotation without restart.
- `stripe-client.ts`: `StripeClient` over Node's global fetch (no `stripe` npm dependency), Stripe form
  encoding, `Idempotency-Key`, pinned `Stripe-Version`, `StripeError` with `definitive` (4xx decline vs
  retryable outage); PaymentIntent create/update/retrieve/confirm/capture/cancel + refund create.
- `fake-stripe.ts`: in-memory `StripeApi` — idempotency map (replay returns the recorded object), call log,
  scriptable declines/capture failures/outages, `clientConfirm` simulating the Payment Element.
- `provider.ts`: the `stripe` `PaymentProvider` — manual-capture intents carrying ids only; session reuse via
  intent update; server-side confirm idempotent on `confirm_<sha256(placement key)>`; amount/currency check;
  declines → `failed` (402 upstream), outages rethrown; refunds with `refund_<key>` idempotency.
- `capture.ts`: `capturePayment(client, paymentId, { actor })` — payment row + `payment.captured` (with
  `fee_minor` from the expanded balance transaction) in one transaction, then the orders module's idempotent
  `markPaymentCaptured`; definitive failure → `payment.failed` + 402; replay converges a half-done capture.
- `orders-seam.ts`: local mirror of `markPaymentCaptured` / `markPaymentFailed` (window 1's PR #174) — becomes
  a re-export from `../orders` when #174 lands on main.

#### 2026-09-09 · follow-ups on the same PR (#183, review + core 2.3 on main)

- `provider.ts`: `authorize` checks the intent's amount and currency BEFORE the server-side confirm, so a stale
  session can never place an authorisation hold for a total the cart no longer has (review finding).
- `provider.ts`: **`void`** implemented for `PaymentProvider.void` (added by core 2.3 / #174) — cancels the
  intent with `void_<sha256(orders' void key)>`; already-cancelled → `voided` (no-op), already-captured →
  `failed` (needs a refund, not a void), outage → rethrow. `voidIdempotencyKey` exported.
- `fake-stripe.ts`: `cancelPaymentIntent` now behaves like Stripe — idempotent replay, and
  `payment_intent_unexpected_state` on an intent that is already `canceled`/`succeeded`; `outageNextCancel`.
- `orders-seam.ts`: the mirror became the promised re-export from `../orders` (#174 is on main).
- `index.ts`: public API + `registerPaymentProviders()` (mount point for src/server.ts, REQUEST #176).
- Tests: `payments.test.ts` (FakeStripe + seeded throwaway DB), `stripe-live.test.ts` (real test mode; skips
  without `STRIPE_SECRET_KEY`).

## 2026-09-19 — migration 0140 landed (contracts-v0.4.2, manager)

- `proposed/0140_webhook_event.sql` deleted; `webhook_event` now comes from `@platform/db` migration 0140 (db 0.3.0). `webhooks.test.ts` no longer applies the DDL itself.
