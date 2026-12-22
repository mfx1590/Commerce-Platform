# Changelog — @platform/core

## Unreleased — Phase 3 (window 1, contracts-v0.4.11)

### 2026-11-18 · a capture retried after Stripe's key window converges to captured (#914)

- In window 7's payments module (integration branch): `capturePayment` re-reads the PaymentIntent before recording a
  definitive refusal; captured at Stripe → the row converges to `captured` (Stripe's amount), never `failed`. See
  `src/modules/payments/CHANGELOG.md`.

### 2026-11-13 · payment_method as an activation prerequisite; getStoreReadiness (#839, Admin API 0.4.29)

- `READINESS_PREREQUISITES` gains `payment_method` (last): activation needs a method the checkout can offer — `card`
  with the store's Stripe key, `invoice` with `settings.payment.invoice_allowed`. The rule moved from
  `src/http/store-routes.ts` to the registry (`paymentMethodsOf`, `payment-methods.ts`) so `GET /store` and the gate
  share it; `src/http` re-exports it. Only a move to `active` is gated: active stores are not re-checked or
  deactivated. The seed's stores A–D allow invoice and still activate.
- `GET /admin/stores/{storeId}/readiness` (`getStoreReadiness`, viewer): the activation check without a change, plus
  `payment_methods`, `purchasable_products` (one query: published, priced for one unit on the active default list
  in the store currency, stock available) and `warnings` (`no_purchasable_product`). p95 ≈ 25 ms on a seeded store.
- Tests: `test/store-readiness.test.ts` (6: A–D exact against an independent count, five ways a product stops being
  purchasable, `missing` equal to the 409's, payment_method alone blocking then cleared, an active store that loses
  its method stays active, `card` with a key); activation fixtures that expect success set `invoice_allowed`
  (`onboarding.test.ts`, `auth-live.test.ts`); the bare-store 409 lists gain `payment_method`. Mutation-checked.

### 2026-11-13 · contract coverage test (#858)

- `test/contract-coverage.test.ts`: every Admin and Store API operation has a route on the composed app (Express's
  router stack walked, module routers and hq-rbac's table included) or is in a named `ALLOWLIST` with its issue; an
  allowlisted operation that becomes served fails the test too, and so does a route under `/admin` or `/store` the
  contract does not have (except hq-rbac's non-production `GET /admin/finance/ping`, named). Allowlist: #856 and
  #857 ×9 (#855's two dropped: #863 mounts them). Unit job, no database. See `test/README.md`.

### 2026-11-13 · order line-item edits are served (#855)

- Admin API `updateOrderLineItem` (`PATCH`) and `cancelOrderLineItem` (`DELETE`) on
  `/admin/stores/{storeId}/orders/{orderId}/line-items/{lineItemId}` are mounted (`src/http/admin-routes.ts`) on the
  orders module's existing `decreaseLineQuantity` / `cancelLine`: `store_admin` on the store, the body validated
  against the spec, 200 `Order`; 400 (validation, not lower), 404 (unknown line, another store's order), 409 (not
  editable, the last line). The admin's order-detail buttons stop ending in "the core does not serve … yet".
- The edits now release the removed units' stock reservations in their transaction (new inventory
  `releaseForOrderLine`: least-preferred warehouse first; a partly covered reservation keeps its id with a lower
  quantity). Before, a lowered or cancelled line kept its units reserved until the order was cancelled.
- **The edits are switched OFF by default** (`ORDER_LINE_EDITS_ENABLED`, manager decision on the #863 review): both
  operations answer 409 `order_edits` for every order, after the permission check and the 404s, until #867 gives
  edits a money side — the ledger posts at placement and never hears of an edit, capture takes the original
  authorisation, nothing refunds `metadata.edits`. Not to be set in production before #867 closes.
- With the switch on, an order with a shipment that is not `cancelled` (409 `shipments`) or a payment that is
  `authorized`, `captured`, `partially_refunded` or `refunded` (409 `payment`) is refused; only `awaiting` proceeds.
- `test/order-line-edits.test.ts` (8 tests, through HTTP): switched off → 409 for both, tenancy answers unchanged;
  with it on (payment moved to `awaiting` at the module level — no public flow leaves one): EUR and JPY (brand D, ¥1,980 × 3 → 1: line ¥2,178, the
  order −¥4,356) totals exact in minor units and recomputed independently; reservations and the pool's `reserved`;
  exactly one `order.updated` per edit; a tax-provider failure after the line update rolls back the line, the
  reservations, the totals and the outbox; the shipment 409 through `createShipment`; the payment 409 for
  `authorized` (from placement) and `captured` (`markPaymentCaptured`) in EUR and JPY; two lines of one variant
  release only their own quantity. Mutation-checked: the switch forced on, `authorized` allowed, no shipment rule,
  no release — each fails.

### 2026-11-11 · a just-onboarded store is in scope at once (#809 follow-up)

- `KeycloakStaffTokenVerifier.invalidateAll()` drops every cached staff scope (hq-rbac's `ScopeCache.clear()`, read
  only — window 2's code is unchanged). `buildStaffAuth()` exposes it as `onStoreScopeChange`; `mountCoreMiddleware`
  hands it to `adminRouter`, whose `POST /admin/onboarding/stores` calls it after `onboardStore` succeeds. A new
  store's OpenFGA object reaches every organization-level user, so every cached scope goes, not only the creator's;
  it changes when scopes refresh, never what they grant. Before: up to 30 s without the store in `/admin/me`.
- `test/scope-invalidate.test.ts`: the real verifier with the default 30 s cache — the onboarded store is in the
  owner's `/admin/me` immediately; the control without the callback still lacks it; a refused onboarding clears nothing.

### 2026-11-11 · shipping options and the activation guard (#809, CONTRACT CHANGE #811)

- Admin API `GET` / `POST /admin/stores/{storeId}/shipping-options` and `PATCH …/{optionId}` (`listShippingOptions`
  viewer, `createShippingOption` / `updateShippingOption` store_admin; `src/modules/registry/shipping-options.ts`):
  tenant client, audit row and `store.updated` (`changed_fields: ['shipping_options']`) in the same transaction.
  `price_minor` in the currency's minor unit (1980 = ¥1,980); the currency must be the store's; `code` and
  `currency` immutable; `is_active: false` retires an option; on an ACTIVE store neither a create nor an update may
  leave a market country newly without a sellable option (409 `missing_shipping_countries`; #815 review: a create of
  an active option in a secondary currency adds a country it does not cover).
- Activation (`activateStore`, `updateStore` → active): the new prerequisite `shipping_options` — an active option in
  the store's `default_currency` for every market country; the 409 lists `missing_shipping_countries`.
- Tests: `test/shipping-options.test.ts` (tenancy, validation, the update guard, JPY readiness, and ¥1,980 = 1980
  minor units through the option, the cart total and the order); the readiness expectations of the registry,
  admin-api and live tests gain `shipping_options`.

### 2026-11-10 · Medusa 2.20.1 → 2.21.2 (supersedes Dependabot #774)

- `@medusajs/cli`, `draft-order`, `framework`, `medusa` 2.21.2 (Node `^20.19.0 || >=22.12.0`, so Node 20 stays).
- `scripts/db-medusa-migrate.ts`: `migrate()` now requires `executeAllSearch` / `executeSafeSearch` (the flags of
  Medusa's `db:migrate:search` step). `executeSafeSearch: true, executeAllSearch: false`: indexes are created and
  altered as before; a stale one is never dropped and nothing prompts (the same choice as for links).
- Medusa 2.21 adds two migrations to its own search module (schema `medusa`; see the PR for the dropped / renamed
  columns): `db:medusa:migrate` applies them. No behaviour change in the core: our Store and Admin routes answer ahead
  of Medusa's, so 2.21.0's strict `allowed` fields on Medusa's own Store routes do not touch the contract.

### 2026-11-07 · the outbox relay exports its lag as an OTel gauge (#733, window 14; line added by the manager)

- `outbox_relay.lag_oldest` (s) → `outbox_relay_lag_oldest_seconds{service_name="outbox-relay"}` from the relay CLI
  (`startTelemetry`, `OTEL_SERVICE_NAME` default `outbox-relay`, off without `OTEL_*`), with a stalled-loop floor. The
  relay's lag now reads its own org-scoped backlog, not `app.outbox_lag()` (#737).

### 2026-11-07 · Store API rate limits and the pool knee (#742, plan D4)

- `src/http/rate-limit.ts`: a Redis token bucket per (class, store, client) on the 9 operations store-api 0.5.10
  gives a 429 (CONTRACT CHANGE #744): `auth` = registerCustomer + recoverCart (10 burst, 20/min), `cart` = the 6
  cart writes (60, 300/min), `checkout` = completeCart (10, 60/min); env `CORE_RATE_LIMIT_<CLASS>`, `CORE_RATE_LIMIT=off`,
  `CORE_CLIENT_IP_HEADER` / `CORE_CLIENT_IP_HOPS`. 429 `rate_limited` + `Retry-After`. Fail-open on a Redis outage
  (one warning). Mounted after the tenant, before the routes. `ioredis` 5.11.1 (the version Medusa already resolves).
- `GET /store`: the four summary reads in one transaction (`sameTransaction`, `src/lib/db.ts`), and the publishable-key
  resolve is cached in-process for `CORE_STORE_KEY_CACHE_MS` (10 s; positive only; dropped on revoke / store update
  in this process): one pooled connection per request with a warm cache, where it was five (four at once).
- `scripts/rate-limit-burst.mjs`: the burst for the proof (one client on every limited path).
- #754 review (block): the class is matched on the LOWER-CASED path. Express routes case-insensitively, so
  `POST /Store/CARTS` reached createCart while the case-sensitive template match let it through unlimited. Tests: mixed-case
  cart write, complete and registerCustomer hit their lower-case twin's bucket (unit and the real chain).

### 2026-11-06 · OpenTelemetry: traces and RED metrics per route and store (#729, plan D3)

- **#740 review (privacy):** `requestIdOf` (`src/http/request-id.ts`) keeps a client `X-Request-Id` only when it
  matches `/^[A-Za-z0-9._:-]{1,128}$/`; anything else is replaced by a generated uuid (written back, echoed). The id
  reaches the outbox envelope's `trace.request_id` (and so the bus), `audit_log.request_id` and the span, so a public
  caller can no longer put an e-mail or control characters there. The telemetry middleware uses `requestIdOf`
  instead of reading the header; its finish/close listener can never throw (try/catch, the span always ends).

- New `src/telemetry` (README): `startTelemetry()` (from `createServer()`) registers a tracer and a meter provider
  over OTLP/HTTP only when the standard `OTEL_*` environment configures an endpoint (`OTEL_SDK_DISABLED=true` wins;
  vitest sets it). An absent collector is one warning; the boot never fails.
- `telemetryMiddleware`, first in `mountCoreMiddleware` after the request id (`/health` skipped):
  `http.server.request.duration` (s), `core.http.requests`, `core.http.errors` (5xx only), labelled ONLY by the
  contract route template (else `unmatched`), method, status class and `store_id` (publishable key's store; an admin
  `{storeId}` only when the registry knows it, else `none`). SERVER span `<METHOD> <template>`, rooted at the core
  (an inbound `traceparent` is ignored).
- `http.server.request.duration` buckets: the semantic-conventions defaults plus 0.3 and 2 s (window 5's SLO
  thresholds 0.3 / 0.5 / 2 s must be bucket boundaries), pinned by a test.
- `src/lib/db.ts`: every transaction of a scoped client is a `db.transaction` span (no SQL; SQLSTATE on failure).
- Dependencies: `@opentelemetry/api` 1.9.1, `sdk-metrics` / `sdk-trace` / `context-async-hooks` / `resources`
  2.12.0, `exporter-metrics-otlp-http` / `exporter-trace-otlp-http` 0.223.0 (pnpm also moves Medusa's own
  `@opentelemetry/*` 2.11.0 resolutions to 2.12.0).

### 2026-11-05 · a flake in the erasure PII check (#721)

- `test/customers-api.test.ts` (DELETE /store/customers/me): the erased customer's outbox and audit docs are checked
  for the phone as `+31 6 4444 4444`, `4444 4444` and `31644444444` instead of a bare `4444`, which a random uuid or
  the hex `email_hash` in those docs could contain by chance (#719's CI). The other PII literals are unchanged.

### 2026-11-05 · the Integration 5 access matrix (#612 gate 3)

- `test/access-matrix.test.ts`: 13 routes (the four reports, window 17's three marketing reports, listMetrics,
  queryMetrics, askMetrics, askMetricsFeedback, draftProductCopy, Store API recommendations) × owner, finance, HQ
  analyst, HQ support, store admin of A, store admin of B, no token (publishable key A / B / none for the Store API)
  → the status `x-permission` + ADR 0002 decide, one rule per row and one printed line per route. Completeness from
  the contract and the routers' stacks (a new route without a row fails), and the store A / B leak sweep over every
  row-returning route. Unit job only (public module APIs, no ClickHouse, AI off); `test/README.md` says what is
  covered where. No finding: every cell matched the contract and ADR 0002.
- #720 review: an 8th principal, an active staff user with no role, is 403 on every admin route and the 403 must be
  the guard's (`requires <x-permission>`), so removing a route's `requirePermission` fails the matrix (mutation-checked
  on listMetrics and queryMetrics); the two-store admin's askMetrics without a store is 400 `store_required`.

### 2026-11-05 · the outbox replay scrubs an erased customer's order.placed to @2 (#629, window 14)

- `replayOutbox` (`src/outbox/replay.ts`) no longer skips an `order.placed` that names an erased customer. It sends it as `order.placed@2` with `customer_id` and `email_hash` null (packages/events 0.8.0 `scrubErased`): the stored row is validated as stored, then the scrub is validated as v2. The `event_id` is unchanged, the `version` header is 2, and the schema id is looked up for the version SENT. The summary gains `erased_scrubbed` per event type. Other customer-naming topics are still skipped. A ledger rebuilt from scratch now keeps those orders' revenue, and their parked shipments, cancellations and refunds post.
- Tests (`replay-erasure.test.ts`): a v1 row and a guest row scrubbed to valid v2 with the same event_id, field-by-field equal otherwise; version and schema-id headers; the other store unchanged. A live case on a prefixed topic reads the scrubbed message back from the broker (version header 2, schema id of @2). Mutation-checked: with the schema id taken from the stored version, the tests fail.

### 2026-11-03 · no customer actor id on a forever topic (#707, window 14)

- `withEvents` (`src/outbox`) refuses, with `InvalidEventError` and before any insert, an event whose topic the bus
  keeps FOREVER and whose envelope actor is a customer WITH an id: the broker's copy would keep the id after the
  customer's erasure. `{ type: customer, id: null }` (a Store API request before sign-in) and staff / system actors
  pass. New export `FOREVER_TOPIC_PREFIXES` (`stock.`, `stock_item.`), a constant that `outbox.test.ts` pins to
  `infra/redpanda/topics.policy.json` (the core never reads that file at runtime). With #707, `payment.*`,
  `refund.*`, `shipment.*` and `return.*` are 30-day topics, so a signed-in checkout's `payment.authorized` (the
  customer as actor) is unaffected; no producer writes a customer actor on `stock.*` today.

### 2026-11-02 · the #696 gate: `order.placed` v1 and v2

- The orders projection (`projection.ts`, the core's only `order.placed` consumer) folds `order.placed@2`
  (`email_hash` nullable) exactly like v1, a null hash and a null customer included: no crash, no placeholder. No
  production code changed (the projection reads no identity field); the proof is two tests in `orders.test.ts`
  over a test-only @2 mock derived from v1 (`test/helpers/order-placed-v2.ts`). `packages/events` untouched.

### 2026-11-02 · the catalogue re-publish (#634)

- `catalog:republish` (`scripts/catalog-republish.ts`) / `republishCatalogue` (catalog `republish.ts`): every
  PUBLISHED product that never went through the bus is announced as `product.published` (current state) through the
  outbox, so `dim_variant` (and every other consumer) sees a seeded catalogue. Idempotent (skips products with a
  `product.published` outbox row), `--force`, `--dry-run`, `--store`, `--batch`. `publishProduct` and the re-publish
  share one payload builder, `productPublishedEvent`.

### 2026-11-02 · Store API recommendations mounted (REQUEST #624, #607)

- `moduleStoreRouters()` (`src/http/module-routers.ts`), the Store API mount point for other modules' routers, and
  `mountCoreMiddleware`'s `storeRouters` option: mounted after `mountStoreRoutes()` and BEFORE the fallback proxy;
  `createServer()` passes it. First router: window 9's `recommendationsRouter()` — Store API 0.5.9
  `listProductRecommendations` (`GET /store/recommendations`) over db 0204 `product_recommendation`, rebuilt nightly
  by window 9's scheduled job `src/jobs/index-recommendations.ts`. Tested: 200 `RecommendationList` instead of the
  proxy's answer, another store's product 404, no key 401.

### 2026-11-02 · copy drafts: review follow-ups (#672 review, Refs #608)

- `draftProductCopy` builds the gateway inside the error mapping, so an error constructing the limiter, the audit
  sink or the gateway is the documented 503 `unavailable` / 500 `internal`. The Anthropic transport is created on the
  first call that goes out and then reused.
- Tests: the privacy test asserts the rendered `<facts>` block exactly (a product with known facts, the nested
  attribute dropped); `toAppError`'s limiter / audit → 503 and config / template / denied-field → 500 branches, and a
  factory that throws.

### 2026-10-31 · AI product copy drafts (#608, P5.9; CONTRACT CHANGE #664, Admin API 0.4.26)

- `POST /admin/stores/{storeId}/products/{productId}/copy-drafts` (`draftProductCopy`, store_staff): a draft of
  `title` / `description` / `bullets` / `seo` in one enabled locale through the guarded AI gateway (`@platform/ai`,
  purpose `drafting`, Redis limiter, `ai_call_audit` sink) — returned with the model and template id, NEVER written
  to the product. Input: the product's own facts, `store.settings.content.brand_voice` / `.audience` (new settings
  shapes, 422 when wrong) and the locale; no customer data. The gateway's errors map to `ai_disabled` 503,
  `ai_budget_exceeded` / `ai_rate_limited` 429 (+ `Retry-After`), `ai_refused` 422, `ai_unavailable` /
  `ai_invalid_draft` 502, `unavailable` 503, `internal` 500. `AppError` can carry response headers. Template
  `product-copy-draft@2` (window 14, #665: strict JSON; a `max_tokens` cut-off is `ai_invalid_draft` `truncated`);
  tests on the deterministic fake only.

### 2026-10-23 · listOrders filters by customer (CONTRACT CHANGE #569, contracts 0.4.27)

- `GET /admin/stores/{storeId}/orders?customer_id=<uuid>` (Admin API 0.4.24): only that customer's orders,
  combined with `status` and the other filters; permission unchanged (viewer). A malformed value is the house
  400 (`details.customer_id: 'uuid'`); an unknown customer is an empty page; a customer of another store finds
  nothing — the predicate runs inside the store-scoped (RLS) query, tested with the WHERE pointed at the other
  store on a client scoped to this one.

### 2026-10-20 · outbox scripts for window 14 (REQUEST #538)

- `package.json`: `outbox:relay` (`tsx src/outbox/relay-cli.ts`, #531) and `outbox:replay`
  (`tsx src/outbox/replay-cli.ts`, #534). Both files are window 14's and land with their PRs; a script whose file
  does not exist yet fails only when invoked.

### 2026-10-20 · tax rates for a store + readiness requires them (#520, CONTRACT CHANGE #522, contracts 0.4.26)

- Admin API `listTaxRates` (viewer), `createTaxRate` / `updateTaxRate` / `deleteTaxRate` (store_admin) on
  `/admin/stores/{storeId}/tax-rates` (registry `tax-rates.ts`): the `tax_rate` table the `table` provider reads.
  One row per (country, region, category) — db 0201's unique index (NULLS NOT DISTINCT), its 23505 → 409 with
  `details.tax_rate_id`; a foreign category is 400; an update changes name / rate only; every write locks the
  store row and writes an audit row and `store.updated` (`changed_fields: ['tax_rates']`). An active store cannot
  delete the last rate of a market country (409 `last_rate_of_market_country`).
- Readiness: `tax_rates` joins the prerequisites — a rate for each market country (`default_country` + the active
  shipping options' countries), the uncovered ones in `details.missing_tax_countries`. A store onboarded from the
  UI is refused until it has one (it would have sold at 0 bp); the seeded stores stay ready (brand A got DE / BE
  / FR rows in the seed). Window 4's onboarding e2e needs a tax-rate step before activation.

### 2026-10-20 · Integration 3 gate G2: two brands buy from one stock pool through the APIs (#519)

- `test/two-brands-one-pool.test.ts` (unit job, Postgres, dev tokens, own throwaway database): brand A places 2
  through its Store API (manual payment) → brand B's `available_quantity` drops by 2 → HQ ships A's order through
  the Admin API (`createShipment` + `updateShipment` → `shipped`) → `on_hand` −2 and one attributed `sale`
  movement, B unchanged → brand B buys the rest → one more unit is 409 `out_of_stock` in BOTH brands; nothing
  oversold, nothing lost. Window 11's allocation engine is registered as `createServer()` does. The order ids and
  the quantities are printed at every step.
- Docs (#503): the HQ finance report needs `finance` on `organization:hq`, not `analyst` (this CHANGELOG and
  `src/http/README.md`).

### 2026-10-18 · the report routes mounted (REQUEST #494, #479)

- `moduleAdminRouters()` mounts window 12's `reportingAdminRouter()`: `GET /admin/stores/:storeId/reports/sales` and
  `…/stock` (`viewer` on the store), `GET /admin/hq/reports/sales` (`analyst` on `organization:hq`) and
  `…/finance` (`finance` on `organization:hq` — corrected per #503; the spec and the router always said `finance`). Eleven module routers. The mount test checks an analyst 200 with a `SalesReport`, a store
  admin 403, no token 401.

### 2026-10-18 · the consent ledger route mounted (REQUEST #492, #471)

- `moduleAdminRouters()` mounts window 13's `customersAdminRouter()`: `GET
/admin/stores/:storeId/customers/:customerId/consents` (Admin API `listCustomerConsents`, `support` on
  `store:{storeId}`). Ten module routers. The mount test checks support and a store admin 200, store staff 403, no
  token 401, an unknown customer the route's own 404.

### 2026-10-24 · customer.erased v2 (CONTRACT CHANGE #580 for #576, window 13; events 0.6.2)

- Every erasure (admin `eraseCustomer`, self-service `eraseMe`, cross-brand `eraseCustomerIdentity`) emits
  `customer.erased` **v2**: `email_hash` = the house sha256 of the e-mail as it was, computed inside the erasure
  transaction before the row is tombstoned — never the tombstone's hash. Lets the CDP suppress a guest profile
  keyed by the hash. Payload still ids and hashes only.

### 2026-10-18 · cross-brand identity (#473, window 13; CONTRACT CHANGE #504: db 0196, Admin API `getCustomerIdentity`)

- `customer_identity` is written at last — by `app.link_customer_identity` from `resolveIn`, for a verified email
  only (provisioning, adoption, the first verified sign-in of an older row → `customer.updated` `identity_id`); key
  = the Keycloak subject; a guest-only identity is merged by email_hash only when exactly one candidate matches. The
  table is closed to store sessions (RLS `organization_only`); erasure unlinks through
  `app.unlink_customer_identity`. Admin HQ-only `GET /admin/customer-identities/{identityId}` (support on
  organization:hq, ids only) on `customersAdminRouter`. `eraseCustomerIdentity` (every brand, one transaction) is
  built and tested, not wired to `deleteMe` (owner decision pending).

### 2026-10-18 · export delivery (#472, window 13; CONTRACT CHANGE #498: db 0195 `customer_export`, events `customer.export_ready`, Store API 0.5.8, Admin API 0.4.20, error code `expired`)

- `src/jobs/customer-export.ts` (Medusa job every five minutes + one-shot CLI) consumes `customer.export_requested`:
  claim (one `customer_export` row per event, idempotent on `event_id`), build (`buildCustomerExport` → gzip →
  `bytea` + sha256 under a hard size cap `CORE_CUSTOMER_EXPORT_MAX_BYTES`, 30-day TTL, one `customer.export_ready`),
  purge (bundle, size and digest gone after the TTL; the bare row stays). Store `GET /store/customers/me/exports`
  and `…/exports/{exportId}` (the bundle as a JSON attachment; expired / purged → 410 `expired`); Admin
  `listCustomerExports` / `getCustomerExport` (store_admin) on `customersAdminRouter`. Every download is counted and
  audited. Erase deletes every export of the customer, bundles included (`exports_deleted`).
- `src/lib/errors.ts`: `expired` → 410 (the new contract code; integration exception, named in the commit).

### 2026-10-18 · consent ledger (#471, window 13; CONTRACT CHANGE #489: db 0194 `customer_consent`, Store API 0.5.7, Admin API 0.4.18)

- `customer_consent` is the record of truth (append-only, store-scoped, one row per changed answer with source and
  the policy version the customer saw); `customer.consent` stays the projection window 17's segments read,
  rewritten by the one writer `recordConsent` in the same transaction. Store API `GET` / `PUT
/store/customers/me/consents` (`granted: null` = never asked); `registerCustomer` / `updateMe.marketing_consent`
  record through the ledger with the store's `settings.privacy.policy_version` (`unversioned` when unset). Admin
  `listCustomerConsents` (support) as `customersAdminRouter()` — mounted through `module-routers.ts` (REQUEST to
  window 1). Erase deletes the ledger (`consents_deleted`); the export bundle carries `consents`.
- **Rule change (manager 2026-10-18):** a first explicit `false` is now recorded — a refusal is a decision. A
  refuser must never be in a re-consent audience: window 17's `never_asked` operator (REQUEST #491) must land before
  any re-consent send; the proof test keeps that assertion as `it.todo`.
- Migration 0194 backfills one ledger row per existing projection (`pre-ledger`, the projection's own timestamp).

### 2026-10-18 · account self-service (#470, window 13; CONTRACT CHANGE #482: Store API 0.5.6, contracts 0.4.20, events 0.3.5)

- Store API: `PATCH` / `DELETE /store/customers/me/addresses/{addressId}` (`updateMyAddress`: partial patch, a
  default flag moves under the customer-row lock, `false` hands it to the oldest other address; `deleteMyAddress`:
  200 with the remaining addresses, a held default moves to the oldest remaining one), `POST
/store/customers/me/export` (`requestMyExport`, 202) and `DELETE /store/customers/me` (`deleteMe`, 202 — #414's
  erasure for the token's own row in this store; replay no-op). All in `src/http/customer-routes.ts`.
- `customer.export_requested` **v2**: `requested_by_type` `staff` (Admin `exportCustomer`) or `customer`.
- **Erasure keeps `keycloak_subject` as a tombstone** (manager decision 2026-10-18, #482, lawyer list; admin and
  self-service alike): the same login is a 401 everywhere afterwards instead of re-provisioning a fresh account. The
  Keycloak user is deleted by window 2 (REQUEST #483).

### 2026-10-15 · `InventoryLevel.warehouse_code` (CONTRACT CHANGE #475, contracts 0.4.19)

- Every `InventoryLevel` (`GET /admin/inventory/levels`, the `POST /admin/inventory/movements` response) carries
  the required, read-only `warehouse_code`, joined from `warehouse` in the query that already reads the row (no
  extra round trip; `ensureLevel`'s locked read joins it too — the lock stays on the pool row). A store
  principal reads the codes of the warehouses its own rows reference; no permission widens.
- Test (#476 review): a reservation that expired without being released is `released`, not `open`.

### 2026-10-15 · HQ reads of a pool row: its ledger and its reservations (CONTRACT CHANGE #469, contracts 0.4.18)

- `GET /admin/stock-items/{stockItemId}/movements` (`listStockItemMovements`) and
  `GET /admin/stock-items/{stockItemId}/reservations` (`listStockItemReservations`), both `viewer` on
  `organization:hq`, organization scope only (Admin API 0.4.16). Newest first, `warehouse_id` filter, paging;
  reservations by `status` `open` (default) / `released` / `all`, every store's, with `allocation_rule`;
  movements include the ones no store caused. 404 for an unknown stock item. Inventory module:
  `listStockItemMovements`, `listStockItemReservations`, `RESERVATION_STATUSES`.

### 2026-10-15 · a cancelled authorisation reads `voided` (#466, contracts 0.4.17)

- `Order.payment_status` gains `voided` (Admin API 0.4.15, Store API 0.5.5, `order.updated` v1 widened in place,
  db 0193 — the manager's part of the integration). Payment transitions: `authorized → voided`; `voided` is
  terminal (a late capture report is a 409).
- `cancelOrder`: when the order's `payment_status` is `authorized`, after the void (payment rows `cancelled`, as
  before) it moves `payment_status → voided` as its OWN transition, then `status → cancelled` — so one
  `order.updated` (`changed_fields: ['payment_status']`) precedes `order.cancelled` (payload unchanged), both in
  the cancel's transaction. The manual provider's void always succeeds, so a manual-payment cancel reads
  `voided`. Unchanged: a failed void is 402 `payment_failed` with nothing written; `awaiting` / `failed` /
  `captured` / refund states keep their value on cancel. No backfill (manager decision on #466).

### 2026-10-15 · a cancel never closes a reservation it cannot un-count (#456 review nit)

- `releaseForOrder` answers 500 `internal` `{ order_id, reservation_id, stock_item_id, warehouse_id }` when an
  open reservation holds a pool row the session cannot see, and the cancel rolls back. Before, it closed the
  reservation and skipped `reserved −= q`, so the units stayed out of `available` for every store on that row.
  The module cannot produce that state (a variant with an open reservation cannot be re-mapped); the new
  store-scoped test arranges it with the owner role and failed before the fix ("promise resolved 2").

### 2026-10-13 · cycle counts mounted (#436, CONTRACT CHANGE #458)

- `moduleAdminRouters()` (`src/http/module-routers.ts`) mounts window 11's `cycleCountsAdminRouter()`: `GET` and
  `POST /admin/cycle-counts`, `POST /admin/cycle-counts/:cycleCountId/reconcile` (Admin API `listCycleCounts`,
  `createCycleCount`, `reconcileCycleCount`; each `operations` on `organization:hq`). Nine module routers now.
  The mount test checks 401 without a token, 403 for a store role on all three, and that the routes answer
  themselves (validation, unknown count) rather than the terminal 404 of an unmounted path.

### 2026-10-13 · the stock-aware allocation engine is registered (#435)

- `registerModuleSeams()` (`src/wiring.ts`) registers window 11's `stockAwareAllocationPolicy` behind the
  inventory module's allocation seam. **What changes for a placement on a running server:** the warehouse is no
  longer simply the one with the best `priority` number. Warehouses are ranked by the fulfillment routing rules
  (store override for the destination country → store default → same country → same region → priority); the
  first one that covers the WHOLE line takes it, and a line is split down the ranking only when no single
  warehouse can. `reservation.allocation_rule` records `store_country`, `store_default`, `same_country`,
  `same_region` or `priority` (and `split:<rule>`) instead of only `priority` / `split:priority`. Unchanged: the
  inventory module locks the pool rows first, validates every decision against them, and decides shortfall itself
  (409 `out_of_stock`, or a backorder on the item's first pool row in priority order, rule `backorder`). Code that
  calls `reserveForOrder` without `registerModuleSeams()` (the module's own tests) keeps `priorityGreedyPolicy`.
- `currentAllocationPolicy()` is exported from the inventory module (the wiring test reads the seam with it).
- Wording (#459 review nit): the reservations header and the inventory README said every multi-row path calls
  `lockStock`. The lock ORDER is one for every path; `lockStock` is its routine for ship, a cancelled shipment and
  the returns restock, placement runs the same three steps inline, and cancel takes only the pool-row step.

### 2026-10-12 · inventory on the shared stock pool (#456; db 0190 + 0191, CONTRACT CHANGE #453, REQUEST #454)

- Stock lies per (stock item, warehouse) and every variant that maps the item sells from it. The inventory
  module resolves variant → `stock_item_id` and works on the pool row: placement, release, consume, adjust and
  the availability read. Callers (checkout, orders, returns, shipping) keep their call shapes. Lock order:
  variant rows (SHARE, id order), then pool rows by (`stock_item_id`, `warehouse_id`).
- Attribution under the ledger policy: a movement a store caused carries its `store_id` + `variant_id` and is
  written in that store's scope; a movement no store caused carries neither and is organization scope only. The
  module never changes the scope it is given. `stock.moved` **v2** (item id + item sku; variant and store only
  when attributed); v1 is no longer emitted. HQ `createStockMovement` is store-less, organization scope only, with
  an audit row (`stock_movement.create`) that keeps the addressed variant.
- `reservation` rows carry `stock_item_id` (the variant's item at reserve time — enforced by the module) and
  `allocation_rule`.
- The allocation seam: `setAllocationPolicy(fn)` (+ the `Allocation*` types, `priorityGreedyPolicy`). The module
  locks first, offers candidates from the locked rows, validates the decision (a bad one is a 500 and the placement
  rolls back) and keeps the shortfall / 409 / backorder behaviour. Default = the allocation as before.
- Admin API: `listStockItems` (`GET /admin/stock-items`), `mapVariantToStockItem`
  (`PUT /admin/stock-items/{stockItemId}/variants/{variantId}`: idempotent; 409 unless the variant's current item
  has zero on-hand and no open reservation; audit + `stock_item.mapped`), `InventoryLevel.stock_item_id`
  (`id` is the pool row's and repeats for variants that share an item).
- `availableByVariant(tx, variantIds)` is the availability read for other modules: the cart uses it, and — by a
  one-time manager exception — so do `marketing/feed-items.ts` and `search/records.ts` (one statement each; they
  read `inventory_level` by a column 0191 drops). The catalog read model joins the pool rows; shapes unchanged.
- A shipment release for a variant re-mapped to another item since the order reserved is refused: 409 `conflict`,
  decided from the reservation rows before the ledger is read (in store scope the ledger no longer shows the
  store its movements on an item it stopped mapping — #459 review).
- One lock routine, `lockStock`: variant rows, then any pool row that has to be created (in `stock_item_id` order,
  before a lock is held), then every pool row by (`stock_item_id`, `warehouse_id`) — used by placement, cancel,
  ship, a cancelled shipment and the returns module's restock (#459 review: a shipment cancel could deadlock
  against a placement; a backorder created its row mid-placement). The backorder target is again the item's first
  pool row in warehouse priority order.
- Tests: the existing suites adapted mechanically to the re-keyed tables (reads through the variant's
  `stock_item_id`); `shared-pool.test.ts` (15, the stores' side as store-scoped clients), `allocation.test.ts` (10).

### 2026-10-08 · admin customer routes + GDPR erasure (#414, Admin API 0.4.11)

- `listCustomers` / `getCustomer` / `updateCustomer` / `listCustomerAddresses` / `listCustomerGroups` are real
  (customers module `admin.ts`): search by email or name, group filter, contract sort and paging; update of names,
  phone, the customer group (same store only) and registered ↔ disabled, one `customer.updated` per change, no
  personal data in audit or event.
- `eraseCustomer` (`gdpr.ts`, 202): status `erased`, email → `erased+<customer_id>@invalid`, names / phone /
  subject null, consent / metadata `{}`, addresses deleted, identity unlinked and deleted when orphaned, orders kept
  (legal retention), one `customer.erased`; a replay is a no-op. `buildCustomerExport` builds the
  `customer-export/v1` bundle; `exportCustomer` (store_admin, 202) writes one `customer.export_requested` (events
  0.3.2, contracts-v0.4.14) per request — the hand-over to Integration 2b's delivery job; erased / unknown → 404.
- The #265 unmounted-path test probes `/admin/stores/{id}/unmounted-probe` (the customers list is mounted now).
- Review nit from #424: a hostname another store has answers onboarding's 409 with `details.field = 'domain.hostname'`.
- #413's live half: `src/http/store-registrar.ts` writes through auth-sdk's `ensureStoreObject` (#421) and reads the
  tuple for `hasStoreObject`; `test/auth-live.test.ts` proves an onboarded store is visible to the seeded owner
  through OpenFGA, refused to a store admin of other brands, and activatable (the `it.todo` is gone).

### 2026-10-08 · store onboarding workflow (#413, Admin API 0.4.11 / CONTRACT CHANGE #417)

- `onboardStore` (`POST /admin/onboarding/stores`, owner on `organization:hq`): legal entity (inline or
  existing), the store in `draft` with `content_space_id = <code>` / `search_index = <code>_products`, locales
  and currencies, the primary domain, the `web` sales channel and one publishable key (shown once) — one
  transaction with the audit row and `store.created`; then the store's OpenFGA object through the
  `StoreRegistrar` seam. Idempotent by `code` (same input → 200 with `publishable_key: null`; a different
  definition → 409 naming what differs).
- `activateStore` (`POST /admin/stores/{storeId}/activate`): `draft` / `paused` → `active` only when a legal
  entity, a locale, a currency, a primary domain, a live publishable key and the OpenFGA object are present —
  409 `details.missing` otherwise, `archived` → 409 `details.status`. `updateStore` with `status: active` runs
  the same gate (new 404 / 409 / 422 answers).
- Store settings are checked by shape on create / update / onboarding (registry README "Store settings the core
  reads"): a wrong type is 422 `validation_error` with `details.settings`; unknown keys preserved;
  `payment.methods` is derived and refused when written. The seed and every existing writer pass unchanged.
- `StoreRegistrar`: `src/http/store-registrar.ts` is the interim OpenFGA adapter until `@platform/auth-sdk`'s
  `ensureStoreObject` (#415) is on main; `inMemoryStoreRegistrar()` for tests; `mountCoreMiddleware` takes
  `storeRegistrar`. The live visibility assertion is an `it.todo` naming #415 until both are merged.
- Built against contracts-v0.4.13 (Admin API 0.4.11, #419 = `d11ace5`); the local overlay used while the
  contract was in review is gone.
- Decision recorded (manager, 2026-10-08): carts are excluded from the outbox rule by design (checkout README).
- Folded review nits (manager, 2026-10-08): a no-op `addLocale` / `addCurrency` writes no audit row any more (#318); the foreign-key-refused set removal (409 naming the constraint) has its test (#308).

### 2026-10-07 · the live suite shares the owner's sign-in (#346)

- `test/auth-live.test.ts` signed the TOTP-enrolled `owner` in with its own copy of the dev secret, and Keycloak
  refuses a one-time code that another suite (hq-rbac's scope test, auth-sdk's realm test) already spent: the
  required CI job needed a 30–60 s barrier between the two live steps. The suite now takes its staff tokens from
  `staffToken` in `@platform/auth-sdk/testing`, which signs owner in once per machine and shares the token through
  a per-user file, 0600 (reused only while Keycloak's `userinfo` accepts it; removed at the end of the run that created
  it, kept for the job in CI). The local `totp`, the secret and
  the grant fallbacks leave this package; no production code changes.

### 2026-10-06 · the order status lifecycle is automatic (#350, Integration 2a)

- Every order stayed `pending` since September: `confirmOrder` had no caller. Now the trigger performs the move
  in its own transaction, with the outbox row: **`confirmed`** when the payment is authorised
  (`confirmOnAuthorizationInTx` — at placement, right after `order.placed`; on a `payment_status` move to
  `authorized` / `captured`; when a fraud review is cleared — a hold keeps the order `pending`, through captures
  and shipments); **`processing`** when the first shipment leaves planned (new `markShipmentStarted(InTx)` for
  window 8; `markShipped(InTx)` applies it too, in the same transition as the fulfilment change); **`completed`**
  when every shipment of the order is `delivered` (cancelled ones excluded) and the order is fulfilled —
  `markDelivered(InTx)` is a quiet no-op until then (it answered 409 "not fully fulfilled" before) and passes a
  `confirmed` order through `processing`. A `failed` shipment counts as open: the order stays `processing` until
  operations re-plan or cancel it (review decision). Only `cancelOrder` is explicit.
- `markShipmentCreated(InTx)` moves nothing any more (planning is not leaving planned); kept for window 8's call.
- Placement answers `status: confirmed` for the manual provider; a fraud-held placement still answers `pending`.
- `GET /store` carries `payment.methods` (Store API 0.5.4, #350 / #358): `card` when the store has a Stripe
  secret key (`STRIPE_SECRET_KEY_<CODE>` or `STRIPE_SECRET_KEY`, read on every call), `invoice` when
  `settings.payment.invoice_allowed === true` (absent = false; the seed sets it). Derived, never stored.
- Tests: orders (automatic confirm; the fraud hold through capture and its clearing; `confirmed_fraud`; processing
  on `markShipped`; completion only when every shipment is delivered; the pass through processing), checkout and
  Store / Admin API placement reads, the lifecycle replay, `paymentMethodsOf` and the route.
- Not in this PR (by the manager): `capturePayment` (#355, window 7), `buyShipmentLabel` (#356, window 8), the
  `provider_unsupported` 422 mapping (contracts 0.4.12).

### 2026-11-18 · a stock movement may not take reserved units (#877)

- `moveStock` refuses a negative delta that would leave the pool row's `on_hand` below its `reserved` with 409
  `conflict` (`on_hand`, `reserved`, `delta`, `stock_item_id`, `warehouse_id`, plus `variant_id` when attributed),
  under the row lock it already holds; `sale` is exempt, a receipt never checked. So `createStockMovement`
  (adjustment, transfer_out, cycle_count) and the cycle-count reconcile can no longer drive `available` negative
  behind open orders' backs. Tests (`inventory.test.ts`): a EUR order's reservation against a store-attributed
  adjustment, a store-less pool movement and a transfer leg (nothing written on refusal), the boundary at exactly
  `reserved`, a receipt, the shipment (sale) path, and `sale` below reserved. Mutation-checked.

### 2026-11-18 · cancelling a captured order refunds it (#905)

- `cancelOrder` / `cancelOrderInTx`: a CAPTURED payment (also partly refunded) is refunded for what is still captured
  (captured − refunded) in the cancel's transaction, through the new orders seam `CancelRefunder`
  (`setCancelRefunder`), registered by `registerModuleSeams()` as `paymentsCancelRefunder` over window 7's
  `createRefundIn` (reason `cancellation`, provider key `<payment idempotency_key>:cancel-refund`): refund row,
  `refund.issued` and `payment_status → refunded` commit with the cancel. A provider refusal → 402 `payment_failed`,
  the order stays uncancelled — and real Stripe replays that refusal for ~24 h on the same key (workaround: Admin
  `createRefund` with a fresh key, then cancel; fix #918); an unknown outcome commits nothing and a later cancel reuses the key (the PSP returns
  the same refund); a pending PSP refund cancels with the row `pending` (`refund.issued` at the webhook). No refunder
  → 503. Ledger: no double VAT reversal for a fully captured order; after an earlier partial (goodwill) refund the
  cancel over-reverses VAT (pre-existing accounting, #919). Before: a cancelled captured order stayed charged — the doc comment's "window 7's to refund on
  `order.cancelled`" was never true (no consumer); corrected.
- `test/cancel-refund.test.ts` (7, Admin API route, Stripe provider over FakeStripe with real captures): EUR and JPY,
  partly refunded, provider refusal, a lost provider answer then a retry (one refund at the PSP), pending, re-cancel,
  fail closed. `test/wiring.test.ts` checks the registration. Mutation-checked.

### 2026-11-18 · audit rows for order mutations (#887)

- `transition()` — the one mutation path of an order — writes one `audit_log` row per call (`entity_type: 'order'`),
  in its transaction, by the change's actor (`actor_type` staff / customer / system; `actor_id` the staff id, a
  signed-in customer's id, NULL for a guest or the system). Actions:
  `order.cancel`, `order.status_change`, `order.update`, or the caller's (`order.line_item_update` /
  `order.line_item_cancel` with the line and quantities); `before` / `after` = the status fields that moved + the
  changed field names; no PII. So placement's confirm, captures and refunds (window 7's status moves), fulfilment
  moves, the fraud hold, cancel (+ its void) and line edits are all audited on the order. Placement writes
  `order.place` (ids, currency, total, line count, provider); shipments and received returns write `order.ship` /
  `order.return` with the lines' ids and quantities (one row per call, also when no status moves); `linkExchange`
  (returns module, now with an `actor`) writes `order.exchange_link`. Nothing wrote `entity_type 'order'` before.
- `writeAudit` stamps `created_at` with `clock_timestamp()` (the write time), so several rows of one transaction keep
  their order in a history sorted by time.
- `test/order-audit.test.ts` (8): placement by a guest (NULL) and by a signed-in customer (its id), capture (system),
  cancel by a store admin (void row, then one `order.cancel` with staff id, previous status, reason; re-cancel writes
  nothing), both line edits, three shipments and two returns (one row each, status-preserving ones included), none
  for a rolled-back, a refused, or a transition that throws after its audit write; no email or address in any row.
  `returns.test.ts` asserts the exchange row. Mutation-checked.
- The cancel's refund link: a cancel that refunded a captured payment (#905) puts the refund ids on its `order.cancel`
  row (`after.refund_ids`); `cancel-refund.test.ts` asserts it.

### 2026-11-19 · cancel-refund reconciliation (#918)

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
- Tests: `test/refund-reconcile.test.ts` (6: a Dashboard refund reconciled once with Stripe's amount, our lost refund
  reconciled with its metadata reason, a pending row never duplicated, `charge.refunded` through the signed webhook,
  the attention flag set and cleared with its audit rows, the timeout), `test/cancel-refund.test.ts` (the refusal
  recorded and attempt 2 a new key; two concurrent cancels → one refund), `webhooks.test.ts` (charge.refunded no
  longer informational). Mutation-checked: dedupe, clearing, attempt numbering.

### 2026-12-04 · one provider refund, one row; `refund_attention` is internal (#918, review of PR #932)

- **A reconciled orphan and the retry of its key are one refund.** Before: a refund under key K reached Stripe, our
  transaction did not commit, `charge.refunded` reconciled it under `reconciled_<id>`, and the retry of K inserted a
  second row with the same `provider_refund_id` and a second `refund.issued` (a full-amount retry answered 409 and
  the return was never linked). Now the Stripe refund carries `metadata.idempotency_key` and `metadata.return_id`
  (`RefundInput.returnId` in `src/lib/payment-seam.ts`), the reconcile records the orphan under its ORIGINAL key and
  return link (only a key of the payment's own store that no other row holds, only a return of the same order), and
  the retry is a replay. For an orphan recorded without its key, `createRefundIn` adopts the recorded row when the
  PSP answers with its `provider_refund_id` (no second event). Details: payments README.
- **Migration `0209_refund_provider_refund_unique.sql` (packages/db, on this integration branch):** a partial UNIQUE
  index on `refund (provider_refund_id)` where it is present. It fails, changing nothing, on a database that already
  holds two rows for one provider refund.
- **The `manual` provider returns one refund id per idempotency key** (`manref_<hash>`). It returned one per PAYMENT,
  so two partial refunds of one manual payment shared an id — which the new index refuses.
- **`refund_attention` joins `INTERNAL_ORDER_METADATA_KEYS`:** the staff flag is stripped from the Store API order
  read and list, like `fraud`. It also joins the checkout's reserved keys: a cart's metadata cannot pre-write it
  onto the order it places.
- **A metadata key another row holds is a collision, not an adoption:** the holder (a recorded failed attempt) is
  never flipped; the orphan keeps `reconciled_<id>` and the order is flagged `refund_attention` with reason
  `reconciled_refund_key_held_by:<holder refund id>` (audited).
- `packages/db` 0.3.25 (the 0209 entry in its CHANGELOG). No tags.
- Tests: `test/refund-reconcile.test.ts` +7 (partial and full sequences with the PSP call count, the key-less orphan
  adopted, a key over the PSP's 500-character metadata limit, untrusted metadata, the key collision, the index) and
  the Store read assertion in the attention test; `test/placement-promotions.test.ts` (the reserved key);
  `test/payment-seam.test.ts` (new, no database: manual refund ids, the internal metadata keys).

### 2026-12-06 · refund reconciliation, review round 2 (#918, PR #932)

- **A Stripe answer about the idempotency key is an unknown outcome, never a refusal.** `idempotency_key_in_use`
  (the first request is still running) and `idempotency_error` (the key with other parameters) on a refund now
  answer 409 `conflict` with nothing written. Before: a `failed` refund row, `refund.failed` and a 402 while Stripe
  completed the refund — an operator re-issuing under a new key would have refunded twice. A cancel in that state
  stays uncancelled, records no failed attempt and retries the same key.
- **The reconcile takes a key or a return from Stripe metadata only when the metadata names the payment's order.**
- **`refund_attention.manual`** (orders `setRefundAttentionInTx` / `clearRefundAttentionInTx`): the key-collision
  flag is manual — no refund clears it and no ordinary flag replaces it; the flag of a failed refund is still
  cleared by the next succeeded refund.
- **One lock order for refunds: order → payment.** The reconcile asks Stripe before its transaction and then locks
  the order row before the payment row; no row lock is held across the PSP call.
- Tests: `test/refund-reconcile.test.ts` +5 (both idempotency answers, the cancel under `idempotency_key_in_use`,
  metadata naming another order, the lock order with a second session holding the order row) and the collision test
  extended (sibling orphan, later refund, ordinary flag). Mutation-checked (6).

### 2026-12-22 · update preconditions, per-currency support refund limit, cancel reason code (#975, #967, #969, #972, #922; PR #1011)

- **`expected_updated_at` on the six wholesale PATCHes (#975).** `updateStore`, `updateCampaign`, `updateSegment`,
  `updateSegmentTemplate`, `updateFeed` and `updateShippingOption` apply the write only when the row's
  `updated_at` is exactly the instant the client read; otherwise 409 `stale` (new error code) and nothing is
  written — no row, no audit row, no event. New `src/lib/precondition.ts`; the comparison is made in SQL on the
  stored value (millisecond columns since @platform/db 0210), as the client sent it. Optional: a caller that sends
  none is served as before.
- **What counts as an edit of a store.** A change of the currency or locale set (through `updateStore`,
  `addCurrency` or `addLocale`) moves `store.updated_at`; an `updateStore` that changes nothing writes nothing and
  moves nothing; placing an order does not move it (db 0210). `ShippingOption` responses carry `updated_at`.
- **`support_refund_limit_minor` is a map of currency → minor units (#969)** and fails closed: a currency missing from
  the map means `support` may not refund in it (403 naming the currency), `{}` refuses every support refund, and a
  stored value nobody can read is never "no ceiling". Its keys must be currencies the store has after the request
  (422 on `support_refund_limit_minor.<CUR>`). Store admins and finance are not limited. The seed writes
  `{ <default currency>: 5000 }`.
- **`shipping.services` is refused (#972):** 422 on a write (it stays listed in `STORE_SETTINGS_SHAPES` as removed —
  an unlisted key would be stored untouched); `carrierConfigFor` no longer has `services`.
- **The contract lists what the core checks (#967):** `settings-schema.test.ts` pins the `StoreSettings` list in
  admin-api.yaml to `STORE_SETTINGS_SHAPES`, path by path and expectation text by expectation text.
- **`cancelOrder` takes `reason_code` + an optional `note` (≤ 500) (#922).** The code is stored in
  `"order".cancel_reason_code`, written to the audit row (`reason_code`, `note_present`) and to `order.cancelled`
  (`reason`), and is what a payment provider's void receives. The note is `"order".cancel_reason` and nothing else:
  not in the audit log, not in an event, not sent to a provider. `eraseCustomer` nulls it through the orders
  module's `eraseCancelNotesForCustomer` (one `order.updated` and one empty audit row `order.cancel_note_erase` per
  order). A cancel that arrives from Stripe is `payment_failed` with Stripe's own reason value as the note.
  BREAKING for a caller that sends `{ reason }`.
- Tests: `test/update-preconditions.test.ts`, `test/precondition.test.ts`, `test/store-settings-limits.test.ts`,
  `test/cancel-reason.test.ts`, additions to `settings-schema.test.ts`, `payments/refunds.test.ts`,
  `payments/webhooks.test.ts`, `test/order-audit.test.ts`, `test/admin-api.test.ts`.

### Fixed — a customer who is already erased keeps no cancel note (#922 review)

- **`cancelOrder` refuses a note on an order whose customer is erased**: 400 `validation_error` with
  `details.note` = "this customer was erased; no note can be kept", before anything is voided or refunded. Erasure
  removes a customer's notes once; a note written afterwards would have stayed for good. The same cancel without a
  note goes through. The check reads the customer row `FOR SHARE` under the order's lock, so a cancel and an erasure
  running at the same time cannot both miss each other. Guest orders are unaffected (#1012).
- New `CancelOrderInput.noteForErasedCustomer`: `refuse` (default) or `drop`. The payment webhook passes `drop`: a
  provider-side cancel of an erased customer's order stores the code only, not Stripe's reason token.
- **`eraseCustomer` / `eraseMe` on an already-erased customer run the note sweep again** before answering
  `erased: false`. Nothing else is repeated (no second `customer.erased`, no second `customer.erase` audit row); the
  sweep writes only where it finds a note.
- `eraseCancelNotesForCustomer(tx, { storeId, customerId }, actor)` — the store is now part of the statement, so
  it is confined to the customer's store on an organization-scope client too (row security already confined a store
  client).
- **One length rule for the note**: at most 500 Unicode code points after trimming — what the contract's `maxLength`
  and Postgres count. The core counted UTF-16 units, so a note of 251–500 emoji passed the contract and got a 400.
- `supportRefundLimits` builds its map without a prototype (#969 review nit).

## Phase 2 (window 1, contracts-v0.3)

### 2026-10-03 · the customer on carts and orders — review fixes (#325)

- **Replay never answers another principal's order.** A replay with a customer token whose customer is not the
  stored order's is a 409 `conflict` and returns nothing of the order (it answered the order before).
- **No livelock on a price change at the link.** The recovery transaction after a 409 `price_changed` applies
  the customer link (same conflict rule) before it re-prices, so the persisted prices are the customer's and the
  retry with the same key completes. Before, the rollback undid the link, the recovery persisted guest prices,
  and the retry met the same difference forever. Test with a customer-group price list, shown red first.
- **Token before the body parser.** The customer token of `createCart` / `completeCart` is judged by a gate
  mounted ahead of the JSON parser: a bad token with malformed or oversized JSON is a 401, not a 400 / 413. The
  cart handlers fail closed when reached without the gate.
- The "nothing authorised" tests watch the payment provider itself.

### 2026-10-03 · customer self-service, part C — the customer on carts and orders (#303, #310)

- `createCart` and `completeCart` honour a customer token (Store API 0.5.1). No `Authorization` header = a
  guest, as before. A header that is sent is verified like on `/store/customers/me`, before the body and the
  `Idempotency-Key`: it is a 401 when it does not verify — **never ignored** (`POST /store/carts` with a bearer
  that is not a token answered 201 until now).
- `createCart` with a token creates the cart for the customer. `completeCart` with a token links a guest cart
  inside the placement transaction (after the cart lock, before pricing, reservation and authorisation): the
  order and `order.placed` carry `customer_id`, so a signed-in customer finds the order under
  `GET /store/customers/me/orders` without a verified email. A cart of another customer is a 409 `conflict`,
  nothing placed. A replay answers the stored order to its own customer (or to a request without a token) and
  changes no link; another customer's token on a replay is a 409 with nothing of the order.
- The first address is ALWAYS the default for shipping and billing — an explicit `false` is ignored on it.
- An undefined operation under `/store/customers` (unknown path, or PUT / DELETE on a known one) is a terminal
  404 `not_found` ("… is not implemented"), with or without a bearer; it never reaches the fallback proxy.
- Recorded deviation: `createCart` can answer 409 `conflict` on an email collision (0.5.2 documents 400 / 401).
- Named gaps: a linked cart is readable by anyone holding the cart id (Phase 3); older guest orders are covered
  only by the read-time verified-email match.

### 2026-10-03 · customer self-service, part B (#303)

- `PATCH /store/customers/me` (`updateCustomer`: names, phone, consent; an empty string clears a column; one
  `customer.updated` naming the columns, nothing when nothing changes), `GET /store/customers/me/addresses`
  (default shipping first, then oldest) and `POST /store/customers/me/addresses` (201). All three resolve-or-
  provision first, exactly as part A. The three paths join `REAL_STORE_PATHS`: **no `/store/customers*` path
  reaches the fallback proxy any more** — the known gap of part A (the bearer token forwarded to Prism outside
  production) is closed.
- Default address: the first address is the default for shipping and billing, later ones are neither, unless
  the body carries `is_default_shipping` / `is_default_billing` (contracts 0.4.9, field names accepted now):
  `true` moves that default to the new row. Decided under a lock on the customer row and applied as
  clear-then-set in one transaction (no unique index on the flags). At most 50 addresses per customer (400).
- Free text is trimmed, blank required address fields are a 400 naming the field, over 200 characters is a 400.
- Audit `customer_address.create` (ids and flags only) + `customer.updated` `['addresses']` per added address.
- Recorded deviation: `updateMe` answers 400 on a wrong type (0.5.1 documents none; 0.4.9 adds it with the
  `listMyOrders` 400). `listMyAddresses` needs no 400.

### 2026-10-02 · customer self-service, part A — review fixes (#318)

- The JSON body parser is mounted on `POST /store/customers` only (it was on the whole `/store/customers`
  prefix, so a GET with a malformed body answered 400).
- Every function that accepts a customer token verifier (`mountStoreRoutes`, `mountCustomerRoutes`,
  `getOrderRouteWith`) refuses a non-default one in production itself; the two route factories and
  `requireCustomer` left `src/http/index.ts`. A guard lists the exact call sites in non-test source.
- Test for an accepted rule that had none: rows whose email differs only by letter case → 409, nothing adopted.
- Recorded deviation: `GET /store/customers/me/orders` answers 400 on an invalid `page` / `limit` (house rule
  for an invalid query, not clamped); Store API 0.5.1 does not document it yet.

### 2026-10-02 · catalog: one statement at a time on a transaction client

- `loadAggregates` (catalog, since Phase 1) issued three and then two queries at once on ONE transaction
  connection (`Promise.all` over `tx.query`). A connection runs its statements in sequence anyway, so nothing
  was gained; pg queued them and printed "Calling client.query() when the client is already executing a query"
  — an error from pg 9 on. Now five sequential awaits; same queries, same results. Every product read that
  loads variants went through it (Store and Admin product lists and details).
- Tests: the catalog suite fails on that pg notice; a guard refuses `Promise.all` / `allSettled` / `race` over
  `tx.query` anywhere in non-test source. It was the only such place in `apps/core/src`.

### 2026-10-02 · customer self-service, part A (#303)

- New module `src/modules/customers` (window 1 by ruling): the store-level customer of a signed-in shopper is
  resolved from the verified customers-realm token and **created on first use** — no `getMe` 404, no "register
  first". Store from the publishable key, subject and email from the token only.
- Routes (`src/http/customer-routes.ts`, in `REAL_STORE_PATHS`): `POST /store/customers` (201 when this call
  created the row, 200 when it existed; a body email that is not the token's → 400), `GET /store/customers/me`,
  `GET /store/customers/me/orders`. 401 without a valid token for this store, for a disabled or erased customer,
  and for a token without an email that has no row yet. 409 `conflict` when the token's email is on a row that
  cannot be adopted; a **verified** email adopts a row without a subject (a guest who signs in keeps one row).
- Events `customer.created` / `customer.updated` and one audit row per change, in the same transaction; ids,
  `email_hash`, status, consent and column names only.
- **An email is an identity only when the token says it is verified.** `getStoreOrder`'s token arm no longer
  matches on the customer row's email: it opens orders linked to the customer, and guest orders with the
  token's email only when `email_verified` is true (`OrderAccess.verifiedEmail`). An order linked to a customer
  is not opened by anyone else's verified email. The guest `?email=` rule is unchanged. New
  `listStoreOrders` (orders module) under the same rule. The claim is auth-sdk's `CustomerClaims.emailVerified`
  (#307), consumed only as `=== true`.
- `customerIdForSubject` left the orders module; the route uses `findCustomerForSubject` (customers module),
  and a disabled or erased customer's token opens no order.
- Test seam for the customers-realm verifier: `mountCoreMiddleware(app, verifier, { customerTokenVerifier })` /
  `mountStoreRoutes(app, verifier)` — code only, no environment variable, never passed by `createServer()`,
  refused when `NODE_ENV` is `production`.
- Known gaps, named in the module README: `PATCH /store/customers/me` and `…/me/addresses` stay on the
  fallback proxy until part B — outside production, with the fallback on, those two still forward the customer's
  bearer token to the Prism mock; and the row's email goes stale when the customer changes it at Keycloak (no
  email-change sync before Phase 3, window 13).
- Malformed JSON on `/store/customers` is a 400 before the token check (the body parser runs first); every
  other body rule is checked after the token.
- Built against contracts 0.4.8 (Store API 0.5.1: `registerCustomer` 200 / 400 / 409, 409 on the `/me`
  operations).

### 2026-10-02 · registry outbox completeness (#308 review ruling)

- Every registry mutation writes `store.updated` in its transaction; these five wrote an audit row only:
  `addDomain` (`['domains']`), `addLocale` / `addCurrency` without a new default (`['locales']` /
  `['currencies']`; nothing when the value was already enabled), `createSalesChannel` (`['sales_channels']`),
  `createApiKey` (`['api_keys']`). The payload names the area only — never a hostname, never key material.

### 2026-10-02 · registry settings, admin 404, contracts version header (#279, #265, #284; contracts-v0.4.7)

- **`X-Contracts-Version`** (#284): `CONTRACTS_VERSION` from `@platform/contracts` on `GET /health` (body still
  the bare `OK`) and on every `/admin/*` answer — 200, 401, 403, 404, 503 — stamped ahead of the staff auth.
- **Unmounted `/admin/*` paths answer the contract 404** (#265) instead of Medusa's 401: `createServer()` mounts
  a terminal handler after our chain and before Medusa's loaders. No valid staff token → 401 from our own auth
  (the route table stays unknown to anonymous callers); any authenticated staff user → 404 `not_found`
  ("`<METHOD> <path>` is not implemented", `details: {}`), no permission checked, never 403. Mounted routes are
  unchanged.
- **Registry set replacement** (#279): `StoreInput.currencies` / `locales` replace the enabled set (delete what
  is not in it — never the default, given or current —, insert what is missing; `[]` = default only; omitted =
  unchanged), with `store.updated` in the same transaction and `changed_fields` computed from the real
  before/after sets (a repeat emits nothing). `getStore` / `listStores` / `createStore` / `updateStore` return
  `currencies` and `locales`, default first. Removing a set member that is still in use is not blocked; an
  existing cart in a removed currency still reads (tested).
- **The store row is locked before the sets are read** (#308 review): `updateStore`, `addLocale`, `addCurrency`
  take `FOR NO KEY UPDATE` on the store row, then read. Unlocked, a replacement that had read the old default
  could delete or un-flag the row of a default a concurrent request had just committed (the store row said USD,
  `store_currency` flagged EUR), and two overlapping replacements left the union neither caller asked for.
- **`revokeApiKey`** (`POST /admin/stores/{storeId}/api-keys/{keyId}/revoke`, store_admin): idempotent; 409
  `last_live_key` for the store's last publishable key with `revoked_at IS NULL` (rows locked: two concurrent
  revokes cannot both pass); `store.updated` `changed_fields: ['api_keys']`, no key material. **Behaviour
  change** of the module function: a repeat used to throw 409 `conflict`.
- **`updateDomain`** (`PATCH /admin/stores/{storeId}/domains/{domainId}`, owner): moves the primary in one
  transaction; `is_primary: false` on the current primary → 409; a no-op writes nothing; `store.updated`
  `changed_fields: ['domains']`, no hostname.
- Parked #233 nits: the promotions import guard also catches a bare side-effect import; the store-staff 403
  refund assertion sends `Idempotency-Key`, so it no longer depends on permission being checked first.

### 2026-09-20 · promotions at placement, order freeze, pro-rata edits; fraud block hook (#230 PR B, #241)

- **Placement re-evaluates promotions under the cart lock** at its own clock. A changed discount or a lost/gained
  free-shipping grant → 409 `price_changed` (`details.discount_minor` / `shipping_minor` `{ previous, current }`,
  `total_minor`), the cart re-quoted, nothing placed; the retry places what the customer now sees.
- **Uses counted inside the placement transaction, before `authorize`** (`DiscountEvaluator.recordUse` →
  window 9's `recordPromotionUse`): a lost race on the last use = 409 `conflict` with nothing authorised; a
  decline or any later failure rolls the use back.
- **Order freeze**: line + order discounts, `promotion_codes` = applied codes only,
  `metadata.promotions = [{ promotion_id, code, discount_minor }]`; `order.placed` agrees. **Reserved keys**:
  `fraud` and `promotions` are dropped from the cart metadata copied onto the order.
- **Order edits** scale the frozen line discount pro rata from the line as placed (cumulative floor).
- **Adapter rulings**: "orders that count" (not cancelled, payment at least authorised, not fraud-held) for
  first-order state and per-customer uses; stacking = each promotion gets the headroom left on a line;
  `mulDivRound` (BigInt) for the blended conversion; no carrier quote for a free-shipping cart unless the request
  picks the option.
- **#241**: `FraudCheck.recordBlocked` is called by `completeCart` after the rollback (facts + decision, never
  the transaction), best effort, for a check that opts in with `recordsBlockedAfterRollback`; the 402 is
  unchanged. The redundant fraud bridge line in `src/wiring.ts` is gone.
- **#246**: `POST /store/cart-recovery/{token}` mounted in `src/http/store-routes.ts` — window 17's
  `validateRecoveryToken`, then the same `Cart` body as `GET /store/carts/{cartId}`; unknown / used / foreign tokens
  are one identical 404, a completed cart 409. Needs migration 0170 (#244) on the running database.
- Tests: `test/placement-promotions.test.ts` (8), checkout +2 (#241), cart-discounts +2 (free-shipping skip,
  stacking in both tax modes), store-api +1 (the recovery route).

### 2026-09-19 · promotions quote: discounts, free shipping, code rejection (#230 PR A); pick/pack routes mounted

- **`DiscountEvaluator` seam** in the cart (`setDiscountEvaluator`, default `noDiscounts`); `recalculate` now runs
  discounts → shipping → tax on the discounted base → totals and returns the quote. `src/wiring.ts` registers
  `promotionsDiscountEvaluator` over window 9's `loadCandidatePromotions` + `evaluatePromotions` (groups,
  first order, prior uses; one clock per mutation).
- **Code rule**: a code that can never apply to the cart → 400 with the reason per code, the PATCH rolls back;
  a conditional rejection keeps the code stored.
- **Tax-inclusive stores**: the adapter converts to tax-exclusive money for the engine and back to the cart's
  gross base (same `taxOn` rounding); window 9's engine is unchanged. Fixed amounts and `min_subtotal`
  thresholds are GROSS figures: "5.00 off" is exactly 5.00 off the displayed total, "spend 100" compares the
  displayed subtotal (#243 ruling). `not_started` is a conditional rejection: a launch code stays stored. The
  fixed-amount conversion clamps every share to its line's displayed subtotal and spreads the rounding drift only
  over eligible lines with headroom, so the discount is exactly `min(configured, eligible displayed subtotal)`
  even on tiny lines (#243 re-review).
- **`fulfillmentAdminRouter()` mounted** (window 8, #133: pick, pack, pick lists) — those routes were dead on the
  running server; the "pending on #235" notes are gone, router count 8.
- **#236 review nits**: an unattributable fraud outage is booked on `rules` (inside the provider-name set) and a
  review without a code on `provider_unavailable` (inside the closed code set); no redundant `trim()` before
  `emailHash`.
- Tests: `test/cart-discounts.test.ts` (6, with the server's evaluator), store-api +1 (the 400 over HTTP),
  admin-api (fulfillment acceptance, 8 routers), wiring (the evaluator is registered). Not yet: placement
  re-evaluation, use counting and order freezing — PR B.

### 2026-09-19 · fraud seam before authorization, order review mirror, confirm hold (#231, window 7's REQUEST)

- **`setFraudCheck()`** (`src/lib/fraud-seam.ts`, re-exported by the checkout): `completeCart` evaluates the
  registered check inside the placement transaction before `authorize`, with facts and codes only. `block` → 402
  `payment_failed`, byte-identical to a provider decline, nothing written, nothing to void. `review` → the order is
  placed, the payment row carries `metadata.fraud` (source of truth) and the order gets the mirror. A check that
  throws → `review` with `provider_unavailable`. No check registered → unchanged behaviour.
- **Orders**: `flagOrderForReview` / `resolveOrderReview` (+ `…With` twins), idempotent on the target status, one
  `order.updated` each with `fraud`, `fraud.reason_code=<code>`, `fraud.status=<status>` in `changed_fields`;
  `transition()` refuses `→ confirmed` (409) while the review is open or confirmed as fraud.
- **Boot**: `registerModuleSeams()` calls window 7's `registerFraudCheck()` and hands the registered check to the
  checkout's seam (their registration still targets the module's stand-in registry). `module-routers.ts` names
  window 8's `fulfillmentAdminRouter()` as pending (PR #235).
- **Store API**: `order.metadata.fraud` never leaves — `renderStoreOrder` strips internal metadata keys; the Admin
  read keeps it. Tests: checkout +3 (block vs a real decline, review end to end, outage), store-api +1 (HTTP leak
  test + the plain 402), guards +1 (checkout and orders never import the fraud module).

### 2026-09-19 · cleanup: tax boot line, refunds router, guard + wiring tests (#127, #126 on main)

- **`price_changed` comes from the contract** (contracts-v0.4.3, #228 landed): the local `CoreErrorCode` union in
  `src/lib/errors.ts` is deleted; `AppError` is typed on `ErrorCode` again.
- **Store order read vs contracts-v0.4.3**: window 8's `picking` / `packed` shipment statuses pass straight through
  the read model; a Store API test inserts both and validates the response against `Order`.
- **`paymentsAdminRouter()` mounted** (window 7, #176 part 4): `POST /admin/stores/{storeId}/orders/{orderId}/refunds`
  answers on the running server (support → 404 on an unknown order, 400 without `Idempotency-Key`, store staff →
  403). `module-routers.ts` header rewritten: nothing is pending, boot registrations live in `src/wiring.ts`.
- **Guard widened**: cart and checkout may not reach `modules/promotions` by any spelling — deep path, roundabout
  path, `import()` or `require()` — with a self-test of the pattern. **`test/wiring.test.ts`**:
  `registerModuleSeams()` registers `stripe`, the payments refund requester, carrier rates, the tax calculator
  and the price-list resolver without any configuration, and is idempotent.

- `src/wiring.ts` → `registerModuleSeams()` now also calls window 7's `registerTaxProvider()`: the cart's
  `TaxCalculator` is the tax module's (table or Stripe Tax per `store.settings.tax`). With default store settings
  it answers exactly like the built-in table calculator; both read the same `prices_include_tax` setting and the
  same `taxOn` rounding, so the per-line record of #221 stays consistent.

### 2026-09-19 · cart unit prices through price lists, 409 `price_changed`, boot wiring (#179 part 3, #228, #226)

- **`PriceResolver` seam** (`setPriceResolver`, default `defaultListPriceResolver`: default list, tiered by
  quantity). `addLineItem` / `updateLineItem` / `removeLineItem` re-price the whole cart through
  `repriceLines`; the unit price follows the line quantity (tiers) up and down.
- **`src/wiring.ts` → `registerModuleSeams()`**, called once by `createServer()`: `priceListResolver` over window
  9's `resolvePrices` (sale > group/override > default, windows at the mutation's clock, channel, customer group)
  **and the two boot calls that were never wired although #176 is closed — `registerPaymentProviders()` and
  `registerCarrierProviders()`**: until now the running server had no `stripe` provider, no payments
  `RefundRequester` and no live carrier rates.
- **409 `price_changed`** at placement (CONTRACT CHANGE #228; local `CoreErrorCode` union in `src/lib/errors.ts`
  until it lands): nothing placed or authorized, the cart re-priced, `details` lists the changed lines
  (`unit_price_minor: null` = no longer sellable); the retry places at the new price.
- **#224 review nits**: order edits re-price each line in the mode frozen on THAT line (one calculator call per
  mode present; tax on top only for the exclusive part); cart README totals table and the `providers.ts` header
  no longer say prices are only tax-exclusive. **#220 nits**: the EasyPost mount test asserts exactly 404 (a 401
  would mean staff auth fronts the webhook); the over-long CLAUDE.md line is reflowed.
- **Docs (#226, window 8's text)**: `CLAUDE.md` rows and Public API bullets for `src/modules/shipping` and
  `src/modules/fulfillment`. Tests: `test/cart-pricing.test.ts` (5, with the server's resolver), store-api +1
  (the 409 over HTTP, validated against the `Error` schema), guards +1 (cart/checkout never import promotions).

### 2026-09-19 · per-line tax from the calculator + `prices_include_tax` (#221, window 7's REQUEST)

- **No more per-line recompute**: `recalculate` stores each line's calculation in
  `cart_line_item.metadata.tax = { amount_minor, mode, bp }`; the cart line, `order_line_item.tax_minor` /
  `total_minor` and `order.placed` read it through `lineTaxOf` instead of `taxOn(base, tax_rate_bp)`. A provider
  whose per-line rounding differs from ours (Stripe Tax) no longer makes Σ line tax drift from the order tax.
  `completeCart` reloads the lines after its `recalculate` so it freezes what was just priced.
- **Tax-inclusive stores**: `store.settings.tax.prices_include_tax` (default false = unchanged behaviour) →
  `PricingContext.pricesIncludeTax` (additive, optional). Totals: tax is reported but not added on top, for the
  cart, its lines, the order and its lines. `taxOn(base, bp, included)` is the single half-up rounding for both
  modes; `tableTaxCalculator` returns the contained tax when the flag is set.
- **Order edits** re-price in the mode frozen on the order lines, whatever the store's setting is by then.
- New cart exports: `lineTaxOf`, `lineTotalWith`, `pricesIncludeTaxFor`, types `LineTaxRecord`, `TaxMode`.
  One changed expectation: the 2.1 seam test asserted the old recompute (line tax from the rate); it now asserts
  the calculator's amount. Pending boot line: `registerTaxProvider()` — window 7's `src/modules/tax` is not on
  main yet. Tests: cart +2, checkout +2, store-api +1 (the record never appears in a Store API response).

### 2026-09-19 · quiet-state wiring batch (#179 amendment, #176 part 3, #159 part 2)

- **Admin router mounts** (`src/http/module-routers.ts` → `moduleAdminRouters()`): window 9's `mediaRouter()`
  (#168: `…/media/upload-params`, `…/products/{productId}/media/**`), `pricingRouter()` (#137: `…/price-lists/**`)
  and `promotionsRouter()` (#138 / #189: `…/promotions/**`) next to merchandising and marketing — promotion and
  price-list routes were 404s on the running server until now. Window 8's `shippingAdminRouter()` (#131:
  `POST …/orders/{orderId}/shipments`, `PATCH /admin/shipments/{shipmentId}`) joins them.
- **Webhook mount point**: `moduleWebhookRouters()` + the `webhookRouters` option of `mountCoreMiddleware`
  (opt-in like `moduleRouters`; `createServer()` passes it). Mounted outside the `/store` and `/admin` chains and
  before any JSON body parser: window 7's `paymentsWebhookRouter()` — `POST /webhooks/stripe/:storeCode`, raw
  body, the Stripe signature is the authentication (stale signature → 400 `timestamp_out_of_tolerance`, unknown
  store → 404) and window 8's `shippingWebhookRouter()` — `POST /webhooks/easypost/:storeCode` (HMAC over the
  raw body; no secret → 503 naming the variable). Pending until its export reaches main, one line: window 7's
  `paymentsAdminRouter()` (#126). Both webhook receivers record into `webhook_event` (migration 0140, #187): until
  that migration is on main a correctly signed delivery cannot be stored.
- **Payment seam (additive, pre-approved by the manager for window 7)**: `RefundResult.status` gains
  `'pending'` (`src/lib/payment-seam.ts`) for providers that settle refunds asynchronously; the default
  `manualRefundRequester` passes it through as a pending outcome (return stays `received`, never asked twice).
- **Docs**: `CLAUDE.md` gains the `src/modules/promotions` row and the webhook mount rule; the
  `src/modules/search` row (there since 2.2, #159 part 2) now names merchandising + media and the CLI path.
  Tests: `admin-api.test.ts` +2 (five admin routers answer behind staff auth; the webhook answers without it).

### 2026-09-15 · #214 follow-up (returns dust, throwing requester, release items, #191 shape, docs)

- **Returns — no floor dust across partial returns**: `refundAmountFor` allocates a line total by cumulative
  floor over the line's units (`returned_quantity` before the receipt as the base), so three returns of one unit
  from a 100-minor line refund 33 + 33 + 34; the signature now reads `returned_quantity` from the lines.
- **Returns — a throwing `RefundRequester` is a failed outcome**: `requestRefundFor` runs the requester under
  a savepoint; a throw rolls back to it, keeps the receipt + restock + `return.received`, records
  `{ status: "failed", failure_reason: "requester threw: …", idempotency_key: "return:<id>" }` and a later
  `requestRefundFor` (now exported) retries under the same key. `metadata.refund` carries `idempotency_key`.
- **Inventory — `releaseReservationsForShipment` honours `items`**: per variant the release target is
  `min(consumed, asked)` minus what earlier calls released under the shipment, spent across the variant's
  warehouse rows in canonical order — priority, then code (same call twice = once, larger
  call = the difference, empty `items` = everything still held).
- **Orders — `setFulfillmentStatus({ tx, orderId, status, actor })`**: #191's object shape, exported next to
  the positional `setFulfillmentStatusIn` (kept for window 8's current adapter).
- **Docs**: `CLAUDE.md` `src/jobs` row lists only `abandoned-carts.ts`; window 9's CLI path corrected to
  `src/modules/search/cli/index-products.ts`. Tests: returns +2, inventory +1, orders +1.

### 2026-09-15 · declare `@medusajs/draft-order` (#207)

- `apps/core/package.json` declares `@medusajs/draft-order` at the `@medusajs/medusa` version (2.20.1). Medusa 2.20
  resolves a default plugin set from the app directory, and pnpm's isolated `node_modules` only links direct
  dependencies — without the declaration the built server died in the plugin loader (`Unable to resolve plugin
"@medusajs/draft-order"`) right after the bootstrap check. Verified: `pnpm --filter @platform/core start` reaches
  `GET /health` → 200.

### 2026-09-09 · 2.6 `cart.abandoned` job, lifecycle replay, module docs (issue #108) — Phase 2 core complete

- Cart: `markAbandonedCarts` / `markAllAbandonedCarts` (injected clock; idle active carts with lines → `abandoned`
  - one `cart.abandoned` v1, `email_hash` only; `FOR UPDATE SKIP LOCKED`; empty carts skipped). **Reactivation**:
    a mutation on an abandoned cart flips it back to `active` and restarts the idle clock; a later abandonment is a
    new event; `completed` stays 409. Job `src/jobs/abandoned-carts.ts`: Medusa scheduled job (`config.schedule`
    from `CORE_ABANDONED_CART_CRON`, default hourly; threshold `CORE_ABANDONED_CART_AFTER_HOURS`, default 6) running
    one organization-scoped pass under `MEDUSA_WORKER_MODE = shared | worker`, plus a one-shot CLI.
- `test/lifecycle-replay.test.ts`: place → confirm → capture → shipment created → shipped (reservation consumed
  through window 8's port shape) → delivered → return → received (restock + refund) — one event per transition
  asserted end to end, and the order, return and stock projections folded from the outbox equal the rows; the
  cancel branch (reservations released) and the abandoned branch.
- #191 (window 8's port shapes): `setFulfillmentStatusIn(tx, orderId, status, actor)` (orders),
  `consumeReservationsForShipment` / `releaseReservationsForShipment` (inventory; by order line item, idempotent
  per shipment via the movement reference).
- #179 part 1: catalog `addMedia` / `updateMedia` / `deleteMedia` (positions contiguous, thumbnail = position 0,
  audit + `product.updated` `["media"]`).
- Window 7's gap: the placement failure path's `PaymentProvider.void` now carries `organizationId` / `storeId` /
  `cartId` (per-store credentials without touching the rolled-back transaction); `RefundInput` carries the store
  too. Tested on the manual provider's call log.
- #191: `…InTx(tx, …)` twins of every order marker (`confirmOrderInTx`, `markPayment*InTx`,
  `markShipmentCreatedInTx`, `markShippedInTx`, `markDeliveredInTx`, `markReturnedInTx`, `cancelOrderInTx`) so
  shipping runs them on its own transaction (a shipment insert's `FOR KEY SHARE` on the order row deadlocked the
  client-taking ones); tested with a shipment row inserted in the same transaction.
- Docs: module table complete (cart … returns, jobs), READMEs with the ADR-style decisions, "What is real" jobs row.
- Tests: `abandoned.test.ts` (3), `lifecycle-replay.test.ts` (3), catalog media +1, inventory ports +1.

### 2026-09-08 · 2.5 returns and exchanges (issue #107)

- `src/modules/returns` (new): `requestReturn` (per line ≤ shipped − returned − open requests, 409 otherwise;
  unshipped order 409; `return.requested`), `receiveReturn` in one transaction (received ≤ requested, unreceived
  items dropped; `received`; orders `markReturnedIn` → returned quantities + fulfillment_status; inventory
  `moveStock(reason 'return')` for resellable goods only; `return.received`; the refund through the seam),
  `approveReturn` / `rejectReturn` (support flows, no event), `markReturnRefunded` (window 7 settles a pending
  refund), `linkExchange` (return + linked order, no money coupling), `renderReturn` / `getReturn`, pure
  `projectReturn`. **Refund seam** `RefundRequester` + `setRefundRequester`: the manual default calls
  `PaymentProvider.refund` and returns no id; window 7's requester writes the `refund` row + `refund.*` events and
  returns the id the return stores. Idempotent per return (`return:<id>`, outcome recorded on the row: a retry
  never refunds twice). Amount = received items' share of the line total (floor), shipping excluded; requires a
  captured payment (409 otherwise). Order `payment_status` follows (partially_refunded | refunded).
- Orders: `markReturnedIn`, `movePaymentStatusIn`, `mergeOrderMetadataIn` — transaction-level variants for the
  returns module (no nested transactions while the order row is locked).
- Admin API: `POST /admin/stores/{storeId}/orders/{orderId}/returns` (support) → 201, `POST
/admin/stores/{storeId}/returns/{returnId}/receive` (operations on HQ; the store in the path must be the
  return's → 404) → 200; live suite: createReturn through OpenFGA.
- Wiring batch: `payment.authorized` emitted in `completeCart` next to `order.placed` (#176 part 2);
  `enumParam` / `sortParams` exported from `src/http/index.ts` (#181 part 2). The mount lines (#176 part 1,
  #179 part 2, #181 part 1) land in `src/http/module-routers.ts` as each module's export reaches main.
- Tests: `src/modules/returns/returns.test.ts` (6: request rules, receive + restock + seam once + amount rule +
  replay, full refund, failed/pending + markReturnRefunded + retry never twice, captured-only + rollback after the
  outbox insert, RLS + exchange), `test/admin-api.test.ts` +2, `test/auth-live.test.ts` +1.

### 2026-09-08 · 2.4 inventory: levels per warehouse, reservations at placement, backorders (issue #106)

- `src/modules/inventory` (new): `moveStock` — the only writer of `on_hand` (locked level, append-only
  `stock_movement`, one `stock.moved` v1; negative `on_hand` only through `sale`), `reserveForOrder` — the stock
  check at placement (deterministic lock order variant id → warehouse priority → code; greedy allocation across
  active warehouses; non-backorderable shortfall → 409 `out_of_stock` with full rollback; backorderable reserves
  anyway and `available` goes negative; a reservation is never a movement), `releaseForOrder` (cancel, idempotent),
  `consumeForShipment` (window 8: reservation → `sale` movement per warehouse; over-consumption 409),
  `listInventoryLevels` / `createStockMovement` for the Admin API. Guard: no `UPDATE inventory_level` /
  `INSERT INTO stock_movement` outside the module; the app role cannot UPDATE/DELETE movements (tested).
- Checkout: `reserveForOrder` replaces the advisory re-check at placement; **void on failure** — any throw after a
  successful `authorize` voids the authorisation before the rollback (#174 review; manual provider call log tested).
- Orders: `cancelOrder` releases the order's reservations through its own transition; the wrappers' idempotency
  read now happens under the row lock (#174 review).
- Admin API: `GET /admin/inventory/levels` (with `store_id` → that store; without → `store:*` and the caller's
  visible stores; filters, `below_available`, sort/order), `POST /admin/inventory/movements` (`operations`;
  reasons receipt | adjustment | transfer_in | transfer_out | cycle_count) → 201 `InventoryLevel`; one levels route
  in the live suite.
- Wiring batch (#176 / #179 / #181, manager decision — travels with 2.4): `src/http/module-routers.ts` mounts window 9's
  `merchandisingRouter({ repository: new PgRulesRepository(), indexFor })` (#162 part 3) and window 17's
  `marketingAdminRouter()` (#181 part 1); `completeCart` emits `payment.authorized` v1 next to `order.placed` (#176
  part 2); `enumParam` / `sortParams` exported from `src/http/index.ts` (#181 part 2). Not yet mountable (module not on
  main): `registerPaymentProviders()` (#176 part 1), `mediaRouter()` (#168), `pricingRouter()` + the cart's
  `resolvePrices` call site (#179 parts 2/3); #179 part 1 (catalog media functions) = a later core PR.
- Tests: `src/modules/inventory/inventory.test.ts` (9: movement + event + append-only, greedy allocation, 409 +
  rollback + void, backorder negative, 8 parallel placements on shared variants in shuffled order, last-unit race,
  release/consume, Store availability, admin list/RLS across the shared warehouse, adjust), `test/admin-api.test.ts`
  +2, `test/auth-live.test.ts` +1, guards +1.

### 2026-09-08 · 2.3 order state machine, wrappers for windows 7/8, edits, Admin API order routes (issue #105)

- `src/modules/orders` (new): `transitions.ts` (one map per status field — the README tables are asserted equal),
  `transition(tx, orderId, change)` (locks the row, validates against the tables, applies, writes exactly one
  event: `order.confirmed` / `order.cancelled` / `order.completed` for `status`, `order.updated` with
  `changed_fields` otherwise; illegal → 409 `conflict` `{ field, from, to }`), wrappers `confirmOrder`,
  `markPaymentAuthorized/Captured/Failed/PartiallyRefunded/Refunded`, `markShipmentCreated`, `markShipped`,
  `markDelivered`, `markReturned` (scoped client + ids, idempotent on the target state), `cancelOrder` (only while
  unfulfilled; voids authorised payments through `PaymentProvider.void`, payment row → `cancelled`), order edits
  `decreaseLineQuantity` / `cancelLine` (totals via the cart's `TaxCalculator`, delta on `order.metadata.edits`,
  no money moved; CONTRACT CHANGE #172 filed for the Admin API endpoint), read models (Store order read moved here
  from checkout; Admin `listAdminOrders` with filters / `q` / sort / pagination, `getAdminOrder` with payments,
  refunds, shipments, returns), pure projection `projectOrder` for replay. Guard: no `UPDATE "order"` outside
  the module.
- Admin API routes: `GET /admin/stores/{storeId}/orders` (filters, `q`, `sort`/`order`, `placed_from/to`),
  `GET …/orders/{orderId}`, `POST …/orders/{orderId}/cancel` with the spec's `x-permission` through the real
  `requirePermission`; one order route in the live suite (real token, OpenFGA). `dateParam` in `src/http/query.ts`.
- `src/http/module-routers.ts` + `mountCoreMiddleware({ moduleRouters })`: the named mount point for other
  modules' Admin routers (window 9's `merchandisingRouter`, #162 part 3), after `adminRouter()`.
- Checkout (#165 review fold-ins): `PaymentProvider.void` (manual no-op); `GET /store/orders/{orderId}` → 404 for
  a malformed id or email; idempotency keys are per store — stored as `<store_id>:<key>` because
  `payment.idempotency_key` is UNIQUE table-wide while RLS hides other stores' rows from the replay lookup (the
  new per-store test caught the unique-violation 500 before the fix).
- #159 part 2: window 9's `src/modules/search` row in CLAUDE.md's module table (Algolia index per store, outbox
  sync, `src/jobs/index-products.ts`; reads `product.*` from the outbox).
- Tests: `src/modules/orders/orders.test.ts` (9), `test/admin-api.test.ts` +3, `test/auth-live.test.ts` +1,
  `checkout.test.ts` +1 (per-store key), `store-api.test.ts` (404 on malformed lookups), guards +1.

### 2026-09-08 · 2.2 checkout completion: shipping options, payment session, placement, order read (issue #104)

- `src/modules/checkout` (new): `listShippingOptions` (cart module's `ShippingRateProvider.list`),
  `createPaymentSession` (stored on `cart.payment_session` as the contract shape), `completeCart` — ONE transaction
  on the locked cart: preconditions (400 with the missing fields), totals refreshed, stock re-checked (409
  `out_of_stock`), `PaymentProvider.authorize` (402 `payment_failed`, nothing written), `"order"` (display_id from
  the 0006 store-row trigger — serialises placements per store, never collides), `order_line_item` (exact
  `tax_minor`/`total_minor`), `payment` (carries the `Idempotency-Key` — the idempotency record, no new table),
  `recordAttribution` from `src/lib/attribution.ts`, `order.placed` v1 through `withEvents` (`email_hash` only),
  cart `completed` + `order_id`. Replay with the same key returns the stored order without calling the provider;
  another key on a completed cart → 409 `cart_completed` `{ order_id }`; the same key on another cart → 409
  `conflict`. `getStoreOrder`: customer token (`verifyCustomerToken` + `customer.keycloak_subject`) or guest
  `?email=` (trimmed, case-insensitive); 200 or 404 only. `PaymentProvider` interface + `setPaymentProvider`
  (window 7's Stripe seam, #127) with the built-in `manual` provider (authorises immediately, `client_secret: null`).
- Cart module: `loadCart`, `lockActiveCart`, `loadLines`, `recalculate`, `renderCart`, `assertLinesInStock` and the
  row types are exported for the checkout module (same tables, same transaction).
- Store API routes: `GET /store/carts/{cartId}/shipping-options`, `POST …/payment-session`, `POST …/complete` → 201,
  `GET /store/orders/{orderId}`; the fallback proxy now only covers `/store/customers*`.
- Review nits from #157: `GET /store/products/{handle}?currency=X` → 404 when no variant is priced in X;
  `test/store-fallback.test.ts` proves a body parsed by `express.json` upstream reaches the mock intact.
- Tests: `src/modules/checkout/checkout.test.ts` (10: placement contents, idempotency with the provider called
  once, 402 + rollback-after-outbox with nothing written, 8 concurrent placements → consecutive display ids,
  RLS, order access rule) and `test/store-api.test.ts` +5 (contract replay of every route, guest lookup, no PII
  in log lines).

### 2026-09-08 · 2.1 cart module + `currency` on product reads (issue #103)

- `src/modules/cart` (new): `createCart`, `getCart`, `updateCart`, `addLineItem`, `updateLineItem`,
  `removeLineItem` over `cart` / `cart_line_item` (packages/db 0006) on the store-scoped client — every row carries
  `organization_id` + `store_id`, another store's cart is a 404. Totals recomputed on every change in the same
  transaction (cart row locked): subtotal, discount (0 until window 9's promotions API; codes stored normalised),
  shipping through a `ShippingRateProvider` (default: `shipping_option` table), tax through a `TaxCalculator`
  (default: `tax_rate` table, tax-exclusive prices, per-line `tax_rate_bp` persisted), integer minor units.
  409 `out_of_stock` when a tracked, non-backorderable variant cannot cover the quantity; 409 `cart_completed` for
  mutations on a non-active cart; `metadata` round-trips unchanged (replaced whole on PATCH).
  `setTaxCalculator` / `setShippingRateProvider` are the seams for windows 7 (#127) and 8 (#130).
  **Decision:** carts bypass Medusa's cart module; no Medusa mirror of stores/keys is needed (README "Decisions").
- Store API routes (`src/http/store-routes.ts`): `POST /store/carts`, `GET`/`PATCH /store/carts/{cartId}`,
  `POST /store/carts/{cartId}/line-items`, `PATCH`/`DELETE /store/carts/{cartId}/line-items/{lineItemId}` mounted
  ahead of Medusa and of the fallback proxy; JSON bodies validated against store-api.yaml 0.3.0 (`express.json` on
  `/store/carts` only); `cartId` / `lineItemId` must be uuids (400). Store API 0.3.0 `currency` query on
  `GET /store/products` and `/store/products/{handle}`: one of the store's currencies (`resolveCurrency`), default
  the store default currency, 400 `validation_error` `{ currency: "one of …" }` otherwise; products without a price
  in that currency are not listed. `coreErrorHandler` renders body-parser errors (malformed JSON) as 400
  `validation_error` instead of 500.
- `scripts/db-medusa-migrate.ts` sets `TS_NODE_TRANSPILE_ONLY=1`: Medusa's loaders register ts-node behind tsx and
  ts-node type-checked tsx's transpiled `medusa-config.ts` (TS7006 noise + a reported failure after the migrations
  had succeeded — Integration 1 finding). The script exits 0 again.
- Tests: `src/modules/cart/cart.test.ts` (14) and `test/store-api.test.ts` +9 (currency fixture: USD added to
  brand-a in the test database only; every cart operation replayed and spec-validated; RLS 404; 409s).

## Unreleased — Integration 1 (integration/phase1)

### 2026-09-08 · attribution at placement (`src/lib/attribution.ts`)

- `parseCartAttribution`, `orderMetadataFromCart`, `recordAttribution(tx, …)`: `cart.metadata.attribution` →
  `order.metadata` copy + one `attribution` row per touch (`first`/`last`, migration 0120) + one
  `attribution.recorded` v1 event per row through the outbox, on the placement transaction. Referrers are reduced
  to their origin, values capped at 200 chars, malformed metadata yields no rows (never fails a placement).
  Window 1 calls it from `POST /store/carts/{id}/complete` in Phase 2 task 2.2 (#104). Tests: `test/attribution.test.ts` (8).

### 2026-09-08 · real staff auth, OpenFGA permissions, hq-rbac mounted, Store API fallback

- `src/http/staff-auth.ts`: `KeycloakStaffTokenVerifier` — staff-realm JWT (JWKS, `aud: core-api`) →
  `staff_user` → OpenFGA scope through hq-rbac's `createStaffScopeMiddleware` (`@platform/auth-sdk`); the
  principal carries `scope: StaffScope` (`storeIds`, `organizationRelations`, `scope`) and `stores[]` lists every
  visible store with its direct `role_assignment` relations, so `storeClientFor` / `visibleStoresClientFor` keep
  working. `composeStaffTokenVerifier`: `dev:<subject>` → `DevTokenVerifier` only with `CORE_DEV_TOKENS=1` outside
  production; any other bearer → Keycloak. `src/server.ts` `buildStaffAuth()` builds it by default from
  `KEYCLOAK_URL`, `KEYCLOAK_REALM_STAFF`, `OPENFGA_API_URL`, `OPENFGA_STORE_ID`, `OPENFGA_MODEL_ID`; a missing
  `OPENFGA_STORE_ID` aborts the boot in production and logs a warning locally. Real tokens are the default; dev
  tokens are opt-in.
- `src/http/permissions.ts`: `requirePermission` asks OpenFGA (auth-sdk `can()`, `store:*` via ListObjects) for
  principals with a scope; the `role_assignment` stub stays for dev-token principals. 403 carries
  `details: { relation, object }` for real tokens; OpenFGA unreachable → 503 `internal` (`AppError` gained a
  status override, `fromApiError` maps auth-sdk's `ApiError`).
- `src/http/hq-rbac-adapter.ts`: window 2's `createHqRbac({ pool, fga, onRoleChange }).handle(...)` mounted ahead
  of `adminRouter()` with the principal/scope the middleware resolved (dev-token principals get a synthesised
  scope); `null` → `next()`. `/admin/users*`, `/admin/audit-log`, `/admin/finance/ping` are live.
- `src/http/store-fallback.ts` + `CORE_STORE_API_FALLBACK=1` (explicit opt-in, same pattern as `CORE_DEV_TOKENS`) with `CORE_STORE_API_FALLBACK_URL`; refused unconditionally in production before either variable is read (owner requirement, Int 1 review):
  every `/store/*` request the four real routes do not answer is proxied verbatim to the Prism mock with Node's
  `fetch`; one log line per request (method + path). `mountCoreMiddleware(app, verifier?, { fga, onRoleChange,
storeApiFallbackUrl })`.
- Tests: `test/auth-live.test.ts` (real Keycloak tokens, throw-away OpenFGA store; skips without the stack) and
  `test/store-fallback.test.ts` (local http server as the mock, production refusal). Existing dev-token suites
  unchanged and green.
- Known blocker for `pnpm dev` (not for tests): `@platform/auth-sdk`'s export map has no `default`/`require`
  condition, so the CommonJS core cannot `require()` it (`ERR_PACKAGE_PATH_NOT_EXPORTED`) — needs the same
  one-line change `@platform/db` got in #40.

## Unreleased — Phase 1 (window 1, contracts-v0.2)

### 2026-09-07 · customer PII gate proven for window 1 (contracts 0.2.1, issue #77)

- `test/admin-api.test.ts`: the frozen spec gates `listCustomers` / `getCustomer` / `updateCustomer` with
  `support` (not `viewer`); an `analyst` gets **403** on a route carrying that permission while keeping the
  viewer-gated aggregates (products) — and `hasPermission` denies `analyst` `support` on every store, including
  `store:*`. The customers routes themselves belong to window 13 and stay on the Prism mock in Phase 1; the probe
  route mounts the spec permission on our guard so the gate is proven for everything window 1 owns.

### 2026-09-07 · follow-up — `sort` / `order` on Admin API list handlers (contracts 0.2.0)

- `GET /admin/stores` (`sort`: code | name | status | created_at, default `created_at`) and
  `GET /admin/stores/{storeId}/products` (`sort`: title | handle | status | created_at | updated_at, default
  `updated_at`) accept `order` (asc | desc, default desc, ignored unless `sort` is present) — the only two list
  operations window 1 owns that gained the parameters. Unknown values → 400 `validation_error` with details.
  ORDER BY columns are whitelisted per enum value.

### 2026-09-07 · task 1.9 — READMEs, CLAUDE.md, tests green (issue #9)

- READMEs for `src/http` and `src/lib`; every module folder now has `index.ts`, `README.md` (purpose, public API,
  events, permissions, how to test) and tests. CLAUDE.md lists the modules in a table with the exact run/test
  commands (incl. building workspace packages before package-local typecheck/test).
- Verified on the merged `main`: typecheck clean, lint clean, 65 tests green (55 core + window 2's hq-rbac), CI
  `unit` job runs them through `pnpm test`.

### 2026-09-06 · task 1.8 — bootstrap verifier (issue #8, re-scoped) + ts-node (#60)

- `src/bootstrap/verify.ts` + `pnpm --filter @platform/core bootstrap`: read-only readiness checks (our tables,
  organization, every store has an active channel / live publishable key / default price list, seeded keys resolve
  through the tenant layer, Medusa schema + link tables migrated); exit 1 with a fix per finding. Runs at server
  start too; `CORE_BOOTSTRAP_STRICT=1` aborts the boot when not ready. No Medusa-side rows (deferred to Phase 2).
- `ts-node` devDependency and a build-tolerant `medusa-config.ts` (loads the root `.env`, loud placeholders instead
  of throwing) so `pnpm --filter @platform/core build` works on a clean checkout (#60).

### 2026-09-05 · fold-back onto `core/phase1` (tasks 1.2–1.7 in one PR)

- Static imports of `@platform/db` / `@platform/events` (the `default` export condition landed on main, #40);
  the dynamic `import()` shims in `src/lib/db.ts`, `src/outbox/with-events.ts` and `scripts/db-medusa-migrate.ts`
  are gone.
- Dev tokens are an explicit opt-in: `CORE_DEV_TOKENS=1`, and never in production (`NODE_ENV=production` refuses
  before the flag is consulted).
- `requirePermission(relation, objectFactory)` is now a route middleware with the `@platform/auth-sdk` signature;
  `can(principal, relation, object)` / `assertPermission` back it. Admin routes chain `permission(op)` → `body(op)`.
- `@platform/auth-sdk` and `@platform/db` are workspace dependencies (#48); contracts 0.2.0 (additive sort/order
  params, implemented in a follow-up task).

### 2026-09-05 · task 1.7 — Admin API routes with x-permission checks (issue #7)

- `src/http/admin-routes.ts` (`adminRouter`, mounted ahead of Medusa): `/admin/me`, stores (list/create/get/patch),
  domains, sales channels, api keys, warehouses, legal entities, categories, products (list/create/get/patch/
  archive/publish), variants (create/patch). Handler order: body validation → permission → scoped client → module.
- `src/http/openapi.ts`: loads the frozen `admin-api.yaml` at runtime (`yaml`, `ajv`, `ajv-formats` are runtime
  deps now) — request bodies validated against each operation's `requestBody` schema (400 `validation_error` with
  per-field `details`), `x-permission` read from the same document.
- `src/http/permissions.ts`: `requirePermission(principal, relation, object)` — Phase 1 stub over
  `role_assignment` following ADR 0002 (`@platform/auth-sdk` drops in behind the signature).
- `src/http/query.ts` shared query helpers; registry `listWarehouses` / `listLegalEntities`.
- `@platform/auth-sdk` added as a workspace dependency (issue #48).
- `test/admin-api.test.ts`: 6 cases on the seeded DB — `/admin/me` relations, finance 403 on product create,
  store-staff 403 on store create and 201 on product create, 400 details, 404/400 ids, domains/channels/keys,
  warehouses/legal entities by role, archive needs store_admin; responses validated against `admin-api.yaml`.

### 2026-09-05 · task 1.6 — Store API routes (issue #6)

- `src/http/store-routes.ts` + `mountStoreRoutes` (mounted by `mountCoreMiddleware` ahead of Medusa): `GET /store`
  (store, currencies, locales, the key's sales channel), `GET /store/categories`, `GET /store/products` (`q`,
  `category` incl. children, `tag`, `sort`, `page`, `limit`; 400 `validation_error` on bad params),
  `GET /store/products/{handle}` (404 outside the store). Prices in the store default currency
  (`StoreContext.defaultCurrency`).
- `test/helpers/openapi.ts`: Ajv 2020 validator over the frozen `store-api.yaml` components; `test/store-api.test.ts`
  replays the Phase 0 contract requests and validates every response (`yaml`, `ajv`, `ajv-formats` dev deps).

### 2026-09-05 · task 1.5 — outbox helper as a structural guarantee (issue #5)

- `src/outbox/index.ts` public API (`withEvents`, `buildEvent`, `eventActor`, `InvalidEventError`), README with the
  four guarantees; modules import the helper through the index only (guard test).
- `outbox.test.ts`: throw after the insert → no outbox row and no state change; schema-invalid envelope → clear
  `InvalidEventError`, nothing committed; every envelope validated before any insert; create → publish yields
  exactly `product.updated` then `product.published` (`store_id`, `version 1`, `published_at NULL`); headers shape.
- `eslint.config.mjs`: `no-restricted-syntax` — any `INSERT INTO outbox` in a template literal or string outside
  `src/outbox/**` is a lint error (in addition to `test/guards.test.ts`).

### 2026-09-05 · task 1.4 — catalog module (issue #4)

- `src/modules/catalog`: categories (tree), products (create/update/publish/archive), options, variants (unique
  `sku`, options validated against the product's options, prices written to the default list per currency), media;
  Admin API shapes with prices and inventory per variant. Events `product.updated` / `product.published` /
  `product.archived` through `withEvents`; `audit_log` on every mutation.
- Store read model: `listStoreProducts` (published only, lowest default-list price in the requested currency,
  category filter includes descendants, tag, ILIKE `q` stub, sort), `getStoreProduct` (variants with `price`,
  `compare_at_price`, `in_stock`, `available_quantity` over active warehouses), `listStoreCategories`.
- Tests: 9 cases on a fully seeded throwaway database (brand-a lists 200 products, 0 available → `in_stock:false`,
  create → publish event order, archive event, 409s, scope).

### 2026-09-05 · task 1.3 — tenant context middleware, RLS proven through HTTP (issue #3)

- `src/http/`: `requestIdMiddleware` (X-Request-Id in/out), `storeContextMiddleware` (`X-Publishable-Key` →
  `store_api_key` → store-scoped client on `req.tenant`; missing/unknown/revoked → 401), `staffAuthMiddleware`
  (bearer token → `staff_user` → `role_assignment` → `req.principal`; Phase 1 `DevTokenVerifier` accepts
  `dev:<keycloak_subject>` outside production only), `storeClientFor` / `organizationClientFor` /
  `visibleStoresClientFor` (403 outside scope), `coreErrorHandler` + `handle()` rendering `AppError` as the
  contract `Error`. `mountCoreMiddleware(app)` is what `src/server.ts` mounts ahead of Medusa.
- `eslint.config.mjs` + `lint` script: `no-restricted-imports` on `pg` outside `src/lib/db.ts`; `test/guards.test.ts`
  greps for `pg` imports and `INSERT INTO outbox` outside their owners.
- `test/tenant-http.test.ts`: seeded throwaway database, the real middleware chain on a bare Express app — brand-a
  key never returns brand-b rows, brand-b key gets 404 on a brand-a id, 401s, store-staff 403 on brand-b, owner 200.
- `initDb({ connectionString })` for tests; `dbModule()` exposes `SEED_IDS`; `CORE_ORGANIZATION_ID` env (default
  seeded HQ) selects the organization the key/user lookups run under.

### 2026-09-05 · task 1.2 — registry module (issue #2)

- `src/modules/registry`: stores (list/get/create/update), domains (one primary), locales/currencies (one default,
  mirrored on the store), sales channels, API keys (plain key returned once, sha256 stored) over the frozen 0003
  schema. Every mutation: one transaction with `audit_log` and, for stores, `store.created` / `store.updated`.
- `src/outbox/with-events.ts`: first cut of `withEvents(tx, events[])` (schema validation, same-transaction
  insert; hardened in task 1.5). `src/lib/audit.ts` (`writeAudit`, Phase 1 stub for the auth-sdk helper),
  `src/lib/errors.ts` (`AppError` with contract codes, pg unique/FK violation mapping).
- Tests: 9 registry cases on a throwaway database as `platform_app` (RLS), incl. rollback on an invalid event.

### 2026-09-04 · task 1.1 — Medusa 2 boots against the Phase 0 stack (issue #1)

- Medusa 2.20.1 project: `medusa-config.ts` (schema `medusa`, `DATABASE_URL_APP`, Redis cache + event bus,
  admin dashboard off), CommonJS tsconfig (`module: NodeNext`), Vitest config.
- `src/server.ts`: Express app with `/health` and the `X-Publishable-Key` → `x-publishable-api-key` alias mounted
  ahead of Medusa's loaders; graceful shutdown.
- `src/lib/db.ts`: the single pool (`platform_app`) and `tenantClient` / `organizationClient` from `@platform/db`.
- `scripts/db-medusa-migrate.ts`: role `medusa_owner` + schema `medusa` + default privileges, Medusa migrations
  as that role (in-process), catch-up grants for `platform_app`. `search_path` pinned via `databaseDriverOptions`.
- README (two schemas, module layout, how a module gets a tenant client), CLAUDE.md run/test commands.

## 0.1.0 — 2026-09-04

- Scaffold created by the main window (Phase 0).
