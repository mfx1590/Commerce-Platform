# Changelog — @platform/admin

## Unreleased

### Added — #870 wave 1 item 2: bulk capture on Orders (window 3; money, Fable review)

- **Capture…** in the orders bulk bar, for principals with `capturePayment` (store_admin on the store; checked server-side once per action, then per row with the pure rule, as in #904).
  - **Ticked orders only, at most 100.** "All matching" is never offered for money.
  - **Preview first** (reads only): what each order would capture, why any will not, and the **totals per currency**. Totals are minor units formatted with each currency's own decimals (JPY has none) in the store's locale, and never summed across currencies.
  - Then the **capturable count typed**, then exactly the previewed amounts are sent.
- **Amount** = the order's **current total, capped at its authorisation**. An order edited down captures what it now costs. The amount is **always sent as `amount_minor`**, so what was previewed and confirmed is exactly what is asked for. There is no amount override.
- **Not captured here, and said per row:**
  - already captured;
  - no authorised payment;
  - two authorised payments;
  - a payment in another currency than the order;
  - a zero total;
  - **an amount that changed since the preview**: each row is re-read and re-planned just before its call.
- **Per-row results from the API's answer:**
  - "Captured ¥1,200." (or the partial wording);
  - a 409 in the API's words, e.g. "payment is already captured";
  - a 422 "Not capturable: …" (manual provider);
  - **outcome unknown** (status 0 / 5xx), **never retried**;
  - a run that throws is "outcome unknown — reload and check".

  The report downloads as CSV.

- **The core's capture is idempotent** (`apps/core/src/modules/payments/capture.ts`):
  - the payment row is locked `FOR UPDATE`;
  - a second capture of a captured payment is a replay that the route answers **409 "payment is already captured"**, with **no Stripe call and nothing written**;
  - Stripe's idempotency key is `capture_<payment_id>`, so a retry after an outage cannot capture twice, and one with a different amount is refused (409);
  - a fraud hold is a 409; the manual provider is a 422.

  The admin still never retries an unknown outcome.

- `BulkReportPanel` and `OutcomeUnknownPanel` were extracted from `BulkAction` so capture reports exactly like the other bulk actions.
- Tests:
  - `test/bulk-capture.test.ts` (20): the plan, totals, both actions, refusal before any read, the cap, invalid confirmed amounts, full vs partial body, the changed-amount refusal, already captured, 409 / 422 wording, unknown never retried, and the principal loaded once.
  - `test/bulk-capture-ui.test.tsx` (8): ticked only, the cap, the preview, the typed count, exact amounts sent, the report, nothing capturable, a lost run, and a refused preview.
  - **Mutation-checked:** removing the 100 cap, summing totals across currencies, or retrying an unknown outcome each fails the suite.
- #913 review (Fable):
  - **The preview is for exactly the ticked orders.** Tick or untick after previewing and it is dropped ("The selection changed since the preview. Nothing was captured — preview again"); the send also keeps only rows still ticked.
  - **Only a Stripe authorisation is captured.** Any other provider is "nothing to capture here" and is left out of the totals.
  - **A throw inside any bulk row is `unknown`, not `failed`** (`runBulk`), because it may come after the write went through.
  - **`amount_minor` is always sent**, the full amount included.
  - The results CSV gains **`amount_minor`, `currency`, `payment_id`** for every planned capture row (`BulkRowResult.extra`).
  - Tests: `bulk-capture` 23, `bulk-capture-ui` 9. Mutation-checked: dropping the selection guard, the provider check, the throw → unknown rule or the always-amount rule each fails the suite.

### Added — #870 wave 1 item 2 (part 1): bulk actions, page size and filters on Orders and Catalog (window 3)

- **Bulk actions on the shared table.** The DataTable already had selection, including "select all N matching", but no page used it. Now:
  - Catalog: **Publish** (store_staff) and **Archive…** (store_admin; the API has no unarchive, and the question says so).
  - Orders: **Cancel…** (store_admin) with one required reason for every order.

  Each action is offered only to principals who hold its relation; the server decides regardless.

- **One way to run a bulk action** (`src/lib/table/bulk.ts`, `bulk-server.ts`). The Admin API has no bulk endpoint, so it is N single calls:
  - Refused up front, before any read, without the relation; then **checked again per row** before that row's call.
  - The selection is resolved on the server. Ticked rows are uuid ids, at most 500. "All matching" re-runs the list with only the table's own filters (anything else in the request is dropped) and is **refused when the total moved** since the user saw it, or when it exceeds 500.
  - Concurrency 4.
  - Every row is reported: done, skipped (the API's 409 in its words, e.g. already fulfilled), failed, refused, or **outcome unknown** (status 0 / 5xx: never retried, because no mutation takes an idempotency key).
  - The report lists what needs attention first and stays until closed, which clears the selection.
- **Page size**: 20 / 50 / 100 rows per page on every DataTable (the contract caps at 100). It writes `limit` and goes back to page 1.
- **Filters the API already took**:
  - Orders: **Placed from / to** (`placed_from` / `placed_to`, whole days in UTC; they were only reachable by editing the URL).
  - Catalog: **Category** (`category_id`, from `listCategories`).

  Generic `SelectFilter` / `DateRangeFilter` (`src/components/table/url-filters.tsx`) for the next tables.

- **Fixed**: the single-row `publishProductAction` / `archiveProductAction` checked no permission server-side; catalog was not in the guard. `CATALOG_PERMISSIONS` (yaml-pinned) now guards both, single row and bulk.
- Tests:
  - `test/bulk-actions.test.ts` (20): resolution with the drift and cap refusals, outcomes, concurrency, the report, catalog and orders bulk with up-front and per-row refusal, the filter whitelist, a required reason, a 409 reported as skipped, catalog permissions pinned, and single-row publish / archive refused.
  - `test/bulk-ui.test.tsx` (11): the page-size picker, BulkAction from ask to report, both filters, and the orders bulk bar gated.
  - Mutation-checked: the per-row check, the filter whitelist and the drift refusal each fail the suite when removed.
  - Two existing tests gained a mock for the bulk server module they now import.
- Manager decisions (11-13, session thirteen; resumed 11-17):
  - **The confirmation always states the exact count**, and for "all matching" the filters it acts on, in words (e.g. "every one matching Status: draft · Category: Kitchen, except the 1 unticked"). Unfiltered says "no filter (the whole list)".
  - **Archive… and Cancel… need the count typed** before Yes is offered. Neither has an undo; product unarchive is CONTRACT CHANGE #901.
  - **The results download as CSV** (id, name, result, message) for the follow-up.
  - **Export CSV of the current filtered and sorted list** on Catalog and Orders, up to 1,000 rows (stated on the button; the file says when it holds only the first ones). Built by a server action that checks the store section first, with the same rule as the page, and returns 401/403 refusals. Only the table's own filters and sorts are sent. Money is written in minor units with its currency.
  - Every CSV cell that would run as a spreadsheet formula (`=`, `+`, `-`, `@`) is prefixed with `'`.
- **DEFECT FIXED — the catalog checked no permission in the admin.** None of the seven catalog actions (create / update product, create / update variant, create category, publish, archive) refused a principal before calling the API. All seven now go through `CATALOG_PERMISSIONS` (yaml-pinned). The same search found six more in files this PR doesn't touch: customers update and erase, pricing (2), promotions (2). They are #903, erase first. The core's own OpenFGA check still refused those requests, so this is defence in depth, not a bypass.
- `listPromotions` has no status filter: CONTRACT CHANGE #902, for PR 2.
- #904 review (Fable):
  - **Bulk cancel says what happened to the money.** Cancelling voids an authorisation but never refunds a captured payment; the question now says so. Each cancelled row's message comes from the `payment_status` the API returned: "Cancelled — authorisation voided", "Cancelled — payment captured, refund needed", "Cancelled — payment already refunded", or "no payment taken". The results CSV is therefore the refund worklist.
  - The core answers 200 for an order that is already cancelled (core gap #905), so the status _before_ is read first: from the list row for "all matching", or with `getOrder` for ticked ids. An already-cancelled order is not cancelled again and is reported "Already cancelled" (skipped).
  - **A run that never comes back** (a network drop, a crashed action) is shown as "outcome unknown — reload the list and check before running it again". It is never retried, and the list is reloaded. Export CSV says the same kind of thing when its request fails.
  - **The principal is loaded once per bulk action** and each row is checked against it (`refusalFor`, pure). React's `cache()` memoises `loadPrincipal` within a server render, not inside a server action's body, so a per-row `refuseUnlessPermitted` would have cost one `GET /admin/me` per row (up to 500).
  - The date range says its days are UTC.
  - Tests: `bulk-actions` 25 (+5), `bulk-ui` 20 (+4). Mutation-checked: dropping the already-cancelled skip or the try/catch fails the suite.
- More tests:
  - `test/table-export.test.ts` (14): CSV quoting and the formula guard, filters in words, the export actions (whitelists, cap and truncation, a 401 / 403 refusal before any read, a failed page), and all seven catalog actions refused for 3 roles.
  - `test/bulk-ui.test.tsx` (16 now): scope in words, the typed count, the results CSV, and Export CSV with the cap and refusal.
  - Mutation-checked: removing the formula guard, the section check or the typed count fails the suite.
  - `test/product-media.test.ts` now uses a uuid store and a store_staff principal, since its actions are guarded.

### Added — #870 wave 1 item 1: stock movements in HQ › Warehouse (window 3)

- **Move stock** on every stock item row: **Adjust** (± with a note, reason `adjustment`), **Receive** (quantity, `receipt`) and **Transfer** (from → to warehouse). This is `createStockMovement`, which the admin never called before. The form shows the shelf's on hand / reserved / available now and after the move. It refuses a result below zero or below what open orders reserved before sending anything. On success it opens the item's ledger on that warehouse, where the new row shows its actor and note.
- `moveStockAction` (`src/app/actions/warehouse.ts`) checks, in this order, before any write:
  1. `operations` on `organization:hq` (the yaml's `x-permission`, pinned by the existing table test); a non-permitted role is refused before any read or write.
  2. The schema.
  3. A **fresh** read of the item. The API is addressed by variant, so the action takes a variant that maps the item from this read, never from the browser.
  4. The below-zero / below-reserved check.

  The core refuses below zero itself (409, shown in its own words) but **not below reserved**. The admin's check is read-then-write without a lock, so the real guard is requested from the core (REQUEST #877).

- **A transfer is two movements in two transactions**: there is no transfer operation and no idempotency key.
  - `transfer_out` goes first at the source, so a half-done transfer can only understate stock.
  - If the destination refuses, a compensating `transfer_in` puts the units back at the source with a note naming the refusal.
  - If putting them back fails too, both errors and the stranded quantity are said.
  - If the destination's outcome is unknown (network, 5xx), nothing is written on a guess, and the message says which ledger to check.
- An item no variant maps shows why it cannot be moved, instead of the button.
- **Store › Inventory**: each row links to its stock item's ledger in HQ › Warehouse. The link is shown only to principals who hold `operations` on hq; anyone else would land on a refusal.
- Tests:
  - `test/stock-movements.test.ts` (49): permission for 5 roles, validation and the upper bound, below reserved and below zero, the API's 409 / 404 / 403, an unknown outcome (adjust, receive, a transfer's first leg), the fresh read, a transfer's two calls in order, each failure case, and the compensation note.
  - `test/stock-movement-form.test.tsx` (13): now/after numbers, live refusal, payloads, the ledger opened with the list's filters kept, the confirm step above 100 units, the bound, a single request while pending, and the Ledger link shown and hidden.
  - Mutation-checked: dropping the below-reserved rule or the compensation fails the suite.
  - The advisory e2e owner journey opens Move stock up to its live refusal and closes it (never submitted on the shared database). The store-admin journey asserts no Ledger link.
- #879 review (Fable):
  - **An unknown outcome is never "try again".** A network failure (status 0, which includes a reset after the request was sent) or a 5xx on a single move or on a transfer's first leg now says "Outcome unknown … check the item's ledger before repeating it". The movement may be recorded, and `createStockMovement` has no idempotency key. The page is revalidated.
  - The page is also revalidated after a 409, because the shelf changed under the form.
  - A move above 100 units asks once more, showing the shelf after the move. One movement carries at most 100,000 units (a typo guard; form and action).
  - The compensation note names the destination and keeps the operator's note.
  - A submit while one is pending sends nothing.

### Added — #870 wave 1 item 3: history, who changed what (integration/admin-history)

- **An "Activity" panel on the product, customer and promotion detail pages**, and "Payment
  activity" on an order. Time, actor, action and a readable summary of what changed, 20 per page,
  from `listAuditLog` filtered to that `(entity_type, entity_id)`.
- **HQ › Audit**, an organization-wide view with filters (store, entity type, actor, UTC date
  range), newest/oldest first, paging and a CSV export of the visible columns. Owner-only, like
  Roles, which shows the same rows per person; the server decides scope either way.
- **Values are redacted unless allow-listed** (`src/lib/audit/redaction.ts`). `listAuditLog`
  returns `before`/`after` as raw JSON bodies (`additionalProperties: true`), so a value is printed
  only for an `(entity_type, field)` pair that was reviewed; a name matching the deny pattern is
  withheld even if allow-listed; a nested object is always withheld; an unknown entity type shows
  field NAMES only. The reader still learns **which** field changed. `test/audit-redaction.test.ts`
  is the guard, including that the two lists stay consistent and that a body cannot reach the CSV.
- **An order has no audit rows of its own.** Nothing in the core writes `entity_type: 'order'` —
  not placement, not the status machine, not cancel, not the line-item edits — so the order page
  shows its **payments'** rows and is titled "Payment activity". A panel called "History" querying
  `entity_type=order` would be permanently empty, which an owner reads as "nobody changed it".
  REQUEST #887; when the rows land, the ordinary panel joins this one. A product's variant and
  media rows live under their own ids and `listAuditLog` takes one `entity_id`, so the product
  panel shows the product's own rows and says so (CONTRACT CHANGE #889).
- **Actor names need `owner` on `organization:hq`,** because that is `listUsers`' permission. For
  anyone else the lookup is refused and the row says "Unknown staff (ab12cd34)" — the history
  stands rather than disappearing. REQUEST #891 for a `viewer`-level name lookup.
- The CSV neutralises a leading `=`, `+`, `-` or `@` in a cell: an audit log carries text somebody
  typed, and a CSV is how that becomes a formula in someone else's spreadsheet.
- #896 review (Fable):
  - **`/audit/export` is gated in the handler, before any API call.** A route handler is not a
    screen: the section guard that hides `/audit` from a non-owner does nothing for a typed URL, and
    `listAuditLog` is only `viewer` on a store — so a store-scoped staff user could have downloaded
    their stores' whole audit log as a file. It now resolves the principal and applies the same
    `visibleHqSections` predicate the page uses, from the same catalogue entry: no session 401, a
    failed `/admin/me` forwarded as it is (a fail-closed 503 stays 503), no relation 403, and the
    Admin API is not reached in any of those cases. `test/audit-export-route.test.ts` (13).
  - **The filter was short by three entity types, because there are TWO audit writers.**
    `apps/core/src/lib/audit.ts` accounts for 23; `packages/auth-sdk/src/audit/write.ts` adds
    `role_assignment` and `staff_user` — the role grants and revokes, which are the rows an owner
    is most likely to come here for — and `customer_address` was missed in the core. 25 now, and
    `role_assignment` shows the relation, object type and object; `staff_user` shows its status and
    withholds the rest, `keycloak_subject` included.
  - **`stock_movement` allow-listed `quantity`, which nothing writes.** The core writes `delta`, so
    the one number a reader wants was withheld. Fixed, with a test.
  - **The product's status badge has a handle of its own** (`data-testid="product-status"`), and
    `e2e/catalog-core.spec.ts` uses it. The Activity panel renders audit values, so a
    `product.create` row prints "draft" and a `product.publish` row prints "published" next to the
    badge: a page-wide exact-text locator matched two elements and the advisory core e2e failed on
    every head of this branch while passing on main. Every other admin e2e assertion on a product,
    customer, promotion or order detail page is role-scoped or scoped to an exactly named table, so
    those two lines were the only collision. `test/catalog-refusals.test.tsx` encodes it: the badge
    and the panel rendered together, a page-wide locator matching more than one element, the handle
    matching exactly one.
  - `ACTIVITY_PAGE_SIZE` and `ActivityData` moved from `src/lib/audit/load.ts` to the pure
    `projection.ts`: `load.ts` imports the `server-only` API client, so a presentational panel was
    dragging the whole server module into anything that touched it.
  - Two on-screen sentences were not true and now are: the audit table no longer claims its columns
    are "exactly" the CSV's (the file also carries ids, the actor type and the request id), and an
    empty panel no longer promises that "every" change to the entity is recorded here — a change to
    a product's variants or media is recorded under that entity's own id.

### Fixed — #860: a section guard no longer reports a failed /admin/me as "you need the owner relation"; service accounts are read-only on Roles

- `HqSectionGuard` / `StoreSectionGuard` rendered "You do not have access to this — you need the owner relation"
  whenever `loadPrincipal()` failed (401, a 503 from a fail-closed OpenFGA, no answer). The owner saw it on HQ ›
  Roles. A failed principal read now renders `ApiStatePanel` (its status and error). "You need X" appears only
  when `/admin/me` answered without the relation. It was reachable only on a **soft navigation**: _Manage_ is a
  client-side link, so Next re-renders the page segment alone, and the Shell, which handles a failed principal on
  a full load, is not run again (Fable review of #862).
- HQ › Roles: service-account rows (crm-sync, analytics-sync) are badged and offer **View**. The view is read-only
  and names `provision:service-accounts`. The assign and revoke actions refuse them server-side. Ids are fixed
  until `StaffUser.kind` (CONTRACT CHANGE #861).
- Customer form: the customer-group hint no longer promises a picker "with the customer-groups operation". That
  operation is served now; the picker is a follow-up.
- Tests: `roles-screens` (guard on 401, 503 and no answer, HQ and store; service-account view; a person still
  managed; +7), `roles-actions` (service accounts refused before the API; +2).

### Added — #851 (part 1): HQ › Finance on the Accounting API — books, trial balance, journal

- The Finance placeholder ("window 15 in Phase 4") is replaced. It lists legal entities with books
  (`listLegalEntityBooks`), then for the chosen one either the trial balance (`getTrialBalance`: per currency,
  balanced or unbalanced stated, an empty period never called balanced) or the journal (`listJournalLines`:
  filters, paging, order references linking to the store order).
- Typed by the generated `@platform/contracts/accounting`. `adminRequest`'s transport is extracted as
  `jsonRequest<T>` and shared, unchanged.
- `finance` on organization:hq is checked before any request (the contract's 403). `ACCOUNTING_API_URL` is new;
  production never falls back to a mock, and its absence is "not configured".
- Money: per currency, never summed across. A JPY fixture (Brand D K.K.) renders whole yen.
- Tests: `finance` (the gate per role, the URL, the search params, the helpers; 23), `finance-screens`
  (JPY/EUR trial balance, empty period, rows without a total, journal links and paging, entities; 9) and
  `finance-page` (the page: placeholder gone; accounting down, not configured, 401, 403 and 5xx each named; 6).
- #853 review (Fable):
  - Accounting failures render `AccountingStatePanel`. `ApiStatePanel` had named the Admin API and dropped the hint.
  - Production ignores `MOCK_ACCOUNTING_API_URL`.
  - Rows of a currency without totals are shown and said.
  - _Balanced_ requires debit = credit as well as a zero difference.

### Fixed — #820: no Review flash after the onboarding wizard's "Done"

- "Done — continue to readiness" dropped the one-time key by clearing the result, so the wizard
  re-rendered its Review step until the route changed (seen in the brand D run).
- It now drops the key and shows "Opening the readiness panel…" with an "Open it now" link to
  `/onboarding/{storeId}` until the readiness panel loads. The key still never survives "Done".
- Test: `onboarding-screens` (the 201 case asserts no Review step and the status after Done; it fails
  without the fix).

### Added — #830 / #839: readiness before Activate, a payment step and "can this store sell?" (Admin API 0.4.29)

- `getStoreReadiness` and the generated `StoreReadiness` (contracts 0.4.36). The zod parse is pinned to the type with
  `satisfies`, and a warning the contract doesn't declare reads as a malformed answer.
- The readiness page reads `getStoreReadiness`: a draft store's panel lists what is missing before Activate
  is pressed, with the tax/shipping countries pre-filled.
- `payment_method` gets a label, a link to Settings › Payment and an inline "Turn on pay on invoice"
  (store_admin; the relation is named below it).
- `CanSellBox`: payment methods, purchasable products and warnings (`no_purchasable_product` → the catalogue).
- The body is parsed with zod: another shape is a 502 failure, never a wrong "ready".
- `e2e/hq-onboarding.spec.ts`: the third Activate is refused for the payment method; pay on invoice is
  turned on from the panel and the fourth Activate goes through; can-sell shows the no-product warning.
  Runs only once the core half of #839 is in.
- Tests: `readiness` (parse, can-sell, wrapper, 11), `onboarding-screens` (+9).

### Added — #825: Store › Settings › Payment ("Pay on invoice")

- A wizard-onboarded store had no payment method (`GET /store` `payment.methods: []`) and no admin way to
  get one. The admin had no payment control, and `updateStoreAction`'s schema drops `settings`. Brand D's
  run could not take an order.
- The new Payment section (`#payment`, store_admin; read-only with the relation needed below it) turns
  `settings.payment.invoice_allowed` on or off through `updatePaymentSettingsAction`.
- `updateStore` REPLACES `settings`, so the action re-reads the store and changes only
  `payment.invoice_allowed`, keeping every other key (tax, fraud, shipping, fulfillment, content, refund limit,
  unknown keys).
- The derived `payment.methods` is never written.
- A page whose `updated_at` is older than the store's is refused ("reload").
- The core's 422 `details.settings` is said in words.
- Only `invoice_allowed` and `updated_at` reach the browser.
- Tests: `store-payment` (merge and actions, 15), `store-payment-form` (2), `settings` (+ Payment per role).

### Fixed — #820: a product with no options gets its single default variant

- The new-product page promised a single default variant for a product without options, but the product
  page's Variants panel offered nothing to create: `missingCombinations` went through `variantMatrix([])`,
  which is empty.
- Now a product with no named option is missing exactly one combination, the empty one, until a variant
  with no options exists. It is created as SKU = the handle's slug, title "Default" (`DEFAULT_VARIANT_TITLE`;
  the core requires a title), `options: {}`.
- Options that are named but have no values still offer nothing.
- Found in the brand D run (worked around there with "Size: One size").

### Fixed — #823: the count form can reach any stock item

- HQ › Warehouse › Cycle counts' "Stock item" list was the first 100 items by SKU, so an item past them could
  never be counted, and counting is the only admin path that puts stock on hand. Brand D's first product was
  one of them.
- Now a "Find the item by SKU" search (`?count_sku=`) asks the API for matching items (`listStockItems({ sku })`).
- Each stock-item row has "Record a count", which opens the form with that item preselected (`?count_item=`).
- The form says when the list is capped (from the API's `total`, never inferred from 100), and a failed item read
  shows the error instead of "no match".

### Tests — the onboarding e2e no longer waits out the scope cache (#819)

- `e2e/hq-onboarding.spec.ts` reads the new store's Settings straight after activation. The 45 s reload loop
  is gone: since #819 the core drops its cached staff scopes on onboarding, so the store is in the owner's
  scope on the next request.

### Changed — #815 review follow-ups (Refs #809)

- `updateShippingOptionAction(storeId, optionId, values)` re-reads the option from the core
  (`listShippingOptions`) instead of trusting the page's copy. The stored currency decides how the price's
  digits are read, and the patch is diffed against the stored row. An option the store does not list is
  refused before any write.
- The readiness panel's quick create is now `createCountryShippingOptionAction`. Options are never deleted,
  so a plain create of `standard-<cc>` would 409 once an earlier one was deactivated. Instead:
  - an INACTIVE `standard-<cc>` in the same currency is reactivated with the typed name and price (and the
    country added back);
  - otherwise the next free code (`standard-<cc>-2`, …) is created.
  - The panel says which: "NL: shipping option created (standard-nl)." / "NL: the inactive option
    standard-nl was reactivated."
- A zero-decimal amount typed with thousands separators ("1,980" or "1.980.000" for JPY) now says
  "Type 1980 without separators: JPY amounts are whole units". This uses `moneyErrorMessage`'s new optional
  `typed` argument; the money field and the shipping forms pass it.

### Added — #809: shipping options (Admin API 0.4.28), in #815

- Store · Settings › **Shipping options** (`#shipping-options`):
  - **list:** code, name, price in its own currency, countries, active/inactive.
  - **add:** code, name, a currency from the store's, price, countries.
  - **edit:** name, price, countries; only changed fields are sent.
  - **deactivate / reactivate:** rows are never deleted.
  - Viewer reads, store_admin writes.
  - Prices are typed in the currency's own units and parsed with its digits (#810): `1980` for JPY is 1980
    (¥1,980), `4.95` for EUR is 495.
  - A live store's 409 `missing_shipping_countries` is said in words ("would leave JP without an active
    shipping option …").
- Readiness panel:
  - `shipping_options` in the missing list ("a shipping option for NL");
  - one inline "Create a shipping option for XX" per country (store default currency, flat `manual` price);
  - a link to Settings.
  - Both inline creates (tax rates too) are now offered only with store_admin on the store; otherwise the
    relation needed is named.
- New code: `src/lib/shipping-options` (SHIPPING_PERMISSIONS guard rows, schemas, patch, words),
  `src/app/actions/shipping-options.ts`, `src/components/shipping-options`.
- Tests: actions 24, screens 9. hq-onboarding.spec now walks tax → refused for shipping → quick-create EUR
  4.95 → active → read back on Settings.

### Fixed — #810: no currency fallback on the promotion and price-list pages

- New promotion, promotion detail and price lists took `'EUR'` when the store read failed, and money is
  parsed with the currency's digits: `500` typed for a JPY store became ¥50,000. A failed store read
  now renders the error panel instead of the form (the detail still shows the promotion, the list
  page still lists). Tests per site with a JPY store (`test/promotions-currency.test.tsx`).

### Tests — #763 follow-ups (Refs #731)

- The middleware's authenticated and token-refresh paths are pinned: the response carries the CSP,
  the forwarded request carries the same nonce and CSP, and on a refresh both the browser and the
  current render get the refreshed session cookie (mutation-checked both ways).
- `KEYCLOAK_URL` is read per request: one loaded middleware follows the environment from one
  request to the next. The built middleware keeps `process.env.KEYCLOAK_URL` as a runtime read, and
  `next start`'s edge sandbox copies the server's process.env, so the image (built without it)
  takes it from the pod.

### Security — Phase 6 D4 (#731): dependency bumps and security headers

- `next` ^15.5.25 → ^15.5.28 (critical GHSA-2464-fhr4-w9xw, high GHSA-p3m5-59mp-jv5r; sharp 0.35.5
  with it), `zod` ^4.5.4 → ^4.6.6 (GHSA-mrhx-c7xc-m3w5). Admin-tree production audit: 1 critical /
  6 high / 4 moderate before, 0 / 3 / 2 after. What remains is postcss 8.4.31 (+ source-map-js),
  pinned exactly by `next`: a root override.
- Content-Security-Policy per request from the middleware (`src/lib/security/csp.ts`): nonce +
  `'strict-dynamic'` scripts, no inline script, `connect-src 'self'`, `frame-ancestors 'none'`,
  `form-action` this origin + Keycloak. The root layout renders every page per request so Next
  stamps the nonce. `/auth/error` is now matched (for its CSP) and let through without a session.
- next.config.mjs: `X-Content-Type-Options`, `Referrer-Policy`, `Permissions-Policy` (camera,
  microphone, geolocation denied), HSTS in production; `poweredByHeader: false`.
- `KEYCLOAK_URL` is required in production (a missing or malformed value throws in the middleware
  instead of falling back to localhost in `form-action`). zod `jitless` preset in
  `src/instrumentation-client.ts` (zod 4's eval probe was the one CSP violation the e2e found).
- Tests: `test/security-headers.test.ts` pins every header and directive; `e2e/csp.spec.ts`
  checks the headers on a production build and that the AI copy editor, BI and onboarding raise
  no CSP violation.

### Added — #642: the store-view rail entry for BI

- `STORE_SECTIONS` gains `bi` (label BI, after Orders), `viewer` on the store like Catalog and
  Orders (`queryMetrics` is `viewer` on `store:*`; the server scopes every statement). It links
  `/<storeId>/bi`, window 12's page (#604). The navigation, role-access and rail tests list it.

### Added — #608 (CONTRACT CHANGE #664): AI product copy drafts in the product editor (Admin API 0.4.26)

- Product page "Draft copy with AI": locale + fields → `draftProductCopy`; side-by-side current vs
  editable draft with a line diff; "Use this field"; Save sends a partial `updateProduct` (accepted
  fields only, default locale only; bullets into the description as a list; seo merged). Model and
  template id/version shown; brand-voice hint when `brand_voice_source: default`; role gate below
  store_staff.
- Every error in words with the editor intact; `Retry-After` counted down on the button
  (`ApiResult.retryAfterSeconds`, `parseRetryAfter` in the API client).
- Wrapper `draftProductCopy`; guard rows `draftProductCopy` / `updateProduct` (store_staff);
  `src/app/actions/copy-drafts.ts`; `src/lib/copy-drafts`. Tests: unit 35, component 15, Prism 6.

### Added — #520 (CONTRACT CHANGE #522): store tax rates (Admin API 0.4.23)

- Store · Settings → Tax rates: list (country, region, category, name, bp and %), edit name/bp,
  delete after asking (409 `last_rate_of_market_country` said with the way out), add (country,
  optional region and category, name, bp). Wrappers `listTaxRates`, `createTaxRate`,
  `updateTaxRate`, `deleteTaxRate`; `TAX_PERMISSIONS` guard rows (store_admin); actions in
  `src/app/actions/tax-rates.ts`; `src/lib/tax-rates`.
- Readiness panel: activateStore's 409 `tax_rates` + `missing_tax_countries` → "a tax rate for XX"
  and one "Create a rate for XX" form per country; `ActionResult.missingTaxCountries`;
  `activationMessage` names the countries (also on the Store view's #420 message).
- e2e: the onboarding journey proves the refusal for NL, creates the rate from the panel, then
  activates (`G1 tax:` line). Tests: `test/tax-rates-actions.test.ts` (29),
  `test/tax-rates-screens.test.tsx` (10), Prism `test-contract/tax-rates.test.tsx` (7).

### Added — issue #518: Integration 3 G1 from the UI (core-mode e2e)

- `e2e/hq-onboarding.spec.ts`: after Activate, (a) the wizard's key answers `GET /store` as the new
  store; (b) HQ · Roles grants `store-staff` `store_staff` on the new store and shows it; (c) that
  user's token gets 200 with an empty product list on the new store and 403 on brand-b. One owner
  TOTP sign-in; one printed line per step. `staffToken` and `STORE_STAFF` / `BRAND_B` in
  `e2e/staff.ts`.
- Comment-only nits from the #481 review: the warehouse page no longer says the ledger waits for
  #469; `src/lib/api/admin.ts` names Admin API 0.4.22.

### Added — #468 follow-up: stock item ledger, reservations, approve preview (Admin API 0.4.16), warehouse codes (0.4.17)

- Store inventory names each row's warehouse by its `warehouse_code` (#475) for store
  principals instead of a short id; HQ principals keep the names from `listWarehouses`.
- The approve preview reads a 409 by its `details.reason`; only a reason-less 409 (the mock) is
  taken as superseded.
- `ApproveButton`: preview and approval in separate transitions (the button no longer reads
  "Approving…" while only the preview has resolved); `test/contract-form.test.tsx` waits for
  the async validation message.
- `/warehouse?item=&view=movements`: an item's ledger (`listStockItemMovements`) — brand or pool,
  reason in words, signed delta, reference, actor; warehouse filter, own paging (`dpage`).
- `/warehouse?item=&view=reservations`: its reservations (`listStockItemReservations`, open /
  released / all) with the brand, variant sku, order or cart hold and `allocation_rule` in words.
- Approve: `previewCycleCountReconcile` (server action, operations on hq) shows the recomputed delta,
  status and tolerance before confirming, "may differ" kept; superseded → said, no Approve; other
  failure → the flag's delta. Wrappers + pins + guard row; unit, component and Prism contract tests;
  the owner core journey opens the ledger, the reservations and (when a flagged count exists) the
  approve preview, read-only, logging which path ran.

### Fixed — issue #468 follow-up (review of #474)

- `/warehouse` reads nothing for a principal without `operations` on hq: the principal is loaded
  first and the guard answers alone (no `listStores` / `listWarehouses` / `listStockItems` /
  `listCycleCounts` with a token the section refuses).
- Store inventory calls `listWarehouses` (viewer on hq) for HQ principals only; a store principal
  sees a short warehouse id and the filter offers the warehouses in its rows, instead of a 403,
  raw ids and an empty filter.

### Added — issue #468: HQ warehouse (stock pool, cycle counts), store inventory, payment status voided (Admin API 0.4.15)

- `/warehouse` (operations on hq): stock items with variants per brand and pool levels per
  warehouse; "Pool a variant" (`mapVariantToStockItem`) asks first naming both brands, 409 "move the
  stock first" with on-hand/open reservations, 404 in words. Cycle counts: list (warehouse, item,
  status), Record (`createCycleCount`), Reconcile (applied / flagged), Approve (`approve: true`)
  with the flag's delta labelled "recomputed on approval; may differ"; 409 superseded (both
  causes), 409 negative on-hand, 422 `counted_at`, 404, 400 said as window 11's brief writes them;
  "reconcile the newest count of a shelf", older open counts tagged.
- `/{storeId}/inventory` (new Store section, viewer): rows keyed by (variant, warehouse) with the
  pool's numbers, never summed; "Shared with N brands" only for viewers on hq.
- Orders: payment status `voided` (#466) — lowercase like every status label, neutral tone, in the
  payment filter.
- Wrappers `listInventoryLevels`, `listStockItems`, `mapVariantToStockItem`, `listCycleCounts`,
  `createCycleCount`, `reconcileCycleCount`; guard rows (operations on hq); `src/lib/warehouse`.
  Tests: `test/warehouse-actions.test.ts` (25), `test/warehouse-screens.test.tsx` (30),
  `test/inventory-screens.test.tsx` (7), navigation/role-access lists + inventory, Prism contract
  `test-contract/warehouse.test.tsx` (9, port 4220), e2e `e2e/warehouse.spec.ts` (4, not yet run).
- CONTRACT CHANGE #469 filed: item movement ledger, item reservations with `allocation_rule`,
  reconcile preview — nothing calls them yet.

### Added — issue #428 B: brand onboarding wizard and readiness panel; #420 activation 409

- `/onboarding`: legal entity → store basics → primary domain → review → `onboardStore`; the 201's
  publishable key shown once (state only, gone on Done); the 200 repeat says so with no key;
  400/409/422 `details` mapped onto the owning step. `/onboarding/{storeId}`: status + Activate
  listing exactly `details.missing`. `/stores/new` redirects to the wizard.
- #420: `activateStore`/`updateStore` 409 `details.missing` / `details.status: archived` said in
  words under Status (`activationBlocked`, `ActionResult.missing`); the HQ store form activates via
  `activateStore` after saving the other fields; the Store view keeps `updateStore` (store_admin).
- Wrappers `onboardStore`, `activateStore`; guard rows (owner on hq). Tests: `test/onboarding.test.ts`
  (23), `test/onboarding-screens.test.tsx` (9), settings #420 case, Prism contract
  `test-contract/onboarding.test.tsx` (6, port 4219), e2e `e2e/hq-onboarding.spec.ts`.

### Changed — issue #431: the customers journey asserts the real detail only

- The core serves the admin customer routes since #429, so the not-available branch of the
  customers e2e journey (and `EXPECT.customersRoute`) is gone; the placeholder itself stays covered
  by `test/api-mode.test.tsx`.

### Added — issue #428 A: HQ roles (Admin API 0.4.12)

- `/roles` (owner on hq): staff users; per person relations with Assign (model-grantable pairs only)
  and Revoke (asks first; ends their sessions); their audit entries per store (`actor_id`); Invite
  (`inviteUser`, then `assignRole` for the optional initial relation — the contract's invite takes
  no role; a failed grant is reported with the user shown).
- Wrappers `listUsers`, `inviteUser`, `listUserRoles`, `assignRole`, `revokeRole`, `listAuditLog`;
  `src/lib/roles` (grantable pairs, schemas); `ROLES_PERMISSIONS` in the shared guard
  (organization-scoped operations pass no store id).
- Tests: `test/roles-actions.test.ts` (14), `test/roles-screens.test.tsx` (12), Prism contract
  `test-contract/roles.test.tsx` (7, port 4218), e2e `e2e/hq-roles.spec.ts` (+ `e2e/owner.ts`).

### Fixed — issue #430: the customers e2e journey reads the core's real customer

- Core mode links the seeded customers-realm user to brand-a through the Store API first
  (`e2e/core-customer.ts`: `test-cli` customers-realm token + seeded publishable key,
  `POST /store/customers`, idempotent), then asserts the real list, detail ("Jane Doe"), consent and
  the gated erase. A core without the admin customer routes (main before #429) still gets the
  not-available assertions; the placeholder itself stays covered by `test/api-mode.test.tsx`.

### Fixed — issue #398: tests no longer read a transition-set state synchronously

- Assertions on state a server action's result sets inside `startTransition(async …)` (refusal
  alerts, the one-time key reveal, PublishControls' result, server field errors, `router.refresh`)
  now wait for the commit (`findBy…` / `waitFor`) — `test/settings.test.tsx`,
  `catalog-refusals`, `contract-form`, `variants-panel`, `orders-capture-label`. Synchronous UI
  (opening a question or a form) is still asserted synchronously.

### Fixed — issue #353: Sign out leaves nothing signed in, whatever happens on Keycloak's page

- The logout route ends the realm SSO session **server-side** first (`endKeycloakSession`: the
  refresh token posted to the end-session endpoint), then drops the local session
  (`Clear-Site-Data: "cookies"`, `no-store`, both chunks), then redirects (303) to Keycloak's
  end-session with `id_token_hint` and `post_logout_redirect_uri` `<app>/` (trailing slash, the
  registered `/*` pattern). Root cause, reproduced on Prism + the shared Keycloak: cookies were
  already cleared, but an abandoned confirmation left the realm session live and the next request
  signed the user back in silently.
- The middleware checks the session against Keycloak's userinfo (`sessionIsLive`, fail closed,
  cached 30 s per `sid` per process — `src/lib/auth/liveness.ts`): a copied pre-sign-out cookie is
  sent to sign-in within 30 s; a Keycloak outage sends the user to sign-in, not a 500. The core is
  untouched (offline JWT verification).
- Tests: `test/logout.test.ts` (real OIDC helpers, stubbed Keycloak: order of operations, refusal
  and outage still drop the local session, old cookie redirected, outage → sign-in),
  `test/middleware.test.ts` (+3: not-live → sign-in, 30 s cache per session, refresh = live), e2e
  "sign out holds even when the Keycloak page is abandoned, and a copied cookie dies" (Prism +
  shared Keycloak, PORT=3200).

### Added — issue #357 (Integration 2a): Capture and Buy label; order status from the core (Admin API 0.4.9)

- **Capture** (`capturePayment`, store_admin) on an `authorized` payment in a new **Payments** card:
  asks first, whole or partial (minor units, ≤ authorised); 409 → message; 422
  `provider_unsupported` → "not available for this payment provider" (`ActionResult.unavailable`),
  a neutral note rather than an error.
- **Buy label** (`buyShipmentLabel`, operations on hq) on a `packed` shipment: asks first; the row
  then shows the label link and tracking number; 422 → "not available for this shipment's carrier —
  attach the tracking number with Update instead".
- The order header adds the #350 meaning of the status the core reports (`orderStatusMeaning`).
  Refund still lists captured payments only (tested).
- **Server-side guard on every order action** (house rule): `refuseUnlessPermitted` moved to
  `src/lib/permissions/guard.ts` and serves both `REGISTRY_PERMISSIONS` and the new
  `ORDER_PERMISSIONS` (pinned against the yaml); path ids uuid-checked. One test per action proves
  the refusal precedes the API (`test/orders-actions.test.ts`). The Prism contract test for an
  empty shipment update now meets the guard first (Prism's principal lacks `operations`).
- Core-mode journeys `e2e/orders-core.spec.ts`: capture → refund and plan → pick → pack → buy label on
  the run's own order; each skips with its reason on 422 `provider_unsupported`. Not run here (no
  machine); the advisory job runs them.
- #345 review nits: README refund wording and the per-run guest order + stock it takes; the
  non-uuid storeId test asserts `/admin/me` is never asked; a nested list whose parent may be
  missing (`GET …/orders/{id}/shipments`) is not a bare collection read — it needs the core's
  unmounted marker to become "not available".
- Screenshots against the Prism mock in `apps/admin/docs/orders/`.

### Fixed — issue #285: core-mode e2e no longer depends on a long-lived database

- **Orders journey (core mode)** places its own guest order through the Store API first
  (`e2e/core-order.ts`: cart → in-stock variant → NL address + shipping → `manual` payment session →
  complete with an Idempotency-Key; the seeded brand-a dev key from `STORE_PUBLISHABLE_KEY` or
  `.env.example`) and finds it by its display id. The mock run is unchanged.
- **Refund journey (core mode)** skips with the reason in the skip message: the seeded manual
  provider authorises only; capture is Stripe-only, so no run can produce a refundable order.
- **404 on a collection read is "not available on this API yet"** (core mode, `reclassifyUnmounted`):
  a `GET` whose last segment is not an id, or any 404 carrying the core's own unmounted marker
  ("`<METHOD> <path> is not implemented`"), becomes 501 `not_implemented`; a plain 404 `not_found`
  on a single record stays "was not found". Since #308 the core answers unmounted `/admin` paths
  with 404 `not_found`, which the customers screen showed as "Customers was not found".
- #338 review nits: refused-role tests for `createStoreAction` / `updateStoreAction`, a cross-store
  case and a `/admin/me` 500 case in `test/settings-actions.test.ts`; the guard uuid-checks the
  store id; README/CHANGELOG screenshot paths carry `apps/admin/`.
- Core-mode run 2026-10-05 (core :9000 from this branch, real Keycloak, fga:seed): 22 passed,
  1 skipped (refund, reason above).

### Added — task 2.5b, issue #117: revoke, primary domain, enabled sets (Admin API 0.4.8)

- **Enabled currencies and locales** in General (`updateStore` set replacement; `CodeListField`;
  the default always kept and sent first). store_staff reads them.
- **Make primary** per domain (`updateDomain { is_primary: true }`, owner on organization:hq).
- **Revoke** per API key (`revokeApiKey`, store_admin): asks first; the last live publishable key
  has no button and says why; 409 `last_live_key` is mapped to a plain message.
- **Server-side permission check** in every registry server action (`refuseUnlessPermitted`):
  the operation's `x-permission` from `REGISTRY_PERMISSIONS` against `/admin/me`, refused with the
  contract's 403 body before the API; the table is pinned against `admin-api.yaml` in a test.
- #287 review nits: a non-404 failure on `/health` is `unreachable`, not the mock; route labels
  fold numeric ids too; README says :9100 was that run's port, :9000 the default.
- Tests: `test/settings-actions.test.ts` (12: every action × role, 401, uuid ids, 409 mapping,
  sets), `test/settings.test.tsx` (+13), contract settings 15 (+5), mock e2e settings journey.
- Real core run 2026-10-05 recorded in the README (sets, revoke, last-live note + 409, primary
  move, store-staff refused by the server action and the core); screenshots `apps/admin/docs/settings/2-5b-*`.

### Added — task 2.6, issue #118: the real core as a first-class mode

- **API mode line** above every page (`ApiModeBanner` in the shell): a `/health` probe (core 200,
  Prism 404; cached a minute, 1.5 s timeout) shows `Prism mock · contracts X` or
  `Core · contracts X`, and a **warning, never a block**, when the core reports another contracts
  version, reports none (until REQUEST #284 adds `X-Contracts-Version`), or does not answer.
- **Not-implemented detection** in `adminCall`, core only: a 404 without `not_found`, or a 401
  while `/admin/me` with the same token answers 200 (until #265), becomes 501 `not_implemented`
  with the route; `ApiStatePanel` / `RequestErrorPanel` render "Not available on this API yet"
  naming it, instead of a missing record or a false "session ended".
- **`E2E_API=core`** runs the whole suite against the core: no Prism, the app started (or reused)
  against `CORE_URL`, a fast failure with instructions when the core is down; `e2e/api-mode.ts`
  holds the mode differences; core-mode journeys stamp what they create and confirm nothing
  irreversible. Default `pnpm e2e` unchanged. CI variant: REQUEST #285.
- Tests: `test/api-mode.test.tsx` (probe, cache, verdicts, the three cases — expired session,
  unmounted 401, unmounted 404 — plus not_found, Prism and `/admin/me` pass-throughs, panels).

### Added — task 2.5, issue #117 (part one): Store settings (Admin API 0.4.6)

- **Settings** `/{storeId}/settings`, open to store_staff and up (the section was store_admin):
  General (`updateStore`: name, status, default currency / locale / country, timezone; a move to
  paused or archived asks first), Domains (list; add with make-primary for **owner on
  organization:hq** only), Sales channels (list; create for store_admin), API keys (list and create
  for store_admin; publishable only in the Store view; the plain key shown once and gone after
  "Done"). Below the needed relation each form is replaced by a line naming it; below store_admin
  the keys list is not requested and the card is the relation panel.
- `updateStoreSettingsAction` parses with `storeSettingsSchema.strict()` — HQ fields in an edited
  request are refused before the API.
- `src/components/registry/`: server-rendered lists plus client forms, shared by the HQ store page
  and the settings page (the HQ `api-keys-panel` / `registry-panels` are gone; no record crosses
  into a client component). Registry actions revalidate both paths.
- Tests: `test/settings.test.tsx` (permission table, rendered page per role, status confirmation,
  one-time key), `test-contract/settings.test.tsx` (8 operations + documented 403/409/401), e2e
  settings journey.
- **Not yet:** revoke key, move the primary domain, enabled locale/currency sets — CONTRACT
  CHANGE #279 → 2.5b, which closes #117.

### Changed — review nits from #268 and #276

- `markClientSafe` refuses (at compile time) a PII record or an object holding one; the guard
  test recognises a comment-preceded `'use client'` and follows exported type aliases of PII
  records across modules (it found `orders/quantities` exporting `Order`).
- `priceUpsertRowSchema` refuses a compare-at below the amount server-side (batch test added).
- `upsertPricesAction` returns `ActionResult<AdminResponse<'upsertPrices'>>` (no conditional-type
  trick); `toPromotionInput` spreads a shared builder instead of re-setting three fields.

### Added — task 2.4, issue #116: Promotions and price lists (Admin API 0.4.5)

- **Promotions list** `/{storeId}/promotions` (viewer): `listPromotions` with the contract's sort
  (name / code / status / starts_at / created_at; there are no filters), the value described per
  type ("10 %", "€5.00", "free shipping", "buy 2 get 1 free" — `describeValue`, basis points and
  minor units never through a float), status pill, schedule, uses / limit, stackable or exclusive.
  A **usage card** for the last 30 days from window 17's `getPromotionReport` (uses, discount
  given, revenue per code), read in parallel and failing alone into `ApiStatePanel`.
- **Promotion form** `/promotions/new` and `/promotions/{id}` (`store_admin`; others get the
  read-only detail): RHF + Zod (`src/lib/promotions/form.ts`) with type-dependent value entry — a
  percentage kept as basis points, a `MoneyField` amount in minor units with a currency, nothing
  for free shipping, buy/get quantities and a discount percentage for buy-x-get-y — conditions
  (minimum subtotal, product / category / customer-group / sales-channel ids, first order only),
  usage and per-customer limits, schedule, status; stackable and exclusive are mutually exclusive
  in the UI as in the contract's semantics. `code` and `type` are inputs on create and read-only on
  edit; the update action sends `PromotionPatch` only. `MatchesContract` pins both bodies; the
  server action re-validates with the same schema; the API re-checks `store_admin` → `ActionRefusal`.
- **Price lists** `/promotions/price-lists`: the list (no paging in the contract) and a create
  form (code, name, type, currency, group id, channel id, period, status, priority). The contract
  has no update or delete of a list and no read of a list's prices, so none is offered — the
  editor reads current prices from the products' variants (`variant.prices` by `price_list_id`).
- **Prices editor** `/promotions/price-lists/{id}`: one row per variant of the products found
  (catalog search), the list's current price, editable amount / compare-at / minimum quantity in
  `MoneyField`s, Save sends **only the changed rows** to `upsertPrices`. **CSV import**: paste
  `sku|variant_id, amount, compare_at?, min_quantity?` (header optional), **Preview** shows a
  verdict per row — accepted, or rejected with the reason: a non-integer minor amount (`12.345`
  in EUR, `12.5` in JPY, words, negatives), an unknown SKU, a compare-at below the amount, a bad
  minimum quantity — and **Import** sends only the accepted rows. Nothing is sent before the
  preview is confirmed.
- **Server-side batch re-validation**: `upsertPricesAction` validates every row of a batch with
  `priceUpsertBatchSchema` (uuid, integer ≥ 0 amounts, integer ≥ 1 min quantity) and refuses the
  whole batch naming the offending row when any row fails — nothing partial is sent. Test: a
  manipulated batch with a non-integer amount, a negative, a string, a bad uuid, a zero minimum,
  one bad row among good ones, an empty batch, and a non-array never reach the API.
- Wrappers for the eight operations; `priceListCreateSchema`, `priceUpsertRowSchema`,
  `priceUpsertBatchSchema`; `actions/promotions.ts`, `actions/pricing.ts`; projections
  (`src/lib/promotions/projection.ts`) for the list rows and the editor header, per the client-safe
  rule. Tests: `promotions-helpers.test.ts` (form → body per type, validation rules, read-back
  round-trip, value description, percent parsing), `pricing.test.ts` (editor rows and diff, CSV
  parser with every rejection, the batch re-validation), `test-contract/promotions.test.tsx`
  (list/get/create/patch, the 400/409/403 examples, price lists list/create, upsert + 400); e2e:
  the list, the per-type validation on the form, and the CSV preview rejecting rows on the mock.
- **Verified against the real core** (2026-09-24, core Phase 2 on :9100, real `store-admin`
  token): the promotions list showed the seeded WELCOME10; a price list was created and one price
  imported through the CSV preview ("Saved 1 price."). Screenshots in `docs/promotions/`. Two
  findings, both fixed here: (1) the core refuses `rules.get_discount_bp` on anything but
  buy_x_get_y, which the form was sending for every type because the generated type requires it —
  now sent for that type only; (2) the core keys validation details by JSON pointer
  (`{ "/value": "…" }`), which `mapServerError` did not read, so the form showed a bare "invalid
  promotion" — pointer-keyed details now land under their fields, or at form level named. The
  usage card's report route (`marketing/reports/promotions`) is not mounted by the core and
  answers 401 like every unmounted route (#265), so the card shows the session-ended panel there.
- Two #268 nits: the rail spec writes screenshots to `test-results/rail` unless `RAIL_SHOTS=docs`,
  so a routine run no longer re-saves the committed images; the test fixture ids are valid uuids
  with hex-word tails (`…face`, `…cafe`), never digit tails.

### Added — task 2.3, issue #115: Customers and consent (support-gated)

- **List** `/{storeId}/customers`: `listCustomers` with the contract's sort (created_at / email /
  last_name), `q` for email or name, `group_id` honoured from the URL; email links to the detail,
  name falls back to the email's local part (never "null null"), status pill, consent summary
  ("1 of 2 channels").
- **Detail** `/{storeId}/customers/{customerId}` — the PII (email, name, phone, identity, consent)
  is rendered in the **server component** behind the `support` gate; the client components receive
  exactly the fields they show: the edit form its four inputs (name, phone, group id, status), the
  erase control only ids. **Consent per channel** with granted / when / source, read defensively
  from the contract's free-form object (`src/lib/customers/consent.ts`): the documented shape, a
  bare boolean, and anything else (shown verbatim, never thrown). "Orders by this customer" links
  into the orders list's email filter. **Erase (GDPR)** for `store_admin`: a typed `ERASE`
  confirmation, the bodiless `202` reported as scheduled, the page re-reads to show `erased`, and
  an erased record can no longer be edited.
- **Analyst**: the Customers entry is hidden (existing navigation matrix) and a direct URL renders
  the 403 panel naming `support` — `test/customers.test.tsx` renders the guard with every seeded
  role; support, store_admin and owner see the list, store_staff/finance/operations/analyst do not.
- **CONTRACT CHANGE #264** filed (accepted in principle): addresses read, GDPR export (202),
  customer-groups list — three additive operations with exact diffs. No placeholder UI; the group
  id is a plain uuid field until the list exists, and the README names the issue.
- **Review fix (#268): the list tables receive projections, never contract records.** The
  customers page handed the full `Customer[]` to the `'use client'` table, so every listed
  customer's phone, identity id and raw consent crossed the wire in the Flight payload — the #263
  lesson, missed again at write time. Now `src/lib/client-safe.ts` is the one way a record reaches
  a client component: `makeProjection(record, keys)` / `markClientSafe` produce **branded**
  objects with exactly the keys named, and a `ClientSafe<…>` prop does not accept the record.
  `src/lib/customers/projection.ts` builds the `CustomerRow` (email, name, status, a precomputed
  consent summary, group id, date); the orders list gets the same treatment (`OrderRow` drops
  the `customer_id` the table never showed); `updateCustomerAction` answers `null` instead of the
  updated record (an action's result is client-side data too). Tests:
  `customers-projection.test.ts` (keys, wire JSON scanned for the phone/identity/channels, the
  type-level exclusion), the orders projection test gained the list row, and
  **`client-props-guard.test.ts`** walks every `'use client'` file under `(store)` and `(hq)`
  (window 17's `marketing/**` excluded) and fails on any `AdminComponents['Customer' | 'Order' |
'OrderSummary' | 'StaffUser' | 'Address']` — the write-time guard the reviews asked for.
- The two #263 nits: `requiresRelation(relation, object)` in `state-panel.tsx` builds the
  contract's Forbidden body once, for both section guards and the pick-lists page; the shipment
  update action uses `fieldNames(shipmentUpdateSchema)` instead of a hand-written list.
- Wrappers for the four customer operations; `customerUpdateSchema`; `actions/customers.ts`
  (empty strings are not sent, an empty group id clears the group). Tests: unit
  (`customers.test.tsx`: consent shapes, table, gate per role, form incl. uuid refusal and the 403
  panel, erase confirmation + 202), contract (`test-contract/customers.test.tsx`: list/detail/
  update/erase against the spec's examples, the actions, the documented 401/403), e2e (list →
  detail → consent table → erase asks for the typed confirmation).
- **Against the real core:** the core has no customers module until Phase 3 (window 13). The run
  showed it answers **401**, not the contract's 404, for the unmounted route (Medusa's own admin
  auth catches unmatched `/admin/*` paths), so the screen shows the session-ended panel instead of
  not-found — `docs/customers/core-unimplemented.png`, filed as #265 for window 1. The 2.6
  "not implemented yet" panel keys on 404 once that lands.

### Added — task 2.2, issue #114: Orders (Admin API 0.4.5)

- **List** `/{storeId}/orders`: `listOrders` with the contract's filters (status, payment status,
  fulfilment status as pressable pills; `q` for order number or email) and sorts
  (placed_at/display_id/total/status), all in the URL. Money is rendered from
  `{amount_minor, currency}` in the store's `default_locale` (`getStore` read in parallel, fails
  alone → en-GB), never through a float on the way; every status is a pill with its name.
- **Detail** `/{storeId}/orders/{orderId}`: lines with unit/discount/tax/total and shipped/returned
  counters, totals, shipping method and promotion codes, the customer's email and addresses
  (rendered in the server component — PII never becomes a client prop), and one **timeline** built
  from payments, refunds, shipments and returns (`src/lib/orders/timeline.ts`, pure).
- **Actions**, each behind an inline confirmation, each offered only when the relation
  (`src/lib/orders/permissions.ts`, mirrors the operations' `x-permission`) and the order's state
  (`src/lib/orders/quantities.ts`) allow it, each re-checked by the API with a refusal rendered as
  `ActionRefusal`: cancel (`store_admin`, reason required, only while nothing shipped); **line
  edits before fulfilment** — lower a quantity strictly below the current one, cancel a line, and
  the last line is never offered (the contract's 409: cancel the order instead); refund
  (`support`, `MoneyField` capped at captured − refunded-or-pending, the store's
  `support_refund_limit_minor` stated as the per-refund ceiling, reason enum, payment picker when
  more than one capture); request return (`support`, per-line quantity ≤ shipped − returned);
  fulfil = plan a shipment (`operations` on HQ: warehouse from `listWarehouses`, per-line quantity
  ≤ fulfillable, carrier/service); per shipment pick, pack (parcel count) and update
  (status/tracking); receive a return (warehouse + condition per item).
- **Pick lists** `/{storeId}/orders/pick-lists` (`operations`): shipments waiting to be picked or
  packed grouped by warehouse, filters by warehouse and status, Pick/Pack from the row. Without
  the relation the page names it (`ForbiddenPanel`) rather than 403-ing from the API.
- **Refund idempotency**: `idempotencyKeyHolder` mints one `Idempotency-Key` per attempt and keeps
  it across failures (network, 5xx, 409), minting a new one only after a success — so a request
  that timed out after the provider acted cannot refund twice on retry. The server action refuses
  a key the contract would (min 8 chars) before building a request.
- **Wrappers** in `src/lib/api/admin.ts` for all thirteen order/fulfilment operations; Zod schemas
  for the inline request bodies in `src/lib/forms/schemas.ts`.
- **Tests**: `orders-helpers.test.ts` (quantities, ceiling, key holder, timeline order, the
  permission table for all seven roles + unassigned), `orders-screens.test.tsx` (money in locale,
  gating per permission set, every confirmation, the retry-reuses-the-key proof, the 403 panel,
  ceiling cap, line-edit guards, pick/pack/receive), `test-contract/orders.test.tsx` (every
  wrapper against Prism, the actions, and the documented 401/403/409 examples on the order
  operations). Test keys are words. e2e: list → detail, and the refund asks first.

- **Verified against the real core** (2026-09-24, core Phase 2 on :9100, real Keycloak token,
  OpenFGA permissions, `store-admin`): the list rendered the four orders window 3's live checks
  had placed (#1000–#1003, pending / authorized / unfulfilled, EUR), the detail rendered #1003
  with lines, totals, addresses, the cancel action (the only one the state allows: authorized,
  not captured, nothing shipped) and the timeline. Screenshots in `docs/orders/`. The run found
  one bug, fixed here: the core omits optional address fields (`region`, `company`, `line2`,
  `phone`) instead of sending `null`, and the address block printed a literal "undefined" —
  `AddressBlock` now treats missing and `null` alike (test).

### Changed — the four rail nits (2.2 step 0, canonical list in Memory-4-admin)

- **R1** keyboard focus lifts a serpent exactly like hover (the brief: "hover / focus"); only the
  pointer did. **R2** a `prefers-reduced-motion` change while the page is open now switches to the
  list at once (and back); the query was read once at mount. **R3** the SVG no longer carries a
  second named group inside the named `<nav>` — one landmark, the buttons carry the names. **R4**
  the frame loop no longer runs six `querySelector`s per serpent per frame (parts cached per group)
  and the motes canvas pauses with the serpents when the tab is hidden. Each has a regression test.

### Fixed — REQUEST #251: `AdminResponse` maps `202` bodies

- `SuccessBody` in `src/lib/api/admin-client.ts` mapped `200`, then `201`, then fell through to
  `null`, so an operation answering `202` with a body typed as `null` — silently, because the
  fall-through is a valid type. `materializeSegment` (window 17's, answers with the queued
  `Segment`) was the live case; `eraseCustomer` (window 13, Phase 3) answers `202` with no body
  and still types as `null`. Order is 200 → 201 → 202 → `null`, so nothing that resolved before
  changes. A type-level test pins all four cases. Window 17 can drop its cast.

### Added — task 2.1b, issue #192: the Medusa rail and the dark design system

- **The sidebar is gone; the rail is the navigation.** `src/components/rail/MedusaRail` draws the
  head artwork (`public/medusa-face.jpg`, 117 KB, feathered with an SVG mask) and one procedural
  SVG serpent per section the principal may see, its label at the serpent's tip. The items are the
  same permission-filtered `hqNavItems` / `storeNavItems` the old sidebar received — a section the
  user lacks never grows a serpent, and the HQ/Store scope switch appears only when both scopes
  have sections. Nothing new is fetched and nothing here decides access.
- **Motion, as specified in `docs/admin-design.md`:** a load sequence once per session (the head
  surfaces, then each serpent draws itself out of the crown, 1.1 s, staggered 160 ms), a 7 s
  breathing on the head, an independent two-sine sway per serpent (≤ 9 px), hover/focus lift with
  a thicker body, pulsing gold eye and tongue flick, a gaze toward the pointer, and teal motes on a
  canvas. One `requestAnimationFrame` loop writes attributes directly (no React re-render per
  frame) and pauses while the tab is hidden. Every number is in `rail.config.ts`; every position
  comes from `serpent-geometry.ts`, pure arithmetic with no `getTotalLength`, so the same code runs
  in jsdom.
- **Accessibility and fallbacks:** each serpent is `role="button"` with `tabindex`, `aria-pressed`
  and a visible focus ring at the label; Enter and Space navigate. The list view (`RailList`, plain
  links with `aria-current`) replaces the serpents under `prefers-reduced-motion` (toggle locked
  on, no animation set up, no intro flag consumed), by default on touch devices (`hover: none`),
  or by the persisted toggle (`localStorage` `medusa-list`). Under 860 px the rail becomes a
  520 px band above the content. axe passes on both views (`test/rail.test.tsx`).
- **Tokens:** the brief's dark set replaces the light theme in `globals.css` — the only file that
  names a colour or a font. Existing primitives (Button, Badge, Card, DataTable, fields, state
  panels) restyle through the semantic names they already used; `gold` exists for serpent eyes
  only and is never used for text. Measured contrast is recorded next to the tokens.
- **Fonts committed, not fetched:** Cinzel, IBM Plex Sans and IBM Plex Mono as latin woff2 under
  `public/fonts` (OFL licences alongside), loaded with `next/font/local` so no build needs the
  network and no page loads a third-party script.
- **Tests:** `serpent-geometry.test.ts` (roots inside the head, even spacing, stillness at rest,
  sway ≤ the brief, tangent-aligned heads, arc length); `rail.test.tsx` with the 1.7 role fixtures
  (store_staff → no Settings serpent, analyst → no Customers, store_admin → no Finance and no HQ
  scope), scope switch, keyboard, persistence, reduced motion, the once-per-session sequence and
  axe. `shell.test.tsx` now covers `RailList`. e2e: `rail.spec.ts` (serpent buttons, keyboard,
  asset size and no third-party scripts, reduced motion, persistence, HQ scope with `E2E_API=core`)
  and the store-admin journey asserts buttons instead of links.
- Heads sit at most 120 units apart and the block is centred, so two HQ sections sit near the
  head rather than at the far ends of the column; seven store sections still fill it.
- **Review fix (#263): client panels receive projections, never the full order.** The detail page
  passed `AdminComponents['Order']` — email and both addresses included — to the three
  `'use client'` panels, and Next.js serialises client props wholesale into the Flight payload, so
  the PII reached the browser even though no panel read it. `src/lib/orders/projection.ts` builds
  a branded object per panel with exactly the keys it uses (lines, payments, refunds, shipments,
  returns, status, currency — no email, no customer id, no addresses, no metadata); the panel
  props are typed with the brand, so the full `Order` no longer typechecks as a prop.
  `test/orders-projection.test.ts` pins the key sets, walks the JSON that would cross the wire for
  the fixture's PII values, and asserts the type-level exclusion.
- Nit from the manager: `src/lib/api/admin.ts` no longer claims Admin API 0.2.0.
- **Known gap:** `E2E_API=core` could not be re-run — the core does not boot from `main` (#202,
  window 9's job file under Medusa's auto-loaded `src/jobs`). The HQ-scope screenshot was rendered
  against a Prism copy whose `/admin/me` example is the seeded `finance` principal (documented in
  the README); the core variant is re-run when #202 lands.

### Changed — Admin API 0.4.0: the catalog refusal tests drive the spec's own examples

- CONTRACT CHANGE #180 landed in 0.4.0: every operation now documents `401` and `403`, so
  `test-contract/catalog.test.tsx` no longer records "Prism answers normally" for a refused
  `updateProduct`. It asks Prism for the documented `403` and `401` and proves each arrives as an
  `ActionResult` refusal with no field error — the shape `ActionRefusal` renders as the panel.
- Version comments and the README/CLAUDE.md contract line say 0.4.0.

### Added — task 2.1, issue #113 (Admin API 0.3.0, no contract change)

- **A refused mutation renders the state panel, never a silent no-op.** `ActionResult`'s error
  variant now carries `refusal: { status, error }` for 401/403 (set by `toActionResult`), and the
  new `ActionRefusal` component renders `ApiStatePanel` from it — the same "you need `store_staff`
  on `store:…`" panel a screen shows when it cannot load. The product form, publish controls,
  variants panel and categories panel all use it; a 400 still lands under the field it names.
- **Publish asks first.** It emits `product.published` and is the moment a product becomes visible
  to shoppers, so it gets the same inline confirmation archive already had. Both render what the
  server returned (`status`, `published_at`), never an assumed outcome.
- **Media rows can be reordered** (move up / move down, thumbnail is row 1). `position` is no
  longer set by the form at all: the server action renumbers from the array order (REQUEST #68),
  so a number set client-side was only a second source of truth. Still URL-based until window 9's
  Cloudinary pipeline (CONTRACT CHANGE #168).
- **Category picker fix.** "— none —" is `value=""`, which is neither a uuid nor `null`, so the
  schema rejected every submit with no category — and because the field had no error slot, Save
  simply did nothing. It now sends `null`, and every product field shows its own error.
- **Contract tests** (`test-contract/catalog.test.tsx`, 14 tests): every catalog wrapper against
  Prism with `--errors`; the spec's own 400 and 409 examples mapped through `toActionResult` and
  rendered under the Handle input, wired through `aria-describedby`; and the screens driven through
  the _real_ server actions — list rows link to their product, detail shows status and offers the
  five missing variants, the Publish click is a real `POST …/publish`, Create variant gets its 201,
  creating a category resets the form. Prism is spawned per suite on its own port (`prism.ts`).
- **CONTRACT CHANGE #180** filed: no catalog operation documents 401/403 although every one carries
  an `x-permission`, so Prism cannot produce a refusal there; the refusal chain is proven on a
  registry operation (`states.test.tsx`) and with synthesized results (`test/catalog-refusals.test.tsx`).
- **e2e** extended: sign in → New product → editor (the id in the URL is the API's, not the
  form's), publishing asks first, media reorder in the editor.
- **Real-core journey** `e2e/catalog-core.spec.ts`, opt-in with `E2E_API=core` against an app
  started with `ADMIN_API_URL=http://localhost:9000`: sign in as `store-admin` → create a product
  with a fresh handle → create its two variants from the matrix → publish (confirmed) → the list
  shows it published. Passed on 2026-09-08 against core 2.2 with a real Keycloak token and OpenFGA
  permissions; screenshots in `docs/real-core-run/`. The sign-in helper moved to `e2e/staff.ts`
  and both journeys share it.
- Unit: 336 (was 304). Contract: 20 (was 6). E2E on the mock: 11 (was 8), plus 1 against the core.

### Changed — REQUEST #154: `playwright.config.ts` honours `E2E_CHANNEL`

- The config no longer pins `channel: 'chrome'`. `infra/ci/run-e2e.sh` decides the browser and
  exports `E2E_CHANNEL`; the config obeys it exactly: `chrome` uses the machine's Chrome, an empty
  but set value means Playwright's bundled chromium, and only an absent variable falls back to
  Chrome locally and chromium on CI. Window 3's conditional, plus the one-word fix from the request
  (`CHANNEL ? { channel } : {}`) so that `''` is not mistaken for a channel name.
- Nothing changes for a local `pnpm --filter @platform/admin e2e` run without the variable. On CI
  the double browser install can now collapse to one (window 5's follow-up).

### Changed — Integration 1: point the app at the real core with `ADMIN_API_URL`

- `env.adminApiUrl` now resolves `ADMIN_API_URL` first, then `MOCK_ADMIN_API_URL`, then
  `MOCK_URLS.admin` from `@platform/contracts` (`http://localhost:4011`). The root `.env.example` has
  defined `ADMIN_API_URL` all along and the app was quietly ignoring it, so a developer who set it
  kept talking to Prism with no sign anything was wrong. The mock variable stays as the fallback, so
  nothing changes for anyone who has not set the new one.
- The resolved value is validated as an absolute http(s) URL and throws naming the offending
  variable, the same bargain `sessionSecret()` makes — a bad base URL otherwise fails deep inside
  `new URL(base + path)` in a message that names neither the variable nor the value.
- `playwright.config.ts` and `vitest.contract.config.ts` now force `ADMIN_API_URL` to the Prism they
  start. Without that, adding the variable would have made every e2e and contract run inherit
  whatever the developer's `.env` pointed at — `ADMIN_API_URL=http://localhost:9000` would have
  silently turned a hermetic suite into a test of the running core.
- `test/env.test.ts`: the resolution order, the empty-string cases, trailing-slash normalisation and
  the validation failures.
- README documents running against the core: which routes it serves today (`/admin/me`,
  `/admin/stores`, `/admin/stores/{id}/products`, users/roles/audit-log), that real staff tokens are
  forwarded unchanged, and that every other screen 404s into `ApiStatePanel` rather than breaking.

### Added — task 1.8, issue #63 (no contract change)

- **Marketing** reserved in both views: HQ gated on `analyst` (owner implies it), Store gated on
  `store_staff` (store_admin implies it), matching `docs/marketing-scope.md`. finance and operations
  see neither, which is what the issue asks.
- A placeholder page each, listing what will live there (Overview, Campaigns, Segments, Feeds,
  Referrals, Reviews, Consent) and pointing at the scope doc. Deliberately self-contained — one file,
  no components of their own, and no API calls, since there is no marketing contract until
  contracts-v0.3 — so window 17 inherits a clean folder in Phase 2.
- Navigation and route-access fixtures updated for all seven seeded roles, and README and CLAUDE.md
  record both folders as reserved.

### Added — task 1.7, issue #30 (Admin API 0.2.0)

- `test/role-access.test.ts`: route access per role fixture, the other half of the navigation
  matrix. `navigation.test.ts` asserts what each role _sees_; this asserts what each role may
  _open_, because a URL can be typed and the two only agree if the section guards and the navigation
  are derived from the same rules. Every section is decided for every one of the seven seeded roles,
  so adding a section without deciding who reaches it fails a test rather than shipping.
- Playwright: the store-admin journey (sign in → switch store → products), plus the store outside
  `stores[]` getting the 403 panel with the switcher intact, an HQ section being refused, and sign-out
  ending the realm session. It is the only test that exercises the real realm, the app's own OIDC
  routes, the encrypted session cookie, the permission-driven navigation and the catalog screen
  together — everything else stubs at least one of them.
- `playwright.config.ts` starts the Prism mock and a production build of the app; Keycloak must
  already be up. It honours `$PORT` (default 3000) like the app does since #68, and derives both
  the base URL and `ADMIN_APP_URL` from it — though the port is not yet free to choose, because
  `admin-app` registers only `http://localhost:3000/*` as a redirect URI (REQUEST #82 asks for
  3200 as well). Documented in CLAUDE.md as #30 asks. CI wiring is REQUEST #80.

### Changed — REQUEST #68 and a media fix

- `start` is now plain `next start`, so the app honours `$PORT` (default 3000). A hard-coded
  `--port` beats `$PORT`, so the container would listen on one port while Docker and Kubernetes
  probed another and the pod would never become ready.
- Added `GET /health`, the other half of the image contract, and excluded it from the middleware's
  matcher — a probe redirected to the sign-in page never reports healthy. It reports only that the
  process is up: a liveness probe that fails when Keycloak or the Admin API is down would get the
  container killed and restarted, which fixes nothing and removes the instance that could still
  serve the error panels.
- **Media positions are renumbered from the array order** before the request is sent. The form
  assigned a position on append and never revisited it, so removing the first of three images sent
  positions 1 and 2 with no 0, and appending afterwards reused a number already in use. The array
  order is what the user actually sees, so it is what goes to the API.

### Added — task 1.6, issue #29 (Admin API 0.2.0)

- One pattern for every way a screen can fail, with `ApiStatePanel` as the single entry point:
  `401` → sign in again (not a retry, which would fail identically); `403` → names the relation and
  the object from `details`; `404` → scoped, saying which store was searched, because the API
  answers "not found in the caller's scope"; network/`5xx` → the only panel with a retry.
- Empty lists are split from errors, and "nothing yet" from "your filter matched nothing" — the
  first wants a create button, the second wants the filter cleared. `DataTable` takes an
  `emptyAction`, and the Stores and Catalog lists pass one.
- `src/app/error.tsx` and `src/app/not-found.tsx`: the router boundaries. The error boundary shows
  only `error.digest` — a server error message may contain whatever the server was holding.
- `/states`: every panel on one page for comparison, development only (`notFound()` in production)
  and built from the same components the real screens use, so it cannot drift from them.
- `pnpm --filter @platform/admin test:contract` — a suite that boots Prism itself and drives it with
  `Prefer: code=403` (and 401, 404, 200), proving a real refusal from the mock travels through
  `adminRequest` and comes out as the panel naming the missing relation. If the contract's documented
  error example stopped carrying `details.relation`, the unit tests would still pass and this would
  not.
- 37 more tests (266 unit + 6 contract): every panel has a heading and a next action, and none logs
  to the console — both asserted rather than assumed.

### Changed

- `tsconfig.json` now includes `test/` and `test-contract/`. The test files had never been
  typechecked.
- A `403` in a list used to render as "Admin API returned 403"; it now renders the panel that names
  the missing relation. The tests asserting the old wording were updated, not worked around.

### Added — task 1.5 review follow-up (#67)

- **Variants are now actually created and edited.** The product page reconciles the option matrix
  against the existing variants and offers only the gap: one button per missing combination, plus an
  explicit "Create all N" that names the count. Existing variants edit inline (SKU, title, price per
  currency) through `updateVariant`.
  Saving options deliberately does **not** create variants — a variant is a sellable thing with its
  own SKU, price and stock, so adding a colour to a live product must not silently POST several of
  them. The copy on the product page said the opposite; it now says what actually happens.
  A bulk create stops at the first refusal rather than pressing on, because a half-created matrix is
  harder to reason about than a stated failure.
- `missingCombinations` / `sameCombination`, pure and separately tested — including the realistic
  case where a value is added to an existing option and exactly the three new rows are offered.
- **Product media** (`ProductInput.media`): an ordered list of image URLs with alt text, the first
  being the thumbnail. URLs are validated, so `front.jpg` is refused before it reaches the API.
- `compactList` for request bodies carrying arrays of objects with optional fields — `compact` is
  shallow, and product media hit the same nesting that variant prices did.

### Fixed

- README claimed no `.env` was required and listed `ADMIN_SESSION_SECRET` as a "dev constant". It is
  mandatory in every environment; the README now leads with copying `.env.example` and generating one.

### Added — task 1.5, issue #28 (Admin API 0.2.0)

- **HQ Stores**: list, create (`/stores/new`) and detail (`/stores/{id}`) with the store record,
  domains, sales channels and API keys. Sub-resources load in parallel and fail independently, so a
  `viewer` still sees the store even though listing API keys needs `store_admin`.
- **The show-once API key**: revealed once with a copy button and a warning, held in component state
  only — never in the URL, storage, or a re-fetch. The list carries `key_prefix` alone.
- **Store Catalog**: products list with the contract's `q` and `status` filters and 0.2.0 sorting;
  create and edit through one form that previews the variant matrix as options are typed; publish and
  archive rendering the `status` and `published_at` the server returned, with archive behind a
  confirmation; and a categories tree assembled from the flat list.
- Typed wrappers for every `registry` and `catalog` operation, and server actions that re-validate
  with the same Zod schema the browser used.
- `variantMatrix` as a pure, separately tested function: options expand as a cross-product, and an
  option with no values yields no variants rather than a partial matrix.
- `compact()` for request payloads: Zod's `key?: T | undefined` versus the contract's exact-optional
  `key?: T` is a real difference on PATCH, where an explicit `undefined` and an omitted key are not
  the same request.

### Changed

- **Sorting is live.** CONTRACT CHANGE #56 was accepted as Admin API 0.2.0, so `listStores` and
  `listProducts` now sort server-side. It stays opt-in per operation (`{ sortable: true }` plus the
  contract's own enum in `sortableColumns`), because only four list operations gained the parameters.
- **`ADMIN_SESSION_SECRET` is required in every environment.** The hard-coded development fallback is
  gone: a constant committed to the repo is a key everyone has, and "dev" is one mis-set `NODE_ENV`
  from production. `.env.example` documents it; `vitest.config.ts` supplies one for tests.
- Dropped the "delete `.next/` before `format:check`" workaround — REQUEST #44 fixed the root ignore
  lists on main.

### Fixed

- Tests for the two untested server paths: the `/api/auth/callback` route (state mismatch is refused
  without redeeming the code, missing verifier, provider error, a rejected exchange, and the success
  path sealing the session and clearing the transient cookies) and the middleware refresh (refreshes
  inside the skew window, updates the current request as well as the response, and starts a clean
  sign-in when the refresh token is spent).
- `docs/memory/Memory-4-admin.md` claimed the OIDC flow had been verified "end to end" headlessly.
  It had not: the run stopped at Keycloak's TOTP enrolment, so no authorization code was ever issued
  and the token exchange was never exercised live. Corrected in place.

### Added — task 1.4, issue #27 (contracts-v0.1)

- `useContractForm(schema, action)` — the one way this app builds a form. React Hook Form + Zod, with
  the same schema validating on the client and re-validating in the server action, so the two cannot
  disagree about what is valid.
- `src/lib/forms/schemas.ts` — Zod mirrors of `StoreInput`, `ProductInput`, `CategoryInput` and
  `VariantInput`. Hand-written because the contract marks nearly every input property optional
  (`POST` and `PATCH` share a schema), so a generated schema would accept an empty create form. A
  `MatchesContract` type assertion fails the build if a field name or value type drifts — verified
  to fire on both a typo'd field and a wrong value type.
- `src/lib/forms/server-errors.ts` — `400 { details: { field } }` and `409 conflict` are attached to
  that input and the first is focused; a field the form does not render is raised to form level with
  its name kept in the message; `403` is rewritten in terms of the missing relation; a transport
  failure says the API is unreachable. Server errors clear on the next submit.
- `src/lib/forms/action-result.ts` — `toActionResult` maps an `ApiResult` to what the form consumes,
  server-side, so the browser never learns the Admin API's error shape.
- `MoneyField` and `src/lib/forms/money.ts` — money edited as **integer minor units**. Typed text is
  parsed by string manipulation, never by multiplying a float (`12.10 * 100` is
  `1209.9999999999998`). Currency-aware decimals (JPY 0, EUR 2, KWD 3), comma accepted as the
  decimal point, group separators rejected rather than guessed at.
- Accessible field chrome: real `<label>`s, `aria-invalid` on the control, hint and error wired
  through `aria-describedby`, and the form-level banner as `role="alert"`.
- 40 more tests (175 total): money parsing and round-tripping, the full server-error mapping, and
  rendered-form behaviour (schema validation blocks a submit, `details.field` shows under the right
  input, an unknown field shows at form level, stale errors clear, optimistic never runs by default).

### Notes

- Optimistic UI is opt-in: `useContractForm` runs its `optimistic` callback only when one is passed.

### Added — task 1.3, issue #26 (contracts-v0.1)

- `DataTable`, the single list primitive: server-driven paging, filtering and sorting on TanStack
  Table (`manual*` everything), column visibility, row selection with a bulk-action slot, and
  loading / empty / error states that render in place of the rows.
- `src/lib/table/query-state.ts` — table state as URL state. Parsed on the server and handed down,
  so the first paint matches the opened link; serialised back with defaults omitted, so the
  unfiltered URL stays clean. Only declared filter keys are kept, so an injected query parameter
  never reaches the Admin API.
- `src/lib/table/selection.ts` — a selection model in which ticking a page never selects the rest of
  the result set. "Select all N matching" is offered only after a full page is ticked and more rows
  exist, and is a separate click; it keeps an exclusion list so individual rows can still be
  unticked. `describeSelection` gives bulk actions unambiguous wording.
- HQ **Stores** list wired to the primitive with columns typed from `AdminComponents['Store']`, so a
  contract rename breaks the build instead of rendering blanks. Create and edit arrive with #28.
- 57 more tests (135 total): query-string round-tripping, the sort cycle, paging and filter resets,
  the selection model, and the rendered table (sorting and pagination push the expected URL, no
  silent select-all, `aria-sort` on headers, column visibility does not touch the URL).

### Notes

- **Sorting is not wired to the server**: no list operation in contracts-v0.1 accepts `sort`/`order`
  (CONTRACT CHANGE #56). `toContractQuery` withholds both unless an operation is declared sortable,
  so we never send a parameter the contract does not define. Enabling it later is two lines per list.
- `@tanstack/react-table` pinned to `^8`: v9 is published as latest but ships a different API
  (`createCoreRowModel`, `TableFeatures`).

### Added — task 1.2, issue #25 (contracts-v0.1)

- Route groups `(hq)` and `(store)/[storeId]`, with all twelve sections reachable: HQ Stores,
  Warehouse, Finance, BI, Roles, Onboarding; Store Catalog, Orders, Customers, Promotions, Content,
  Settings. The screens themselves arrive with their own issues; each placeholder names which one.
- `src/lib/nav/`: navigation as a pure function of the `Principal`. `sections.ts` is the catalogue
  and every entry records the contract operation its gate comes from; `relations.ts` mirrors the
  OpenFGA model in ADR 0002, so `owner` on the organization is `store_admin` everywhere,
  `store_admin` implies `store_staff`, and any organization relation implies store `viewer` —
  while finance stays organization-only.
- Store switcher listing exactly `stores[]`, backed by a server action that re-validates the chosen
  id against the principal before remembering it in the `admin_selected_store` cookie. The cookie is
  a hint only: it is re-validated on every request, so revoked access takes effect on the next page
  load. Switching stores keeps the current section.
- Per-section guards (`HqSectionGuard`, `StoreSectionGuard`) so typing a URL for a section you
  cannot see renders a 403 panel naming the missing relation and object, never a blank page.
- `src/components/states/`: the first cut of the shared 401/403/404/empty pattern that issue #29
  completes — forbidden, store-forbidden, no-access and request-error panels.
- `/` no longer renders a debug dump: it redirects each principal to the first section they may
  actually open, and only an account with no relations at all stops there.
- 55 more tests (78 total): the per-role HQ and store section matrix for all seven seeded fixtures
  plus an unassigned account, relation implication, cookie resolution, landing paths, the rendered
  nav and switcher (Testing Library), and the server action's refusal to remember a foreign store.

### Changed

- `experimental.typedRoutes` turned off: nearly every link is built from a store id at runtime, so
  typed routes could not check them and only added casts.

### Added — task 1.1, issue #24 (contracts-v0.1)

- Next.js 15 App Router application replacing the Phase 0 library scaffold: React 19,
  Tailwind CSS v4 (tokens in `src/app/globals.css`), TanStack Query provider, hand-written UI
  primitives (`cn`, `Button`, `Card`, `Badge`).
- OIDC authorization-code + PKCE (S256) sign-in against the Keycloak staff realm via the public
  `admin-app` client: `/api/auth/login`, `/api/auth/callback`, `/api/auth/logout`.
- Session handling: the token set is AES-GCM encrypted into an httpOnly `SameSite=Lax` cookie,
  chunked across `admin_session.N` because Keycloak tokens exceed the 4 KB cookie limit. Tokens
  never reach client components — `src/lib/api/admin.ts` is `server-only`.
- `src/middleware.ts` gates every page and is the single place that refreshes the access token,
  updating both the current request and the response.
- Typed Admin API client over `@platform/contracts/admin`: `AdminResponse<'operationId'>` gives the
  exact contract response body, `buildPath` fills templated paths, and every call resolves to
  `{ ok: true, data } | { ok: false, status, error }` so 401/403/404 render as panels (issue #29).
- `/` renders the `Principal` from `GET /admin/me` (user, organization, relations, stores) as proof
  of the Keycloak → session → Admin API chain; issue #25 replaces it with the real navigation.
- 23 Vitest tests: session sealing and tamper-rejection, cookie chunking and stale-chunk clearing,
  the RFC 7636 PKCE test vector, and Admin API error mapping (401/403/5xx/network).
- `.env.example` documenting every setting and its default.

### Changed

- `package.json` is now an application, not a library: no `main`/`exports`, and `src/index.ts` is
  gone. Scripts are `dev`/`build`/`start`/`typecheck`/`test`.

### Notes

- `jose` was evaluated and dropped: its JWE support pulls `CompressionStream` into the Edge
  middleware bundle. ID-token claims are decoded in `src/lib/auth/jwt.ts` instead — decoding only,
  because the token arrives over TLS straight from the token endpoint and the Admin API is the
  boundary that verifies access tokens.
- `.next/` and `next-env.d.ts` are ignored locally; the root ESLint and Prettier ignore lists do not
  cover Next build output yet (`REQUEST:` issue filed — those files belong to the main window).

### Added — #851 (part 2): HQ › Finance payouts, payout reconciliation, parked events and ERP sync, e2e

- Payouts tab (`listPayouts`, status and provider filters, paging) and a payout page (`getPayout`): line verdicts in
  words, amount, fee and net in the payout's currency, the PSP − ledger difference.
- Parked events & ERP tab (`getErpSyncStatus`, `listParkedEvents`): mapping gaps as an alert; parked events link
  to their order.
- All seven accounting operations are behind the finance gate. Only the chosen tab's operations are called.
- Merged with #853's review fixes: the payouts, ops and payout-page failures render `AccountingStatePanel` too.
  `finance-page` covers the payouts tab (only `listPayouts` called, currency never sent), the ops tab and the payout
  page (no request without a valid entity; not configured named).
- `e2e/finance.spec.ts` (#859 review: it had skipped everywhere):
  - Both runs use Prism's accounting mock. Core mode starts `prism mock openapi/accounting.yaml` on :4013 itself.
  - The store-admin refusal runs in both runs; the finance journey runs in core mode, asserting the contract's
    examples.
  - A `FINANCE-E2E` line is printed on pass and on skip. The real-service waiver is on #851 (REQUEST #852).
- A discrepant payout says plainly that **why it is discrepant is not available yet**, and that no reason shown
  doesn't mean there is none. The accounting service doesn't report payout-level reasons yet (payout total ≠ Σ net,
  ledger payments or refunds the payout doesn't carry): CONTRACT CHANGE #865. Merged with main 2026-11-18 and 2026-11-19.
- Tests:
  - `finance-payouts-screens` (JPY payout and lines, verdicts, ERP gaps, parked links; 7).
  - `finance` grew to 22: every operation gated, the payouts query never carries a currency.

### Added — #921: the order's own history, now that #920 writes it

- **The order detail page has an Activity panel of its own**, beside Payment activity. #920 (the
  REQUEST this screen filed, #887) writes nine order actions and the panel names every one:
  `place`, `status_change`, `update`, `cancel`, `line_item_update`, `line_item_cancel`, `ship`,
  `return`, `exchange_link`. The two panels stay separate because a merge would have to invent an
  ordering across two paged queries.
- `order` is in the HQ › Audit entity filter (26 types now), so "who cancelled this order" is
  answerable across the organization.
- **The `order` allow-list was read off the four writers**, not off the issue:
  `checkout/service.ts` (`order.place`), `orders/service.ts` (`transition` and `auditOrder`),
  `orders/edits.ts` and `returns/service.ts`. Shown: the three status fields, `display_id`,
  `total_minor`, `currency`, `line_count`, `payment_provider`, `line_item_id`, `from_quantity`,
  `to_quantity`, `return_id`, `exchanged_order_id`.
- **`reason` is NOT shown.** It is `order.cancel_reason` — free text somebody typed, and the one
  field on an order where a customer's name or a complaint lands. It stays a field NAME until #922
  decides. `cart_id` is withheld too: a uuid of a thing this screen cannot open.
- **Two array fields are summarised rather than printed**, through a new `SHAPES` table: `lines`
  (`[{line_item_id, quantity}]`) reads "2 lines, 3 units" and `refund_ids` reads "2 refunds". A
  renderer fails closed itself — one element that is not the shape the core writes and the field
  goes back to being a name — and it cannot smuggle a field past the allow-list, which a test pins.
- **"Absent from the body" is no longer rendered as "none".** `order.ship` writes `before: {}`, so
  the old code printed "lines: none → 2 lines", asserting the order had no lines before — which
  the row never said. A field the body does not record now shows only what the row does say; an
  explicitly null value still reads "none".
- Tests: `test/audit-redaction.test.ts` is 35 cases and `test/audit-screens.test.tsx` 18 — the nine
  verbs, the withheld reason, both shapes and their malformed forms, the allow-list guard, the three
  renderings of a change, the prototype-chain guard, and the order panel's two cases. Admin suite
  **1495 / 82 files** at this branch's head, which includes #926 merged in from main.
- #933 review (Fable): `isSafeField` and the `SHAPES` lookup use `Object.hasOwn`. Both keys come
  from the API, and `SAFE_VALUE_FIELDS['__proto__']` is `Object.prototype` (no `.includes`) while
  `shapes['toString']` is a function — an `entity_type` borrowed from the prototype chain would
  have thrown inside the panel rather than being redacted. The shape lookup also requires
  `isSafeField` first, so the allow-list stays the single gate and a shape is only presentation
  behind it.

### Security — #903, #900: every server action and BI route refuses before the Admin API

- **#903:** the six actions without their own check now refuse first, with the contract's 403, unless the
  principal holds the operation's `x-permission` on the URL's store:
  - `eraseCustomerAction` (store_admin; irreversible, privacy).
  - `updateCustomerAction` (support).
  - `createPriceListAction` and `upsertPricesAction` (store_admin).
  - `createPromotionAction` and `updatePromotionAction` (store_admin).

  The new tables `CUSTOMER_PERMISSIONS`, `PRICING_PERMISSIONS` and `PROMOTION_PERMISSIONS` are pinned to
  the yaml and added to the guard.

- **#900:** the ten BI route handlers (HQ and store: export, query, ask, ask feedback, live) check the principal and
  the `bi` section predicate before any API call (`refuseUnlessBi`): 401 / forwarded status, 403, 404 for a
  store id that is not a uuid. The store feedback route now reads the URL's store to check it.
- **Re-sweep** of every server action and `route.ts`: everything else is guarded, or is the sign-in flow /
  health. The Marketing section's nine actions (window 17) are not, so I filed REQUEST #925.
- Tests:
  - `action-permissions`: per action, refused before the API, 401, allowed; the other store; a non-uuid store;
    the yaml pin.
  - `bi-route-gate`: per route, 401, 503 forwarded, 403 per role or store, allowed.
  - Mutation-checked: removing any one of the 16 guards fails its tests.
  - `pricing` and `bi/handlers` mock the principal now.

### Added — #869 / #871: BI v2 screens, wave 1 — Overview, Products & categories, Inventory health (window 3)

Three new views under HQ › BI (`/bi/overview`, `/bi/products`, `/bi/inventory`) and the same three on a store's BI (`/<storeId>/bi/…`, narrowed to that store). Admin API 0.4.30. The existing dashboard stays at `/bi`, with a tab bar to the new views.

- **Overview:**
  - Net sales (the headline), gross sales, discounts, shipping, tax, refunds, net bookings, orders, units, AOV and items per order, each against the previous period or the same period last year.
  - One currency at a time (a tab; never summed). JPY has no decimals.
  - A breakdown by store, country, sales channel or category. Clicking a row filters the page by it; a store row drills to that store's Orders for the period.
  - **What changed**: `listMetricMovers`, risers and fallers by name, change only, never cause.
- **Products & categories:**
  - Best and worst products by net sales, units or return rate, **by name** from the answer's labels ("(deleted)" when gone).
  - The category roll-up.
  - **Stock but no sales**: inventory health status `dead`.
- **Inventory health** answers "do we need to order anything?":
  - Per stock item: status, available / reserved / on hand, sales per day ("may be understated" when it was out of stock), days of cover, suggested reorder.
  - Warehouses as a breakdown. A **shared pool** is marked, and a partial suggestion says HQ's view is authoritative.
  - Status chips that count the whole filtered set; sort, search, paging, and overrides for the sales window, lead time, cover and dead-stock days (the API's bounds).
  - States said on screen: "incoming is not tracked yet" (#878); a degraded panel when sales rates are unavailable (positions stay live).
  - A ledger link per warehouse for principals who may open HQ › Warehouse.
- **Specialist bar on every view:**
  - every filter in the URL and usable without editing it: period, comparison, breakdown, store, country and customer type from the form; channel, category and product by clicking a row; each removable as a chip;
  - a written definition per metric from the catalogue;
  - metrics or dimensions the catalogue doesn't offer to this principal are left out and named;
  - truncated, empty, incomplete-period and 503 states.
- **Export CSV** of every block, through the API's own `text/csv` with label columns. A server action checks the BI section itself (HQ `bi` = analyst; store `bi` = viewer, the same predicates as the guards) and rebuilds the query from the URL state server-side. No new `route.ts`. `ExportCsvButton` gained a `cap` prop so each block states its own cap.
- **Not possible yet, said on screen:**
  - drill-down from a country, channel or category to orders (the orders list has no such filters);
  - a customer **group** filter (the API takes customer type only);
  - "why" in What changed (by design);
  - incoming stock (#878).
- Tests:
  - `test/bi-v2-model.test.ts` (17): state, filters, catalogue offer, formatting, comparison shaping, query bodies, inventory bounds, one currency at a time.
  - `test/bi-v2-actions.test.ts` (9): HQ and store gates before any call, 401, queries rebuilt server-side, store narrowing, inventory 500 cap, errors passed on.
  - `test/bi-v2-views.test.tsx` (17): the three views as rendered.
  - Mutation-checked: removing the section gate, the store narrowing, or the single-currency rule fails the suite.
- Manager notes (11-19):
  - **Inventory health is the first tab** of the BI nav, and it opens with the owner's answer in one line: "N items need ordering (out of stock, low or at the reorder point), M are out of stock; incoming stock is not tracked yet". When rates are unavailable, it says it cannot tell yet.
  - **"Copy link to this view"**: the URL holds every filter, the period, the comparison and the currency, so the link is the view. That's the first step to saved views (#869); named, per-user saved views come later. It's not on the two existing dashboards, whose URL holds their own parameters.
  - The BI route handlers' own gate is #900 (window 4); untouched here.
- #927 review (Opus):
  - **The first sentence** of Inventory health now reads "N items need ordering (M out of stock, K low); incoming stock is not tracked yet". During an outage it says "Cannot compute what to order right now".
  - **bp reads by meaning:** a `*_rate_bp` metric is a percentage (12.5 %); any other bp metric is a ratio. Items per order now shows **2.14**, never "214.3 %" (`displayUnitOf`, every bp metric swept); the test that locked the bug is fixed.
  - **Unknown is "not computed", never 0 or a dash**: KPIs, rates, cover, suggestions, and the status counts during an outage.
  - **Inventory defaults to most urgent first**: out of stock, then low by days of cover, then the rest by cover; items without a cover last (`byUrgency`, tested).
  - Where an item's parameters came from is in words ("the platform default", "the store's setting", "set on this page").
  - An id the API didn't label reads "unknown" (the API itself says "(deleted)"), never an id prefix.

### Added — #870 wave 1 item 4 (PR A): the customer group picker, and an email out of a URL

- **A group picker on the customers list**, which keeps a promise the page's own docstring had been
  making: it said there would be no picker "until a customer-groups operation exists", and
  `listCustomerGroups` arrived in Admin API 0.4.7. `group_id` was always honoured from the URL;
  now it is choosable, and the server does the filtering (`listCustomers` takes the parameter).
  The groups read is `viewer` while the list is `support`, so it cannot widen what anyone sees.
- **The Group column shows the group's name**, not the first eight characters of a uuid. A group
  that cannot be named — a failed read, or one removed since — keeps its id rather than reading as
  "no group", and a refused groups read leaves the table working with a note saying so.
- **Defect fixed: a customer's email address travelled in a URL.** "Orders by this customer" linked
  `/orders?q=<email>`, which puts personal data into browser history, into the referrer of anything
  the orders page loads, and into any log that records paths. `listOrders` has taken an exact
  `customer_id` since Admin API 0.4.24 (#569), so the link uses that. It is also more accurate: `q`
  matches a display id too, and the same address can exist in more than one store.
  - `customer_id` had to be added to `ORDER_FILTER_KEYS`: a key the orders page does not parse is
    dropped, so the new link would otherwise have shown **every** order while looking filtered.
  - The orders list now says when it is showing one customer's orders, with links to that customer
    and back to the unfiltered list — a filtered list that looks unfiltered is a trap.
- **No CSV export of the customer list**, deliberately: that is a bulk extraction of emails, phones
  and addresses and needs its own decision (store_admin, audited, with a stated reason), not a
  button added while building a filter. A test asserts the list offers none.
- Tests: `test/customers-list.test.tsx` (9) — the picker's options and the parameter sent, the group
  name and both fallbacks, the refused read, the absent CSV, and the privacy assertion that **no
  href on the customer page contains the address** in any encoding.
- **The e2e asserted the old link, and I had not grepped for it.** `e2e/store-admin.spec.ts:268`
  pinned the `?q=jane%40example.com` href, so both e2e jobs on this PR failed on that one line —
  the same single cause in each, with every unit suite green. The spec now takes the customer id
  from the address it is already on, asserts the real `?customer_id=` link, and asserts the href
  contains the email in **no** encoding. Other specs were grepped for `q=` and email expectations:
  the only other hits are a product handle in `catalog-core` and a staff email rendered on HQ ›
  Roles, neither of which this change touches.

### Fixed — #910: an active store that loses a prerequisite no longer reads "customers can place an order"

- `canSell` requires `missing` to be empty.
- The readiness panel shows, for an ACTIVE store too, "Customers cannot currently order: … missing" with
  links to fix each gap, instead of "Active — the store is live".
- The can-sell box answers "No — the store is active, but customers cannot currently order".
- A failed readiness read says "Could not check whether this store can sell (status)" instead of hiding the
  box silently.
- `parseReadiness` keeps a warning the contract does not declare yet in `other_warnings`, listed
  generically, instead of a 502 that hid the box. The rest of the body is still strict, and the contract
  shape is still pinned with `satisfies`.
- Tests:
  - `readiness-active`: the panel, the box and the page's failed read.
  - `readiness`: `canSell` with `missing`, `missingLabels`, the tolerant warnings and the wrapper.
- Mutation-checked: dropping the `missing` check, the active branch, or the tolerant warnings each fails
  tests.

### Security — #925: the Marketing server actions refuse before the Admin API

- The nine actions in `(store)/[storeId]/marketing/_actions.ts` (campaigns create / launch / end, segments
  create / update / preview / materialize, feeds create / publish) start with `refuseUnlessPermitted`: the
  contract's 403 unless the principal holds the operation's `x-permission` on the URL's store, before any request.
- `MARKETING_PERMISSIONS` (`src/lib/marketing/permissions.ts`) is pinned to `admin-api.yaml` and added to the
  guard: `previewSegment` store_staff, the other eight store_admin.
- Tests (`test/marketing/action-permissions`), per action:
  - refused before the API;
  - a store the principal holds nothing on;
  - 401;
  - a store id that isn't a uuid;
  - allowed;
  - the yaml pin.
- Mutation-checked: removing any one of the nine guards fails its tests.
- Window 17's files, landed on `integration/admin-marketing-guards`.

### Security — #949: the middleware matcher's exclusions are anchored

- **Before:** `/((?!api/auth|health|_next/static|_next/image|favicon.ico).*)` excluded by prefix, so
  `/healthx`, `/health/anything` and `/api/authxyz` skipped the session gate.
- **Now:** `/((?!api/auth/|health/?$|_next/static/|_next/image$|favicon\\.ico$).*)`. Only `/api/auth/…`,
  `/health`, the static assets and the favicon stay outside.
- **Tests**, compiled with Next's `getMiddlewareMatchers`:
  - every exclusion stays open;
  - twelve look-alikes are matched;
  - `/healthx`, `/api/authx` and `/health/anything` without a session get a 307 to sign-in, for GET and
    for a `Next-Action` POST;
  - `/health` still answers 200.
- The security-headers test checks the error page through the same compiler, and that a look-alike is matched
  (so it gets the CSP).
- **Mutation-checked:** the old matcher, an unanchored `health`, and `api/auth` without its slash each
  fail tests.

### Added — #870 wave 1 item 5 (PR A): variant and product attributes (window 3)

- **Variant editor**: every attribute `updateVariant` takes.
  - Title, SKU, barcode; tracking stock and selling when out of stock (backorder).
  - Weight (g) and dimensions (mm, all three sides or none).
  - HS code (6, 8 or 10 digits; dots and spaces typed are stripped) and country of origin (ISO alpha-2, upper-cased).
  - Per currency, the price **and its compare-at price**. Editing a price used to drop the compare-at; now it travels with it.
  - A compare-at that shows no saving is a **warning, not a block**.
  - The contract declares no format for these fields, so the admin checks them as typed and again in the server action, through the shared schema. The core itself checks only the origin and a non-negative weight.
- **The variant list** says per variant what shipping and customs data is missing ("missing: barcode, weight, …"), and that a variant can't be deleted (there is no API operation; #870 gap).
- **Product form**:
  - **tags** as chips;
  - **SEO**: title and description with length hints, and a canonical that must be https or a store path (refused on the server too). These are the keys the storefront's product page reads, and every other `seo` key already present is kept;
  - **attributes** as key/value rows. Values that aren't text or numbers are kept, read-only; a duplicate key is said.
- **Catalog list**: a "Variant data" column ("2 lack weight · 1 lacks HS code" / complete), and the CSV gains one column per kind (`variants_missing_barcode`, `…_weight`, `…_dimensions`, `…_hs_code`, `…_origin`). `listProducts` can't filter on these, so there's no URL filter (#870 gap).
- Tests: `test/catalog-attributes.test.ts` (13), `test/catalog-attributes-ui.test.tsx` (6). `variants-panel.test.tsx` now expects the fuller save body and the per-row "Edit <SKU>" button. Mutation-checked: loosening the HS code pattern or dropping the all-three-sides rule fails the suite.
- #947 review (Opus), item 5 PR A:
  - **MONEY.** `updateVariant` writes `prices` to the default price list at quantity 1, the last one winning, so the variant editor now edits **only the default-list price at quantity 1** (one per currency).
    - Tiers and sale, override or group-list prices are shown **read-only with their list and minimum quantity**.
    - `prices` is sent **only when a default price or compare-at changed**: a barcode-only save sends none.
    - If the price lists can't be read, no price is editable, and the editor says so.
    - Clearing a price says it isn't removed (the current price stays).
  - A canonical starting `//` or `/\` (another site) is refused, on the server too.
  - The server schema takes all three dimensions or none.
  - Dimensions, HS code and origin are checked and sent **only when changed**, so a legacy value never blocks another save.
  - Tests: default + tier + sale-list rows in one currency (in any order); prices omitted on a barcode-only save; unreadable lists; cleared price; legacy values; `//` and `/\` canonicals; partial dimensions. Mutation-checked: making every price editable fails 1 test; always sending prices fails 4.

### Added — #870 wave 1 item 5: product images (window 3; security, Fable review)

- **Images** card on the product page: upload one image at a time, edit its alt text, tie it to a variant ("Shown for"), move it earlier or later (the first is the thumbnail), delete it behind a confirmation. Without `store_staff` on the store the card is read-only; the server decides either way.
- **The upload is a server action** (`uploadProductMediaAction`), not a route, so it keeps Next's CSRF protection. In order, each step refusing before the next:
  - permission for `createMediaUploadParams` and `addProductMedia`; product and variant ids;
  - alt text required;
  - the file: present, not empty, at most 10 MiB (from its size, before any byte is read);
  - its type from its first bytes (JPEG, PNG, GIF, WebP, AVIF), never the name or the browser's MIME type;
  - the signed parameters from `createMediaUploadParams`, server-side only — the signature never reaches the browser; then the size against that upload's `max_bytes` and the format against its `allowed_formats`;
  - the upload URL must be exactly `https://api.cloudinary.com/v1_1/<cloud>/image/upload`; the file is posted there with no redirect followed and a 60 s timeout;
  - the answer's `secure_url` must be on `https://res.cloudinary.com`; then `addProductMedia` attaches it. When that fails, the message says the image is on the image host but not on the product.
  - No URL anyone types is ever fetched (no SSRF).
- **Body limit:** `experimental.serverActions.bodySizeLimit` = the 10 MiB ceiling + a 64 KiB multipart envelope (`src/lib/catalog/media-limits.mjs`). Next parses the body before the action runs, so this is the cap on the stream itself; the envelope is what a 10 MiB file needs to arrive at all. It applies to every server action of the app (it was 1 MB).
- **CSP:** `img-src 'self' data: blob: https://res.cloudinary.com` — exactly that host, no wildcard; pinned by the headers test.
- **Alt text:** required on upload and on edit; the panel says how many images lack it and marks each one.
- **Data-loss fix:** the edit page's Details form no longer sends `media`. `updateProduct` replaces the whole set when `media` is sent, so a stale list would have undone the panel's uploads. The create page keeps its URL list.
- **Tests:** `media-actions.test.ts` (sniffing, hosts, limits pinned to the core's `UPLOAD_MAX_BYTES`, every refusal before the API, the upload's FormData, no signature in the result) and `media-panel.test.tsx`. Mutation-checked: removing the magic-byte check, either host check, `redirect: 'error'`, or the form's `media` strip each fails a test.
- **Copy-link test (#947 follow-up):** renders `CopyLink` alone and awaits the status with `findByRole`; no full Overview render, no fixed wait.

### Changed — test infrastructure: 15 s per-test timeout; one Prism port per contract suite

- **Per-test timeout:** `vitest.config.ts` sets `testTimeout: 15_000`. Full local runs on a loaded laptop
  failed with dozens of 5 s timeouts across unrelated files, and passed with `--maxWorkers=2`.
- **Contract suite ports:** `test-contract/settings.test.tsx` moves from :4217 (the BI suite's) to :4223, so
  the contract suites run together without EADDRINUSE. Verified with all 13 suites, 133 tests, in one run.
  `test/contract-ports.test.ts` keeps the ports distinct and clear of :4011 and :4013.
- **CLAUDE.md:** a red run made only of timeouts during a stack boot or heavy load is a load signature;
  classify it before believing it.

### Added — #870 wave 1 item 4 (PR B): addresses, the consent ledger, cross-brand identity, a group by name

- **Addresses** (`listCustomerAddresses`), defaults first, blank parts omitted. Rendered on the
  server: `Address` is one of the records `src/lib/client-safe.ts` polices, the panel needs no
  interactivity, so **no projection of an address exists** and none can reach the browser. An
  address's own phone is labelled "Contact on this address" so nobody reads it as the customer's.
  An address whose every field is blank says so instead of rendering an empty box.
- **Consent history** (`listCustomerConsents`) beside the existing current-state table, because
  "is she opted in?" and "when did she say so, and where?" are different questions. Each row
  carries the decision, the source (storefront / admin / import), the policy version and when it
  was recorded. "Never asked" is worded so it cannot be read as a refusal.
- **Across the organization** (`getCustomerIdentity`): whether this person shops under more than
  one brand. **HQ-only and asked for only when it can be answered** — the operation needs `support`
  on `organization:hq`, which no relation on a single store grants, so a store-scoped reader is told
  that in a sentence instead of being shown a 403, and the call is never made for them. The answer
  is **ids only**; the panel names the stores and links to each sibling record, and says plainly
  that the other records' names and emails are not shown, because resolving one would be a second
  `getCustomer` behind a gate this reader may not hold. A test pins that the page makes exactly
  **one** `getCustomer` call.
- **A group is assigned by name.** The field was a free-text box for a uuid ("The group's id (a
  uuid)"), which is the junior-owner experience #870 is about. It is now a select of the store's
  groups with an explicit "No group", through the same schema and the same server action —
  `updateCustomerAction` already re-checks `refuseUnlessPermitted('updateCustomer', storeId)`, which
  this PR verified rather than added. If the groups cannot be read the id box returns, because a
  select with no options would make an existing group unchangeable.
- Tests: `test/customers-detail.test.tsx` (13) — address order, omission and the blank-address
  state; a refused read showing the refusal rather than a missing panel; both consent tables
  coexisting; the identity panel in all three states with the call-count assertion; the group select
  and its fallback. `test/customers-list.test.tsx` gained the detail page's new reads.
- Grepped `apps/*/e2e` before pushing, as the rule now says: the only consent assertions are scoped
  to the `Consent by channel` table, which this PR does not touch and whose name is not a substring
  of `Consent history`; no spec reads the group field by label, and none touches addresses or
  identity. Nothing to update.

### Security — #946: customer and order search terms never enter the URL

- **POST-backed search:** the customers ("Email or name") and orders ("Order number or email") search boxes
  run a server action (`searchCustomersAction` / `searchOrdersAction`).
  - The action refuses first (support / viewer, pinned to the yaml).
  - It whitelists the filters, clamps page and limit, and returns row projections.
  - The rows shown during a search are its answer.
- **The term stays out of the address:**
  - The term never reaches the URL, a router push or a rendered link.
  - Paging, page size and sorting within a search re-run the action.
  - Other filters stay in the URL and re-run the search when they change.
  - A reload drops the term, and the page says so.
- **Bulk and export:** bulk Cancel ("all matching") and the CSV export get the term in their POST bodies, so
  they act on the searched set.
- **`PermissionRule.relation`:** it accepts `viewer` (any relation on the store), as `x-permission` writes it.
- **Tests:** `term-search` (16): the actions, the tables, bulk and export, and the address check.
- **Mutation-checked:** six ways to put the term back in the URL, or to drop it from bulk or export, each fail.
- **Logging:** nothing in the admin or in `infra/` logs request paths with query strings today. The README has
  the evidence.

- **#970 review:**
  - The search box has `autoComplete="off"`, so the browser keeps no form history of typed emails.
  - Rows can't be ticked while a search is pending; the answer drops a selection made on the listed rows.
  - Closing a bulk action's results inside a search runs the search again.
  - The test comment is corrected.

### Added — #870 wave 1 item 7 (PR A): the store settings `updateStore` always accepted

- **Four new cards on Settings** — Tax, Fraud, Refunds and Brand voice — each showing every field
  with the value the store has now: `tax.provider`, `tax.prices_include_tax`, `tax.shipping_taxable`,
  `fraud.providers`, `fraud.velocity.max_orders`, `fraud.velocity.window_minutes`,
  `fraud.country_mismatch`, `fraud.radar_highest`, `support_refund_limit_minor`,
  `content.brand_voice`, `content.audience`. Shipping defaults and fulfilment routing follow in PR B.
- **Each card saves only its own paths — through a read-modify-write, because `updateStore`
  REPLACES the whole settings column** (`settings = $n` in the core's `updateStoreInTx`; not a
  shallow merge, a wholesale one). The store is re-read and the card's paths are deep-set into the
  settings as the core has them now, so no other module's keys are lost. A crafted request cannot
  reach another card's path, or `payment.methods`, which the core refuses anyway. This generalises
  what `store-payment.ts` did for one key in #825.
- **A stale page cannot undo someone else's edit:** the form submits the `updated_at` it rendered
  and the action refuses when the store has moved since. One request's worth of window remains
  between that re-read and the PATCH — the contract has no `If-Match` — and the merge preserves
  every key read in the same breath, so the exposure is one card's fields rather than the object.
- **A diff before a consequential save:** money (`support_refund_limit_minor`,
  `tax.prices_include_tax`) and, by the manager's decision, the fraud rules and
  `shipping.carrier_account_ids` — loosening a fraud check lets orders through unchecked, which is
  as consequential as an amount. The dialog is a courtesy; **the action refuses an unconfirmed
  change to one of those paths**, so skipping the dialog does not skip the check.
- **Money is the store's own:** the refund ceiling is read and shown as an amount in the store
  currency and sent as minor units — ¥1,980 is 1980, and a zero-decimal store never sees "19.80".
  The Refunds card says what the limit does: it bounds what **support** may refund, and does not
  limit a store admin.
- **Below `store_admin` the values are still shown**, read-only, with the relation needed to change
  them — a support user reading a store should be able to see how it is configured.
- **Each card links to the store's own history**, and the page now renders the `entity_type: 'store'`
  Activity panel that link points at. (It was a link to nothing for about ten minutes; a link to a
  route or anchor that does not exist is worse than no link.)
- **A drift guard instead of a mirrored list nobody checks.** `Store.settings` is
  `additionalProperties: true` in the contract, so the path list lives in the core
  (`STORE_SETTINGS_SHAPES`). `test/store-settings-drift.test.ts` reads that file as **text** — no
  import across an app boundary — and fails **both** ways: a path this app edits that the core does
  not read, and a path the core reads that this app neither edits nor lists as deliberately not
  edited. It also pins the core's own enums and bounds rather than a guess at them. CONTRACT CHANGE
  #967 asks for the paths to be described in the yaml; the guard then reads that instead.
- `theme` stays read-only (a free-form object with no shape to validate), and `payment.methods` is
  shown as derived and never offered as an input.
- **Only the fields someone changed are sent, and an absent one reads "not set" (review of #968).**
  The first cut submitted every field on the card, so an untouched **absent** `fraud.providers`
  went out as `[]` — and the core reads an absent `providers` as **both checks run**, so opening a
  card and pressing Save would have switched fraud checking **off** on any store nobody had
  configured. Now:
  - the form sends **only the paths whose value differs from what the page rendered** ("N fields
    changed; the rest are not sent." under each card), so a card can never write a default it
    merely displayed;
  - an absent path is shown as **"not set (default: …)"** naming what the **core** does without it —
    traced from each owning module's reader, not guessed: `fraud.providers` absent runs **both**
    checks, `fraud.radar_highest` absent **refuses** the payment, `support_refund_limit_minor`
    absent is **no ceiling at all**, `tax.shipping_taxable` absent is taxable only for an EU legal
    entity;
  - clearing a field **deletes the path** rather than storing `''`, `0` or `[]`, which is the only
    way to say "no ceiling" and the only value the core reads as "use my default". (Two bugs lived
    here. An unset integer rendered as `''` parsed back as `0` and failed its own minimum, so a
    card with any unset number could not be saved at all; and the action cleared only `text`
    fields, so `z.number()` refused the `undefined` a cleared amount sends — "support has no
    ceiling" was unsayable. The form test could not see the second one: there the action is a mock.
    It took an action test to find it.)
  - unchecking every fraud check therefore leaves the path **not set**, and the hint says so:
    switching fraud checking off is deliberately not reachable from a checkbox.
- **`tax.shipping_taxable` joined the confirmed set** — it changes what every order is taxed on and
  its default depends on the legal entity's country, so flipping it is never obviously right.
- **The confirmation is bound to the values that were shown, not a boolean (review of #968).** The
  form sends the `[{path, to}]` list the dialog displayed, and the action recomputes the
  consequential changes from the store it just re-read and **refuses unless the two match exactly**
  — a confirmation for €500 cannot save €5,000, a confirmation naming a path this save does not
  change is refused, and one of two changes left unconfirmed refuses the whole save. Editing any
  field after the dialog opens withdraws the confirmation.
- **The refund card says which currency the limit is compared in.** The core compares
  `support_refund_limit_minor` against the refund amount as a **plain integer, without converting**
  (`refunds.ts`; its own error prints the limit with no currency at all), so on an order in another
  currency it acts as that many minor units of **that** currency. The card says this to every
  reader, because it changes what the number means. Issue #969 asks for the comparison to carry a
  currency; this PR does not change the core.
- **Fixed before merge: the settings page crashed in a production build.** `cardValues` — the pure
  helper the **server** component uses to build each card's props — was exported from the
  `'use client'` form module. It type-checked, every unit test passed (they import the function
  directly) and `next dev` ran it happily; a real build threw _"Attempted to call cardValues() from
  the server"_ and took the **whole** settings page down, the pre-existing General settings and
  API-key cards with it. Only the e2e caught it, because that is the one gate that builds for real.
  The helper now lives in `src/lib/settings/fields.ts`, and a test asserts the page imports nothing
  but the component itself out of the client module. **A function a server component calls must not
  live in a client file, and `pnpm --filter @platform/admin build` is the gate that proves it.**
- Tests: `store-settings-action.test.ts` (21) — only the card's paths written, other modules' keys
  preserved, the stale-`updated_at` refusal, the unconfirmed-change refusal per consequential path,
  the four binding cases above, clearing a number / an enum / an array by **deleting the path**, the
  core's 422 said in words;
  `store-settings-form.test.tsx` (12) — the diff shown before a save, cancel, an ordinary change
  not interrupted, money in EUR and JPY, **only the touched field sent**, an edit withdrawing the
  confirmation, a cleared limit reading "not set", and the core default shown for an unset field;
  `store-settings-drift.test.ts` (7); three more in `settings.test.tsx`. Grepped `apps/*/e2e`: the
  settings assertions are scoped forms and specific text, and no form name collides.

### Added — #870 wave 1 item 7 (PR B): shipping defaults and fulfilment routing

- **Two more settings cards**, on PR A's pattern and under its rules (only changed fields sent, an
  absent path shown as "not set (default: …)", clearing deletes the path): **Shipping defaults**
  (`shipping.provider`, `shipping.carrier_account_ids`, the four
  `shipping.default_parcel.*` dimensions, `shipping.label_format`) and **Fulfilment routing**
  (`fulfillment.provider`, `fulfillment.routing.default`, `fulfillment.routing.countries`). Every
  path moved out of `NOT_EDITED_PATHS` into a card, and the drift guard — which accounts for
  **every** path the core reads — is what proves nothing was dropped on the way.
- **Two new field kinds, both with their format explained** rather than guessable: a **list** one
  per line (`services`, `carrier_account_ids`) and a **country map** written `NL = wh-eu`. A colon
  is accepted too because somebody will type one, a lower-case country is upper-cased, and a line
  that is neither says **which line** rather than being dropped. The drift guard requires a hint on
  both kinds, since nothing about "one per line" is discoverable from the field itself.
- **Three things the core does with these values that the first cut got wrong.** The shapes in
  `settings-schema.ts` are deliberately loose, so what a value MEANS lives in the owning module,
  and reading it changed the cards:
  - **`shipping.label_format` is an enum, not free text.** `labelFormatOf` accepts only `pdf`,
    `png` and `zpl` and **silently falls back to `pdf`** for anything else — a text box would have
    accepted `PDF417` and looked saved while the core ignored it. It is now a select of three.
  - **`shipping.default_parcel` is all-or-nothing.** `parcelOf` returns `null` unless length,
    width, height and weight are **all** present and positive, and the whole parcel then falls back
    to 30×20×10 cm / 1000 g — so filling three boxes changes **nothing**. The card says so and the
    **action refuses a partial parcel**, while still allowing the one field that completes one
    (which matters precisely because only changed fields are now sent) and allowing all four to be
    cleared together.
  - **An empty list is not "none".** An empty `carrier_account_ids` means no account list is sent
    at all, so the carrier's own default applies — reading it as "no accounts" is backwards, so the
    default label says what absent really does.
- **`shipping.services` is not offered at all, because nothing in the core reads it** (the #971
  review's finding, verified here). `carrierConfigFor` parses it into `StoreCarrierConfig.services`
  and **no consumer reads that field**: the service list a carrier is asked for is built from the
  store's `shipping_option` **rows** in `rate-shopping.ts`, and the `config.services` in
  `manual-provider.ts` is its own `ManualCarrierConfig`, a different type. The first cut offered it
  as "services offered" with a hint claiming it narrowed live shopping — behaviour the core does not
  have. It is now in `NOT_EDITED_PATHS`; a store that already has one stored sees it **read-only**
  on the card, labelled "stored, but has no effect today" with a pointer to issue **#972**, rather
  than having it vanish from the screen; and the drift guard pins the `rate-shopping.ts` line that
  builds the real list, so if the core ever starts reading the setting the suite fails and the card
  can offer it again.
- **The drift guard now reads the owning modules too.** Every `defaultLabel` is a claim about
  another module, so `store-settings-drift.test.ts` also pins `shipping/config.ts` (the three label
  formats, `parcelOf`'s all-four line, `DEFAULT_PARCEL`'s numbers, the `?? 'manual'` and `?? 'pdf'`
  fallbacks), `easypost-provider.ts` (that `services` narrows and an empty account list is not
  sent) and `fulfillment/registry.ts` (`DEFAULT_FULFILLMENT_PROVIDER`). If window 8 adds a label
  format or makes the parcel per-field, this fails instead of the card quietly lying.
- **`fulfillment.routing.default` is a typed warehouse CODE, not a picker.** Listing warehouses
  needs `operations` on the organization, which a store admin does not have, so a picker would be a
  certain 403 — the hint says where the codes come from instead. The card also says what these two
  fields really do: they override only the front of the core's order (country, then this default,
  then destination country, then region, then lowest priority), so clearing them hands the decision
  back to the last three rules rather than switching routing off.
- **Five paths are now confirmed against a diff on these cards**:
  `shipping.carrier_account_ids` (it changes who is billed), and — from the #971 review —
  `shipping.provider`, `fulfillment.provider`, `fulfillment.routing.default` and
  `fulfillment.routing.countries`. Each silently reroutes money or goods: a provider name nothing is
  registered under **falls back** (`manual` / `memory`) instead of failing, so a typo changes how
  every order ships or fulfils with no error to notice, and the routing pair decides **which
  warehouse ships** — stock, staff and shipping cost.
- **One country, one warehouse.** Two lines for the same country are refused by name in the form,
  and the action upper-cases the keys and refuses a `nl` / `NL` collision — the core's own
  `countryCodeMap` accepts either case, so a request carrying both would have stored one and let the
  other win at random.
- **The parcel card now says which numbers do what.** A quote is built as
  `{ ...config.defaultParcel, weightG }` — the cart's real weight **overrides** the stored one — so
  the three dimensions are what a rate is quoted for and `weight_g` is not; it is used when a label
  is bought without a parcel of its own. The drift guard pins that line too.
- The settings tests derive the card list from the catalogue, so adding a card no longer edits them.
- **Specialist gaps named, not hidden** (added to #870 for wave 2): a country code is checked for
  shape and not for existence, so `UK = wh-gb` stores happily and never fires because the core keys
  on `GB`; and a warehouse code is typed, not picked, and unknown codes are refused nowhere — the
  core just falls through to its own rules. Both need data or a contract this screen does not have
  today, so the cards say what they are instead of implying more.
- Tests: `store-settings-action.test.ts` 21 → **33** (the partial-parcel refusal, the field that
  completes a parcel, clearing all four, a label format the core would ignore, an empty list entry,
  a country-map key that is not a country, `shipping.services` ignored even when a request carries
  it, the upper-casing and collision refusal, and the four new confirmed paths);
  `store-settings-form.test.tsx` 12 → **20** (a list shown one per line and sent as an array, an
  emptied list clearing the path instead of sending `[]`, the country map read from lines and
  upper-cased, the wrong line named, a duplicate country named, no Services box at all, the
  carrier-account confirmation, and the core defaults shown for an unset list and format);
  `store-settings-drift.test.ts` 7 → **15**; `settings.test.tsx` gained the read-only services line
  and its absence. Grepped `apps/*/e2e`: no spec touches these cards.

### Added — #870 wave 1 item 5 (PR C): search merchandising rules (window 3; Opus review)

- **Catalog › Search merchandising** (`/{storeId}/catalog/merchandising`): every pin / boost / bury rule of the store, per category or per whole search query. Reading needs store_staff; creating, editing, bulk changes and publishing need store_admin, checked server-side before the API (bulk: again per row).
- **Each rule says what it is now:** Live, Disabled, Scheduled (not started) or Ended — the same rule a publish applies; "never published" / "changed since" when shoppers do not see it as it is; and when it names products shoppers would not see as intended (deleted, draft or archived).
- **Filters in the URL** (scope, state, category, query text). The Admin API returns every rule at once with no filters or paging, so they apply to that full list; the screen says so.
- **Editor:** scope (fixed once the rule exists — the API does not change it), pins in order (move up / down), boosts with a weight 1–100, buries, enabled, a start and end (local time). Products are chosen by name through a search (`listProducts` q, 20 at a time); a product already in a list is not offered again; draft or archived matches are marked. Checked here and again on the server: a category or a query, the contract's limits (50 / 200 / 200), whole weights 1–100, a product in one list once, the end after the start. A scope that already has a rule is said on the scope (409).
- **Bulk Enable / Disable / Delete…** on ticked rules, every row reported (an already-enabled rule is "skipped"), results downloadable.
- **Publish to search** (store_admin): first says what a publish now does (N live rules in, M skipped; how many have changes shoppers do not see), then asks. The API answers with counts only, so the rules are read back and **each rule is reported**: _Published_ only when this run stamped its publish time, _Skipped_ with the reason (disabled, starts …, ended …), otherwise _Not confirmed_. When the API's counts and the rules read back disagree, both are shown. No index (409): "Nothing was published". No answer (5xx / network): "the index may or may not have the rules — check the publish times before running it again". Rules not read back: the per-rule result is said to be unknown.
- **Export CSV** of the rules shown (scope, state, window, publish time, pins / boosts / buries by product name).
- **Not possible (said on screen; #870 gaps):** a preview of the ranked search result for a rule (no operation); server-side filtering or paging of rules.
- Product names for the rules are read one product at a time (the API lists products by search, not by id), at most 300 per page view; any beyond that are said and show their id.
- **Tests:** `merchandising-actions.test.ts` (states, filters, every save check, the per-rule publish report and its mismatch, store_staff refused before the API, 409 / 5xx / read-back failure, bulk skip and labels, the product search's section check) and `merchandising-screen.test.tsx`. The permissions are pinned to `admin-api.yaml` by the existing catalog loop. Mutation-checked (see the PR).
- **Test fix (#948 follow-up):** the variant editor's "sends every attribute" test and the two product-form tests ("saves them merged…", "a long SEO title…") paste each value instead of typing it key by key; they ran past 5 s under loaded full runs. Their imports were already at module top.
- **Schedule times (#963 review):** the browser turns the typed local time into a UTC instant before the action is called; an untouched start or end is sent back byte for byte (the input has minutes only); the server checks instants and refuses a time without its zone (it would be read in the server's zone); end-after-start compares instants. Times are said in UTC (table, skip reasons) and the CSV has ISO UTC. Tested with the zone pinned to New York; mutation-checked.

### Added — #870 wave 1 item 7 (B2): the shipping-option fields, and the rules behind them

- **Carrier, carrier service and sales channel** are editable per option on Store › Settings, next
  to the name, price and countries they already had. The channel is a **picker** over the store's
  own channels, not a uuid box — the page already loads them.
- **The four `rules` keys the core actually reads**, each as its own input: offered from a subtotal
  (`min_subtotal_minor`), up to a parcel weight (`max_weight_g`), free over a subtotal
  (`free_over_subtotal_minor`), and price from the carrier (`live`).
- **`live` without a carrier service is refused by the ACTION**, not only greyed out in the form.
  The core requires both — `wantsLive` is `live && row.service`, and `priceOf` the same — so live
  pricing with no service calls no carrier at all and the option quietly charges its flat price.
  That is never what anyone meant, and the message says so.
- **The thresholds are money in the option's OWN currency**, parsed with that currency's digits
  (¥1,980 is `1980`, €19.90 is `1990`) and re-parsed server-side from the **stored** currency, so a
  page held open while the option changed cannot send yen as euro-cents. This is unambiguous here,
  unlike the refund limit in #969: `loadOptions` filters `AND currency = $2`, so a cart only ever
  sees options in its own currency.
- **Empty means "no rule", and `0` does not.** A `min_subtotal_minor` of 0 is a threshold every
  cart meets, and a `free_over_subtotal_minor` of 0 makes **every** cart ship free; each hint says
  so. A key with no rule is **absent**, never `0` or `false`.
- **A value the core would silently ignore is refused here instead.** `parseRules` reads each
  number through `nonNegativeInt`, which drops a negative or fractional value and keeps no rule at
  all — so a merchant could set "up to 1.5 g" and see it accepted while it did nothing.
- **`rules` is read-modify-write, because the column is replaced wholesale.** The core's
  `updateShippingOption` does `rules = CASE WHEN $15::boolean THEN $16::jsonb ELSE rules END`, and
  the column is `additionalProperties: true` — so a patch sets these four keys over whatever the
  option already has and keeps every other key. The comparison is on the **merged** object with a
  stable key order, so re-submitting the same rules is not a write, and a caller that does not edit
  rules (the readiness quick create) passes none at all and leaves the jsonb untouched. Second
  surface of PR A's wholesale-replace problem in this one item.
- **Nothing is written that the reader did not type — and (de)activating writes nothing else at
  all** (review of #977). This went wrong twice before it was right, and both are worth naming:
  the first deactivate payload left the rules out, so switching an option off **wiped** its
  free-shipping threshold; the fix then carried the rules, read when the page was rendered, so
  switching an option off wrote a **stale snapshot** back over whatever another admin had changed
  since — a lost update instead of a wipe. Now:
  - `is_active` has its own action, which sends `is_active` and nothing else. It cannot overwrite a
    field it never read, and it works on a legacy row whose stored values would not pass the form's
    schema today — such a row could otherwise never be switched off, which is the one thing you
    always want to be able to do.
  - the edit form submits **the baseline it was rendered with** next to what was typed; the action
    re-reads the option, refuses with "this option changed since you opened it" when its copy no
    longer matches, and patches only the fields where typed ≠ baseline. #968's `updated_at` check,
    done field-wise because `ShippingOption` carries **no version token in the contract at all**
    (raised on #870 as a CONTRACT CHANGE worth making).
- **Two changes are confirmed against a diff**: a free-shipping threshold **set** or **lowered**
  (always when it is 0 — every cart in the store ships free), and `live` toggled either way. The
  confirmation is the `{ path, to }` list the dialog showed and the action recomputes it from the
  baseline it just validated, so a dialog that said "free over ¥0" cannot authorise anything else.
  A raised or cleared threshold, a minimum subtotal and a weight limit need none: each can only make
  the option apply less often or cost more.
- **Live pricing names the integration it will actually ask.** Rates are shopped from the **store's**
  `settings.shipping.provider`, not from the option's `carrier`, and each rate is matched to an
  option on service **and** carrier — so an option whose carrier cannot match silently keeps its
  flat price. The hint says which provider will be asked and warns when the two cannot match. It is
  deliberately a warning and not a refusal: the built-in `manual` provider really does quote (its
  own table, a base plus a charge per started kilogram) and its rates carry `carrier: 'manual'`, so
  `live` with carrier `manual` is weight-based pricing rather than a mistake. The drift guard pins
  all three of those facts.
- The weight limit is parsed **strictly** (digits only): `Number()` would have taken `1e3`, `0x10`
  and `Infinity`, and the core's `nonNegativeInt` would then have dropped the rule entirely.
- The create forms stay narrow on purpose — a flat price on the contract's default carrier, no
  service, every channel, no rules — and a create payload now omits what would only repeat a
  default (`service: null`, `sales_channel_id: null`, `rules: {}`), because every property sent is
  one the audit trail records as set. On an **update** an explicit `null` is kept: that is how a
  service or a channel is cleared.
- Tests: `test/shipping-option-rules-drift.test.ts` (7, new) pins the reader of every claim — the
  four keys and that **no fifth** exists, `live: r.live === true`, `nonNegativeInt`, that
  `wantsLive` needs the service, that a free-over threshold is applied **after** a live rate, that a
  cart only sees its own currency, and the `rules = CASE WHEN …` replace.
  `test/shipping-options-actions.test.ts` 35 → **46**: an unowned rules key surviving a patch, no
  `rules` at all when the caller does not edit them, the same rules in another key order not being a
  write, a cleared key deleted rather than zeroed, the thresholds in JPY and EUR, the refusals, and
  the live-without-service refusal with `updateShippingOption` never called.
  Grepped `apps/*/e2e`: the shipping assertions are the options table's code/name/price columns and
  the readiness panel, neither of which these fields touch.

  **Why a drift guard and not a comment:** the #971 review caught a card claiming that
  `store.settings.shipping.services` narrowed live shopping when the narrowing really came from the
  option rows — and the guard that should have caught it pinned the consumer rather than the path
  from the setting to it. Every assertion in the new file pins the reader of a value **this app
  writes**.

### Added — #870 wave 1 item 4 (PR C): the GDPR export trail, beside erase

- **Request an export** (`exportCustomer`, 202) and **the trail of every request**
  (`listCustomerExports`): when it was asked for, by whom, what became of the bundle, its size, and
  how many times it has been downloaded. Both are `store_admin`, so a `support` reader — who may
  read the record on screen — is told it is store-admin work and **the trail is never fetched**.
  `requestCustomerExportAction` is guarded by `refuseUnlessPermitted('exportCustomer', storeId)`;
  the rule is in `CUSTOMER_PERMISSIONS`, which `test/action-permissions.test.ts` pins against the
  `x-permission` in `admin-api.yaml` and now exercises for this action too.
- **The bundle is not served from this screen, and `getCustomerExport` is not even wrapped.** That
  operation's 200 _is_ the bundle — the whole of one person's record as an attachment. The panel
  says so in a sentence, and a test asserts there is no download link or button anywhere in it. See
  the PR for the question this leaves open.
- **The states read as what they are.** "pending" is being built, "expired" is a purge and not a
  failure, and the contract's two `reason` values are said in words ("the customer was erased
  before the bundle was", "too large"). An empty trail says no export has ever been requested.
- **Who asked, where that is knowable.** A customer's own self-service request is labelled as one
  and never named. A staff id is resolved against `listUsers` — which is `owner` on
  `organization:hq`, so the lookup is **skipped** for a store admin rather than fetching a certain
  403, and the row reads "Staff (ab12cd34)". The one `listUsers` call a store admin still pays on
  this page is the Activity panel's from #896, which asks unconditionally by design; gating that
  would mean threading the principal into `loadActivity` and four pages, so it is named rather than
  changed here.
- An **erased** customer is not offered an export: there is nothing left to bundle.
- Tests: `test/customers-export.test.tsx` (12) — no download anywhere, the two "do not ask what
  would be refused" cases, the owner path naming the asker, the erased and empty states, a refused
  trail, and the pure wording/size/count helpers. `test/action-permissions.test.ts` gained the
  export action. Grepped `apps/*/e2e`: no spec touches exports or the new table.

### Fixed — #964: the Activity panel asks for staff names only as an owner

- `loadActivity` and `loadOrderPaymentActivity` called `listUsers` (owner on organization:hq) for every
  reader. Every store admin, store staff and support view of a product, order, customer or promotion page paid
  one refused request, and put a 403 in the Admin API's log.
- The lookup is now made only when the principal is an owner. That's decided on the server, from
  `loadPrincipal` (cached per render, so no extra `/admin/me`), with `mayReadStaffNames`
  (`src/lib/audit/staff.ts`). It's the same rule the customer page's export trail already used, and that page
  now uses the shared helper.
- **Non-owners:** a staff actor reads "Staff (<short id>)". No lookup ran, so "Unknown staff" (kept for an
  owner whose lookup didn't name the id) would be wrong.
- **REQUEST #891** (names readable below owner) is still open. When it lands, non-owners can get names too.
- **Tests:**
  - `activity-staff-lookup` (18): `listUsers` call counts on the product, order, customer and promotion
    pages, for an owner and for store admin, store staff and support. The owner makes 1 call, 2 on the order
    page (its history and its payments); the others make 0.
  - The non-owner label.
  - Mutation-checked: an unconditional lookup fails 13 tests.
  - `customers-export` now pins 0 lookups for a store admin (it pinned the refused one).
  - `audit-screens` reads as an owner.

### Added — #870 wave 1 item 4 (follow-up): handing a GDPR bundle over

- **`GET /{storeId}/customers/{customerId}/exports/{exportId}`** downloads one ready export bundle.
  #962 shipped the trail and deliberately did not wrap `getCustomerExport`, because that operation's
  200 **is** the bundle; the decision afterwards was that a subject-access request cannot be
  answered without it, so this is the route that hands it over.
- **Gated in the handler, before anything is fetched.** `loadPrincipal()` + `store_admin` on that
  store — a route handler is reachable by typing a URL, which a section guard cannot stop (the #896
  review's finding on `/audit/export`). No session is 401; a failed `/admin/me` forwards its own
  status, so a fail-closed 503 stays 503; a reader without the relation, **including a store admin
  of a different store**, is 403; and a path that is not three uuids is 400. Every refusal is
  asserted to happen with the fetch never called.
- **Streamed, never read.** `src/lib/customers/bundle.ts` reads the response as text and the handler
  passes it through with `content-disposition: attachment` and `cache-control: no-store` — it is
  never parsed, rendered or logged, and the admin is a conduit rather than a reader. It does not go
  through `adminCall`, which parses every payload; same raw-fetch shape as the BI CSV export. The
  session token is attached **server-side**, so nothing authenticating is in a URL — the only thing
  in the path is the export's own uuid, which is not a credential.
- **410 is a state, not a failure:** forwarded as `export_expired` with "request a new export",
  because a purged bundle is the normal end of its life.
- **A second bundle is not queued by accident** (#962 review nit): a pending export replaces the
  request button with the reason, read from the **trail's** status rather than the control's own
  state — before this, a reload re-armed the button while the core was still building one.
- `mayAdministerCustomer` moved into `src/lib/customers/permissions.ts` and is now the one predicate
  the page and the route share: the screen and the handler cannot drift about who may do this.
- The download is audited by the core, verified rather than assumed:
  `apps/core/src/modules/customers/export-delivery.ts` writes `customer_export.download` (ids and a
  byte count) on the single path behind both the customer's own download and this one.
- Tests: `test/customer-export-download.test.ts` (14) for the route; the panel's tests now pin
  **where** a bundle may be reached from — a link on a ready row only, none while pending or after a
  purge — replacing #962's "no download anywhere", which was true of that PR and is not of this one.

- #965 review (Fable):
  - **The route no longer echoes the Admin API's failure body.** Every non-410 failure becomes one
    of our own messages — 404 `not_found`, 401/403 `forbidden` with the status kept, everything else
    502 `unavailable` — instead of forwarding `bundle.body` with its upstream `content-type`. On a
    route whose success case is one person's whole record, handing back bytes this handler never
    looked at (an upstream proxy's HTML error page, say) is not something to do for convenience. A
    test feeds it an HTML 404 and asserts none of that text, and no `text/html`, reaches the caller.
  - **`fetchExportBundle` has its own tests** (9): the URL built from the three encoded ids, the
    token in an **Authorization header and never in the URL**, `cache: 'no-store'`, the body read as
    text and handed back unparsed, and a thrown fetch becoming a 503 rather than an exception.
  - **The route's `status === 0` branch was dead** — the module answers 503 when it cannot reach the
    API — so it is gone, and 503 now lands in the same 502 `unavailable` as any other unexpected
    status. Tested for 500, 503 and an unexpected 418.
  - `redirect: 'error'` on the fetch: a 3xx would otherwise be followed **with the Authorization
    header attached**, to wherever it pointed.
  - `x-content-type-options: nosniff` on the bundle and on every error response.
  - `getCustomerExport` added to `CUSTOMER_PERMISSIONS`, so the download's relation is pinned
    against the yaml like the rest. It is the one entry guarding a **route** rather than a server
    action, which the exhaustiveness test now names explicitly rather than being loosened.
  - A `support` reader has no way to reach a bundle from anywhere on the page: asserted by href, not
    only by the panel being absent.

### Fixed — #870 item 5, follow-up to #963: merchandising rules say and do what the core does

- **Wording:** a buried product is "Hidden from this search" (it read "Shown last."), and hiding one asks first, by
  name. A banner says the storefront's product list does not read the rules yet (#985). A future-dated rule says it
  needs another publish (#987). "Changed since" is gone: it was true of every rule just published (#986).
- **Lost updates:** an edit is refused when any of the rule's six fields moved since it was opened; what is sent is the
  fresh rule with the edits on it.
- **Before saving:** "What this save changes", in product names.
- **Bulk on ticked rules** reads the rules once: one already enabled or disabled is skipped, one deleted meanwhile is
  said, and every result has its name.
- **Overlaps the core accepts** (pin + boost, boost + hide) can be saved, with a warning.
- **"Query contains"** is held in the page, not in the address.
- CSV: `buries` is now `hidden`; `unpublished_change` is now `never_published`.
- Tests: `merchandising-drift` (7, new) pins every claim to the core's source; the actions, screen and time-zone suites
  updated. `catalog-attributes`: the one import left inside a test is at module top (#947).

### Added — #870 item 5, follow-up to #963, part 2: a publish is bound to the rules it showed

- The publish dialog lists the rules that go out by name, with the products each one hides, and the rules that do not
  go out with the reason ("starts …: NOT in this publish").
- `publishRulesAction` takes that list, reads the rules again and publishes nothing when a rule was added, deleted or
  changed, or started or ended, since. It compares fields and states, never `updated_at` (#986).
- After a refusal the list is read again, so the next confirmation is about what is there.

### Added — #870 wave 1 item 2: bulk customer-group assignment and bulk promotion enable / disable

- **Assign a customer group to a selection** on Store › Customers, and **enable or disable
  promotions** on Store › Promotions. Both run through the shared `runStoreBulkAction`, so the cap
  (500), the concurrency (4), the per-row permission re-check, the never-retried unknown outcome,
  the "all matching" refusal when the total moved and the per-row report with its CSV are the ones
  the other bulk actions already use. `components/table/bulk-action.tsx` is untouched.
- **Bulk group assignment is `store_admin`, deliberately stricter than the `support` that
  `updateCustomer` carries** (the manager's decision, 12-04): a customer group selects price lists
  and promotions, so moving up to 500 customers is a pricing decision rather than a support edit.
  Changing **one** customer's group stays `support` on the detail page.
  - The screen says so instead of hiding the control — "Bulk assignment needs store admin, because
    a group decides which price lists and promotions apply. You can still change one customer's
    group on their own page." Hiding it would leave a support reader wondering why the detail page
    can do what the list cannot.
  - The rule lives in `src/lib/table/bulk-permissions.ts` with the reason written down, and it is
    **pinned as stricter-never-looser**: the test asserts the key is NOT an `operationId` (so the
    yaml pin is not loosened to fit it) and that whoever passes the admin's bulk gate also passes
    the API's own gate. If the contract itself ever becomes `store_admin`, the test says so.
- **The confirmation names what will happen**, with the count typed before anything is written:
  the group ("Assign 12 customers to Wholesale?"), or "no group" for a removal, and — read from
  `listPriceLists` — **"That group has a price list, so what these customers pay changes."** when it
  does.
- **Rows that are reported rather than written:** a customer already in that group ("Already in that
  group.") and an **erased** customer ("Erased — it has no group."). The erased case is read from
  `Customer.status` on the list row, so nothing opens a record to find out — which matters when the
  record belongs to someone who asked to be forgotten. A no-op write would still be an audit row
  claiming somebody changed that customer.
- **Promotions have no boolean**: `PromotionPatch.status` is `active | draft | disabled`, so Enable
  sends `active`, Disable sends `disabled`, and a **draft becoming active is reported as "Draft →
  active."** — publishing a draft is what a merchant means by enabling it, but they should see that
  it happened. The confirmation says how many of the ticked rows are drafts (and, for "all
  matching", that any drafts are published too).
- **A promotion that is active and still discounts nothing is named as such.** There is no `expired`
  in the contract, so a promotion whose window has passed reads "active": the per-row result adds
  "It ended on 2026-01-31, so it discounts nothing until that date is changed", or "It starts on …"
  for one not yet in its window. Disabling warns that a shopper holding the discount loses it at the
  next price calculation.
- **Fixed in review (#999):** four things, each of which would have been found by a merchant rather
  than by a test:
  - **The draft count missed ticks on other pages.** Selection is a set of ids and survives paging,
    so a draft ticked on page 1 went live from page 2 with nothing said about it. The confirmation
    now counts the drafts it can see and adds "N more are ticked on other pages — any drafts among
    them go live too". The logic moved to `src/lib/promotions/draft-note.ts` so it is a pure
    function with its own test.
  - **The group picker defaulted to "no group (remove)"**, so one mis-click could take 500
    customers out of their group — and their price list with it. There is no default now: the
    action does not appear until a group, or the removal, has been chosen explicitly, and the bar
    says so.
  - **A wrong group id was up to 500 refused calls to the core.** The action reads this store's
    groups **once, before any row**, refuses an id that is not one of them, and uses that same read
    to name the group in the report ("Assigned to Wholesale." rather than a uuid).
  - **An erased customer was only skipped on the "all matching" path.** The ticked path reads the
    record (there is no list row to read from), and the skip now happens there too — with a test,
    and with the comment corrected: it claimed no record is ever opened, which was true of one path
    and not the other.
  - **The bulk bar sends the SEARCH's filters, not the page's.** Found when main merged #946's
    POST-backed search (#970) into the same table: while a term is active the rows come from
    `searchCustomersAction`, and `use-term-search` puts the in-memory `q` into
    `search.query.filters` precisely so bulk actions and exports can use it. Passing the page's
    filters would make "all matching" resolve every customer matching the **group** filter while
    the reader looks at a searched subset — more customers than they can see. `q` is already in
    `CUSTOMER_FILTER_KEYS`, so the server re-runs the same search. Two UI tests drive the real
    table (term active → `q` is sent; no term → no `q`), and reverting the one line reddens them.
  - Smaller: a promotion without a `code` is named by its name alone rather than "Summer sale
    (null)"; an **already-active** promotion whose window has passed gets the same "it ended on …"
    sentence as one this run enabled, because it is just as inert; the window day says **(UTC)**;
    and the test helper now **fails** when an action did not succeed instead of skipping its
    assertions inside `if (result.status === 'success')`.
- Tests: `test/bulk-group-promotions.test.ts` (28) — the stricter-rule pin, support refused before
  any read, the per-id read versus the list row, already-in-state skipped with its words, the erased
  skip without a record read, `null` removing a group, the moved-list refusal, a 5xx reported unknown
  and called once, a 409 in the API's words, the draft wording and both window notes;
  `test/bulk-group-promotions-ui.test.tsx` (10) — the store-admin explanation, the group options with
  "no group (remove)", the price-list sentence appearing only for a group that has one, the draft
  count, and the disable warning.
  **Mutation-checked** (each reddens the suite): removing the already-in-group skip, removing the
  erased skip, loosening the bulk rule to `support`, removing the already-in-status skip, dropping
  the window note, flattening "Draft → active." to "Enabled.", dropping the off-page tick sentence,
  accepting a group that is not this store's, and skipping an erased customer on only one of the two
  paths.

### Added — #870 wave 1 item 6 (D1): campaigns and feeds — edit, delete, bulk; attribution any range (window 3; Opus review)

- **Campaign edit** on the campaign page (store_admin): every field at its current value — name, type, start / end (typed in local time, sent as instants made in the browser; untouched ones byte for byte, #963), budget (major units typed, minor units sent, in one of the store's currencies), utm fields, landing path, external ref, promotion and segment chosen by name. The whole campaign is sent (`updateCampaign` replaces every column; metadata kept). An ended campaign is not edited.
- **Lost-update guard:** `updateCampaignAction` / `updateFeedAction` read the record again and refuse — "changed since you opened it, so nothing was saved; reload" — when its `updated_at` differs from the one the form was rendered with (compared as instants). The API has no conditional write; a change between that read and the PATCH is not caught (said in the README).
- **Delete with the name typed:** a draft campaign (a launched one is refused with "end it instead"), a feed (its file stops being served). The server checks the typed name too.
- **Campaign list:** status and type filters in the URL; bulk **Launch**, **End**, **Delete drafts…** through `runStoreBulkAction` — per row the permission, the current status, one call; a campaign whose status does not allow it is **skipped with the reason** (a launched one on delete), never a failure.
- **Feed edit** on the feed page (store_admin): name, channel, status, locale and currency (the store's), categories by name, tags, in stock only; the mapping overrides and unknown filter keys are kept exactly. **Feed list:** channel and status filters in the URL.
- **Attribution** on the Overview: first or last touch and any range (`from` / `to` as whole UTC days, inclusive) in the URL; a bad or inverted range is said and the last 30 days shown. **Export CSV**: aggregates only (source, medium, campaign, campaign name, orders, `revenue_minor_<CUR>`, the total) — no customer or order ids, even if the API sent some (tested).
- **Said on screen:** spend actuals are not reported (the budget is the planned one); attribution revenue is in the store's default currency only.
- Permissions: `updateCampaign`, `deleteCampaign`, `updateFeed`, `deleteFeed` added to `MARKETING_PERMISSIONS`, pinned to the yaml by `test/marketing/action-permissions.test.ts` (refused before any call, the read-back included).
- Tests: `test/marketing/campaigns-feeds-edit.test.ts`, `test/marketing/campaign-feed-editors.test.tsx`. Mutation-checked: removing either stale check, deleting launched campaigns in bulk, ignoring the typed name on the server, copying every report field into the CSV, dropping metadata or mapping on edit — each fails a test.
- **#974 review:** a NEWLY chosen budget currency must be one of the store's — `updateCampaignAction` reads the store (only when the currency changed) and refuses on the budget field otherwise, or when the store cannot be read; an UNCHANGED legacy currency is kept (the manager's decision) and labelled "kept as it is: no longer a store currency". The editor invents no default (the EUR fallback is gone) and offers no budget input when the store's currencies could not be read — saving sends the budget back exactly. A feed in `error` shows that status (not "draft"). Bulk refuses an unknown kind with `Object.hasOwn` (not `in`). Tests both ways; mutation-checked.
- **#974 re-review:** an errored feed cannot be saved until a status is chosen. The core refuses `error` in a save and writes `draft` when the status is left out, so no save keeps it; the status field says so, and the option reads "error — the last publish failed; choose a status to save" (the core side is on #870).
- **The stale check now covers a page refresh:** the campaign and feed forms remount on a new `updated_at` (as the product form does, #675). Before, a launch, publish or save refreshed the page under an open form, and its old values were sent with the new `updated_at`, past the check. Tests for both; mutation-checked.

### Fixed — #870 wave 1 item 7 (B2), the re-review of #977: Save wrote nothing

- **Every Save silently did nothing, and the suite stayed green.** When the (de)activate button got
  its own action, the edit form stopped carrying `is_active` — but `shippingOptionUpdateSchema`
  still **required** it, so each Save failed validation on a field no input renders: nothing was
  written and nothing was said. `is_active` is now out of that schema, where it never belonged
  (`setShippingOptionActiveAction` sends it alone).
- **Why the tests missed it, which is the part worth keeping.** The action fixture carried
  `is_active: true` — a field the real form does not send — and the screen tests mock the action, so
  neither side ever exercised the actual payload. The fixture is now
  `satisfies OptionFormValues`, so it cannot carry a field the form does not have, and a new test
  builds the baseline with **`optionFormValues(row)`**, changes one box, and asserts the call that
  reaches the core. Mutation-checked: putting `is_active` back into the schema reddens 23 tests,
  including that one. **A fixture that is merely compatible with the real payload hides exactly this
  class of bug; one that must match it cannot.**
- `baseline`, `typed` and `confirmed` are **zod-validated at the action boundary** — a server action
  is a public endpoint, and a crafted payload previously reached the money parser as `undefined` and
  answered 500 instead of refusing.
- **The live-pricing hints now say three separate things, each only when true**: which integration
  is actually asked (and, for `manual`, its real service codes `manual_standard` /
  `manual_express` / `manual_international` plus the EUR/GBP/USD-only limit); that the provider is
  **unknown** when the store could not be read, rather than asserting the core's `manual` default;
  and what happens when no usable rate comes back — no matching service, a carrier outage, an
  unregistered provider name, no warehouse with an address or no destination yet all charge the flat
  price, with a free-over threshold still applied on top.
- The carrier hint no longer contradicts the live hint (it said "manual = this flat price" while the
  live hint explained that `manual` can quote), and the "lowered threshold" confirmation test now
  asserts that nothing was written.

### Fixed — #946 / #970: the production build, and a check that would have caught it

- `search-lists.ts` is a `'use server'` file and exported a constant (`MAX_SEARCH_TERM`). Next refuses any
  non-async export there, so `next build` failed and the e2e web server never started. The constant now lives in
  `src/lib/table/search-term.ts`.
- `test/use-server-exports.test.ts` reads every `'use server'` file in the admin with the TypeScript parser and
  fails on any export that is not an async function or a type. Vitest, tsc and eslint do not enforce this rule.
- `term-search`: the selection-reset assertion waits for the effect that does it (it failed about one run in four).

### Added — #870 wave 1 item 3, follow-ups to #896: HQ › Audit as a working tool (part 1, the screen)

- **Record column:** each entry's entity type and id, a link to the record where it has a page, and "All changes" to it.
- **Filters:** entity id, action and actor kind, next to store, type, actor and dates. Action and actor kind search the
  newest 1,000 matching entries and say how far they looked (#1001); "Continue from there" goes on from that instant.
- **Rows per page** 20 / 50 / 100. **Time zone:** times and days in the reader's own zone or UTC, with the exact UTC
  instant on every row.
- **Fixed:** a refused person no longer causes an audit read (the page read before its guard decided). A filter that
  can't be used is named and nothing is listed; it used to be dropped, which showed more. An entry written in the last
  millisecond of a day is in that day.
- The export of a page refuses the two new filters until part 2, so it never holds more than was asked for.
- Tests: `audit-query` and `audit-drift` (new), `audit-screens`, `audit-export-route`; e2e `audit.spec.ts`.

### Changed — #870 wave 1 item 3, follow-ups to #896: the audit export (part 2)

- **The whole filtered range**, not one page: at most 5,000 entries, and nothing at all when there are more or when not
  every entry could be read. It also filters by action and actor kind.
- **New format:** one line per changed field with its values before and after, the time in UTC and in the chosen zone,
  and the ids of the store, the actor and the entry. The old columns `time`, `actor_type`, `summary` and
  `changed_fields` are gone.
- **Fewer values than the screen,** from a list of its own: no promotion codes and no names staff typed for campaigns,
  segments, price lists and feeds.
- **Another site can't start it** (`Sec-Fetch-Site`; `Referer` in a browser without it).
- The button says why an export was refused, and that the download is not itself recorded yet (#1003).
- Tests: `audit-export` and `same-origin` (new), `audit-export-route`, `audit-screens`.

### Fixed — #946 follow-up: a filter changed during the first search could be ignored

- On Customers and Orders, a URL filter that changed before the first search had answered could be marked as seen and
  never searched for: the old filter's rows stayed, with nothing pending. It is searched for now.
- Rows are dimmed while a search runs.
- Tests: `use-term-search` (new, 5) fixes the order of the answers by hand. This was the random failure of "a URL filter
  that changes while searching" in `term-search`.

### Added — #870 wave 1 item 6 (D2): segments — create, edit, refresh, delete, bulk (window 3; Fable review)

- **Only counts leave the server:** the rules, the live count and the stored count; never who the members are (no members operation). No action returns a customer (tested on the bulk report).
- **Edit** (store_admin): name, description and rules saved together from their current values. `updateSegmentAction` re-reads the segment and refuses — "changed since you opened it, so nothing was saved; reload" — when its `updated_at` differs from the one the page was rendered with; `template_id` is kept as it is. The rule builder now shows the server's own refusal message instead of a generic one. Fixed on the way: the page passed an inline async arrow as `save` (not a server action; it cannot cross to a client component); it binds the action now.
- **Refresh members:** the count before → after ("120 → 134 members (+14)"), and that who joined or left is not reported.
- **Delete** with the name typed (client and server). A 409 — a campaign that has not ended uses the segment — names those campaigns ("possibly others" when not every campaign could be read).
- **New segment** (`segments/new`): name, description, rules; the count is offered on the segment's page after creating (`previewSegment` needs an existing segment), and said.
- **Segments list:** bulk **Refresh members** (each row before → after) and **Delete…** (the count typed; a segment a live campaign uses is **skipped** with the campaign named, never failed). The API sorts segments but has no filters; said on the list.
- Permissions: `deleteSegment` added to `MARKETING_PERMISSIONS`, pinned to the yaml; refused before any call, the read-back included.
- Tests: `test/marketing/segments-edit.test.ts`, `test/marketing/segment-editor.test.tsx`. Mutation-checked: removing the stale check, dropping the template link, reporting "before" as "after", ignoring the typed name, naming ended campaigns, counting an in-use segment as failed, hiding the server's refusal — each fails a test.
- The conditional-write gap (a change between the re-read and the PATCH) is #975.
- **#976 review (Fable):**
  - **A save keeps what it leaves out.** `updateSegmentAction` falls back to the stored rules and description (an explicit null description clears it). The core replaces the whole segment and reads absent, null or `{}` rules as "every customer", so a name-only save would have put the whole store in the segment. Null and `{}` rules are refused; an explicit empty set is still "every customer".
  - **"Total spent" is typed in the store's default currency** and sent in minor units (EUR 100 → 10 000, JPY 100 → 100), shown back the same way, with the currency on the field. Before, 100 was sent as 100 minor units: everyone who spent 1.00. When the store's currency cannot be read, the amount is neither shown nor saved. **A segment saved with the old builder keeps its stored amount and now shows what it really means** (100 typed then reads 1.00).
  - **A saved "Last order" date** is shown in the date input (as its UTC day) and an untouched one goes back exactly.
  - **"Refresh members" runs the saved rules**: it says so, and waits while the form has unsaved changes.
  - The editor remounts on a new `updated_at`, so old values never travel with a new one past the stale check (as #974); the stale message says a refresh counts as a change; bulk delete checks the typed count on the server; a null body is a refusal; the page uses `holds()`.

### Fixed — #1009 review (BLOCK): HQ Roles once the staff list is paged

- **The selected person is resolved by id, not found in the list.** The panel read `?user=` out of
  `listUsers`' items, which became ONE page when the list moved onto the shared table: `?user=`
  plus page 2, a sort or a search left it empty. Relations, audit entries and the service-account
  check all run off the id; the **name** is the one thing the Admin API cannot give for an id — no
  `getUser` exists (**CONTRACT CHANGE #1013**) — so it is shown when the person is on the page in
  view and `Selected: <short id>` when they are not. The panel is always there.
- **"Manage" keeps the whole table query** (page, sort, order, page size), the other direction of
  the `keepParams` rule: opening somebody from page 3 must not come back to page 1.
- **The section is decided before anything is read**, as `(hq)/audit` already did (`mayManageRoles`,
  `src/lib/roles/gate.ts`). A principal without the section now costs zero list calls.
- **The staff search is POST-backed** (`searchStaffUsersAction`, `owner on organization:hq`): a
  typed staff name or email is the same personal data as a customer's (#946) and no longer reaches
  the address. A `q` left in a bookmarked URL is ignored.
- **`?user=a&user=b` is refused** rather than resolved to one of them.
- `DataTable` takes `filterKeys`: the `keepParams` collision check now asks the filter keys the list
  is **configured** with, not the ones the current URL happens to set.
- **A well-formed `?user=` that is nobody says so** and offers no Assign form. A 404 from
  `listUserRoles` is the only unambiguous "no such staff user" the admin can get — the contract
  documents none, and an unknown id answering 200 with no relations is indistinguishable from a real
  person who has none. `getUser` (CONTRACT CHANGE #1013) is what settles it.
- The staff search's **guard is tested against the real action** (`test/term-search.test.tsx`), not
  a mock of it: five non-owner principals are refused with `listUsers` never called, and an owner's
  request is pinned to the sort allow-list with the term in the body. Deleting the guard line now
  reddens the suite — before, every test stayed green.

### Fixed — review nits from #997, #998, #1004 and #1005

- Merchandising: a disabled or ended rule's "Published" cell reads "last included …": it is not in the index now.
- Merchandising: a test for a rule that ended between the publish dialog and the click (refused, as one that started).
- Merchandising: the #985 drift pin also catches a wrapper. It fails when any core file outside the search module
  imports the ranking (`searchRelevance` and its types) under any name, the whole module, or `search/merchandising`,
  and when the store routes or the catalog read model import anything from the search module.
- HQ › Audit: with exactly 1,000 matching entries the search says it looked at all of them and offers no "Continue".
- HQ › Audit: in UTC the time shows milliseconds.
- HQ › Audit: the #1001 drift pin also counts a `$ref` parameter, so a shared parameter added to `listAuditLog` fails it.
- HQ › Audit: the export note says "about 5,000": entries written while reading can take a file a little past it.

### Added — #870 wave 1 item 6 (D3): HQ segment templates, and a store segment from one (window 3; Opus review)

- **HQ › Marketing › Segment templates:** a paged list, New template, and one page per template. Owners write; other HQ roles read.
- **Edit** saves name, description and rules together. A template changed since the page was opened is not overwritten, what a save leaves out is kept, and absent or `{}` rules are refused. A name that is taken is said on the name.
- **"Total spent" and "Customer group" are not offered in a template:** they mean something else in every store. A stored one is shown in words (the amount in each store's default currency), can be removed, and otherwise goes back exactly. The server refuses a new one.
- **Delete** with the name typed (client and server). Segments created from the template keep their rules. No bulk delete, and no customer count (said on the screen).
- **Create a segment from a template** on the store's New segment page: the rules in words as they apply to that store.
  - An amount is confirmed in the store's own currency ("500.00 EUR", "50,000 JPY"); the server compares the confirmed text with its own.
  - A customer-group row naming only other stores' groups is called out. "Is one of" matches nobody; "is not one of" matches everybody, and nothing is created with it.
  - "Change the rules first" opens the form with the template's rows; that segment is not linked to the template, and the page says so.
  - A person without a role on the organization is told why no templates are listed (#993).
- **`createSegmentAction` is stricter:** explicit rules are needed, a `template_id` is refused, and so is an "is not one of" group row that matches everybody in the store.
- **Segment editor (#976 nits):** a saved time inside a day is shown next to its date; "Saved. The members change at the next refresh." goes once the refresh has run; when newer saved values replace unsaved edits, the page says they were dropped.
- `segmentIsStale` is now `isStale`; the Marketing actions share `src/lib/marketing/action-helpers.ts`.
- Permissions: `createSegmentTemplate`, `updateSegmentTemplate`, `deleteSegmentTemplate` (owner on `organization:hq`), pinned to the yaml.
- Tests: `segment-templates`, `template-form`, `segment-from-template`, `segment-from-template-ui`, more in `segment-editor`, and the template operations against Prism. Mutation-checked (22 mutants).
- **#1008 review:**
  - Editing a segment cannot add an "is not one of" customer-group row that matches everybody in the store; a row already stored (its group deleted later) does not block a rename.
  - The template delete says that segments made from it lose their link to it and count as changed.
  - The template round-trip test sends what the form sends and compares the rules byte for byte.

### Added — #870 item 2: HQ › Warehouse's stock-item list, improved in place

Page size and a CSV export on the **existing** markup. The list is **not** flattened onto the
shared table: the three per-row affordances (move stock, pool a variant, record a count) are the
screen's working surface for the people who adjust stock all day, and consistency with the other
lists does not outrank that. The open question — a click per adjustment vs. a scannable list — is
**#1014**, with what would settle it.

- **Rows per page: 25 / 50 / 100**, as links, so one click applies it (a `<select>` in the filter
  form would have needed Apply as well). Always back to page 1, because page 7 of 25-row pages is
  not page 7 of 100-row pages. A `?limit=` the operation would reject falls back to 25 instead of
  being forwarded as a 400. Apply keeps the size; the item panel's links keep it too.
- **Export CSV** of the current filtered list: id, sku, name, barcode, variants, warehouses,
  on_hand, reserved. No personal data and no money — quantities are counts of things on a shelf,
  which is why this list may be exported where the staff and customer lists may not. Totals are
  summed across the item's warehouse rows.
- The export action **checks the warehouse HQ section before it reads anything**
  (`refuseUnlessHqSection` / `exportHqList`, the HQ siblings of the store pair): a server action is
  a public POST endpoint, so a store admin's crafted request is refused with zero Admin API calls
  (`test/warehouse-export.test.ts`), and only the list's own three filter keys are sent back, so it
  cannot be widened beyond what the page could show.
- Apply deliberately **closes an open item panel**: a narrowed list may no longer hold the item
  whose ledger was open.
- No sort: `listStockItems` takes no `sort` parameter, so the list offers none rather than inventing
  an order the operation cannot honour.

### Fixed — #870 item 2: sort and filter values are checked on every list

- **Sort:** every list passes the columns its operation sorts by; an unknown sort falls back to the default. The
  customers and orders searches (POST) did not check the sort in their request body; they do now.
- **Filters:** each value is checked against its contract type before the API is called. A bad one is named on screen
  ("These filters can't be used", with Clear filters) and nothing is read.
- **On every path, with the same rules:** the page, the POST search, bulk "all matching" and the CSV export each refuse
  the same bad filter before any read.
- **HQ › Warehouse:** a store filter that wasn't an id was dropped, which listed every store's items. Now it is named
  and nothing is read.
- Tests: `list-params-drift` (new) pins every list's sortable columns, filters and filter types to `admin-api.yaml`
  and fails on a list that skips the checks; `list-validation` (new) refuses the same bad filter on each path. `js-yaml`
  (5.5.0, already in the lockfile through `@platform/contracts`) is a dev dependency of the admin for the drift test.
- **#1040 review: a refused page offers Clear filters and nothing else.** Export, search, bulk, page-size and paging
  controls used to stay on screen and act on the list WITHOUT the refused filter (`/orders?status=shipped` exported
  every order). The pages render the refusal only, and `DataTable` does the same if a refused query reaches it.
  HQ › Warehouse hides its page size and export while a filter is refused.
- **A filter given twice is named**, not dropped and not narrowed to the first value (`?status=draft&status=published`
  widened the list): on the pages, in the warehouse, and in the POST searches, which also name a non-string value.
- **Store Inventory and pick lists are checked too:** a bad `warehouse_id` or `below_available` used to be dropped
  (every warehouse listed); pick lists forwarded raw values. **HQ › Finance** read the wider ledger under an
  "Ignored" note; a bad or repeated journal or payout filter now stops the read and is named.
- New rule kinds `date` (a calendar day) and `integer`; a date-time on a day that doesn't exist (`2026-02-30T…`) is
  refused. The drift table covers inventory, pick lists and the two Accounting lists, and fails on a list page that
  doesn't read through `readUnlessInvalid`. Tests: `list-refusal-controls` (new) checks the rendered pages.
- **#1040 re-review:** the server paths (bulk "all matching" and both CSV exports) send the CHECKED values
  (`checkedQuery`), never the raw input. A one-item list used to pass the check and then be dropped, which exported
  every order. Every list value is named, an empty one included, and so is one in the POST search body.
- **HQ › Warehouse** refuses before any read, on the stock items, the item panel (its `warehouse_id` and
  reservation `status`) and the cycle counts (`warehouse_id`, `stock_item_id`, `status`). No panel and no links
  that drop the refused filter; Clear filters stays on the tab. An unknown status is now named, not dropped or
  turned into "open".
- What a person types is trimmed before the check ("5 " in Available below is 5). Finance's provider is matched
  without case ("Stripe" is stripe), and its Clear filters keeps the books and the tab.
- Tests: `list-refusal-controls` walks every rule of every checked list (a bad value and a repeat for each) and
  asserts nothing is read; the drift table has rows for the cycle counts and the item panel's two lists.

### Added — #995: an accessibility gate for the admin (axe, WCAG 2.1 AA)

`e2e/a11y.spec.ts`, modelled on `apps/storefronts/brand-a/e2e/a11y.spec.ts` (#140) — the admin had
**no** axe check at all across eleven journeys.

- The rule set is brand A's: `wcag2a`, `wcag2aa`, `wcag21a`, `wcag21aa` — WCAG 2.1 AA including
  2.0 AA, not `best-practice` (noisy, and not a standard). Failures name the rule, the impact, each
  node's selector and axe's own failure summary, because "2 violations" sends the reader to the
  trace while a selector sends them to the component.
- **Six states, not six pages.** A storefront's accessibility lives in its pages; the admin's lives
  in its states, so this scans a list at rest, the same list with rows ticked (a `role="status"` bar
  that exists only after interaction), an order's detail, a confirm dialog left open and unanswered,
  a refusal panel, and a form showing validation errors.
- **One sign-in for all six.** A Keycloak round trip is the expensive thing in this suite and an
  `analyze()` is a second or two, so the states are reached in one walk and scanned where the
  existing journeys already go.

### Fixed — #995: every sideways-scrolling table is reachable by keyboard

The gate found one such table; there were thirteen more of the same shape. `ScrollRegion`
(`src/components/ui/scroll-region.tsx`) is now the only place `overflow-x-auto` is written: it
applies the overflow, a tab stop, `role="region"` and a required name. Eleven wrappers converted
(warehouse's cycle counts and the item's movements and reservations, the product form's variants,
the variants panel, inventory levels, the price-list editor, shipping options, tax rates, the
shared `DataTable`, the order lines).

**Every region gets its own tab stop, including the ones with links inside**, which the review asked
about. Having looked at all fourteen, no call site can promise its content is focusable: the order
lines table _does_ hold buttons and inputs, and axe flagged it anyway, because the scanned order was
not editable and none of them rendered. Row links exist only when there are rows; sortable headers
only for sortable columns; row actions only for a principal who may act. And a focusable child does
not make the scroll operable (WCAG 2.1.1) — axe exempts that case to avoid false positives, not
because it serves the user.

`test/scroll-regions.test.ts` fails on a raw `overflow-x-auto` anywhere in `src/**`, so the
fifteenth wrapper cannot arrive quietly — a source test rather than a scan, because a scan only
covers the states it visits. HQ › BI v2's three tables are window 12's to convert (**#1036**),
listed there by exact path with the issue named, so a new raw wrapper under `_v2` still fails.

### Fixed — #995: the two AA failures the new gate found, on its first run

Both on the order detail, both serious, both the admin's own:

- **`--color-danger` failed AA.** `globals.css` claimed "critical on surface 4.8:1", which was true
  of plain text on `surface` and of nothing else: a `Badge` paints `bg-danger/10` behind its own
  text, so the real background is that wash over the surface — **4.29:1**, and axe caught it.
  Measuring the whole matrix then found a second case the gate had not reached: 4.37:1 as plain text
  on `surface-2`, under the threshold with nothing blended at all. `critical` is now **#e56f81**,
  which passes on every surface this app paints, blended or not (worst case 4.65:1). The comment in
  `globals.css` now states the real numbers instead of the one that flattered it.
- **A sideways-scrolling region had no keyboard access** (`scrollable-region-focusable`): the order
  lines table's `overflow-x-auto` wrapper. Somebody who cannot use a pointer could not reach the
  columns past the fold. It is focusable and named now.

And a guard one level down, in milliseconds instead of a browser: `test/palette-contrast.test.ts`
measures **every** text tone against **every** surface, plain and under a 10% wash of itself, with
the tokens read out of `globals.css` so the test cannot drift from the stylesheet. Reverting the
token reddens it. `gold` stays out of the matrix because the brief forbids it for text — checked, by
searching every source for `text-gold`, rather than trusted.

- **It knows which of CI's two runs it is in.** These specs run twice: against Prism, and against
  the real core. The core's seed holds no orders, so the order states place one first
  (`placeCoreOrder`, stamped), exactly as `store-admin.spec.ts` does — relying on rows a shared
  database happens to hold is what #285 removed. The refund confirm cannot be reached there at all
  (the only provider a seeded core completes a cart with is `manual`, which authorises and never
  captures), so it is skipped **by name**, and the "every state was reached" assertion expects
  exactly the list that run could reach. A silent skip cannot pass as coverage.
- **The suppression list is empty and pinned by a test.** Adding an id takes editing that test:
  per state and never global, naming the issue that removes it with a date and the owning window,
  `color-contrast` never suppressible, and a state with many real violations reported rather than
  suppressed. It also asserts every state the suite claims was actually reached — a redirect or a
  state that quietly failed to render would otherwise make an empty scan pass.

### Added — #870 item 2: HQ › Finance's journal and payouts, improved in place

Page size, CSV and the one filter the screen was missing, on the existing panels — the same
decision as Warehouse. Finance is read-only for ever (`accounting.yaml` has **zero** write
operations), so there is no bulk anywhere and nothing here writes.

- **Rows per page: 25 / 50 / 100** on the journal, the payouts and the parked events, as links
  (one click, always back to page 1, every filter carried along). The descriptor did not parse
  `limit` at all before. A size the API would reject — it declares 1..100 — is **reported in the
  page's `ignored` line** rather than forwarded as a 400.
- **`source_event_id` on the journal filters.** `listJournalLines` has always taken it and the
  screen never offered it; it is the filter that answers "which event produced this line?".
- **Export CSV** for journal lines and for payouts. Every row carries its own `currency` and
  **there is no totals row**: that is how a ledger export respects "never summed". Minor units are
  written as integers exactly as the service reports them — no formatting, no locale, no division.
- Both exports **check the finance HQ section before anything is read** (`refuseUnlessHqSection`),
  because a server action is a public POST endpoint; the accounting client re-checks `finance` on
  `organization:hq` and the service checks again. Only the keys each operation declares are sent
  back, and the legal entity must be a uuid. Zero accounting calls when refused
  (`test/finance-export.test.ts`).
- **A per-currency total on the payouts panel**, with three rules it does not break:
  - it covers the **whole matched set**, not the page on screen (`readPayoutTotals` pages through
    it), and the line says so — "All 37 payouts matching these filters";
  - **above the export cap there is no figure at all**, and it says why ("More than 1,000 payouts
    match (5,000): narrow the period to see totals"). One read, not fifty: the first answer carries
    the total;
  - **one line per currency and never a figure across them**, and the line names the field it sums
    — `amount_minor`, which the contract calls "what reached the bank" (net of provider fees).
    A failed totals read says so instead of totalling what arrived.
  - the figure is **checked, not trusted**: rows are kept keyed by `id` and every page's `total` is
    compared with the first, so a re-import that repeats or removes a row between reads yields "the
    payouts changed while they were being totalled — reload" instead of a number that counts one row
    twice (#1017 review). The service orders payouts by `arrival_date, provider_payout_id`, so this
    is reachable, not theoretical. The same risk in the shared CSV helper is filed as **#1030**;
  - a status the contract's enum does not name is counted as **other**, so the per-status counts
    always add up to the row's count.
- The page size is now kept by the **filter forms** too (a hidden `limit`), so applying a filter no
  longer drops the list back to the default, and the **parked-events** list has the control and a
  pager that keeps it — `?limit=50` then Next used to hand back page 2 at the service's default 20.
- The list and the totals are read in parallel, so for a moment after a re-import the rows on screen
  and the figure above them can come from different reads. The figure says what it covers; the rows
  are one page. Nothing is summed from the rows themselves.

### Template form: the "Saved" test no longer flakes under load

- `test/marketing/template-form.test.tsx`, "after its own save it says Saved", failed now and then in
  full admin runs. Cause: the save runs in an async transition, `user.click` returns before React
  has finished it, and a plain `rerender` arriving then was held back, so the old form was still
  on screen. Not a product bug: the page itself already had "saved". The tests now hold the save
  and settle it inside `act`.
- Two new tests: the refreshed page arriving inside the save, as `router.refresh()` brings it,
  still says "Saved"; an edit made while the save runs is not called saved, and the remount says
  it was dropped.

### Added — HQ › Audit knows the two refund-attention actions (#918, PR #932; window 1 on an integration branch)

- `AUDITED_ACTIONS` gains `order.refund_attention` and `order.refund_attention_cleared` (both on `order`), so the
  drift guard passes and the filter offers them; they read "refund needs attention" and "refund attention cleared".
- Display allow-list (`lib/audit/redaction.ts`), reviewed against `orders/service.ts`: the flag is one nested object
  `refund_attention { refund_id, reason, at, manual? }`, shown through a shape renderer that prints the PSP's failure
  code — or a fixed sentence for the core's key-collision code — and whether only a person can clear it. It fails
  closed: a reason that is not a bare code is redacted, and the ids are never printed. The cleared row shows its two
  refund ids (`failed_refund_id`, `settled_by_refund_id`), store-scoped uuids like an exchange's.
- A field with a declared shape now renders ONLY through that shape (`formatFieldValue`): plain text written under
  such a name is redacted instead of printed as a scalar. `null` still reads "none".
- The export allow-list is unchanged. Tests: `test/audit-redaction.test.ts` +5.

### Changed — the audit screen's note on the old free-text cancel reason (#922 review; window 1)

- The comment in `lib/audit/redaction.ts` said `reason` stayed a field name "until #922 decides". It now says what
  was decided: rows written before #922 keep the old free text (the audit log is append-only), so `reason` stays
  withheld on the screen and in the export for good; since #922 the core writes `reason_code` and `note_present`
  instead. No behaviour change.

### Changed — #922: cancelling an order takes a reason code and an optional note

- **Order page:** "Reason" is a select of the contract's six codes, nothing chosen at first. "Note (optional)" takes
  at most 500 characters with a live counter, and says where it goes: "Kept on the order, never in the audit log,
  removed by customer erasure."
- **Bulk Cancel…** asks once for a code, sends it with every order and names it in the confirmation. No note in bulk.
- **Timeline:** "Order cancelled" is driven by `cancel_reason_code`, so a cancellation without a note still shows (it
  showed only when there was free text). An order cancelled before codes shows its old text under "Other".
- **Audit export:** `reason_code` and `note_present` join the order allow-list, as on the screen.
- Tests: `cancel-reasons` (new) pins the codes and the 500 limit to the yaml; the order screen, bulk, timeline,
  `term-search` and the Prism contract test send and read the new body.

### Changed — #969 / #972: the support refund limit is per currency; `shipping.services` is gone

- **Settings › Refunds:** one amount per store currency, sent as `{ EUR: 5000, JPY: 5000 }` (it sent one integer,
  which the core now refuses). An empty box means support may not refund in that currency; "Remove the limit"
  removes the whole setting (no ceiling at all). Both are confirmed against a diff that says which one it is. A
  currency the store does not sell in is refused, by name.
- **Refund form:** the limit is read for the refunded payment's currency. A support user is told before submitting
  that they may not refund in a currency without an amount, or that an amount is above their limit, and the button
  is held; a store admin is told and not held. The map used to read as "no limit".
- **Settings › Shipping:** the read-only "Services offered … has no effect today" line is removed with the setting
  (#972), and its drift pin now pins the core's `removed`.
- Tests: the refund form per currency (absent, listed, unlisted, `{}`, unreadable, store admin, the chosen payment's
  currency), the settings card's two kinds of clear, and the action's currency check.
- **Cancel note refused by the core** (#922 review): a refusal that names `note` (400 or 409, `details.field`), such as a
  note on an order whose customer was erased, is shown on the note field and clears when the note is edited.

### Fixed — #1011 review (Fable): clearing a setting, finance, guest orders

- **"Not set" on a settings card did nothing and said "Saved"** (live since #968). React drops an `undefined` property on
  the way to a server action. Clear is now `null`, the action treats it as clear, and it refuses a path its card does
  not edit instead of answering "Saved". `ActionValue` keeps `undefined` out of the type; `action-encoding` (new) tests
  through React's own encoder and decoder.
- **Organization finance is not held by the support refund limit**, as in the core; the sentences say "a store admin or
  finance".
- **A guest order's note** is not promised to customer erasure (#1012); the note is counted in characters (code points).
- **The confirmation names each currency support loses**; the save sends `expected_updated_at` (409 `stale` is said).
- **The core's note refusal** (`details.note`, an erased customer) is shown on the note, in the core's words.
- The refund success message uses the payment's currency.
- **#1011 re-review:** a detail keyed by a field is shown as that field's message only where the action opts in (the
  cancel `note`). By default the core's sentence stays the message, because the detail often holds the offending
  value: "unknown warehouse" next to `{ warehouse_id: <uuid> }` showed "Could not do that." An empty settings save
  is refused rather than answered "Saved".

### Fixed — #1040 follow-up: a bulk action checks every filter, merchandising included

- `runStoreBulkAction` always checks "all matching" filters (`filterRules ?? {}`): a filter it has no rule for is
  refused, never dropped. The merchandising bulk passed no rules, so a crafted `{ state: ['ended'] }` with the
  right total was dropped and could have deleted every rule.
- Merchandising has its own rules for its in-memory filters (`RULE_FILTER_RULES`: scope, state, category id,
  search text), used by the bulk action and the page, which now names a bad or repeated filter before any read.
- The warehouse page's unreachable "refused" branch around the page size and export is gone (it returns early).
