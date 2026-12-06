# @platform/db

## Purpose

Plain SQL migrations for every core entity (all rows carry organization_id, store-level rows also store_id),
PostgreSQL row-level-security policies, the migration runner, the tenant-scoped client, the seed loader, and
test helpers. Tests prove that a session for store A cannot read, insert, or move rows of store B.
Migration 0120 (0.2.0) adds the marketing tables (campaign, segment [+ templates with `store_id NULL`],
segment_member, product_feed, attribution, referral_program, referral, review); see docs/domain.md section 2b.
Migration 0130 (0.2.1) adds `merchandising_rule` (search pin / boost / bury per category or query, one rule per
store + scope; CONTRACT CHANGE #162, window 9). Migration 0150 (0.2.2) widens the `promotion.type` CHECK with
`buy_x_get_y` (CONTRACT CHANGE #189; the rest of #189 rides the `rules` jsonb column). 0140 is reserved for #187.

## Owner

main window. Window 1 (core) may propose migrations via PR; main approves. Never edit an applied migration.

## Run / test

- Postgres: `pnpm compose:up` (host port **5433**, user `platform`, db `platform`), or set `DATABASE_URL`.
- `pnpm db:migrate` — applies `packages/db/migrations/*.sql` and `packages/events/migrations/*.sql` (outbox) in file-name order, as the owner role.
- `pnpm --filter @platform/db test` — Vitest; each test file creates and drops its own database via `createTestDatabase()`.
- `pnpm --filter @platform/db build | typecheck`
- Root: `pnpm lint && pnpm typecheck && pnpm test --filter @platform/db` before finishing any task.

## Public API (`@platform/db`)

- `createTenantClient(pool, { organizationId, storeIds: string[], actorId? })` → `{ query, transaction, scope: 'store' }`.
  Sets `app.organization_id`, `app.scope='store'`, `app.store_ids`, `app.actor_id` transaction-locally (`set_config(..., true)`), so pooled connections never leak context.
- `createOrganizationClient(pool, { organizationId, actorId? })` → same shape, `scope: 'organization'` (HQ: all stores). Only after an organization-level permission check.
- `migrate(pool, dirs?, { before? })` (refuses a migration that leaves RLS unforced; see README "Migrations on managed Postgres"), `listMigrations()`, `createPool(url)`, `connectionStringFromEnv('owner' | 'app')`.
- `updated_at` (0210, 0.3.26; README "`updated_at`"): the `set_updated_at` trigger overrides any value application SQL sets and is STRICTLY INCREASING per row (`greatest(now(), OLD + 1 ms)` — a row can run a few ms ahead of the clock; never a cursor). `store`, `shipping_option`, `campaign`, `segment`, `product_feed` store milliseconds (`timestamptz(3)`) because their Admin PATCH takes `expected_updated_at` (#975): compare with `WHERE id = $1 AND updated_at = $2`. Placing an order does not move `store.updated_at` (trigger `WHEN` on `next_order_number`). `"order".cancel_reason_code` (0212) is the cancel reason; `cancel_reason` is only the optional note.
- `app.outbox_lag()` (SQL, not TS): per-store/topic unpublished counts for monitoring, across every organization. Callable by the `platform_metrics` role only, which has EXECUTE on that function and no table access at all. Since 0208 (0.3.23) it is owned by `platform_outbox_lag` (NOLOGIN, policy `outbox_lag_read` on unpublished rows, six columns), so it works on managed Postgres; see README.
- `seed(pool)`, `SEED_IDS` — fixed uuids for brand-a/b/c/d (brand D = JPY, zero-decimal, since 0.3.24 / #832; a store whose code already exists under another id is skipped whole, with one log line), wh-eu/wh-us, one staff user per role, and the shared stock item (`sharedStock`, 0.3.5).
- `@platform/db/testing` → `createTestDatabase()` returns `{ owner, app, drop }` pools (app = `platform_app` role, RLS enforced).

## Rules every consumer must follow

- Application processes connect as `platform_app` (`DATABASE_URL_APP`). The owner URL is for migrations and seeds only.
- Every query goes through a scoped client. Raw `pool.query` returns zero rows by design (no context).
- Table names `order` and `return` are reserved words: always write `"order"`, `"return"`.
- `audit_log` and `stock_movement` are append-only for the app role (no UPDATE/DELETE grants).
- `cycle_count` (0192, 0.3.6) is organization scope only (RLS kind `organization_only`: a store-scoped client reads and writes none) and has no DELETE grant for the app role.
- `customer_consent` (0194, 0.3.9) is append-only for the app role (no UPDATE grant; DELETE only for erasure) and RLS kind `store`; `customer.consent` stays the projection, rewritten from the newest ledger row in the same transaction.
- `customer_export` (0195, 0.3.10) is RLS kind `store`, one row per `customer.export_requested` event (`event_id` UNIQUE): insert with `ON CONFLICT (event_id) DO NOTHING`; the bundle (gzip JSON, personal data) is NULL once purged and every export of a customer is deleted in the erasure transaction. Never log or audit the bundle.
- `customer_identity` (0196, 0.3.11) is RLS kind `organization_only` (a store-scoped client reads and writes none). Write it only through `app.link_customer_identity(customer_id, subject, email_hash)` / `app.unlink_customer_identity(customer_id)` inside the caller's transaction; they take the organization from the session and raise 42501 for a customer outside the caller's scope. The key is the subject; `email_hash` is not unique. Since 0197 (0.3.12) the guest merge locks the guest's customer rows (SKIP LOCKED) before the identity; a guest whose rows another transaction holds is not merged by this call.
- The `rpt_*` reporting views (0200, 0.3.8) are `security_invoker = true` and SELECT-only for the app role: read them through a scoped client; never recreate one without `security_invoker`.
- `consumer_processed` (0202, 0.3.16) is RLS kind `organization_only`: bus consumers run in organization scope and mark through the events SDK's pg store inside the handler's transaction; no UPDATE grant for the app role.
- Accounting tables (0203, 0.3.17: ledger_account, ledger_entry, accounting_order/_line, accounting_parked_event, accounting_payment/_refund, psp_payout/_line) are RLS `organization_only` and written only by apps/accounting. `ledger_entry` is immutable for the app role except posted_to_erp_at / erp_reference / updated_at; `store_id` NULL = a legal-entity-level line.
- `product_recommendation` (0204, 0.3.19) is RLS kind `store` and has no UPDATE grant for the app role: the `index-recommendations` job rewrites per (store, kind, window_days) with DELETE + INSERT in one transaction. `product_id IS NULL` = the store-wide popular list (`window_days` 7 or 30); `bought_together` rows are anchored on `product_id` with `window_days = 0`; `score` is a lift ratio for pairs and a unit count for popular. Composite keys to `product (store_id, id)` make a cross-store recommendation impossible.
- `ai_call_audit` (0205, 0.3.20) is RLS kind `store` and append-only for the app role (no UPDATE/DELETE): packages/ai writes one row per gateway call attempt through the tenant client in store scope. Never the content — no prompt, variables or output; `input_sha256` hashes the REDACTED input; `error_class` is a class name, never a message.
- Since 0206 (0.3.21) `ai_call_audit` and the new `ai_qa_feedback` are RLS kind `store_nullable`: `store_id` NULL = an organization-scope (HQ) AI call, written and read only through `createOrganizationClient`. Audit rows of the tool-use loop carry `conversation_id` + `step` (both or neither) and `tool_names` (default `'{}'`). `ai_qa_feedback` is append-only (no UPDATE/DELETE), no free text; the newest row per (conversation, actor) is the rating.
- Money is `*_minor bigint` + `currency char(3)`. Ids are uuid. See docs/domain.md.

## Constraints

- Import other packages only through their public API (`@platform/<name>`), never `src/*`.
- No secrets in code (the `platform_app` password in 0001 is the docker-compose default; production rotates it via `ALTER ROLE` from Vault).
- Update README.md and CHANGELOG.md with every change.
