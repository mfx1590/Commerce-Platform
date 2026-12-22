# orders — state machine, edits, Admin/Store order reads (window 1, task 2.3, issue #105)

The order after placement (task 2.2 writes it): lifecycle transitions with one event each, the public functions
windows 7 (payments) and 8 (shipping) call, order edits before fulfilment, the Admin API order routes' services,
the Store API order read (moved here from checkout), and a pure projection that replays an order from its outbox
stream (reused by 2.5 and 2.6).

## The `status` lifecycle is automatic (#350, contracts 0.4.11)

| Status       | Reached when                                                                                                                                                                                                                               | Trigger (same transaction, with its outbox row)                                                                                                                                                                                      |
| ------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `pending`    | placed, payment not yet authorised — or placed and **held by a fraud review** (#231)                                                                                                                                                       | the placement                                                                                                                                                                                                                        |
| `confirmed`  | the payment is authorised (or captured) and no fraud review holds the order                                                                                                                                                                | `confirmOnAuthorizationInTx`: the placement itself (the manual provider and a succeeded Stripe session authorise at once), a `payment_status` move to `authorized` / `captured`, `resolveOrderReview('cleared')` — `order.confirmed` |
| `processing` | the first shipment LEAVES planned (`pending` → picking, packed, a label, shipped)                                                                                                                                                          | `markShipmentStarted(InTx)` from window 8, or at the latest `markShipped(InTx)` (goods left, so the shipment did) — `order.updated`                                                                                                  |
| `completed`  | every shipment of the order is `delivered` (cancelled ones do not count; a **`failed`** shipment DOES count as open — the order stays `processing` until operations re-plan or cancel it, an explicit action) and the order is `fulfilled` | `markDelivered(InTx)` on each delivery; a no-op until the last one — `order.completed`                                                                                                                                               |
| `cancelled`  | an explicit `cancelOrder` (Admin API or a module)                                                                                                                                                                                          | `order.cancelled`                                                                                                                                                                                                                    |

Planning a shipment moves nothing: `markShipmentCreated(InTx)` is kept for its callers and answers the order
unchanged. `confirmOrder` stays as the explicit form (a no-op on a confirmed order; 409 while a fraud review
holds it). An order held by a fraud review keeps `pending` through captures and shipments — the fulfilment facts
are still recorded — and confirms in the transaction that clears the review.

## Transition table (source of truth: `transitions.ts`; `orders.test.ts` asserts this README shows the same maps)

`status`

| From         | To                        |
| ------------ | ------------------------- |
| `pending`    | `confirmed`, `cancelled`  |
| `confirmed`  | `processing`, `cancelled` |
| `processing` | `completed`, `cancelled`  |
| `completed`  | — (terminal)              |
| `cancelled`  | — (terminal)              |

`payment_status`

| From                 | To                               |
| -------------------- | -------------------------------- |
| `awaiting`           | `authorized`, `failed`           |
| `authorized`         | `captured`, `failed`, `voided`   |
| `captured`           | `partially_refunded`, `refunded` |
| `partially_refunded` | `refunded`                       |
| `refunded`           | — (terminal)                     |
| `failed`             | `authorized`                     |
| `voided`             | — (terminal)                     |

`fulfillment_status`

| From                  | To                                 |
| --------------------- | ---------------------------------- |
| `unfulfilled`         | `partially_fulfilled`, `fulfilled` |
| `partially_fulfilled` | `fulfilled`, `partially_returned`  |
| `fulfilled`           | `partially_returned`, `returned`   |
| `partially_returned`  | `returned`                         |
| `returned`            | — (terminal)                       |

Events per legal transition (exactly one outbox row per `transition()` call):

| Change                                                                                                                                                                | Event                                                                                 |
| --------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------- |
| `status → confirmed`                                                                                                                                                  | `order.confirmed`                                                                     |
| `status → cancelled`                                                                                                                                                  | `order.cancelled` (`legal_entity_id`, `currency`, `totals`, `reason`, `cancelled_at`) |
| `status → completed`                                                                                                                                                  | `order.completed`                                                                     |
| `status → processing` (alone, or in the same transition as the fulfilment change of `markShipped`), any `payment_status` / `fulfillment_status` change, an order edit | `order.updated` with `changed_fields`                                                 |

An illegal move → 409 `conflict` with `details: { field, from, to }`. A `transition()` that names no status field
must carry `changed_fields` (an edit) — otherwise 400. The guard test (`test/guards.test.ts`) fails on any
`UPDATE "order"` outside this module.

## `transition(tx, orderId, change)` — the one mutation path

Locks the row (`FOR UPDATE`), validates every requested field against its table, applies the UPDATE (plus
`cancelled_at` / `cancel_reason` / `completed_at`), writes the one event through `withEvents`, returns the row.
Test seams `hooks.afterUpdate` / `hooks.afterEvents` throw inside the transaction (compensation test: row
unchanged, no event).

**Audit (#887).** Every transition also writes ONE `audit_log` row (`entity_type: 'order'`, the order id) in the same
transaction, by the change's actor as given — `actor_type` names it (`staff`, `customer`, `system`) and `actor_id` is
the staff user's id, a signed-in customer's id, or NULL for a guest and for the system. The action is `change.audit.action` when the caller names one, else `order.cancel` for a cancel,
`order.status_change` when a status field moves, `order.update` for an edit. `before` / `after` hold the status
fields that moved (and the cancel's `reason`), `after.changed_fields` the changed field NAMES, plus the caller's extra
fields — ids, statuses and quantities only, never an email, a name or an address. So every mutation of an order is
audited through this one path: the automatic `confirmed` / `processing` / `completed` hops, window 7's capture and
refund status moves (`markPayment*`, `syncOrderPaymentStatus`), window 8's fulfilment moves, the fraud hold, a cancel
(and its void as its own `payment_status` row before it; a cancel that refunded a captured payment, #905, carries
the refund ids in `after.refund_ids`), and the line edits (`order.line_item_update` /
`order.line_item_cancel` with `line_item_id`, `from_quantity`, `to_quantity`).

Three writes do not go through `transition()` and audit themselves, one row each: placement writes `order.place`
(checkout module: `display_id`, `cart_id`, `currency`, `total_minor`, `line_count`, `payment_provider`); a shipment
(`markShippedInTx`) or a received return (`markReturnedIn`) writes `order.ship` / `order.return` with the
`lines` (`line_item_id`, `quantity`) — through its transition when a status moves, directly when only the lines'
quantities do (a second partial shipment or return); the returns module's `linkExchange` writes
`order.exchange_link` (`return_id`, `exchanged_order_id`) on the exchange order. `mergeOrderMetadataIn` itself writes
none: its callers audit (the fraud flag through the transition that follows it). A mutation that rolls back —
also one that throws AFTER its audit row was written (`hooks.afterEvents`) — or is refused writes none
(`test/order-audit.test.ts`).

## Public functions for windows 7 and 8 (`index.ts`)

Scoped client + ids, never provider objects. Each wrapper is **idempotent on its target state** (a webhook retry
is not a 409) and returns the Admin `Order`.

| Function                                                                                                      | Transition                                                                                                                                                                   | Caller                                                                                                                 |
| ------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------- |
| `confirmOrder(client, orderId, actor)`                                                                        | `pending → confirmed` by hand                                                                                                                                                | an operator; a no-op since #350 (the authorisation confirms); 409 while a fraud review holds the order                 |
| `markPaymentAuthorized / markPaymentCaptured / markPaymentFailed`                                             | `payment_status`; `authorized` / `captured` also confirm a pending order (#350)                                                                                              | window 7. A failure changes only `payment_status`; cancelling stays an explicit call.                                  |
| `markPaymentPartiallyRefunded / markPaymentRefunded`                                                          | `payment_status`                                                                                                                                                             | window 7 (2.5 returns)                                                                                                 |
| `setFulfillmentStatusIn(tx, orderId, status, actor)` / `setFulfillmentStatus({ tx, orderId, status, actor })` | `fulfillment_status` on the caller's transaction, idempotent                                                                                                                 | window 8 (#191's `setFulfillmentStatus` shape): the status it derives from live shipments; illegal per the table → 409 |
| `markShipmentCreated(client, orderId, actor)`                                                                 | nothing (#350: planning is not leaving planned); answers the order                                                                                                           | window 8 on plan — kept for the call                                                                                   |
| `markShipmentStarted(client, orderId, actor)`                                                                 | `confirmed → processing` (`pending → processing` is illegal: a held order)                                                                                                   | window 8 when the first shipment leaves `pending` (picking / packed / label / shipped); `markShipped` applies it too   |
| `markShipped(client, orderId, [{ lineItemId, quantity }], actor)`                                             | `order_line_item.fulfilled_quantity` (capped at the line quantity) → `partially_fulfilled` / `fulfilled`; a `confirmed` order goes `processing` in the same transition       | window 8                                                                                                               |
| `markDelivered(client, orderId, actor)`                                                                       | `→ completed` once every shipment is `delivered` (cancelled ones excluded) and the order is `fulfilled`; a quiet no-op before that (`confirmed` passes through `processing`) | window 8 on each delivery                                                                                              |
| `markReturned(client, orderId, [{ lineItemId, quantity }], actor)`                                            | `returned_quantity` (capped at fulfilled) → `partially_returned` / `returned`                                                                                                | task 2.5                                                                                                               |
| `movePaymentStatusIn(tx, orderId, to, actor)` / `mergeOrderMetadataIn(tx, orderId, patch)`                    | a payment_status move / a metadata merge on the caller's transaction                                                                                                         | the returns module (refund outcome, exchange link)                                                                     |
| `cancelOrder(client, orderId, { reason, actor })`                                                             | `→ cancelled`                                                                                                                                                                | Admin API `cancelOrder`, module callers                                                                                |

`cancelOrder` is allowed only while `fulfillment_status = unfulfilled` (409 otherwise — use a return). Every
**authorised, uncaptured** payment is voided through its `PaymentProvider.void()` (checkout module; `manual` is a
no-op that always succeeds; a `failed` void → 402 `payment_failed`, nothing written) and the `payment` row goes
`cancelled`. A **captured** payment (also one already partly refunded) is **refunded for what is still captured**
(captured − refunded, pending refunds included) in the cancel's transaction (#905, manager decision 2026-11-18) —
through the `CancelRefunder` seam (`setCancelRefunder`; registered by `src/wiring.ts` with window 7's
`createRefundIn`, reason `cancellation`, provider key `<payment idempotency_key>:cancel-refund`): the `refund` row,
`refund.issued` and `payment_status → refunded` commit with the cancel or not at all. A provider refusal → 402
`payment_failed` and the order stays uncancelled (no refund row, no `refund.failed`); a later cancel sends the same key, and
REAL Stripe replays the saved refusal for ~24 h on that key, so the cancel keeps failing for that day (FakeStripe does
not record failures; the test's successful retry shows the order is untouched, not Stripe's behaviour). Today's
workaround: refund through the Admin API `createRefund` with a fresh `Idempotency-Key`, then cancel (nothing is left
to refund, so the cancel only cancels). The real fix is #918 (sticky refusal key, orphan PSP refunds, pending → failed
on a cancelled order). **Since #918** the attempt key is per attempt (`cancel_refund_<sha256(<payment key>:cancel-refund:<n>)>`): a
refused attempt is recorded after the rollback by `cancelOrder` (`CancelRefundRefused` carries it to the
`CancelRefunder`'s `recordFailedAttempt`), so the next cancel is a new request; the refund runs before the reservations
are released. A refund that later fails at the PSP on a cancelled order sets `metadata.refund_attention`
(`setRefundAttentionInTx`, audited) until a later refund of the order succeeds (`clearRefundAttentionInTx`, audited). An unknown outcome (outage,
timeout) throws and commits nothing — never retried by us; a later cancel sends the SAME provider key, so the PSP
returns the refund it already made. A refund the PSP only accepted stays `pending` (the order is cancelled;
`refund.issued` and `refunded` follow the webhook, window 7's rule). No refunder registered → 503, nothing changes
(never a cancelled order that is still charged). Nothing consumes `order.cancelled` to refund. Accounting posts a
`cancellation` refund as Dr 1200 / Cr 1100 — it settles the credit `order.cancelled` + `payment.captured` leave, so
VAT is not reversed twice **for a fully captured order with no earlier refund**. After an earlier partial (goodwill)
refund — which already reversed its share of VAT — `order.cancelled` reverses the whole order's VAT again and 1200 ends
at −X: a pre-existing accounting rule, #919 (window 15). An order whose `payment_status`
was `authorized` then reads **`voided`** (#466): its own transition, so `order.updated` (`changed_fields:
['payment_status']`) is written before `order.cancelled` (payload unchanged), both in the cancel's transaction.
`awaiting` / `failed` (nothing held) keep their value; a captured one moves with its refund (above). `voided` is terminal. Reservations are released here
(`releaseForOrder`, inventory module) before the transition — through this module's own cancel, never from
window 8's side. The wrappers' idempotency read happens under the row lock (`FOR UPDATE`) so a concurrent change
cannot turn an intended no-op into a 409 (#174 review).

### Transaction-taking twins (window 8, #191)

Every marker also exists as `…InTx(tx, …)` — `confirmOrderInTx`, `markPaymentAuthorizedInTx`,
`markPaymentCapturedInTx`, `markPaymentFailedInTx`, `markPaymentPartiallyRefundedInTx`, `markPaymentRefundedInTx`,
`markShipmentCreatedInTx` (a no-op since #350), `markShipmentStartedInTx`, `markShippedInTx`, `markDeliveredInTx`,
`markReturnedInTx`, `cancelOrderInTx`, `confirmOnAuthorizationInTx`,
`setFulfillmentStatusIn` (also as #191's object shape `setFulfillmentStatus({ tx, orderId, status, actor })`) — with
the same semantics on the caller's transaction and no return value (render the
order yourself if you need it). Use them when your transaction already holds a lock the order row participates in:
window 8's `INSERT INTO shipment` takes `FOR KEY SHARE` on the order (FK), and a marker opening its own
transaction on another connection would deadlock behind it (tested in `orders.test.ts`).

## Order edits before fulfilment (`edits.ts`)

`decreaseLineQuantity(client, orderId, lineItemId, quantity, actor)` and `cancelLine(client, orderId, lineItemId, actor)`
(the last line cannot be cancelled — cancel the order).

**Switched OFF by default (#855 review, until #867).** `ORDER_LINE_EDITS_ENABLED` is unset → both functions (and
both routes) answer 409 `conflict` "order line edits are not enabled until the ledger handles them",
`details.field: order_edits`, for every order — after the permission check and the 404s, so tenancy answers do not
change. Why: nothing downstream knows an edit happened. The ledger posts the order at PLACEMENT (receivable, VAT
payable, contract liability) and never hears of the edit — `order.updated` v1 carries no amounts and is not a ledger
topic; capture takes the ORIGINAL authorisation (`payments/capture.ts`); nothing refunds `metadata.edits`; analytics
identities break. No payment status is ledger-safe. **`ORDER_LINE_EDITS_ENABLED=1` is for tests and #867's work only
and must not be set in production before #867 closes.**

With the switch on: allowed while `status ∈ {pending, confirmed}`, `fulfillment_status = unfulfilled`, no shipment
that is not `cancelled` (a planned shipment keeps the order `confirmed` and unfulfilled, but its lines are allocated
to a parcel) and the payment is NOT `authorized`, `captured`, `partially_refunded` or `refunded` (409,
`details.field: payment`) — i.e. only `awaiting`, which placement never leaves behind today (it authorises). Line `tax_minor` / `total_minor` and the order totals are recomputed with the
**same `TaxCalculator`** the cart used (cart module seam — window 7's Stripe Tax included); shipping is unchanged.
Money is untouched: the difference is appended to `order.metadata.edits[]` as
`{ at, line_item_id, sku, from_quantity, to_quantity, delta_minor }` (positive = owed to the customer; window 7
refunds from it), and one `order.updated` carries `changed_fields` (`line_items`, `subtotal_minor`, `tax_minor`,
`total_minor`, `metadata`).

The removed units' stock reservations are released in the same transaction (inventory's `releaseForOrderLine`,
#855): the order's `reserved` for that variant and the pool row's `reserved` drop by exactly the removed quantity.

Served since #855 as Admin API `updateOrderLineItem` (`PATCH`, body `{ quantity }`, 1 ≤ quantity < current) and
`cancelOrderLineItem` (`DELETE`) on `/admin/stores/{storeId}/orders/{orderId}/line-items/{lineItemId}`
(`src/http/admin-routes.ts`; `store_admin` on the store; 200 `Order`, 400 / 403 / 404 / 409 per the contract).
`test/order-line-edits.test.ts` checks them through HTTP: exact minor units for a EUR and a JPY order, the released
reservations, one `order.updated` per edit, and that a failure after the line update leaves nothing behind.

## Read models (`read-model.ts`)

- Store API: `renderStoreOrder(tx, id)`, `getStoreOrder(client, id, { customerId?, email?, verifiedEmail? })`
  (200 or 404 only — see the checkout README "Order read access"; the route lives in
  `src/http/store-routes.ts`), `listStoreOrders(client, storeId, { customerId, verifiedEmail? }, { page, limit })`
  (`GET /store/customers/me/orders`, newest first). Both use one rule for a signed-in customer: orders linked to
  the customer (`customer_id`), plus guest orders with the token's email **only when the token says the email is
  verified** (#303). The customer lookup itself lives in the customers module.
- Admin API: `listAdminOrders(client, storeId, { status, payment_status, fulfillment_status, q, customer_id, placed_from, placed_to, sort, order, page, limit })` (`customer_id`: only that customer's orders, combined with the other filters — #569; a customer of another store finds nothing, because the query runs on the store-scoped client)
  (`q` = `#display_id` / display id exact, otherwise email substring; `sort` placed_at | display_id | total |
  status per 0.2.0), `getAdminOrder(client, id)` / `renderAdminOrder(tx, id)` (payments, refunds, shipments +
  items, returns + items, `cancel_reason`, metadata). Routes in `src/http/admin-routes.ts` with the spec's
  `x-permission` (`viewer`, `viewer`, `store_admin`) through the real `requirePermission`.

## Projection (`projection.ts`, pure)

`applyOrderEvent(state | null, { topic, payload })` and `projectOrder(events)` fold `order.placed`,
`order.confirmed`, `order.updated`, `order.cancelled`, `order.completed` into
`{ status, payment_status, fulfillment_status, totals, display_id, cancelled_at, completed_at, cancel_reason }`.
The replay test reads the order's outbox rows (ordered by `occurred_at, id`), folds from `null` and compares with
the row — for the happy path and the cancel path. Task 2.5 extends it with `return.*`; task 2.6's whole-lifecycle
suite reuses it as is.

**`order.placed@2` (#696 gate).** The projection reads neither `version` nor `email_hash` nor `customer_id`, so
@2 (`email_hash` nullable: an erased customer the outbox replay scrubbed) folds exactly like v1, and the projected
state carries no identity a null could break or a placeholder could fill. `orders.test.ts` proves it on a real
placed-and-captured stream with its `order.placed` rewritten to @2 (a hash, a null hash, a null hash and a null
customer): the projection equals v1's. The @2 schema is a test-only mock (`test/helpers/order-placed-v2.ts`,
derived from v1; `ajv.getSchema(id) ?? compile`, so the published @2 takes over the day #696 lands).

## Decisions (ADR-style; the main window moves them to docs/adr)

- **2026-09-20 · An order edit scales the frozen promotion discount pro rata (#230 PR B).**
  `decreaseLineQuantity` sets the line's discount to `floor(placed_discount × new_quantity / placed_quantity)` —
  the cumulative-floor rule of returns, always from the line AS PLACED (`metadata.discount_base`, written on the
  first edit), so 3 → 2 → 1 gives what 3 → 1 gives and the rounding never drifts. No re-evaluation: the
  customer's deal is frozen even if the promotion has ended. `cancelLine` removes the line with its discount.

- **2026-09-19 · The order carries a MIRROR of a fraud review; held orders cannot be confirmed (#231).**
  `flagOrderForReview(tx, orderId, { reasonCode, provider, actor })` and
  `resolveOrderReview(tx, orderId, { status: 'cleared' | 'confirmed_fraud', resolution, actor })` (+ the
  client-taking `…With` twins) write `order.metadata.fraud = { status, reason_code, provider, flagged_at,
resolved_at?, resolution? }` and emit ONE `order.updated` through `transition()`; both are idempotent on the
  target status, and resolving an order that was never flagged returns null. The payment row stays the source of
  truth (window 7). The reason code travels as `changed_fields` entries (`fraud`, `fraud.reason_code=<code>`,
  `fraud.status=<status>`): `order.updated` v1 has no reason field and a real one waits for the Phase 4 events
  window. `transition()` refuses `→ confirmed` with 409 while the status is `review` or `confirmed_fraud`;
  `cleared` lifts the hold. **The key never crosses the Store API**: order metadata is rendered there since #100,
  so `renderStoreOrder` strips `INTERNAL_ORDER_METADATA_KEYS` (`fraud`); the Admin read keeps it (HTTP leak test).
  `refund_attention` (#918) is in the same list: the flag for staff never reaches the customer's own order read or list.
  An order has ONE `refund_attention` flag. `manual: true` (set by the refund reconcile for two refund rows that
  contradict each other) means no refund resolves it: `clearRefundAttentionInTx` leaves it and an ordinary flag does
  not replace it. Without `manual`, the next succeeded refund of the order clears the flag.

- **2026-09-19 · Order edits re-price in the mode frozen at placement (#221).** `decreaseLineQuantity` /
  `cancelLine` pass the mode read from the order lines' `metadata.tax` to the TaxCalculator and apply the same
  total rule as the cart (tax on top only for exclusive prices) — a store that flips `prices_include_tax` later
  never re-prices a placed order. Lines placed before #221 have no record and stay exclusive.

- **2026-09-08 · One transition function, table-driven** (manager requirement): no code path updates `"order"`
  status fields except `transition()`; the tables are data, the README is checked against them.
- **2026-09-08 · Wrappers are idempotent on the target state**; `transition()` itself is strict (a self-move is
  illegal because the tables have no self-loops). Windows 7/8 get safe retries without losing the 409 for real
  mistakes.
- **2026-10-06 · The `status` lifecycle is automatic (#350; supersedes "no auto-confirm at placement" of 2026-09-08).**
  Nothing moved an order out of `pending` for a month: `confirmOrder` had no caller, so shipped and delivered
  orders read `pending` to the customer and in the admin. Now the trigger that makes a state true performs the
  move in its own transaction — the authorisation confirms, the first shipment leaving planned starts processing,
  the last delivery completes — and only `cancelled` is a decision. A fraud hold is the one thing that keeps an
  authorised order `pending`, and clearing it confirms. Completion reads the `shipment` rows (every one delivered
  or cancelled): window 8 updates the row before it reports the delivery, so the check sees the current state.
- **2026-09-08 · Edits leave money alone** and record the delta for window 7; no order-edit endpoint until the
  contract has one.
- The Store API order read moved here from checkout; checkout imports `renderStoreOrder` back (a benign module
  cycle: both use each other's functions inside functions only, never at load time).

## Tests

`orders.test.ts` (seeded throwaway database): README ⇄ tables, illegal moves per field → 409 `{ field, from, to }`,
full lifecycle through the wrappers with one event per call and idempotent re-calls, replay of the happy and the
cancel streams, `cancelOrder` (void called once, payment row cancelled, `order.cancelled` payload, 409 after
shipping, fail-closed on a failed void), compensation after update and after event, edits (totals, delta,
`order.updated`, 409 after fulfilment, last line), admin list/detail/filters/sort/pagination + RLS. HTTP:
`test/admin-api.test.ts` (list/get/cancel spec-validated, permissions), `test/auth-live.test.ts` (one order route
with a real token through OpenFGA), `test/store-api.test.ts` (order read).

## Cancel reason: a code and an optional note (#922, PR #1011)

`cancelOrder(client, orderId, { reasonCode, note?, actor })`. `reasonCode` is one of `ORDER_CANCEL_REASON_CODES`
(`customer_request`, `payment_failed`, `fraud`, `out_of_stock`, `duplicate`, `other`); `note` is free text of at
most `CANCEL_NOTE_MAX` (500) characters, trimmed, empty = none. Both are checked before anything is voided or
refunded (400).

| Where                                | The code             | The note                          |
| ------------------------------------ | -------------------- | --------------------------------- |
| `"order"` row                        | `cancel_reason_code` | `cancel_reason`                   |
| Admin API `Order`                    | `cancel_reason_code` | `cancel_reason`                   |
| Store API order read                 | not shown            | not shown                         |
| audit row `order.cancel`             | `reason_code`        | only `note_present: true / false` |
| event `order.cancelled` v1           | `reason`             | never                             |
| a payment provider's void (`reason`) | yes                  | never                             |

The audit log is append-only and an event is copied to every consumer and kept, so free text must not reach either.
**An order of an erased customer never gets a note.** Erasure removes a customer's notes once, so a note written
afterwards would stay for good. `cancelOrder` therefore refuses one — 400 `validation_error`, `details.note` =
`this customer was erased; no note can be kept` — before anything is voided or refunded; the same cancel without a
note goes through. A caller whose note is not a person's text and who cannot be asked again passes
`noteForErasedCustomer: 'drop'` (the payment webhook): the cancel then stores the code only. The check reads the
customer row `FOR SHARE` under the order's row lock, and `eraseCustomer` locks the customer row before it sweeps, so
a cancel and an erasure at the same moment are serialised: either the erasure removes the note, or the cancel sees
`erased`. The note's length is counted in Unicode code points after trimming, as the contract and Postgres count it.

Customer erasure removes the note: `eraseCancelNotesForCustomer(tx, { storeId, customerId }, actor)` (called by the customers
module's `eraseCustomer`; only this module writes `"order"`) nulls `cancel_reason` on the customer's orders, keeps
the code, and writes one `order.updated` (`changed_fields: ['cancel_reason']`) and one audit row
`order.cancel_note_erase` without content per order. An order placed as a guest has no customer to be erased
through (#1012). An erasure call for a customer who is already erased runs the same sweep again and nothing else.
Rows written before this change: migration 0212 gave every cancelled order a code and kept its text as the note,
trimmed and cut to 500 characters — except on an order of an erased customer, where no text is kept; audit rows and
events already written keep the old free text (owner's decision, PR #1011).
