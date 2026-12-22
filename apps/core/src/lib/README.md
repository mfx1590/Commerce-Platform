# lib — shared primitives

Owner: window 1 (core). Small, dependency-free helpers every module and route uses. No business logic here.

| File                                                                                                                                                                                                                                                              | What                                                                                                                                                                                            |
| ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `db.ts`                                                                                                                                                                                                                                                           | the ONLY file that opens a database pool: `initDb()`, `tenantClient(ctx)`, `organizationClient(ctx)`, `closePool()` (`@platform/db`, RLS enforced). ESLint forbids `pg` imports elsewhere.      |
| `errors.ts`                                                                                                                                                                                                                                                       | `AppError(code, message, details)` with the contract error codes and HTTP status; `mapPgError` turns unique/FK violations into 409/400                                                          |
| `payment-seam.ts` (the `PaymentProvider` types + registry + `manual` provider, re-exported by `src/modules/checkout`; task 2.5), `fraud-seam.ts` (`FraudCheck` types + registry + `evaluateFraud`: no check = allow, a throwing check = review; #231), `audit.ts` | `writeAudit(tx, entry)` — one `audit_log` row in the caller's transaction (Phase 1 stub for the auth-sdk helper; `created_at` = write time, `clock_timestamp()`, #887); `Actor`, `SYSTEM_ACTOR` |

Tests: covered through the module and HTTP tests (every mutation asserts its `audit_log` row; `AppError` cases in
`src/modules/registry/registry.test.ts`).

## `attribution.ts` (Integration 1)

`parseCartAttribution(cart.metadata)` → `{ first, last }` touches (trimmed, capped at 200 chars, referrer reduced
to its origin, malformed blocks → no touches); `orderMetadataFromCart(cart.metadata)` → the JSON copy the contract
promises on `order.metadata`; `recordAttribution(tx, { organizationId, storeId, orderId, cartId, cartMetadata })`
inserts one `attribution` row per touch and one `attribution.recorded` v1 event per row through the outbox, on
the caller's (placement) transaction. Window 1's checkout task calls it at `POST /store/carts/{id}/complete`;
`campaign_id` is linked at report time by window 17. Tests: `test/attribution.test.ts`.

## `precondition.ts` (#975)

The Admin API's optional update precondition. `expectedUpdatedAt(body)` returns the instant exactly as the client
sent it (null when absent; 400 when it is not a real RFC 3339 instant — a calendar-impossible date is refused here,
before it could fail a cast). A writer puts it into its UPDATE
(`AND ($n::timestamptz IS NULL OR updated_at = $n::timestamptz)`) and, when no row was written and the row exists,
throws `staleError(what, expected, row.updated_at)` — 409 `stale`. A writer that already holds the row lock may use
`isFresh`. The comparison is always made in SQL on the stored value, never on a JavaScript `Date`.
