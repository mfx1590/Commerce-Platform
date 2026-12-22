# Changelog — @platform/db

## 0.3.26 — 2026-12-06

(On top of 0.3.25 — migration 0209, PR #932 — which this branch has merged in.)

- `0210_updated_at_precondition.sql` (#975): `updated_at` becomes a usable update precondition.
  - `store`, `shipping_option`, `campaign`, `segment` and `product_feed` store it as `timestamptz(3)` — the
    millisecond precision the API renders — so "the row's `updated_at` equals the value the client read" is a plain
    equality. Existing values round to the nearest millisecond.
  - `app.set_updated_at()` now writes `greatest(now(), OLD.updated_at + 1 ms)` on UPDATE: **`updated_at` is strictly
    increasing per row on every table that has the trigger.** Two updates in one transaction, or in two transactions
    that started in the same millisecond, no longer leave the same value. A row written several times at once can
    therefore run a few milliseconds ahead of the clock.
  - The `store` trigger skips an update that moves `next_order_number`: taking an order number (one `UPDATE store`
    per order placed, 0006) is not an edit of the store. Before, a store's `updated_at` moved with every order.
- `0211_store_settings_cleanup.sql` (#969, #972): in every store, `settings.support_refund_limit_minor` — a stored
  non-negative integer n becomes `{ <default_currency>: n }`, any other value that is not already a map becomes `{}`
  (present and empty: it refuses every support refund; never "absent", which means no ceiling) — and
  `settings.shipping.services` is removed. No store's `updated_at` moves.
- `0212_order_cancel_reason_code.sql` (#922): `"order".cancel_reason_code` (CHECK: customer_request, payment_failed,
  fraud, out_of_stock, duplicate, other); `cancel_reason` is from now on the optional note. Existing cancelled orders:
  the exact Stripe-webhook text (`payment_intent.canceled at stripe`, optionally ` (<stripe reason>)`) becomes
  `payment_failed` with Stripe's reason as the note; everything else `other` with the text trimmed and cut to 500
  characters (blank = no note). **Edited in place after the review (applied only to throwaway databases):** an order
  whose customer is `erased` keeps the code and NO text, of either kind — erasure never runs again for them. The
  backfill reads `customer`, so FORCE is lifted and restored on `customer` as well as `"order"`; the test covers an
  erased and a registered customer's order as the NOBYPASSRLS role.
- 0211 and 0212 follow the managed-Postgres backfill rule (FORCE lifted and restored in the file, `set_updated_at`
  disabled while they run). `test/managed-postgres-migrations.test.ts` +1 case (11): all three as the NOBYPASSRLS
  role over three stores of two organizations — rounding, the settings rewrite, the codes, a JSON round-trip of
  `updated_at` used as a precondition, two updates in one transaction, an order placed without moving the store.

## 0.3.25 — 2026-12-04

- `0209_refund_provider_refund_unique.sql` (#918, review of PR #932): a partial UNIQUE index
  `refund_provider_refund_id_key` on `refund (provider_refund_id) WHERE provider_refund_id IS NOT NULL` — one row per
  provider refund, the backstop under the refund use case and the refund reconciliation (both look a row up by that id
  before writing). Rows without a provider id stay outside it. The migration FAILS, changing nothing, on a database
  that already holds two rows with one `provider_refund_id`: until this version the built-in `manual` provider returned
  one refund id per PAYMENT, so two refunds of one manual payment share an id. Such rows are settled by hand first; a
  migration does not pick which refund row is the real one.

## 0.3.24 — 2026-11-13

- Seed (#832): brand D — `brand-d` "Brand D", legal entity "Brand D K.K." (JP), JPY (zero-decimal: the minor unit is the
  yen), `ja-JP` only, JP, Asia/Tokyo, JCT 10%, ships JP; `SEED_IDS.legalEntities.brandD` …0014, `stores.brandD` …0034,
  `publishableKeys.brandD` (the dev-key shape of A–C). Whole yen: shipping standard ¥990 / express ¥1,980 (per-store
  `shippingMinor`; A–C keep 499 / 999), product 1 at ¥1,980; theme `{}` as the wizard's store has it. Each store keeps its
  own RNG, so A–C's rows are unchanged (the test pins their price and shipping digests to the 0.3.23 seed).
- Seed: a store whose CODE already exists under another id (brand-d onboarded through the wizard on a shared dev
  database) is skipped entirely — legal entity, store, key, domain, locale, currency, channel, tax, shipping,
  promotions, catalogue and stock — with one log line; the existing store is never updated or deleted. Before, `bulk`'s
  untargeted `ON CONFLICT DO NOTHING` dropped the store row on `UNIQUE (organization_id, code)` and the next per-store
  row failed on `store_domain_store_id_fkey`, failing the seed for every window.

## 0.3.23 — 2026-11-09

- `0208_outbox_lag_owner_role.sql` (#737): `app.outbox_lag()` returns the true backlog on managed Postgres. It is SECURITY DEFINER and relied on its owner bypassing RLS; there the owner is NOBYPASSRLS and the outbox is FORCE RLS, so it returned 0 rows and the outbox-lag panel showed "no lag". The function is now owned by the new role `platform_outbox_lag` (NOLOGIN NOINHERIT NOBYPASSRLS, no members), which has column SELECT on `outbox (organization_id, store_id, topic, occurred_at, published_at, attempts)`, USAGE on schema `app`, and one policy `outbox_lag_read FOR SELECT TO platform_outbox_lag USING (published_at IS NULL)`. Body, result shape and the `platform_metrics` grant are unchanged; FORCE RLS stays on. `platform_app` loses EXECUTE on the function (cross-organization aggregate; the relay stopped using it in #751). README: "A read across every organization".
- 0190: comment-only fix of the stale "function-level SET is restored" note (#736 review; the runner keys on the file name only, so no database re-reads it).
- `test/managed-postgres-migrations.test.ts` (10 cases, +2): outbox_lag() as `platform_metrics` with unpublished rows in two stores and the organization level of one organization and a store of a second one (count, oldest age, max attempts; a published row ignored; the migrator still sees no outbox row; owner and EXECUTE grants pinned) — returned `[]` before 0208; and the error path of `app.link_customer_identity` for a store session and an out-of-scope customer under a SAVEPOINT (42501, then `app.scope` is `store` again).

## 0.3.22 — 2026-11-06

- Migrations run on managed Postgres (#497). The migration role there (RDS, Neon) owns every object but is neither superuser nor BYPASSRLS; locally it is the docker superuser, which hid two failures. (1) Postgres 15+ refuses a function-level `SET app.scope` clause (a placeholder parameter) to a non-superuser: 0190, 0191, 0196 and 0197 failed at CREATE FUNCTION (42501). The five functions now set the scope in the body with `set_config(..., true)` and restore it before every return (an error aborts the (sub)transaction, which reverts it — the clause's guarantee). (2) Under FORCE ROW LEVEL SECURITY the owner obeys the policies, and a migration has no tenant context, so the backfills saw zero rows: 0190 mapped no variant (silently), 0191's NOT NULL then failed, 0194 wrote no consent row (silently). Each backfill now lifts FORCE on the tables it touches for its own transaction only and restores it in the same file. Applied migrations were edited in place: the runner keys on the file name only (no checksum), so an already-migrated database never reads them again; new `0207_scope_without_set_clause.sql` re-creates the four functions as the edited files define them, so every database converges on the same definitions. No data change, behaviour unchanged. No catch-up backfill is needed: no database ever ran 0190–0194 as a non-bypass role (it could not get past 0190).
- Runner: `migrate()` refuses to commit a migration that leaves a table in schema public with row-level security enabled but not forced. New optional `migrate(pool, dirs, { before })` applies only migrations sorting before a name (tests that seed mid-history); type `MigrateOptions`.
- New test `test/managed-postgres-migrations.test.ts` (8 cases): migrates a throwaway database as a NOSUPERUSER NOBYPASSRLS owner role, with three stores in two organizations seeded before 0190; every backfilled column is populated for every store, FORCE is on for every RLS table at the end (pg_class.relforcerowsecurity), no function carries an `app.*` SET clause, and the variant trigger works for a store session. README: "Migrations on managed Postgres".

## 0.3.21 — 2026-11-01

- `0206_ai_org_scope_qa_feedback.sql` (#606 BI Q&A; CONTRACT CHANGE #668, REQUEST #669 to packages/ai; manager landing on `integration/phase5-606-contract`). `ai_call_audit`: `store_id` NULLable (NULL = an organization-scope call, an HQ question charged to the organization's budget); new `conversation_id uuid NULL`, `step integer NULL` (CHECK ≥ 0; CHECK `(conversation_id IS NULL) = (step IS NULL)`), `tool_names text[] NOT NULL DEFAULT '{}'` (the tool calls a step asked for, names only); purpose CHECK gains `analysis`, outcome CHECK gains `tool_loop_cap`; indexes (organization_id, conversation_id) and non-unique (conversation_id, step) WHERE conversation_id IS NOT NULL. Existing rows read NULL / NULL / '{}'. RLS re-applied as kind `store_nullable` (store rows unchanged; NULL-store rows for organization scope of that organization only, reads and inserts). Still append-only. New `ai_qa_feedback` (thumbs `up` | `down` per conversation and asker, no free text; `store_id` NULL = an HQ question): RLS kind `store_nullable`, UPDATE and DELETE revoked from platform_app (the newest row is the rating), index (organization_id, conversation_id, actor_id, created_at DESC). New test `test/ai-org-scope.test.ts` (13 cases).

## 0.3.20 — 2026-10-31

- `0205_ai_call_audit.sql` (CONTRACT CHANGE #605, window 14, D8; manager landing on `integration/phase5-ai`): `ai_call_audit`, one row per packages/ai gateway call attempt, including the gateway's own refusals before any network call. Never the content: template id + version, `input_sha256` of the REDACTED rendered input (CHECK lower-case 64-hex), redaction count, requested and served model, token counts (CHECK ≥ 0), `cost_estimate_micro_usd` bigint, latency, `outcome` (ok | refused | max_tokens | error | disabled | over_budget | rate_limited | denied_field), error class only. RLS kind `store`; append-only for platform_app (UPDATE and DELETE revoked; SELECT/INSERT from 0009's default privileges). Indexes (store_id, created_at) and (organization_id, created_at). New test `test/ai-call-audit.test.ts` (5 cases).

## 0.3.19 — 2026-10-26

- `0204_product_recommendation.sql` (CONTRACT CHANGE #607, window 9, P5.8; manager landing): `product_recommendation` (RLS kind `store`, no UPDATE grant for the app role; the `index-recommendations` job rewrites per (store, kind, window_days) with DELETE + INSERT in one transaction). `product_id IS NULL` = the store-wide popular list (`window_days` 7 or 30); `bought_together` rows are anchored with `window_days = 0`; `score` is a lift ratio for pairs and a unit count for popular. `UNIQUE NULLS NOT DISTINCT (store_id, kind, window_days, product_id, related_product_id)`. Manager amendment: composite foreign keys `(store_id, product_id)` and `(store_id, related_product_id)` → `product (store_id, id)` (new unique index `product_store_id_id_key`), so a recommendation can never point at another store's product.

## 0.3.18 — 2026-10-24

- `@platform/db/testing` `createTestDatabase`: the migration of a new test database runs under `pg_advisory_lock` held on a connection to the BASE database (advisory locks are per database). Migration 0001 creates the cluster-wide roles check-then-create, so two packages creating test databases at the same moment (turbo runs them in parallel) could both pass the check and one failed with 23505 on pg_authid_rolname_index (CI on PR #590). The applied migration is unchanged. New test: four databases created in parallel all migrate. Manager fix.

## 0.3.17 — 2026-10-23

- `0203_accounting_ledger.sql` (CONTRACT CHANGE #558, window 15 #548/#549; Fable review CHANGES on rev 2, rev 3 landed): `ledger_account` (chart per legal entity), `accounting_order` / `accounting_order_line` (the accounting service's own order projection), `accounting_parked_event` (out-of-order events parked until their order arrives), `accounting_payment` / `accounting_refund` (provider ids for payout matching), `psp_payout` / `psp_payout_line`; `ledger_entry` journal CHECK gains `bank`, trial-balance + unposted indexes, `store_id` NULLable (legal-entity-level lines: payouts, bank). Every accounting table incl. `ledger_entry` is RLS `organization_only` (store admins never see accounting). Immutability in SQL: `ledger_entry` no DELETE and UPDATE only on (posted_to_erp_at, erp_reference, updated_at); no DELETE on ledger_account, psp_payout_line, accounting_payment, accounting_refund. Manager landing.

## 0.3.16 — 2026-10-23

- `0202_consumer_processed.sql` (manager decision, Phase 4 wave 2 kickoff #548 / #553): the shared processed store of every bus consumer on the events-v1 SDK (`createPgProcessedStore(q, 'consumer_processed')`) — PK (group_id, outbox_id), `organization_id` DEFAULT `app.current_organization_id()` (the SDK insert names only the pair), `processed_at`, group_id CHECK `^[a-z][a-z0-9_.-]*; RLS kind `organization_only`; UPDATE revoked from platform_app (DELETE kept for a consumer rebuilt from scratch). No personal data. Manager landing.

## 0.3.15 — 2026-10-20

- `0201_tax_rate_identity_unique.sql` (CONTRACT CHANGE #522, window 1 #520; contracts-v0.4.26): unique index `tax_rate_identity_key` on `tax_rate (store_id, country, region, product_category_id) NULLS NOT DISTINCT` — one row per (country, region, category) per store; `region` and `product_category_id` are nullable, so a plain UNIQUE would let two country-wide rows through. The core maps the 23505 on this index to 409 `conflict` (`details.tax_rate_id`). No data change (the dev data has no duplicates). Manager landing.
- Seed: brand A gains tax rows DE 1900 (`VAT 19%`), BE 2100 (`VAT 21%`) and FR 2000 (`VAT 20%`) next to NL 2100, one per shipping country, so seeded brand A passes the new `tax_rates` activation prerequisite and its orders to those countries are taxed. Deterministic ids (`seedId(1, KIND.tax, 2..4)`; NL keeps `n = 1`), `ON CONFLICT DO NOTHING` as every seed row. `StoreDef.taxRate` became `taxRates` (the home-country row first).

## 0.3.14 — 2026-10-19

- `0198_notification_delivery_kind.sql` (CONTRACT CHANGE #511, window 17 #499): `notification_delivery.kind`'s CHECK gains `export_ready` (form b: the database keeps the closed list; each new email kind lands with its event). No data change. Manager landing.

## 0.3.13 — 2026-10-19

- `0199_customer_erasure_claim.sql` (CONTRACT CHANGE #512, window 2 #483): one row per settled `customer.erased` outbox event — event_id UNIQUE (the replay guard: Keycloak is never called again for a settled event), event_seq, customer_id, outcome (nothing_to_delete | kept_live_elsewhere | deleted | already_gone), live_rows; store RLS; written once (UPDATE and DELETE revoked from platform_app). No personal data. Manager landing.

## 0.3.12 — 2026-10-19

- `0197_customer_identity_link_lock_order.sql`: `app.link_customer_identity` takes the guest merge's locks in one order — the guest's customer rows first (`FOR UPDATE SKIP LOCKED`), the identity second; a guest whose rows another transaction holds is left to that transaction (contention = no merge, #504). Fixes the 40P01 deadlock main's unit job hit at ebb203f on the concurrent guest-merge test. The re-point also filters `organization_id`. Manager fix.

## 0.1.0 — 2026-09-04

- Scaffold created by the main window (Phase 0).

## 0.1.0 — 2026-09-04 (Phase 0 step 4)

- Migrations 0001–0009: app schema + context functions, organization level, store registry, catalog/pricing, customers, cart/orders/payments/shipments/returns, inventory, ledger, RLS policies + grants.
- `createTenantClient` / `createOrganizationClient` (transaction-local context via set_config), `migrate`, `createPool`, `SEED_IDS`.
- `@platform/db/testing` → `createTestDatabase()`; test/rls.test.ts proves store isolation for the platform_app role (10 cases).

## 0.1.1 — 2026-09-07

- Migration 0110: `app.outbox_lag()` (SECURITY DEFINER, pinned search_path, aggregates only) and the read-only `platform_metrics` role with EXECUTE on it and nothing else. Unblocks the observability outbox-lag panel (infra 2.5) without exposing event payloads or bypassing RLS.

## 0.2.0 — 2026-09-08 (Integration 1, contracts-v0.3)

- Migration 0120: marketing tables per docs/marketing-scope.md — `campaign`, `segment` (organization-level, `store_id NULL` = template, RLS kind `store_nullable`), `segment_member`, `product_feed`, `attribution` (UNIQUE `(order_id, touch)`, written by the core at placement), `referral_program`, `referral`, `review` (rating CHECK 1–5). CHECK constraints on every enum, FKs to store/order/cart/customer/product/promotion/order_line_item/staff_user, `(store_id, …)` indexes, `set_updated_at` triggers. Grants come from 0009's default privileges (no sequences).
- test/rls.test.ts: two marketing cases — store A never sees store B's campaign/attribution rows (and cannot insert for B); segment templates are visible only in organization scope and cannot be created from store scope (12 cases).

## 0.2.1 — 2026-09-08 (CONTRACT CHANGE #162, search merchandising)

- Migration 0130: `merchandising_rule` — pin / boost / bury per category or search query, one row per `(store_id, scope_type, scope_key)` (UNIQUE), `category_id` FK product_category required exactly when `scope_type = category` (CHECK), `pins`/`boosts`/`buries` jsonb arrays (CHECK), `enabled`, `starts_at`/`ends_at` window, `published_at`; RLS kind `store`, `set_updated_at` trigger, grants from 0009's default privileges. The SQL is the proposal from #162 verbatim (window 9 proved it against its throwaway database); the search module now relies on the migration instead of applying the file itself.
- test/rls.test.ts: one merchandising case — store A sees only its own rules, cannot insert for B, the per-scope UNIQUE and the category CHECK hold (13 cases).

## 0.2.2 — 2026-09-14 (CONTRACT CHANGE #189, promotions buy_x_get_y; contracts-v0.4.1)

- Migration 0150: `promotion.type` CHECK widened to `percentage | fixed_amount | free_shipping | buy_x_get_y` — the one db statement of #189 verbatim (window 9 proved it on its throwaway database as its `proposed/0131`; 0140 stays reserved for #187 webhook_event). `stackable` / `exclusive` and the buy-X-get-Y numbers live inside the existing `rules` jsonb column: no new columns. The promotions module now relies on the migration instead of applying the file itself.
- test/rls.test.ts: one promotion case — `buy_x_get_y` inserts, an unknown type is still refused by `promotion_type_check`, store A cannot insert for B (14 cases).

## 0.3.0 — 2026-09-19 (CONTRACT CHANGE #187, webhook_event; contracts-v0.4.2)

- Migration 0140: `webhook_event` — one row per delivered provider webhook (Stripe #125, carrier tracking #131), exactly-once via `UNIQUE (provider, provider_event_id)` (intentionally NOT per store: the same delivery routed to two store endpoints still processes once). `payload` is the consumer's REDACTED extract (never an address, email or name), `payload_hash` the sha256 of the raw body; `occurred_at` nullable provider time kept separate from `received_at`; `status` lifecycle received → processed | skipped | failed with a partial index for retry listings. RLS kind `store`, `set_updated_at` trigger. The SQL is #187's proposal verbatim (both consumers proved it byte-identical on their throwaway databases); the payments and shipping modules now rely on the migration instead of applying their `proposed/` copies.
- test/rls.test.ts: one webhook_event case — store A's rows invisible to B, insert-for-B refused, duplicate `(provider, provider_event_id)` conflicts (15 cases).

## 0.3.1 — 2026-09-19 (CONTRACT CHANGE #225, shipment pick/pack; contracts-v0.4.3)

- Migration 0160: `shipment.status` CHECK widened to include `picking` and `packed` — the one db statement of #225 verbatim (window 8 proved it on its throwaway databases as its `proposed/` copy). No new column: the pick/pack lifecycle is `shipment.status` itself; `shipment.metadata.fulfillment` keeps only the 3PL reference. Forward-only state machine (skips legal, backwards refused) lives in the fulfillment module.
- test/rls.test.ts: pins the widened constraint definition (16 cases).

## 0.3.2 — 2026-09-20 (CONTRACT CHANGE #244, cart recovery; contracts-v0.4.5)

- Migration 0170: `cart_recovery` (one row per abandoned cart — `UNIQUE (cart_id)` is the replay guard; `token_hash` only, `UNIQUE`, plaintext never stored; `token_expires_at`; `status` pending → redeemed → recovered with `(status='recovered') = (recovered_at IS NOT NULL)`; deliberately NO cross-clock CHECK per the #244 correction — db now() vs an app timestamp breaks on ordinary skew) and `marketing_cursor` (one row per (store, consumer); a durable outbox position instead of one hidden in an external store). Both RLS `store`, `set_updated_at` triggers. The SQL is window 17's proven proposed copy verbatim.
- test/rls.test.ts: marketing_cursor isolation + per-(store,name) UNIQUE, and a cart_recovery constraint-pinning case incl. the absent cross-clock CHECK (18 cases).

## 0.3.2 — seed, 2026-10-06 (no migration, schema version unchanged; window 1 via PR, #350 / #358)

- Seed: every seeded store's `settings` gains `payment: { invoice_allowed: true }`, so `GET /store` offers
  `invoice` (the manual provider) locally — Store API 0.5.4 `Store.payment.methods`. Absent = false, which is
  what a production store gets until someone sets it. `seed` is `ON CONFLICT DO NOTHING`: an existing database
  keeps its rows; set the key by hand there (`UPDATE store SET settings = settings || '{"payment": {"invoice_allowed": true}}'`).

## 0.3.2 — tooling, 2026-10-04 (no migration, schema version unchanged)

- `topUpStock(pool, { floor })` and `pnpm --filter @platform/db top-up-stock [floor]` (default 25): local development only. Test journeys place real
  orders against the shared seed and a placed order keeps its units reserved, so variants run out; `seed` is `ON CONFLICT DO NOTHING` and cannot
  restore them. The top-up raises `on_hand` on every seeded-store level whose `available` is below the floor and writes the same delta to
  `stock_movement` (`adjustment`, note `seed top-up`) in one transaction; reservations are untouched. The CLI refuses a non-loopback database host.
- test/seed.test.ts: one case (drained level, ledger equals the raise, idempotent second run, invalid floor).

## 0.3.3 — 2026-10-07 (CONTRACT CHANGE #393, notification delivery; window 17, #360)

- Migration 0180: `notification_delivery` — one row per outbox event the notifications worker has claimed; `UNIQUE (event_id)` is the exactly-once guard (a re-delivered `order.placed` / `shipment.shipped`, a reset cursor or a re-run from an older position sends nothing). `event_seq` orders attempts; `kind` CHECK `order_confirmation | shipment_shipped`; `status` pending → sent | failed | skipped with `(status='sent') = (sent_at IS NOT NULL)`; `attempts >= 0`; `last_error` is a short provider label only. Deliberately NO recipient column: the address is read from `"order"` at send time and goes to the transport only. RLS kind `store` (forced, `tenant_isolation` policy via `app.apply_rls`, same as 0140/0170), `set_updated_at` trigger, grants from 0009's default privileges. The SQL is #393's proposal verbatim (only the header's first line changed from PROPOSED to landed); the worker's cursor stays a `marketing_cursor` row (0170) named `notifications`.
- test/rls.test.ts: notification_delivery isolation (same-store read/update allowed, cross-store read/update/insert/move refused, organization scope sees both stores, foreign organization sees none, duplicate `event_id` conflicts, sent/sent_at CHECK) and a no-recipient-column pin (20 cases).

## 0.3.4 — 2026-10-12 (CONTRACT CHANGE #453, shared stock pool step 1 of 2; window 11, #435)

- Migration 0190 (EXPAND — nothing reads the new column yet): `stock_item`, the organization-level thing that lies on a shelf (`UNIQUE (organization_id, sku)`), and a nullable `product_variant.stock_item_id`, backfilled 1:1 by `app.backfill_stock_items()` (never an automatic merge; the item's sku is the variant's when unique in the organization, else `<store code>:<sku>`). `inventory_level`, `reservation` and `stock_movement` stay keyed by variant until 0191, which lands together with the inventory module's rewrite.
- `app.apply_rls` gains three kinds; the four existing ones are unchanged. `pool_self` (stock_item) and `pool` (rows carrying `stock_item_id`, used from 0191): organization scope sees every row, a store-scoped session only the rows of an item one of its own stores' variants maps. `pool_ledger` (stock_movement, from 0191) adds the attribution check: a store session reads and writes only movements attributed to its own stores.
- The mapping is the key to the pool, so it is guarded in the database from the migration the column is born in: trigger `guard_variant_stock_item` refuses, for anything that is not exactly organization scope, an INSERT of a variant that arrives already mapped and any change of `stock_item_id` (42501). Fail-closed: a session with no scope is refused too, so owner-role scripts set `app.scope = 'organization'` to map.
- test/rls.test.ts: the pool's isolation (a store sees only the items it maps, cannot update another brand's item, cannot insert a stock item; organization scope sees all; a foreign organization none) and the mapping guard (store scope and a scope-less owner refused on UPDATE and on INSERT; organization scope maps; an ordinary edit of the variant still works).

## 0.3.5 — 2026-10-12 (CONTRACT CHANGE #453, shared stock pool step 2 of 2; window 11 #435, window 1 #456)

- Migration 0191 (REKEY — lands together with the inventory module's rewrite): stock is held per (stock item, warehouse), not per (store's variant, warehouse). The SQL is window 11's proposed file verbatim, except one change from the review of the landing: the trigger reads the product only inside the new variant's own store and organization and refuses the insert otherwise (42501) — in organization scope it could otherwise copy another store's product title into a stock item the inserting store can read.
  - `product_variant.stock_item_id` is NOT NULL (the 0190 backfill runs once more first). Trigger `variant_stock_item` (BEFORE INSERT, `SECURITY DEFINER`, organization scope by the function's own `SET` clause, so no exit path leaves the session elevated; EXECUTE revoked) gives a variant inserted without an item its own, by the backfill's naming rule: the variant's sku when no stock item of the organization carries it, else `<store code>:<sku>`. It sorts after 0190's `guard_variant_stock_item`, which still refuses an already-mapped insert outside organization scope.
  - `inventory_level`: gains `stock_item_id` NOT NULL, `UNIQUE (stock_item_id, warehouse_id)`; `store_id` and `variant_id` are dropped. The migration refuses to run if two levels would share an item and a warehouse (it never sums). RLS kind `store` → `pool`.
  - `reservation`: gains `stock_item_id` NOT NULL and `allocation_rule` (why the allocation chose the warehouse); KEEPS `store_id` and `variant_id`; partial index `reservation_stock_item_idx`. RLS stays `store`. That `stock_item_id` is the item of `variant_id` at reserving time is the inventory module's job, not a constraint (re-mapping keeps history).
  - `stock_movement`: gains `stock_item_id` NOT NULL; `store_id` and `variant_id` become nullable TOGETHER (`stock_movement_store_attribution_check`; both NULL = a pool movement no store caused: receipt, transfer, cycle count); index `stock_movement_stock_item_idx`. RLS kind `store` → `pool_ledger`. Still append-only for `platform_app`.
- So a store session sees the pool row of an item it maps (its `reserved` total included), and never another store's reservations or movements, nor a movement no store caused; organization scope sees all.
- Seed: one shared stock item, `SEED_IDS.sharedStock` (`stockItem`, `variantBrandA`, `variantBrandB`) — brand A's and brand B's first variants both map it, inserted mapped in organization scope; it is always stocked in `wh-eu` (at least 40). Every other variant arrives unmapped and gets its own item from the trigger. Levels are inserted per stock item (brand B's shared rows conflict and are skipped: one pool). `topUpStock` raises the levels of items a seeded store maps and writes store-less movements (`store_id` / `variant_id` NULL). `seed` is `ON CONFLICT DO NOTHING`: an existing local database keeps its 1:1 mapping until it is re-created. Variants that already exist are filtered out before the INSERT: the trigger runs before the conflict is detected, so a re-seed would otherwise leave an orphan stock item per variant (covered by the shared-item seed test: items = variants − 1 after two runs).
- test/rls.test.ts: the real tables after 0191 — `inventory_level` as a pool row (own item only; another brand's level unreadable, not updatable, not insertable; both stores see it once organization scope maps), `stock_movement` as the pool's ledger on a shared item (own attributed movements only; another store's and store-less ones refused and invisible; organization scope does all; the attribution CHECK; append-only), `reservation` still per store on a shared item. The two 0190 cases are unchanged apart from their comments (the trigger maps at insert, the backfill is a no-op). test/seed.test.ts: the level-integrity query follows the stock item.

## 0.3.6 — 2026-10-13 (CONTRACT CHANGE #458, cycle counts; window 11, #436)

- Migration 0192: `cycle_count` — somebody counted a stock item in a warehouse, and what became of the count. The SQL is window 11's proposed file verbatim (it already carries the two changes the decision on #458 required). A count never edits a level: reconciliation (the hq-warehouse module, through the inventory module) turns the difference into exactly one `stock_movement` with reason `cycle_count` and links it in `stock_movement_id` (UNIQUE), which is what makes a second reconcile of the same count a no-op.
  - `status`: `recorded` (written down) → `flagged` (reconciled, the discrepancy is above `organization.settings.warehouse.count_tolerance`; nothing moved, waits for an approval) or `applied`. CHECKs tie the columns together: a reconciled count carries `on_hand_as_of_count`, `delta` and `reconciled_at`; `delta = counted_quantity - on_hand_as_of_count`; a movement is linked exactly when a non-zero delta was applied; `approved_by` and `approved_at` come together and only on an applied count.
  - Required by the decision: a manual count has a counter and a WMS pull has none (`CHECK ((source = 'manual') = (counted_by IS NOT NULL))`), and a count is never deleted (`REVOKE DELETE ON cycle_count FROM platform_app`; UPDATE stays, the row is updated as it is reconciled).
  - One more RLS kind, `organization_only`: the organization's rows in organization scope ONLY — no store session reads or writes a count, not even for an item it maps. `app.apply_rls` is re-created with it; its seven existing kinds are textually unchanged from 0190.
  - Indexes `cycle_count_shelf_idx` (stock item, warehouse, `counted_at DESC`) and the partial `cycle_count_open_idx` (not yet applied).
- No seed change and no new event: reconciliation emits `stock.moved` through the inventory module.
- test/rls.test.ts: the real table — organization scope records, reads and updates a count; a store session (one store, or both) reads none, cannot insert and updates zero rows, although it reads the counted item itself; a context-less connection and another organization read none; DELETE is refused for `platform_app` in every scope (grants are INSERT, SELECT, UPDATE); the counter CHECK both ways; the movement-link CHECK both ways (applied with a non-zero delta needs the movement; recorded, flagged and zero-delta rows refuse one); one movement reconciles one count.

## 0.3.7 — 2026-10-15 (CONTRACT CHANGE #466, Order.payment_status `voided`; contracts-v0.4.17)

- Migration 0193: `"order".payment_status` gains `voided` — drops and re-adds `order_payment_status_check` (the CHECK
  0006 declared inline, auto-named; the name verified in `pg_constraint` on a throwaway database) with the six existing
  values plus `voided`. authorized → voided when `cancelOrder` releases the authorization; terminal. No data update
  and no backfill (manager decision on #466); the core starts writing the value in a later PR.
- test/rls.test.ts: the re-added check keeps its name and carries `voided`; an order row updates to `voided`; unknown
  values (`cancelled`, the payment row's word, and `void`) are still refused by it.

## 0.3.8 — 2026-10-18 (CONTRACT CHANGE #485, reporting views; window 12, #478)

- Migration 0200 reporting views: `rpt_sales_daily`, `rpt_payments_daily`, `rpt_refunds_daily`, `rpt_stock_position`,
  `rpt_customers_daily`; security_invoker, SELECT-only for platform_app; partial indexes payment (store_id,
  captured_at), refund (store_id, created_at). The SQL is window 12's proposed file verbatim (header replaced). Every
  view is `security_invoker = true`, so the base tables' row-level security runs as the caller: a store session sees
  only its own stores' rows, no context sees nothing. No new role, no SECURITY DEFINER, no materialisation. The
  migration revokes everything 0009's default privileges would grant and grants `platform_app` SELECT only. Money
  columns are bigint minor units grouped by currency; no column carries PII. Grain and filters: data/reporting/README.md.
- No seed change and no new event. The views' reconciliation and isolation tests live in the core reporting module
  (window 12); its commit in this landing runs them on the landed migration.

## 0.3.9 — 2026-10-18 (CONTRACT CHANGE #489, customer consent ledger; window 13, #471; contracts-v0.4.21)

- Migration 0194: `customer_consent` — the append-only, store-scoped record of truth for a customer's consent
  decisions (`purpose` = `marketing_email` only until the lawyer review; `granted` boolean; `source`
  `storefront | admin | import`; non-blank `policy_version`; `recorded_at`). The SQL is the issue's diff verbatim
  (header replaced). RLS kind `store`; `REVOKE UPDATE` from `platform_app` (a decision is never edited), DELETE
  kept for erasure; index `customer_consent_customer_idx` (customer, purpose, `recorded_at DESC`).
  `customer.consent` (0005) stays the current-state projection window 17's segments read; the core rewrites it from
  the newest ledger row in the same transaction.
- Backfill: one row per existing `customer.consent.marketing_email` projection with a boolean `granted` (erased
  customers skipped), `recorded_at` = the projection's own `at` (missing → the row's `updated_at`, never now()),
  `source` from the block (unknown/missing → `import`), `policy_version` `'pre-ledger'`. Idempotent: a customer
  with any ledger row for the purpose is skipped. Like 0190's backfill it runs as the migration role, which must
  bypass row security.
- No seed change and no new event.
- test/rls.test.ts: a store session reads and records only its own store's consent rows, another store's are
  invisible (and refused on insert), no context sees none; the purpose and policy-version CHECKs; UPDATE refused
  for `platform_app` in store and organization scope (grants DELETE, INSERT, SELECT); DELETE works in the same store
  and deletes nothing from another. Backfill on its own throwaway database: migrated, then returned to the state
  before 0194 (table dropped, migration unrecorded), seeded with projections (granted, refused, unknown source
  without `at`, never asked, non-boolean, erased); `migrate` applies only 0194 and writes exactly the three expected
  rows; the backfill statement run again adds nothing (33 cases).

## 0.3.10 — 2026-10-18 (CONTRACT CHANGE #498, customer export delivery; window 13, #472; contracts-v0.4.23)

- Migration 0195: `customer_export` — one row per `customer.export_requested` event (`event_id` UNIQUE = the export
  job's idempotency), `requested_by` / `requested_by_type` (`staff | customer`) and `requested_at` from the event,
  `status` `pending | ready | expired` (default `pending`), `reason` (`customer_gone` | `too_large`), `format`, the
  bundle as gzip JSON in `bytea` with `bundle_sha256` and `bundle_size` (compressed bytes) until object storage
  exists (#361), `ready_at` / `expires_at` / `purged_at`, `download_count`. The SQL is the issue's diff verbatim
  (header prepended, the issue-number placeholder filled in). RLS kind `store`; `set_updated_at` trigger; grants
  from 0009's default privileges (UPDATE and DELETE stay: the job moves the status and purges the bundle, erasure
  deletes every export of the customer in the erasure transaction). Indexes `customer_export_customer_idx`
  (customer, `created_at DESC`), partial `customer_export_pending_idx` (store, status) on `pending` and partial
  `customer_export_expiry_idx` (`expires_at`) on `ready`.
- No backfill (the job's first run picks up earlier requests from the outbox), no seed change. The event the job
  emits is events 0.3.6 `customer.export_ready`.
- No rls.test.ts case in this landing (the landing was assembled without a database); the export job's tests in the
  core customers module run on the landed migration.

## 0.3.11 — 2026-10-18 (CONTRACT CHANGE #504, cross-brand identity link; window 13, #473; contracts-v0.4.24)

- Migration 0196: `customer_identity` closed to store sessions and written at last. The SQL is the issue's diff with
  the manager's conditions applied (header prepended, the issue-number placeholder filled in):
  - RLS kind `organization_only` (0192's kind): `apply_rls` drops the existing `tenant_isolation` policy before it
    creates the new one, so 0009's `organization` policy is replaced — a store session reads and writes no identity.
  - Keyed by subject: the inline UNIQUE `customer_identity_organization_id_email_hash_key` (name checked in
    pg_constraint on dev) is dropped; `customer_identity_email_hash_idx` (organization, email_hash) and the partial
    UNIQUE `customer_identity_subject_key` (organization, keycloak_subject) WHERE the subject is set are added. Two
    subjects with the same verified email are two identities.
  - `app.link_customer_identity(p_customer_id, p_subject, p_email_hash) RETURNS uuid` and
    `app.unlink_customer_identity(p_customer_id) RETURNS boolean`: SECURITY DEFINER, pinned `search_path`,
    `SET app.scope = 'organization'` (0191's pattern). Condition 1: no organization parameter — the caller's
    `app.organization_id` is used, and the target customer must be in it and, for a store-scoped caller (non-empty
    `app.store_ids`), in one of the caller's stores; otherwise SQLSTATE 42501 and nothing changes. Condition 2: the
    guest merge locks its candidates `FOR UPDATE` before counting, merges only `WHERE merged_into_id IS NULL`, and
    re-points customers only when that UPDATE hit a row; exactly one candidate merges, two or more never do.
  - EXECUTE revoked from PUBLIC and granted to `platform_app` (0110's pattern).
- No backfill (the table is empty on dev; existing customers are linked on their next verified sign-in), no seed
  change, no event change.
- test/rls.test.ts: one case, as 0192's — the policy is the `organization_only` predicate and the only one on the
  table; organization scope writes and reads identities, two subjects may share an email_hash, a subject is one
  identity; single- and multi-store sessions read, insert and update none; no context and another organization see
  none. The two functions' scope and merge cases (condition 3) are window 13's tests in the core customers module.
  Not run in this landing (assembled without a database).
- Review (#673): `ai_call_audit_org_conversation_idx` is partial (WHERE conversation_id IS NOT NULL); the README states how the core derives feedback ownership.
