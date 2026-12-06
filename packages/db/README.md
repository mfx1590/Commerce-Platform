# @platform/db

Schema, row-level security, tenant-scoped client, migration runner, seeds. Owner: main window.
See [CLAUDE.md](./CLAUDE.md) for the public API and rules; see [docs/domain.md](../../docs/domain.md) for every entity.

## Quick start

```bash
pnpm compose:up          # Postgres on localhost:5433
cp .env.example .env     # once, at the repo root
pnpm db:migrate
pnpm --filter @platform/db test
```

## How tenancy works (ADR 0001)

1. Every table has `organization_id`; store-level tables also have `store_id`. RLS is enabled and **forced** on all of them.
2. A request resolves a `TenantContext` (organization + the store ids the caller may act on) and opens a transaction
   through `createTenantClient`, which sets `app.*` settings transaction-locally.
3. Policies compare `organization_id` with `app.current_organization_id()` and `store_id` with `app.current_store_ids()`
   (or allow all stores when `app.scope = 'organization'`). No context → no rows.
4. The application role `platform_app` is `NOBYPASSRLS`. Migrations run as the owner role.

## Migrations

`migrations/NNNN_name.sql`, applied in name order, each in one transaction, recorded in `schema_migrations`.
The outbox table lives in `packages/events/migrations/0100_outbox.sql` and is applied by the same runner.
To change the schema: add a new file, never edit an applied one. Feature windows propose via PR (window 1) or a
`CONTRACT CHANGE:` issue.

## Migrations on managed Postgres (#497, db 0.3.22)

**Role model.** Locally and in CI the migration role (`DATABASE_URL`, user `platform`) is the docker superuser.
On managed Postgres (RDS, Neon; infra/terraform/modules/postgres) it is the master user: owner of the database and of
every object the migrations create, `CREATEDB` and `CREATEROLE`, but **not superuser and not `BYPASSRLS`**. Every
tenant table has row-level security ENABLED and FORCED, so that owner obeys the tenant policies like `platform_app`
does, and a migration sets no tenant context: a plain `UPDATE` / `INSERT … SELECT` in a migration sees **zero
rows** there and silently does nothing (or a later `SET NOT NULL` fails). `test/managed-postgres-migrations.test.ts`
runs every migration as such a role, so the assumption is tested, not inherited from the local superuser.

**Rule for every data backfill in a migration.** Lift FORCE on exactly the tables the statement reads or writes,
run it set-based as the owner, and restore FORCE in the same file:

```sql
ALTER TABLE customer NO FORCE ROW LEVEL SECURITY;
INSERT INTO … SELECT … FROM customer …;   -- idempotent (WHERE NOT EXISTS / IS NULL), every store, no context needed
ALTER TABLE customer FORCE ROW LEVEL SECURITY;
```

Why this and not the alternatives: an owner bypasses row security unless FORCE is set, and every managed migration
role owns the tables, so this works on any provider. DDL is transactional and `ALTER TABLE` holds an ACCESS EXCLUSIVE
lock until COMMIT, so no other session ever sees the table unforced, and `platform_app` (never an owner) is under
the policies either way. A SECURITY DEFINER function does not help without a `BYPASSRLS` owner, which Neon cannot
create and our RDS role model does not have; iterating per tenant with `set_config('app.organization_id', …)` cannot
even list the organizations (`organization` is forced too). The runner enforces the second half: it refuses to
commit a migration that leaves any table in schema public with RLS enabled but not forced. A superuser is unaffected.

**No `SET app.*` clause on functions.** Postgres 15+ lets only a superuser create a function whose `SET` clause
names a placeholder parameter (`app.scope`). A function that must elevate the scope sets it in its body with
`set_config('app.scope', 'organization', true)` after saving `current_setting('app.scope', true)`, and restores it
before **every** `RETURN` (mind that `PERFORM` resets `FOUND`). An error aborts the (sub)transaction and reverts
the setting, so no exit path leaves the session elevated. See 0207.

**Editing an applied migration.** The runner identifies a migration by its file name only — no checksum — and never
reads an applied file again. So an in-place edit changes fresh databases only; when one is unavoidable (0190–0197 for
#497 could not run on managed Postgres at all), the end state must equal the old one, and a new migration restates
any changed definition so already-migrated databases converge (0207). Otherwise: add a new file. A comment-only edit
(0190's stale "function-level SET" note, fixed in 0.3.23) needs no restating migration.

**`updated_at` (0001, 0009; 0210, db 0.3.26).** Every table with the column has a `set_updated_at` BEFORE UPDATE
trigger; application SQL that sets `updated_at = now()` is overridden by it. Since 0210:

- **Strictly increasing per row.** The trigger writes `greatest(now(), OLD.updated_at + 1 ms)`. `now()` is the
  transaction's start time, so without this two updates in one transaction (or in two that started in the same
  millisecond) left the same value. The consequence to know: a row updated several times at once can be a few
  milliseconds AHEAD of the clock. Do not use `updated_at` as a cross-row cursor or compare it to the clock at
  millisecond resolution (nothing does: incremental readers use the outbox `seq`).
- **Millisecond precision on `store`, `shipping_option`, `campaign`, `segment`, `product_feed`** (`timestamptz(3)`):
  these are the records whose Admin API PATCH takes `expected_updated_at` (#975), and the API renders milliseconds.
  The stored value is exactly what a client reads, so the precondition is `WHERE id = $1 AND updated_at = $2`.
  Every other table keeps microseconds; give a table `timestamptz(3)` before offering the same precondition on it.
- **`store.updated_at` means "edited".** Placing an order increments `store.next_order_number` (0006); the store's
  trigger has a `WHEN` clause that skips such an update. A new column on `store` that the system writes on its own
  needs the same treatment, or it makes every open store form stale.
- **A backfill is not an edit:** a data migration disables the trigger around its UPDATE (0190, 0211, 0212).

**A read across every organization (`app.outbox_lag()`, #737, 0208).** The outbox-lag metric must count the
unpublished rows of every organization, with no tenant context. Before 0208 the SECURITY DEFINER function relied on
its owner bypassing RLS; on managed Postgres the owner obeys FORCE RLS and the function returned 0 rows ("no lag"
while the relay is stuck). The 0207 `set_config` pattern cannot help: organization scope still means one
`app.organization_id`, and nothing without BYPASSRLS can even list the organizations. So the function is owned by a
dedicated role that exists for this one read, and nobody else gains anything:

- `platform_outbox_lag`: NOLOGIN, NOINHERIT, NOBYPASSRLS, member of nothing, no members (nobody can `SET ROLE` to it).
- Column SELECT on `outbox (organization_id, store_id, topic, occurred_at, published_at, attempts)` — never `id`,
  `aggregate_id`, `payload`, `headers` or `last_error` — and USAGE on schema `app` (the tenant policy's functions).
- Policy `outbox_lag_read ON outbox FOR SELECT TO platform_outbox_lag USING (published_at IS NULL)`. Permissive, so it
  widens only this role's reads; FORCE RLS stays on and every other role is under `tenant_isolation` alone.
- `platform_metrics` keeps EXECUTE on the function and nothing else; it still gets only the aggregate rows (per
  organization, store, topic: count, oldest `occurred_at`, max attempts). `platform_app` lost EXECUTE: the result spans
  every organization, and the relay reads its own organization's backlog directly since #751.

Least privilege compared with the alternative of giving `platform_metrics` the policy and column grant directly: then
the login role the dashboard holds could read unpublished rows one by one; here it can only call the aggregate.
Changing a function's owner needs (Postgres 16) SET on the new owner and CREATE on its schema for the new owner;
0208 grants both for the one `ALTER FUNCTION ... OWNER TO` and revokes them in the same file (a member would inherit
the policy). The migration role holds ADMIN on the role it created, which is what makes that self-grant possible. A
later migration that replaces the function must wrap its `CREATE OR REPLACE` the same way.

## Tests

`test/rls.test.ts` creates a throwaway database, migrates it, seeds two stores, and proves with the `platform_app`
role that store A cannot read, filter, insert, or move store B rows; that organization scope sees all; that a
foreign organization and a context-less connection see nothing; and that per-store order numbers are sequential.
Since 0.2.0 it also covers the marketing tables (0120): campaign and attribution rows stay per store, and segment
templates (`store_id NULL`) are visible only in organization scope. Since 0.2.1 it covers `merchandising_rule` (0130):
rules stay per store and one rule per store + scope is enforced. Since 0.2.2 it covers migration 0150: `promotion.type`
accepts `buy_x_get_y` and still refuses unknown types. Since 0.3.3 it covers `notification_delivery` (0180): rows
stay per store, organization scope sees every store, a re-delivered `event_id` conflicts, and the table has no
recipient column. Since 0.3.4 / 0.3.5 it covers the stock pool (below): the mapping guard, the pool row, the
ledger's attribution rule and per-store reservations on a shared item. Since 0.3.6 it covers `cycle_count` (0192):
organization scope only (a store session reads and writes none, not even for an item it maps), no DELETE for the
application role, and the counter and movement-link CHECKs. Since 0.3.7 it covers migration 0193: `"order".payment_status`
accepts `voided` (CONTRACT CHANGE #466) and still refuses unknown values. Since 0.3.9 it covers `customer_consent`
(0194): rows stay per store, UPDATE is refused for the application role, DELETE works in the same store, and the
backfill (on its own throwaway database that has projections before 0194) is exact and idempotent.

## Stock pool (0190 + 0191, db 0.3.4 and 0.3.5)

`stock_item` is organization-level: what physically lies on a shelf, shared by the brands that map it. A store's
variant points at one item through `product_variant.stock_item_id` (NOT NULL since 0191). Whoever maps a variant
gains that item's pool rows, so the mapping is guarded in the database: only organization scope may insert a variant
that is already mapped or change a mapping (trigger `guard_variant_stock_item`, 42501 otherwise, a missing scope
included). Row security for the pool uses the kinds `pool_self`, `pool` and `pool_ledger` (see the migration): a
store-scoped session reaches a pool row only when one of its own stores maps the item, and a ledger row only when it
is also attributed to one of its stores; organization scope sees all. The backfill runs as the migration role with FORCE lifted
for its own transaction (see "Migrations on managed Postgres") and maps every existing variant 1:1.

Step 2 (0191, db 0.3.5) rekeys the stock tables onto the item:

- `inventory_level` is one row per (`stock_item_id`, `warehouse_id`) — the pool. It has no `store_id` and no
  `variant_id`; RLS kind `pool`, so every store that maps the item sees the same row, its `reserved` total included.
- `stock_movement` is the pool's ledger: `stock_item_id` is required, `store_id` and `variant_id` are NULL together
  for a movement no store caused (receipt, transfer, cycle count). RLS kind `pool_ledger`: a store session reads and
  writes only movements of an item it maps that are attributed to one of its own stores. Still append-only.
- `reservation` gains `stock_item_id` and `allocation_rule` and stays per store (RLS kind `store`): a brand never sees
  another brand's reservations, only their sum on the pool row.
- A variant inserted without an item gets its own from trigger `variant_stock_item` (same naming rule as the
  backfill), so the catalog keeps creating variants in store scope. Known and accepted within one organization: an
  item sku prefixed with the store code tells a store admin that another brand already holds that sku.

The seed has four stores, brands A–D (brand D since 0.3.24, #832: Japan, JPY — a zero-decimal currency, every amount
whole yen). A store whose code already exists under another id is skipped whole, with one log line: on the shared dev
database brand-d is the onboarding wizard's store, so the seed leaves it alone and brand D's seeded key does not exist
there (pass the wizard's key in `STORE_PUBLISHABLE_KEY` for a local brand-d run).

The seed has one shared item, `SEED_IDS.sharedStock`: brand A's and brand B's first variants map it and it is
stocked in `wh-eu`. `topUpStock` writes store-less movements.

## Cycle counts (0192, db 0.3.6)

`cycle_count` records that a stock item was counted in a warehouse (CONTRACT CHANGE #458, window 11). It is an HQ
record with its own RLS kind, `organization_only`: the organization's rows in organization scope only, so a
store-scoped session reads and writes none — not even for an item it maps. A count never edits a level; reconciling
it writes at most one `stock_movement` (reason `cycle_count`, no store) and links it in `stock_movement_id`.
`status` is `recorded`, `flagged` (above the organization's tolerance, waiting for an approval) or `applied`; CHECKs
keep the status, the computed delta, the movement link and the approval consistent, and require a counter exactly
for a manual count. The application role cannot delete a count (as `audit_log` and `stock_movement` are protected);
it updates the row as the count is reconciled.

Known and accepted: "movements since `counted_at`" compares with `stock_movement.created_at`, which is the writing
transaction's start time — a movement that began before the count and committed after it is treated as before the
count.

## Customer consent ledger (0194, db 0.3.9)

`customer_consent` is the record of truth for a customer's consent decisions (CONTRACT CHANGE #489, window 13):
one append-only row per decision, per store (RLS kind `store`; never propagated across brands). `purpose` is
`marketing_email` only until the lawyer review; `policy_version` (non-blank) is the policy the customer saw.
`platform_app` has no UPDATE (a decision is never edited); DELETE stays for erasure. `customer.consent` (0005)
remains the current-state projection that segments read; the core rewrites it from the newest ledger row in the same
transaction. A customer never asked has no row (`null` in the Store API), which differs from a refusal (`false`).
The migration backfills one row per existing projection with the projection's own timestamp and source and
`policy_version 'pre-ledger'`; it is idempotent and, like 0190's backfill, runs as a migration role that bypasses
row security.

## Customer export (0195, db 0.3.10)

`customer_export` holds the delivered GDPR exports (CONTRACT CHANGE #498, window 13): one row per
`customer.export_requested` event (`event_id` UNIQUE, the export job's idempotency), per store (RLS kind `store`).
`status` moves `pending` → `ready` (bundle built: gzip JSON in `bundle`, with `bundle_sha256`, `bundle_size`,
`ready_at`, `expires_at`) or `pending` → `expired` with a `reason` (`customer_gone`, `too_large`); after the TTL the
bundle is purged (`bundle` NULL, `purged_at`, `status expired`) and the bare row stays. Erasure deletes every export
of the customer, bundle included, in the erasure transaction. The bundle is personal data: never log it.

## Customer identity (0196, db 0.3.11)

`customer_identity` is the organization-level link between one person's per-brand `customer` rows (CONTRACT CHANGE
#504, window 13). RLS kind `organization_only`: a store-scoped client reads and writes none (a brand must never learn
that a person shops at another brand). The key is the customers-realm subject (partial UNIQUE per organization);
`email_hash` is indexed but no longer unique. The core writes it only through two SECURITY DEFINER functions that run
in organization scope and reveal only an id: `app.link_customer_identity(customer_id, subject, email_hash)` (reuse or
create by subject, merge exactly one subjectless guest identity with the same hash, point the customer at it) and
`app.unlink_customer_identity(customer_id)` (erasure: clear the link, delete the identity when nothing references
it). Both take the organization from the session and refuse, with SQLSTATE 42501, a customer outside the caller's
organization or, for a store-scoped caller, outside its stores.

## Reporting views (0200, db 0.3.8)

Five read-only aggregate views for reporting v1 (CONTRACT CHANGE #485, window 12): `rpt_sales_daily`,
`rpt_payments_daily`, `rpt_refunds_daily`, `rpt_stock_position` and `rpt_customers_daily`. Every view is
`security_invoker = true`, so a query through it runs the base tables' row-level security as the caller: read them
through a scoped client like any table (a store session sees its own stores, organization scope sees all, no context
sees nothing). `platform_app` has SELECT only. Days are UTC, money is bigint minor units grouped by currency, and no
column carries PII. Grain, filters and the cohort/cash refund example: `data/reporting/README.md`.

## Product recommendations (0204, db 0.3.19)

`product_recommendation` (CONTRACT CHANGE #607) holds what the `index-recommendations` job computes from ClickHouse
`fct_order_line`: `bought_together` pairs (anchored on `product_id`, `window_days = 0`, `score` = lift) and the
store-wide `popular` list (`product_id` NULL, `window_days` 7 or 30, `score` = units). RLS kind `store`; the app role
has no UPDATE (the job rewrites per (store, kind, window_days) with DELETE + INSERT in one transaction);
`UNIQUE NULLS NOT DISTINCT (store_id, kind, window_days, product_id, related_product_id)`; composite keys to
`product (store_id, id)`, so a recommendation can never point at another store's product. Product ids and numbers
only: no money, no customer or order ids.

## AI call audit (0205, db 0.3.20)

`ai_call_audit` (CONTRACT CHANGE #605, D8) holds one row per packages/ai gateway call attempt, including the
gateway's own refusals before any network call (`disabled`, `over_budget`, `rate_limited`, `denied_field`). Never the
content: no prompt, no variables, no output — a template id and version, `input_sha256` (the hash of the REDACTED
rendered input, lower-case hex), a redaction count, the requested and served model, token counts, the cost as integer
micro-USD (`cost_estimate_micro_usd`), latency, the `outcome` and the error CLASS only. RLS kind `store` (the gateway
always runs for one store; organization scope sees every store); append-only for the app role (no UPDATE, no DELETE).

## AI organization scope and BI Q&A feedback (0206, db 0.3.21)

For #606 (BI Q&A, CONTRACT CHANGE #668). `ai_call_audit.store_id` is NULL for an organization-scope call (an HQ
question over several stores, charged to the organization's budget). The tool-use loop writes one row per model step:
`conversation_id` + `step` (0-based; both NULL or both set) and `tool_names` (the names of the tool calls that step
asked for; `'{}'` = none). Purpose `analysis` and outcome `tool_loop_cap` join the CHECKs. `ai_qa_feedback` holds a
thumbs `up` / `down` per conversation and asker, no free text; append-only, the newest row is the rating. Both tables
are RLS kind `store_nullable`: a store row for any session that can access the store, a NULL-store row for an
organization-scope session (`createOrganizationClient`) of that organization only — a store-scoped client neither reads
nor inserts one.

Organization scope is decided by the principal (an organization-level relation), never by how many stores a
question covers. `ai_qa_feedback` has no foreign key to the audit (one audit row per step). The core MUST derive
`organization_id`, `store_id` and ownership from the conversation's step-0 audit row (`actor_id` = the caller), in
the scope the question was asked in, before inserting. An audit row with no actor (a job) can never be rated.
