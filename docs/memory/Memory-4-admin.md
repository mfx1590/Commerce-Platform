# Memory 4 — Admin application
Window: 4 · Key: `admin` · Branch prefix: `admin/` · Model: Opus (Memory-main, owner decision 2026-09-04)
Last updated: 2026-11-06 · Contracts: see main · Branch: `admin/phase6-security` (from main 33cb5b6f) · Manager: "Manager session eleven" (local_3be8fff4…; report there) · Status: SECURITY task assigned — nothing built yet; start from In progress (fresh session)

## Identity (does not change)
Owned paths (write):
- `apps/admin/**`
Reads:
- packages/contracts
- packages/auth-sdk
Never touches:
- apps/core internals
- packages/*

## Mission — Phase 2 (Commerce complete, brand 1 live)
Complete Store view against the real Admin API: catalog with variants/media, order detail with fulfil/refund/return, customers, promotions, content links, settings. Wave B — starts when core 2.1–2.2 have merged; the admin may start against the mocks as soon as contracts-v0.3 is tagged.

## Done
- **#468 COMPLETE (2026-10-16).** PR #474 MERGED = ce0b823 (Closes #468: HQ /warehouse stock items +
  pool action + cycle counts, store /inventory, voided; review follow-ups: guard-first fetch, store
  warehouse labels) and PR #481 MERGED = d9eb8a2 (Refs #468: ledger, reservations with
  allocation_rule, approve preview, warehouse_code on store inventory). CONTRACT CHANGEs filed and
  landed: #469 (→ #476, Admin API 0.4.16), #475 (→ #477, Admin API 0.4.17). Detailed record below.
  - **#468 follow-up B — PR "Refs #468" on the #476 reads (2026-10-15).** #474 MERGED = ce0b823
    (#468 closed). admin/phase3 = main ce0b823, Admin API 0.4.16 / contracts-v0.4.18; install + package
    build done. PLAN APPROVED (manager: log one line per path of the conditional approve step; keep
    the `operations` gate). BUILT: f2f48a1 screens, 74ff8fd tests, then e2e + docs. Gotcha: the
    preview's 409 has no spec example, so Prism sends `code: string` and no `details.reason` →
    the action reads a preview 409 by `details.reason` ('superseded' → said, Approve hidden; another
    reason → described, not superseded) and only a REASON-LESS 409 (the mock) as superseded
    (manager 2026-10-16). Item (4) included: #477 MERGED 2f82b92 (contracts-v0.4.19, Admin API
    0.4.17); store inventory shows `warehouse_code`, short id only for a filtered warehouse with
    no rows. Main 2f82b92 merged into admin/phase3, install + rebuild done.
    Gate after the merge: lint 0, typecheck 0, contract 14/14, ownership OK. Full admin unit at the
    default worker count flaked 3–9 timeouts per run (slow multi-step tests: onboarding wizard,
    catalog matrix — files pass alone; Duration 32–41 s vs 24 s before) → `npx vitest run
    --maxWorkers=4` 816/816 (53 s). Watch CI's unit job.
    Mock e2e 2026-10-16: 26 passed + 7 skipped (core-only), 0 failed — app built (130 s) and started
    by hand on :3200 (Playwright's 180 s build+start wait timed out), mocks on :4411/:4414: after the
    sleep Windows reserved 4302–4401 (and 4162–4261) → EACCES on 4311/4314. Check `netsh int ipv4
    show excludedportrange protocol=tcp` before picking ports. Machine freed (3200/4411/4414/9000).
    **PR #481 opened 2026-10-16** (Refs #468; code + main merge dc99138; head = this memory commit).
    Next: report PR + head + "machine free" to the manager, then "checks finished". Push nothing more
    unless the manager says so.
    Found by the gate: ApproveButton shared ONE transition for the preview and the approval → the
    button read "Approving…" while only the preview had resolved → split into two transitions; tests
    wait for Approve to be enabled. Also fixed `test/contract-form.test.tsx` (sync read after an async
    resolver, #398 class). Gate 2026-10-16: lint 0, typecheck 0, admin unit 814/814 (24 s). Two
    earlier runs were void: the laptop slept mid-run (Duration 12672 s / 20962 s → 5 s timeouts);
    check `Duration` before believing a timeout. #477 (warehouse_code REQUIRED on InventoryLevel,
    Admin API 0.4.17): the manager added the field to my inventory fixtures on its branch (4605aa6);
    every NEW InventoryLevel fixture needs it after merging main. (1) ledger
    (`listStockItemMovements`) and (2) reservations with allocation_rule in words
    (`listStockItemReservations`, open/released/all) as `?item=&view=` cards on the stock items tab;
    (3) approve dialog uses `previewCycleCountReconcile` via a guarded server action (409 superseded
    → said + Approve disabled; other failure → the flag's delta with the old label), "may differ"
    note kept (no lock). (4) store inventory shows `warehouse_code` once #477 merges (manager sends
    the sha) — if not merged when 1–3 are ready, ship 1–3 alone. Ask before any e2e.
  - **#468 (2026-10-15) — stock pool + cycle-count screens (HQ), pool-keyed inventory rows, payment
    status "voided".** Assigned by "Manager session six". Done so far: merged main f2c7df5 (#467
    merged: Admin API 0.4.15, voided) into admin/phase3 (pushed with PR #474), install, packages rebuilt.
    **PLAN APPROVED by the manager 2026-10-15 (Q1/Q2/Q3 all yes). BUILT** (local commits e6312ef
    wrappers/guard/actions, 684d45a HQ /warehouse, d61a5bc store /inventory + Voided, e449462 tests,
    then contract test + e2e spec + docs). CONTRACT CHANGE **#469** filed (item movements, item
    reservations with allocation_rule, `GET …/reconcile-preview` — a GET so a dropped body can never
    turn a preview into a write; implementer window 1; manager decides same day). Approve ships the
    "delta when flagged — recomputed on approval; may differ" label regardless. Unit/component +
    Prism contract (port 4220) run freely; **mock e2e + advisory core leg: ask the manager ONCE when
    ready, it hands over the machine.** Push the main merge only with the first real push. Report PR
    up + head sha, then checks finished. Decisions: warehouse section stays `operations` (counts and
    pool work), though listStockItems alone is viewer — manager ACCEPTED (README says so; analyst
    read-only view = later follow-up if asked). Status label is lowercase "voided" like every other
    (manager 2026-10-15: consistency wins; the override was dropped).
    Gate 2026-10-15: lint 0, typecheck 0, admin unit 776/776, Prism contract warehouse 9/9.
    **#469 ACCEPTED** (a+b window 1, c window 11; Admin API 0.4.16 / contracts 0.4.18): the movements,
    reservations and reconcile-preview screens are a SMALL FOLLOW-UP PR after #469 lands — never in #468.
    Machine handed over 2026-10-15. **Mock e2e** (PORT=3200, own Prism admin :4311 / store :4314 —
    :4310 was an unrelated ephemeral client port): full suite 25 passed + 8 skipped + 1 failed (rail
    spec listed the old store sections → added Inventory), then rail+warehouse 6 passed + 3 skipped.
    **Core leg BLOCKED (environment):** core :9000 healthy, but every admin call 503 "authorization
    service unavailable": this worktree's `.env` OPENFGA_STORE_ID points at a store the shared
    OpenFGA no longer has (404). The live store is the one wt-core / wt-warehouse name (11 tuples);
    wt-auth, wt-brands, wt-storefront, wt-integration are stale too. Repointing my .env was denied by
    the permission classifier — owner/manager decides (repoint .env to the live ids, or `fga:seed`).
    Core stopped explicitly (tsx child killed), :9000 free.
    **PR #474 opened 2026-10-15** (Closes #468; code + main merge ae88dac; head = this memory commit).
    Next: report PR + head to the manager, then "checks finished". Push nothing more unless the
    manager says so. Follow-up after #469 lands: movements / reservations / reconcile-preview screens.
    Manager 2026-10-15: local core leg NOT needed (CI's "admin e2e against the core (advisory)" is the
    evidence); never hand-edit .env. Next time a local core is needed AND the manager hands over the
    machine: `pnpm --filter @platform/auth-sdk fga:seed` in wt-admin first (rewrites the store/model ids
    after an OpenFGA restart). Review of #474 in progress — push nothing until the verdict (this note
    is a local commit only).
    **#474 REFUSED by the queue (2026-10-15):** CI "admin e2e against the core (advisory)" red, both in
    my core-only warehouse tests that never ran locally. (1) `getByLabel('Variant')` also matched
    "Or a variant id" (substring), so with only the shared item listed no id was typed and the dialog
    never opened → exact labels, the shared item picked by its badge, dialog located at page level.
    (2) Two owner sign-ins in one file + hq-roles + hq-onboarding spent both TOTP windows ("refused
    twice") → ONE owner journey per file (both tabs), and `e2e/owner.ts` now tracks the steps it
    tried and waits for a fresh 30 s step (extending the test's timeout by its 100 s budget).
    Manager then (messages crossed): the review follow-ups (1–3) go INTO #474 too — e2e fix on top of
    90bbb49, one push, PR body gets an "After review" section. Lesson: a core-only test that cannot run locally must
    still be read against the core's data shape (one shared item ⇒ no pick list).
  - **#474 review follow-ups (manager review, 2026-10-15) — pushed INTO #474** (not a separate PR,
    manager decision after the queue refused #474).
    (1) `/warehouse` loads the principal FIRST and returns the guard alone unless `operations` on hq —
    no listStores/listWarehouses/listStockItems/listCycleCounts with a refused token (test per role,
    both tabs). (2) Store inventory: listWarehouses is viewer on hq → called for HQ principals only;
    a store principal sees `Warehouse <8 chars of id>` (`shortWarehouseLabel`) and the filter offers
    the warehouses in its rows (no store-readable warehouse name exists in Admin API 0.4.15 — a
    `warehouse_code` on InventoryLevel → CONTRACT CHANGE **#475** filed on the manager's YES; keep the
    short-id label until it lands, then use warehouse_code for every principal).
    (3) This header corrected. Then the #469 screens once the manager says #469 has landed.
    First gate: lint 0, typecheck 0; full admin unit 759/781 — 20 of 22 were 5 s timeouts (CPU
    starvation from the MANAGER's gate run on the same laptop); the 14 files alone 261/261. Mock e2e
    after the warehouse fix: 26 passed + 7 skipped (core-only), 0 failed.
    Plan: HQ /warehouse (tabs Stock items | Cycle counts, replaces placeholder), NEW store screen
    /[storeId]/inventory (none existed — F1), orders voided (neutral, filter), wrappers + guard rows
    + src/app/actions/warehouse.ts. F2: listStockItems is viewer on hq → "shared with N brands"
    badge only for hq viewers. F3: no read gives the recomputed delta before approve → show the
    flag's delta labelled "recomputed on approval". Open Qs to manager: Q1 build inventory screen,
    Q2 F2 badge rule, Q3 dry-run in the ONE CONTRACT CHANGE issue (pool-row movements, reservations
    with allocation_rule, optional reconcile preview) — file it after the answer. No e2e run without
    the manager's OK. Earlier note: read #468 + window 11's brief (`git show
    origin/warehouse/phase3:docs/memory/Memory-11-warehouse.md`, section "For window 4"), send the
    manager a PLAN (screens, files, tests, missing reads) BEFORE building; missing reads (pool-row
    movement ledger, reservations with allocation_rule) → ONE `CONTRACT CHANGE:` issue, never an
    invented endpoint. Rules: unit/component tests OK; ask before any e2e/Lighthouse; shared dev DB is
    pooled — never reseed/migrate, no docker. One PR "Closes #468".
- **#428 B + #420 — PR #434 MERGED as bc5bac9** (2026-10-09; Closes #428, Closes #420). Onboarding
  wizard, readiness panel, `/stores/new` redirect, activation 409 in words. With PR A (#433,
  d535c27) #428 is closed. Also done this phase: #430 (PR #432, 971c7c1), #431 (folded into #433).
- **#428 A — PR #433 MERGED as d535c27** (2026-10-08; Refs #428, Closes #431; manager review MERGE).
  HQ roles screen + #431 (customers journey real detail only).
- **#357 (Integration 2a) — PR #367 MERGED as 2b0bd4c** (2026-10-06, Closes #357). Final head
  a8a0cef (main cdbf611 merged: #350, #368, #369). Advisory "admin e2e against the core" green ×3
  (run 37498562006 attempts 1–3): 22 passed + 3 skipped of 25 — both #357 journeys took the 422
  provider_unsupported skip (CI store = manual provider/carrier), so real capture/label is unproven
  until CI has a Stripe/EasyPost test-mode store. History of the PR:
- **#357 (Integration 2a) — PR #367** · 2026-10-06 · code commit 7cbb70a, main 6160385 merged, head
  661b9a0 at opening (this memory commit follows it) · Fable static review MERGE on the code; memory
  record fixed on request (manager: push was held until window 3's #365 opened; "Refs #357" at opening; Closes only if the final head shows the
  advisory "admin e2e against the core" green 3× with run URLs in the body). Branch `admin/phase3`
  from 777be2f (contracts-v0.4.11, Admin API 0.4.9).
  - Capture (Payments card, `payments-panel.tsx`), Buy label (shipments row), header status meaning
    (`src/lib/orders/lifecycle.ts`), `ActionResult.unavailable` for 422 `provider_unsupported`.
  - Guard moved to `src/lib/permissions/guard.ts` (+ `rules.ts`); `ORDER_PERMISSIONS` table; all 12
    order actions guarded + uuid ids (manager (a): yes, house rule). `test/orders-actions.test.ts`.
  - Core journeys `e2e/orders-core.spec.ts` (capture→refund as store-admin; plan/pick/pack/label as
    `operations`) — written, NOT run (no machine).
  - #345 nits done. Screenshots `apps/admin/docs/orders/` via a scratchpad stub (:4312) in front of
    my own Prism (:4311) — the shared docker Prism :4011 serves an OLD spec (404 on 0.4.9 routes).
  - Tests: unit 640, contract 79, mock e2e 21 passed + 4 skipped (against my Prism :4311).
  - Parked nits (#367 review, next push): `src/lib/orders/permissions.ts` doc comment on
    `canFulfil` names `listPickLists` — the operation exists (`GET /admin/stores/{storeId}/pick-lists`,
    operations on hq) but is a read, not in `ORDER_PERMISSIONS`; reword so the comment lists only
    table rows. (Done: the test idempotency key in `test/orders-actions.test.ts` is words only.)
  - Advisory core job red on a674214 (expected: core on main had no #350 lifecycle, no capture
    route). Read it: capture → not_implemented (route unmounted); label → status "Placed; payment
    not yet authorised." after pack. With #368 the manual provider answers 422 provider_unsupported
    → skip path; with #350 the status after pack = processing = lifecycle.ts wording. The label
    journey ALSO needs #369 (buy-label route, window 8) on main. Found a weak assertion: `/authorised/`
    matched "not yet authorised" (passed on a pending order) → both status checks now use the exact
    `orderStatusMeaning(...)` sentence (local commit, push held until the manager says so).
  - Gitleaks red on #367 (2026-10-06) was NOT this branch: window 3's Memory-3 quoted two
    Stripe-shaped literals and CI fetches every branch, so every PR's scan went red; allowlist on
    main 35457f6. Lesson: a red gitleaks with "leaks found" and a green main can still come from
    another branch — ask the manager for the unredacted scan before rewriting anything.
- **2.5b — issue #117 revoke / primary / enabled sets** · 2026-10-05 · one commit after merging
  main 6f5019f, **PR #338** (dfc4943) + run-record commit · body switched to **Closes #117** after
  the core run (manager gave the machine and OK'd exactly one more push).
  - General: `currencies`/`locales` via `CodeListField` (+ `codeListError`), `storeSettingsSchema`
    `.extend` with `enabledSet` (unique), action sends `withDefault(set, default)`. Read-only shows
    both. `forStoreSettings` now 8 keys.
  - Domains: `MakePrimaryButton` (`updateDomain {is_primary:true}`, owner hq), never sends false.
  - Keys: `RevokeKeyButton` asks first; `lastLiveKeyId` → no button, row says why; 409
    `last_live_key` → `LAST_LIVE_KEY_MESSAGE` (lives in `src/lib/settings`, not the 'use server' file).
  - **Server-side guard** `src/lib/settings/guard.ts` `refuseUnlessPermitted(op, storeId)` in every
    registry action (createStore/updateStore/updateStoreSettings/addDomain/setPrimaryDomain/
    createSalesChannel/createApiKey/revokeApiKey); table `REGISTRY_PERMISSIONS` pinned against the
    yaml in `test/settings.test.tsx`. Path ids uuid-checked before the API.
  - #287 nits done (probe non-404 → unreachable; numeric ids fold; README :9100 vs :9000).
  - Tests: unit 584/584 (`settings-actions` 12 new, settings 36), contract 74/74 (settings 15),
    mock e2e 21 + 2 core-only skipped (against the shared docker Prism :4011, which served 0.4.8).
  - **Real core run 2026-10-05** (core :9000 from this branch, app :3000, Keycloak, fga:seed): sets
    saved + restored, run key created + revoked, brand-b last-live note + direct 409, owner primary
    move + back, store-staff refused by the replayed server action and by the core (403). Left
    behind: domain `core-run-muuydbgx.brand-a.local` (non-primary) and revoked key `core run 2.5b
    muuydbgx`. Driven by a throwaway Playwright spec (deleted); screenshots `docs/settings/2-5b-*`.
- **2.6 — issue #118 Real-API hardening** · 2026-09-28 · local commit (sha in the PR)
  - `src/lib/api/api-mode.ts`: `/health` probe (core 200 / Prism 404 / unreachable), 60 s cache,
    1.5 s timeout, `X-Contracts-Version` read; `versionVerdict` → chip or warning, never a block.
    `ApiModeBanner` in `Shell`, above every page.
  - `src/lib/api/not-implemented.ts` + `adminCall`: core only — 404 without `not_found`, or 401
    while `/admin/me` (same token) is 200 → **501 `not_implemented`** with the route label
    (uuids → `{id}`); `NotImplementedPanel` from `ApiStatePanel` and `RequestErrorPanel`.
  - `playwright.config.ts`: `E2E_API=core` → no Prism, app against `CORE_URL`, guard entry fails
    fast if the core is down. `e2e/api-mode.ts` (`AGAINST_CORE`, `EXPECT`, `stamped()`);
    store-admin journeys mode-aware (display name, orders by shape, refund to the question then
    Cancel — skips if nothing refundable, customers = not-implemented panel, usage card table or
    empty, stamped handle/code/key name, key by pattern + gone after reload).
  - REQUESTs **#284** (window 1 bundle: version header) and **#285** (window 5 CI variant).
  - Tests: unit 559/559 (`test/api-mode.test.tsx` 21), contract 69/69, **mock e2e 21 + 2
    core-only skipped (unchanged)**, **core e2e 22 + 1 skipped** (no refundable seeded order), core
    :9100 from this branch. Screenshot `docs/core-mode/`. README "Core mode", CHANGELOG.

- **2.5 part one — issue #117 Store settings (Refs, not Closes)** · 2026-09-26 · local commit
  `6adf38a` + main merge (after #276 = 4cd1d38) · PR opened 2026-09-28, **Refs #117** (not Closes)
  - `/{storeId}/settings`: General (updateStore, pause/archive asks first), Domains (add = owner on
    hq only), Sales channels, API keys (store_admin; publishable only; one-time reveal). Section
    widened **store_admin → store_staff** (read-only below store_admin; 5 nav/rail/shell tests
    that pinned "staff never sees Settings" rewritten on purpose — #117 AC). Below store_admin the
    keys list is not requested.
  - `src/lib/settings` (permissions, `forStoreSettings`, `forChannelOptions`,
    `statusChangeQuestion`); `src/components/registry/` shared with the HQ store page (server
    lists + client forms; HQ `api-keys-panel`/`registry-panels` deleted, their tests moved to
    `test/settings.test.tsx`); `updateStoreSettingsAction` = `storeSettingsSchema.strict()`;
    registry actions revalidate `/stores/{id}` and `/{id}/settings`.
  - Step-0 nits (a)–(f) done: `markClientSafe` refuses PII records at compile time
    (`test/client-safe.test.ts`, `@ts-expect-error`); guard handles comment-preceded directive and
    exported aliases across modules (found `orders/quantities` exporting `Order`; `ClientSafe<…>`
    aliases exempt); compare_at ≥ amount in `priceUpsertRowSchema` + batch test; `AdminResponse<
    'upsertPrices'>`; `editableFields` builder.
  - Tests: unit 538/538, contract settings 10/10 (Prism :4217; full contract run 69/69 after the main merge), mock e2e 21/21 (+2 core-only
    skipped) incl. the settings journey, lint/typecheck/prettier green.
  - **Real core run** 2026-09-26 (core :9100 from this branch, app :3000, real Keycloak,
    store-admin + store-staff): every card from the core, General save, channel create, key shown
    once → gone after Done and reload, pause asks, staff fully read-only. No core defects.
    Screenshots `docs/settings/` (key value redacted in the DOM before capture).

- **2.4 — issue #116 Promotions and price lists** · 2026-09-24 · one commit, rebased onto main after #268
  (dd8f424) on 2026-09-25 · **PR #276 MERGED as 4cd1d38** (#116 closed)
  - Wrappers for the 8 operations; `src/lib/promotions/form.ts` (Zod form values → `PromotionInput`
    / `PromotionPatch`, `MatchesContract`-pinned; `describeValue`, `parsePercent`, `readPromotion`
    for the generated type's optional read-back), `src/lib/pricing/csv.ts` (parser with per-row
    verdicts), `src/lib/pricing/editor.ts` (rows from `variant.prices` by list id, changed-rows
    diff), projections for the list rows; `actions/promotions.ts`, `actions/pricing.ts` with the
    **batch re-validation** (`priceUpsertBatchSchema`; a manipulated batch never reaches the API —
    8 cases tested).
  - Screens: promotions list + 30-day usage card (report fails alone), promotion form (create /
    edit, type-dependent value, immutable code+type on edit, stackable ⟂ exclusive), price lists
    list + create, prices editor with Save-changed-rows and CSV Preview → Import accepted rows.
  - Tests: unit 504 (promotions-helpers 16, pricing 17 incl. the batch guard); contract 59/59
    after the rebase (#261 live, 0 skipped); mock e2e 20/20 (+2 core-only skipped).
  - **Real core** (own core on :9100): list real (WELCOME10), create promotion → real id (draft,
    7.5 %), create price list → real id, CSV import → "Saved 1 price." Screenshots
    `docs/promotions/`. Two findings fixed: the core refuses `rules.get_discount_bp` on non
    buy_x_get_y (the generated type requires it — now sent for that type only, one cast with the
    reason); the core keys validation `details` by JSON pointer — `mapServerError` now maps
    pointer keys to field errors / a named form-level list (tests). The marketing
    `reports/promotions` route is not mounted by the core → 401 (#265 class), card shows the
    session panel there.
  - #268 nits folded in: rail screenshots go to `test-results/rail` unless `RAIL_SHOTS=docs`;
    fixture ids are valid uuids with hex-word tails.
  - Environment: Docker's daemon died twice during the task (recovered each time with the approved
    procedure: start Desktop → `compose start` → `fga:seed`).

- **2.3 — issue #115 Customers and consent** · 2026-09-24 · commit `50af950` (+ main merge
  `6907b15`) · **PR #268 MERGED as dd8f424** (with the #261 un-skip d78faf9) — BLOCKED once (customers list passed full `Customer[]` to the client
  table), fixed by the `client-safe` projection commit 5d442cb; re-review MERGE.
  #263 merged as 3e57cc1 (#114 closed).
  - Wrappers (list/get/update/erase), `customerUpdateSchema`, `actions/customers.ts` (empty
    strings dropped; empty group id = clear), `src/lib/customers/consent.ts` (pure, defensive:
    documented shape, bare boolean, anything else shown verbatim).
  - Screens: list (`support`; email links, name fallback, status pill, consent summary); detail
    (server-rendered PII; consent table per channel; "Orders by this customer" via the orders
    `q` filter; edit form whose props are exactly its four inputs; erase with typed `ERASE`,
    bodiless 202 → "scheduled", re-read shows `erased`, then read-only).
  - Gate per role: analyst → nav hidden + 403 panel naming `support` on the direct URL;
    support/store_admin/owner see it; store_staff/finance/operations do not (rendered guard test).
  - **CONTRACT CHANGE #264** (accepted in principle): addresses read, GDPR export 202,
    customer-groups list — no placeholder UI.
  - **Real core:** the unmounted customers route answers **401**, not 404 (Medusa admin auth
    catches unmatched `/admin/*`) → the app shows the session-ended panel. Filed **#265** for
    window 1; 2.6's not-implemented panel keys on the 404 once it lands. Screenshot
    `docs/customers/core-unimplemented.png`.
  - Tests: unit 431 → +projection 3 (see #263 fix) ; contract 41 + 2 skipped (#261); mock e2e 18.
  - #263 nits folded in: `requiresRelation()` in state-panel.tsx used by both section guards and
    the pick-lists page; `fieldNames(shipmentUpdateSchema)` in `actions/orders.ts`.

- **#263 review fix — client panels receive branded projections** · commit `f34c7b0` (pushed to
  the PR). The detail page had passed the full `Order` (email + addresses) as props to three
  `'use client'` panels; Next serialises client props into the Flight payload. Now
  `src/lib/orders/projection.ts` builds one branded object per panel with exactly its keys, the
  panel props carry the brand (full `Order` no longer typechecks), and
  `test/orders-projection.test.ts` pins key sets, wire JSON and the type exclusion.
  **Lesson (Gotchas):** a `'use client'` prop is a wire payload — pass projections, never records.

- **2.2 — issue #114 Orders** · 2026-09-24 · commits `92540f4` (build), `14fd4e2` (main merged),
  `cb07e5b` (address fix + docs) · **PR #263** (in review)
  - Wrappers for the 13 order/fulfilment operations (0.4.5); `src/lib/orders/` pure modules
    (quantities, refunds + `idempotencyKeyHolder`, timeline, permissions); Zod schemas for the
    inline bodies; `actions/orders.ts`. Screens: list (pills, money in store locale), detail
    (server-rendered PII via `AddressBlock`, pre-fulfilment line edits with the last line never
    offered, totals, timeline, actions, fulfilment panel: fulfil/pick/pack/update/receive), pick
    lists (`operations`, relation panel otherwise).
  - Refund key: one per attempt, kept across failures, new after success — unit test proves both.
  - Tests: unit 416 (orders-helpers 24, orders-screens 20 incl. AddressBlock, rail +5); contract
    32 + 2 skipped on **CONTRACT CHANGE #261** (no examples for updateOrderLineItem,
    cancelOrderLineItem, pickShipment, packShipment, listPickLists → Prism 500); mock e2e 17/17
    (+2 core-only skipped) incl. orders list→detail and refund-asks-first.
  - **Real core run** (own core on :9100 from main, real store-admin token): list showed the 4
    orders from window 3's live checks, detail #1003 rendered fully; screenshots
    `apps/admin/docs/orders/`. Found + fixed: the core omits optional address fields instead of
    `null` → "undefined" in the address; `AddressBlock` treats missing and null alike.
  - Rail nits R1–R4 (step 0) fixed with regression tests; canonical list in its own section.
  - Environment: Docker Desktop was down again mid-task (daemon gone, not just the proxy); I
    started it and `compose start`ed the existing containers (no recreate), re-seeded OpenFGA.
    **For main:** `.env.example` `REDIS_URL` still says `localhost:6381` — the same IPv6 loopback
    proxy issue as the DB rows; the core dies on Redis ECONNRESET until it is `127.0.0.1`.

- **REQUEST #251 — `AdminResponse` maps 202 bodies** · 2026-09-24 · (sha in the PR) · resumed
  after the pause: main merged (284 commits, contracts-v0.4.5, 106 admin operations), `pnpm
  install`, workspace packages rebuilt, local `.env` DB rows → `127.0.0.1:5433`. `SuccessBody`
  now 200 → 201 → 202 → null; type-level test pins getProduct/createProduct/materializeSegment/
  archiveProduct/eraseCustomer. Gate: lint, typecheck, format, 368 unit.

- **2.1b — issue #192 The Medusa rail and the dark design system** · 2026-09-09 · commits
  `fafdc7b` (rail), `da1fe0e` (intro state machine), `c568bf4` (screenshots) · **PR #205** (in review)
  - Sidebar replaced by `src/components/rail/`: `MedusaRail` (client: masked head `<image>`, one
    procedural SVG serpent per already-filtered `NavItem`, Store/HQ scope switch shown only when
    both scopes have items, one rAF loop writing attributes directly and pausing when hidden,
    Canvas motes, intro once per session, gaze), `RailList` (plain links + `aria-current`),
    `serpent-geometry.ts` (pure: anchors, centred tips capped at 120 apart, bezier with sway/lift/
    gaze, head angle from the derivative, numeric arc length — no `getTotalLength`), `active.ts`,
    `rail.config.ts`, `medusa-rail.module.css`. `side-nav.tsx` deleted; `AppShell` = rail + slim bar.
  - Tokens: `globals.css` `@theme` is the dark set from the brief mapped onto the existing semantic
    names (+ `gold`, eyes only; `surface-2`, `accent-deep`); primitives restyled with no rewrites;
    `h1` = Cinzel. Fonts committed as latin woff2 in `public/fonts` (OFL) via `next/font/local`.
    Head asset `public/medusa-face.jpg` 116.6 KB.
  - A11y: serpents `role=button` + `tabindex` + `aria-pressed` + focus ring; Enter/Space; list view
    under reduced motion (toggle locked, no rAF, intro flag untouched — a real defect found by the
    test: the first client render fired the effects before the media query was read; fixed with a
    `decided` gate), on touch by default, persisted in `localStorage medusa-list`; 860 px band.
  - Tests: `serpent-geometry.test.ts` (15), `rail.test.tsx` (16, axe on both views, role fixtures),
    `shell.test.tsx` → RailList; 367 unit total. e2e: `rail.spec.ts` 4/4 on the mock + HQ-scope
    test; store-admin journey asserts buttons; `staff.ts` gained `signInAs`, `FINANCE`,
    `settledRail`. Screenshots `apps/admin/docs/medusa-rail/{store-scope,list-view,hq-scope}.png`.
  - **Not done, stated in the PR:** `E2E_API=core` re-run — the core does not boot from `main`
    (**#202**, window 9's CLI script in Medusa's auto-loaded `src/jobs`). `hq-scope.png` was
    rendered by the same HQ test against a Prism started on a scratch copy of the spec whose
    `/admin/me` example is the seeded `finance` principal (real app, real Keycloak sign-in).
  - Nit: `admin.ts` header now says Admin API 0.4.0.

- **Admin API 0.4.0 follow-up on PR #184 — the #180 gap test flipped** · (sha in the next entry's
  commit list) · main merged at b4d83f6 (contracts 0.4.0, #185). `test-contract/catalog.test.tsx`
  now drives `Prefer: code=403` and `code=401` on `updateProduct` through `adminRequest` →
  `toActionResult` and asserts the `refusal` shape with no field errors. Version comments, README,
  CLAUDE.md → 0.4.0. Gate: lint, typecheck, format, 336 unit, 21 contract.

- **2.1 — issue #113 Catalog editor** · commits `ded75d4` (part 1) + `0e5f308` (part 2) · **PR #184** (in review) · Admin API 0.3.0, no contract change
  - Refusals render the state panel: `ActionResult` error carries `refusal: {status, error}` for
    401/403, `ActionRefusal` renders `ApiStatePanel` in the product form, publish controls,
    variants and categories panels. Publish behind a confirmation (emits `product.published`).
    Media move up/down; `position` renumbered server-side only. Category picker sends `null` for
    "none" (the empty string silently failed validation with no error slot — a real 1.5 bug).
  - `test-contract/catalog.test.tsx` (14): wrappers, the spec's 400/409 examples under the Handle
    input, and the screens through the *real* server actions against Prism (`prism.ts` spawns
    per suite on :4212; `states.test.tsx` keeps :4211). **CONTRACT CHANGE #180**: no catalog
    operation documents 401/403, so Prism cannot produce one there.
  - e2e on the mock 11/11 (create → editor, publish asks first, media reorder). **Real core:**
    `e2e/catalog-core.spec.ts` (opt-in `E2E_API=core`) passed against core 2.2 on :9000 —
    create → 2 variants → publish → listed, screenshots in `apps/admin/docs/real-core-run/`.
  - Unit 336, contract 20. README/CLAUDE.md/CHANGELOG updated.
  - **Incident:** the Phase 1 admin session ("Window 4 Admin app phase 1 setup") was also given
    2.1 and edited this worktree in parallel for ~25 minutes; it built steps 1–4 of the plan and
    filed #180. Its uncommitted work was reviewed, formatted and taken over here (commit
    `ded75d4`); it was told to stop via a session message and is no longer running.

- **REQUEST #154 — `playwright.config.ts` honours `E2E_CHANNEL`** · commit `a34e583` · PR #171 (in review)
  - `const CHANNEL = process.env.E2E_CHANNEL ?? (CI ? undefined : 'chrome')` and
    `const browser = CHANNEL ? { channel: CHANNEL } : {}` spread into `use` and the chromium
    project; no pinned channel anywhere. `E2E_CHANNEL=''` means bundled chromium,
    `E2E_CHANNEL=chrome` means the machine's Chrome, unset keeps the local/CI fallback.
  - Verified: `playwright test --list` loads the config under both values (8 tests); lint,
    typecheck, format, 304 unit tests unchanged. CLAUDE.md + CHANGELOG updated. Window 5 drops
    the double browser install in `infra/ci/run-e2e.sh` once this merges.

- **Admin API 0.2.1 — Customers gated on `support`** · commit `c41e731` · PR #94
  - `listCustomers`/`getCustomer` moved from `viewer` to `support`, so the section follows: an
    organization `support`, a `store_admin` or an `owner` — no longer `store_staff`, `finance`,
    `operations` or `analyst`. Customer records are personal data; reading them is not implied by
    merely holding a relation on the store.
  - **The Playwright journey ran for the first time and passes 8/8** (`PORT=3200`, after window 2
    registered `http://localhost:3200/*` live). It found three real bugs, all in the test:
    `getByLabel(/password/i)` matched Keycloak's "Show password" toggle as well as the input;
    the shell shows `display_name` from `GET /admin/me` ("Store Admin") rather than the ID token's
    `name` ("Sam StoreAdmin"); and the sign-out check raced the logout chain and leaned on Keycloak's
    SSO policy — it now pins that the app's own session cookies are gone, which is the part this app
    owns.
  - 304 unit + 6 contract + 8 e2e.

- **1.8 — issue #63 Reserve the Marketing section** · commit `422a7fb`
  - HQ Marketing gated on `analyst` (owner implies it); Store Marketing on `store_staff`
    (store_admin implies it) — so finance and operations see neither, as the issue asks.
  - A placeholder page each, self-contained on purpose: one file, no components of their own, no API
    calls (no marketing contract until contracts-v0.3), so window 17 inherits a clean folder.
  - Fixtures updated in both `navigation.test.ts` and `role-access.test.ts`; README and CLAUDE.md
    record both folders as reserved for window 17.
  - 302 tests. **This completes the Phase 1 Next list.**

- **1.7 — issue #30 Tests per role fixture** · commit `09522a2`
  - `test/role-access.test.ts`: what each role may *open*, next to `navigation.test.ts`'s what each
    role *sees*. A URL can be typed, so the two only agree if the guards and the navigation come from
    the same rules — and every section is now decided for all seven seeded roles, so adding one
    without deciding who reaches it fails a test.
  - Playwright store-admin journey (sign in → switch store → products), plus the foreign store's 403
    with the switcher intact, an HQ section refused, and sign-out ending the realm session. 8 tests,
    all discovered by `playwright test --list`.
  - **Not yet executed**: the journey needs port 3000 (the only redirect URI `admin-app` registers)
    and an unrelated project still holds it. Everything it asserts is duplicated at the unit level.
  - CI wiring filed as REQUEST #80 — `.github/workflows/**` is not this window's.
  - 299 unit tests.

- **REQUEST #68 — `$PORT`, `/health`, and media position renumbering** · commit `b132628` · PR #78
  - `start` is plain `next start`, so the app honours `$PORT` (default 3000). A hard-coded `--port`
    beats `$PORT`, so the container would listen on one port while Docker and Kubernetes probed
    another, the pod would never become ready, and the deploy would roll back.
  - Added `GET /health` — the half of the image contract the request only mentions in passing, and
    which this app did not have: the probe would have been **redirected to the sign-in page**. It is
    excluded from the middleware matcher and reports only that the process is up; a liveness probe
    that fails when Keycloak or the Admin API is down gets the container killed and restarted, which
    fixes nothing and removes the instance that could still serve the error panels.
  - Media positions are renumbered from the array order before the body is sent. The form assigned a
    position on append and never revisited it, so removing the first of three images sent 1 and 2
    with no 0, and appending afterwards reused a number already in use — anything ordering images
    downstream would have been working from duplicates.
  - 274 tests.

- **1.6 — issue #29 The 401/403/404/empty/error pattern** · commits `a2eac56` and `b132628` ·
  **PR #78**, all seven checks green.
  - `ApiStatePanel` is the single entry point; screens hand it a failed result instead of branching
    on status. 401 offers signing in again rather than a retry that would fail identically; 403 names
    the relation and object; 404 says which store was searched, because the API scopes it; only
    network/5xx gets a retry.
  - Empty is split from error, and "nothing yet" from "filter matched nothing" — different problems,
    different next actions.
  - Router boundaries `error.tsx` / `not-found.tsx`; the error boundary shows only `digest`, since a
    server error message can contain whatever the server was holding.
  - `/states` renders every panel, dev only, from the same components the screens use.
  - New `test:contract` suite boots Prism itself and drives it with `Prefer: code=403` (plus 401,
    404, 200) — proving a real refusal becomes the panel that names the relation. Kept out of
    `pnpm test` so the unit suite stays fast.
  - Found and fixed: **the test files had never been typechecked** — `tsconfig.json` only included
    `src/`.
  - 266 unit + 6 contract tests.

- **1.5 review follow-up** (manager BLOCK on PR #67, all three addressed) · commit `a1b297a`
  1. `createVariantAction` had no caller. The product page now reconciles the matrix against
     existing variants and offers the gap — one button per row plus "Create all N" — and
     `updateVariant` is wired for inline SKU/title/price editing. The page copy claiming that saving
     options creates the matrix was wrong and is gone. Product media (`ProductInput.media`) added to
     the form, URL-validated.
  2. README no longer claims `.env` is optional; `ADMIN_SESSION_SECRET` is listed as required.
  3. The stale "sorting withheld / `sortableColumns={[]}`" decision is replaced by the 0.2.0 one.
  - 248 tests (was 229).

- **1.5 — issue #28 Stores (HQ) + Catalog (Store view)** · commit `71eb9a5`
  - Every `registry` and `catalog` operation has a typed wrapper and is reachable from the UI.
    HQ: `/stores`, `/stores/new`, `/stores/{id}` (record + domains + sales channels + API keys).
    Store: `/{storeId}/catalog` (filters + sort), `/catalog/new`, `/catalog/{id}` (edit, publish,
    archive, variants), `/catalog/categories`.
  - The show-once API key lives in one component's state and nowhere else; the list only ever holds
    `key_prefix`, so there is no control that could bring the value back.
  - `variantMatrix` is a pure, separately tested cross-product; the product form previews it live.
  - **Two bugs only running the app could find** (unit tests and `next build` were both green):
    1. A plain function (`redirectTo`) and an arrow-wrapped server action passed from a server
       component to a client one — React refuses both. Actions are now `.bind(null, …)`ed and the
       redirect is a string prefix.
    2. **Constants exported from a `'use client'` module become client references when a server
       component imports them.** `PRODUCT_FILTER_KEYS` threw "b is not iterable"; worse,
       `STORES_TABLE_DEFAULTS` failed *silently* (property reads returned undefined), so the stores
       table's default sort was never applied. Both moved to plain `*.config.ts` modules.
  - Verified: all seven screens render 200 with zero server errors against the mock, and
    `/stores` now really carries `aria-sort="descending"` on Created.
  - Follow-ups in the same task: sorting turned on against Admin API 0.2.0; `ADMIN_SESSION_SECRET`
    made mandatory everywhere; callback-route and middleware-refresh tests added; the overstated
    "verified end to end" claim corrected (see the 1.1 entry).
  - 229 tests. `pnpm lint`, `format:check`, `typecheck` (15/15), `check-ownership` green.

- **1.4 — issue #27 Form primitive (RHF + Zod)** · commit `f2c8df5` · merged in PR #42
  - `useContractForm(schema, action)`: one Zod schema validates on the client and re-validates in
    the server action, so the two cannot disagree.
  - Schemas hand-written, not generated: the contract marks nearly every input property optional
    because POST and PATCH share a schema, so a generated schema would accept an empty create form.
    A `MatchesContract` type assertion fails the build on drift — **verified it actually fires** for
    both a typo'd field name and a wrong value type.
  - Server-error mapping: `400 details.field` / `409 conflict` attach to that input and focus it;
    an unknown field is raised to form level with its name kept; 403 names the missing relation;
    stale errors clear on the next submit.
  - `MoneyField` edits integer minor units, parsed by string manipulation (never `x * 100`),
    currency-aware decimals, comma accepted, group separators rejected.
  - Optimistic UI runs only when an `optimistic` callback is passed.
  - 175 tests total.

- **1.3 — issue #26 Data-table primitive** · commit `dd90b81` · merged in PR #42
  - `DataTable` on TanStack Table v8 with `manualPagination/Sorting/Filtering`: the server decides
    what is in the page, the component renders it. Column visibility, bulk-action slot,
    loading/empty/error in place of the rows.
  - `src/lib/table/query-state.ts` (URL is the state) and `selection.ts` (no silent select-all),
    both pure and directly tested.
  - HQ Stores list wired to it with columns typed from `AdminComponents['Store']`.
  - 135 tests total. Verified against the live mock via a scratchpad stub that serves an owner
    principal and proxies the rest to Prism — the HQ nav, the guard and the real store rows all
    render.
  - **CONTRACT CHANGE #56 filed** — accepted as Admin API 0.2.0 during task 1.5, so sorting is now
    forwarded for `listStores` and `listProducts`. At the time of this task it was carried in the URL
    only.

- **1.2 — issue #25 Permission-driven navigation + store switcher** · commit `3b5348c` · merged in PR #42
  - Route groups `(hq)` and `(store)/[storeId]`; all twelve sections reachable, each placeholder
    naming the issue that delivers the real screen. 19 routes build.
  - `src/lib/nav/` is navigation as a pure function of the `Principal`: `sections.ts` (catalogue,
    every entry records the contract operation its gate comes from) and `relations.ts` (the ADR 0002
    OpenFGA model, so implication works). No `next/*` imports, so it is unit-testable directly.
  - Store switcher lists exactly `stores[]`; a server action re-validates the chosen id before
    remembering it in `admin_selected_store`, and the layout re-validates on every request.
  - Three gates: nav hides the link, the section guard 403s a typed URL, the Admin API re-checks
    `x-permission`. Only the third is security.
  - 78 tests (was 23). Verified against the live Prism mock by starting the built app on port 3200
    with a locally minted session cookie — see "How to verify without Keycloak" below.

- **1.1 — issue #24 App skeleton, auth hook (Keycloak OIDC), session** · commit `ddec363`
  - `apps/admin` is now a Next.js 15 App Router app (React 19, Tailwind v4, TanStack Query),
    replacing the Phase 0 library scaffold. `src/index.ts`, `main`, `exports` removed.
  - OIDC authorization-code + PKCE S256 against the staff realm, public client `admin-app`:
    `/api/auth/login`, `/api/auth/callback`, `/api/auth/logout`; `src/middleware.ts` gates every
    page and is the only place that refreshes the access token.
  - Session = the whole token set, AES-GCM sealed into an httpOnly SameSite=Lax cookie, chunked
    across `admin_session.N`. `src/lib/api/admin.ts` is `server-only`, so no token can reach a
    client component.
  - Typed Admin API transport over `@platform/contracts/admin`; `AdminResponse<'operationId'>`
    yields the exact contract body, and every call resolves to `{ok:true,data}|{ok:false,status,error}`.
  - `/` renders the `Principal` from `GET /admin/me`. 23 Vitest tests. README rewritten (how to run,
    how the auth hook works, how to add a screen), CHANGELOG + package CLAUDE.md updated.
  - Verified: `pnpm lint`, `pnpm format:check`, `pnpm typecheck` (13/13), `next build`, 23 tests green.
  - **Correction (2026-09-05):** an earlier version of this entry claimed the OIDC flow was verified
    "end to end" headlessly. It was not. The headless run reached discovery → the PKCE authorization
    request → the realm's sign-in form → the password being accepted, and then stopped at
    `login-actions/required-action?execution=CONFIGURE_TOTP`. **No authorization code was ever
    issued, so `exchangeCode` and the token endpoint were never exercised against real Keycloak.**
    What was independently confirmed: the client is `publicClient=true` with
    `pkce.code.challenge.method=S256` and redirect `http://localhost:3000/*` (Keycloak admin API),
    and `GET /admin/me` answers on the mock with a bearer token. The token exchange and refresh paths
    are covered by unit tests (task 1.5) — not by a live round-trip.
  - **Now verified (2026-09-06), after #65 fixed #43.** The staff realm's OTP is CONDITIONAL
    (`conditional-user-configured`), so `store-admin` signs in with a password alone while `owner`
    stays TOTP-enrolled to keep the challenge path testable. The whole flow was driven through the
    app's own routes against real Keycloak: `/api/auth/login` (PKCE S256, three transient cookies) →
    the realm's sign-in form → password accepted with no OTP challenge → `/api/auth/callback`
    exchanging a **real** authorization code with the **real** token endpoint → session sealed into
    two `admin_session.N` cookies → returned to the `returnTo` → `/{brand-a}/catalog` rendering 200
    with the products table and "Store Admin" from the real ID-token claims → logout redirecting to
    the realm's end-session endpoint with `id_token_hint`. Replaying the code with a wrong verifier
    is rejected 400. Zero server errors throughout. **#24's last acceptance criterion is met.**
    Caveat: the app listened on 3200 (another project still holds 3000) with `ADMIN_APP_URL=3000` so
    the `redirect_uri` matched the registered one — the only simulated hop is the browser itself.

## In progress
- **12-22 #1040 APPROVED (2e51672a, merge queue).** Follow-up prepared on LOCAL `admin/bulk-rules-local` (cut from the
  #1040 head): bulk always `checkedQuery(..., filterRules ?? {})`, strict (a key with no rule is named);
  `RULE_FILTER_RULES` for merchandising (bulk + page refusal); dead warehouse ternary removed. Once #1040 merges:
  `git switch -c admin/phase6-bulk-rules origin/main`, cherry-pick, gates, push, PR, report the head. Then wait for
  window 1's #985 branch (admin commit: boosts notice only on rules with boosts, publish without index is a success,
  "Hidden from this list or search"); the manager says when.
- **12-22 #1040 re-review (BLOCK, close) addressed:** `checkedQuery` (checked values downstream in bulk + exports;
  every array named); Warehouse early-returns `RefusedSection` for items / item panel / cycle counts before any read
  (`STOCK_MOVEMENT_` / `STOCK_RESERVATION_` / `CYCLE_COUNT_FILTER_RULES`); trim in `checkFilters`; Finance provider
  lower-cased, Clear keeps entity+tab (`InvalidFiltersPanel clearHref`). Walked test over every rule of every list.
  Gotcha: NEVER `git checkout -- <file>` to undo a mutation test: it reverts uncommitted work too. Back up to the
  scratchpad and copy back.
- **12-22 #1040 BLOCK addressed** (`admin/phase6-list-validation`, main merged in after #1011): a refused page renders
  ONLY the refusal + Clear filters (page-level ternary around the CardBody content, plus `DataTable` returns the
  panel for a query with `invalidFilters`; Warehouse hides PageSize + export). Repeated params: pages build params
  with `paramsFromRecord` (keeps arrays), `parseTableQuery` names a key with `getAll().length > 1`, `checkFilters`
  names arrays, `search-lists` names list/non-string body values. Inventory (`inventory.config.ts`) and pick lists
  (`pick-lists.config.ts`) and HQ Finance (`JOURNAL_/PAYOUT_FILTER_RULES`; `FinanceView.invalid` stops every read,
  `ignored` keeps only entity/page/limit) are in. Rule kinds `date`, `integer`; date-time calendar-checked.
  `filterKeysOf` removed. Tests: `list-refusal-controls.test.tsx` (37). Gotcha: `searchOrdersAction(storeId, term,
  request)` — term is the 2nd arg.
- **12-22: sort and filter validation on every list** (`admin/phase6-list-validation`, after #1009). Rules in
  `lib/table/filter-rules.ts`, the drift table in `test/list-params-drift.test.ts`. Merchandising rules exempt (no
  API filters, #991). Next: the cancel dialog (#922) on window 1's `integration/core-preconditions` after its
  commit 5, waiting for the manager's word. #1029 (vite) merged.
- **12-22 #1011 (window 1's `integration/core-preconditions`):** my two commits there: the cancel reason code (#922,
  38bfd1be, pushed) and the per-currency refund limit + `shipping.services` gone (#969/#972). Worked on a LOCAL branch
  `admin/cancel-reason-local` cut from it, pushed with `git push origin HEAD:integration/core-preconditions`, never
  forced. Gotcha: `check-ownership.sh` there must run with `OWNERSHIP_BRANCH=integration/core-preconditions`; and
  `test:contract` beside the unit suite times Prism out, so run it alone.
- **12-06 resumed.** Merged: #970, #996, #997, #998, #1004, #1005, #1006. Now: `admin/phase6-review-nits` (the
  nits of those verdicts). Next, once window 10's #1009 (sort allow-list in `parseTableQuery`) merges: adopt it on
  every other list, sortable columns from the yaml, pinned by a drift test. Plan it read-only until then. The stack is
  up but wt-admin's `.env` fga ids are stale (root fga:seed made a new store): ask the manager before any live run,
  never reseed.
  - **Trying a screen while the stack is down:** build the app, run `next start` on :3210 against a small local
    stand-in for the realm and the Admin API, and run the real e2e spec with a temporary Playwright config. It is not
    the core: CI stays the proof. Stop both processes and delete the config afterwards.
- **HQ › Audit usability (#896 follow-ups, #870), plan approved 2026-12-04, two PRs, Fable review on both.** Issues:
  #1001 CONTRACT CHANGE (action / actor_type), #1002 index, #1003 security (record the export); #889 corrected in a
  comment. **1** `admin/phase6-audit-usability` (screen): PR #1004, head 147a1b0d. **2**
  `admin/phase6-audit-export`, stacked on it (the export): done, see the PR. When #1001 lands: delete `search.ts`
  and send `action` / `actor_type`. When #1003 lands: drop the sentence on the control. Rules are in the README.
  comment. **1** `admin/phase6-audit-usability` (screen): done, see the PR. **2** the export, next: one line per changed
  field; own allow-list pinned exactly (no promotion code, no segment / campaign / price list / feed names); 5,000
  entries READ, complete or refused; `Sec-Fetch-Site` rule written down and tested for cross-site, same-site, none and
  absent; "This download is not itself recorded yet (#1003)" on the control.
- **term-search flake (2026-12-04), `admin/phase6-term-search-flake`:** a real bug in `use-term-search`, not test timing
  (see the README, "Searching customers and orders"). Reproduce such a race by delaying the API mock 20 ms, not by
  loading the CPU: 100 of 100 against 1 of 100. HQ Audit: #1004 and #1005 are in review.
- **#839 admin half: ONE commit on `integration/readiness-payment-admin`, cut from 4ecc9354** (contracts
  f4b538cf + window 1's core). Built in a temp worktree (scratchpad/wt-839, removed after) so the demo core's
  tsx watch never saw the integration core. Generated StoreReadiness + getStoreReadiness; parse pinned with
  `satisfies`; warnings = contract enum. hq-onboarding.spec turns invoice on from the panel before the last
  Activate (a PATCH with invoice_allowed + status active together is refused). The manager fast-forwards and
  opens the one PR. Admin 66 files / 1131 tests; test:contract 133.
- **#859, 2026-11-19 (Manager session fourteen, after the owner STOP/CONTINUE):** merged origin/main again
  (#909/#913 etc.; picomatch audit fixed on main by #912). CHANGELOG + Memory-4 conflicts resolved main-first,
  my entries LAST (the #851 part 2 CHANGELOG section moved to the end of Unreleased) so the next merge does not
  collide. Hermetic gates only (Docker down). Follow-ups not now (manager).
- **#859 (Finance part 2), 2026-11-18 (Manager session fourteen):** merged origin/main (f313c8c6; CHANGELOG +
  Memory-4 conflicts additive, both kept). Every 11-13 Fable BLOCK item answered in the PR body: (1) e2e runs in
  the advisory core job on Prism accounting :4013 (proof run 43457259820: two FINANCE-E2E passed lines, 38
  passed / 7 skipped); (2) the payout note now says plainly "Why this payout is discrepant is not available
  yet" + CONTRACT CHANGE #865; (3) waiver comment on #851 naming #852; (4) this entry rides in the head commit
  itself (code + memory in one commit; head sha in the PR body). Customer-group hint: already fixed on main by #862; picker not built
  (no listCustomerGroups wrapper; a follow-up). #839 admin half is in PR #909 (manager); hands off
  integration/readiness-payment(-admin). Demo core/admin NOT running.
- **#853 MERGED** (Finance part 1). **#859 re-targeted to main** after the Fable BLOCK fixes (code 94801ea1;
  main merged in; head = this memory commit; one push). The advisory admin e2e job runs CORE mode, where
  finance.spec skipped everything: core mode now starts `prism mock openapi/accounting.yaml` on :4013 from
  playwright.config (unless E2E_ACCOUNTING_URL); refusal runs in both runs, the journey in core mode on the
  contract examples; each prints a `FINANCE-E2E passed|skipped` line. TODO: quote that line from the
  advisory job log in the PR once it runs. Payout page note for payout-level reasons → CONTRACT CHANGE #865
  (reasons are only logged in reconcile.ts:332, not stored). Waiver on #851 (REQUEST #852).
- **#862 (#860 guard):** Fable MERGE, queued after #853. Nits for later: import the service ids from
  SEED_IDS + a test pinning them. #864 (manager) = core gaps. #860 comment: lying panel reachable only on
  soft navigation (Shell handles a failed principal on full loads).
- **Next after #859:** an orders e2e for line-item edits ("lower quantity", "cancel line", 409 with a
  shipment, refund due after capture) once window 1's #863 merges (manager says when).
- **PR #859 — #851 part 2, STACKED on #853 (code 85c8c1a9; head = this memory commit).** Branch
  `admin/phase6-851-finance-2` cut from #853 head 22a0f3c3; PR base `admin/phase6-851-finance` → re-target to
  `main` after #853 merges (then merge main in once, push once). Payouts tab (`listPayouts`, no currency param)
  + `/finance/payouts/[payoutId]?entity=` (`getPayout`, verdicts in words, PSP − ledger difference); ops tab
  (`getErpSyncStatus`, `listParkedEvents` → order links). Only the chosen tab's ops are called.
  e2e/finance.spec.ts: Prism run = store-admin refusal (Prism /admin/me is the store-admin example); finance
  journey needs E2E_API=core + E2E_ACCOUNTING_URL (Prism accounting :4013 is enough). playwright.config passes
  ACCOUNTING_API_URL (next start = production → no mock fallback). Fable review. Hold pushes after reporting.
  - Gotcha: full admin suite had 2–4 run-to-run timing failures (tax-rates-screens, onboarding-screens,
    contract-form) while the demo servers run; they pass in isolation. Not a regression.
  - Gotcha: Python heredoc strings turn `\`` into a literal backslash-backtick; and `sed -i` here rewrote
    whole files (line endings). Use Write + node scripts for doc edits.
- **PR #862 — #860 roles defect (code 1e48a2ac; head = this memory commit).** Branch
  `admin/phase6-860-roles-guard` from main f431249a. Owner saw "you need the owner relation" on HQ › Roles ›
  Manage …0061 (crm-sync service account). Cause in the admin: HqSectionGuard showed that panel whenever
  loadPrincipal() FAILED (401/503/no answer). Core hq-rbac per-user routes check owner on the principal only
  (http.ts:105-119), so the target cannot 403 the owner. Not replayed live (owner TOTP; no request logs).
  Fix: guards render ApiStatePanel on a failed principal read; service accounts (fixed ids …0061/…0062 in
  src/lib/roles) get a badge + View + read-only card naming provision:service-accounts; assign/revoke actions
  refuse them. CONTRACT CHANGE #861 asks for StaffUser.kind. Customer-group hint fixed (no picker; follow-up:
  no listCustomerGroups wrapper yet).
- **#853 Fable review = BLOCK → fixed in one push (2026-11-13; code commit in the log after 22a0f3c3).**
  `AccountingStatePanel` (finance/accounting-state.tsx) replaces ApiStatePanel on Finance: ApiStatePanel
  speaks for the Admin API and passes `hint` only to ForbiddenPanel (state-panel.tsx ~270), so accounting
  down read "Could not reach the Admin API". Production ignores MOCK_ACCOUNTING_API_URL; trial-balance rows of
  a currency without totals are shown ("No total from the service — not checked"); balanced = difference 0
  AND debit = credit. New test/finance-page.test.tsx renders FinancePage (placeholder gone; down,
  not_configured, 401, 403, 5xx). Nits deferred: Math.abs badge, "no lines" past the last page, no transport
  timeout. Not ours: accounting journal ORDER BY tiebreak (window 15).
  - #853 pushed once (head 78de647c, main merged in). #859 then MERGED the new #853 head (no rebase, no
    force-push); its payouts/ops/payout-page panels moved to AccountingStatePanel; finance-page tests for both.
- **#839 next (after Finance part 2):** contracts 0.4.36 on `integration/readiness-payment` f4b538cf
  (getStoreReadiness + StoreReadiness as filed). May rebase cfe11b71 onto it to swap the fixture for generated
  types; the admin commit is CUT from window 1's core sha (manager sends it after #855).
- **Small extra for the next admin PR:** customers/[customerId]/customer-form.tsx:62 says "A picker arrives
  with the customer-groups operation", but listCustomerGroups is served (core admin-routes.ts:585): build the
  picker or fix the text, and say which.
- **PR #853 — #851 part 1: HQ › Finance on the Accounting API (code 6c08b09f; head = this memory commit).**
  Branch `admin/phase6-851-finance` from main de298c1b (main merged in after). Books (`listLegalEntityBooks`),
  trial balance per currency (balanced/unbalanced; empty period never "balanced"), journal (filters, paging,
  order ref → store order). `accounting-client.ts` typed by `@platform/contracts/accounting`; `jsonRequest<T>`
  extracted from `adminRequest`. Gate: finance on hq checked BEFORE any request (`src/lib/api/accounting.ts`).
  `ACCOUNTING_API_URL` → `MOCK_ACCOUNTING_API_URL` → :4013 outside production only (production = not configured).
  Needs a Fable review (accounting). Hold pushes after reporting.
  - Part 2 (next PR): payouts (`listPayouts`, `getPayout`), ops (`listParkedEvents`, `getErpSyncStatus`), e2e on
    Prism accounting mock (admin playwright config starts :4013). REQUEST #852 (window 5): ACCOUNTING_API_URL in
    deploy values + booting accounting in the advisory admin e2e job (the real-service waiver).
- **#845 MERGED** (#820 wizard flash). **#839 admin half: LOCAL** branch `admin/phase6-839-readiness-local`
  cfe11b71 (from main 79914780), not pushed; waits for the manager's integration sha (after #844, #806 and the
  contracts commit). Its memory note lives here, not on that branch.
- **Demo servers for the owner (manager 13):** core :9000 (restarted with CLICKHOUSE_* + AI key copied into the
  worktree .env; logs scratchpad core-demo2.log) + admin :3000 (built from main code, 4c66554b). Keep them up
  until the manager says the owner is done; no `next build`/`next dev` in this worktree meanwhile.
  BI check (finance user): metrics 200, brand-a Sep 4 orders / Oct 164; sales report 200 (analyst); ask 503
  `ai_disabled` (AI_ENABLED unset everywhere; not turned on: money). REQUEST #850 (window 1): boot line for
  analytics/AI off by missing config.
- **Owner rule 11-13:** every question/report goes to the manager, never the owner; paused messaging →
  "FOR THE MANAGER:" in the final reply and keep working.
- **PR for #820 wizard flash (code commit 690621f4; head = this memory commit).** Branch
  `admin/phase6-820-wizard-flash` (renamed from the #830 branch; main 112758c1 merged in). "Done" now sets
  `leavingTo` and renders "Opening the readiness panel…" + an "Open it now" link instead of falling back to
  Review. Test in onboarding-screens (fails without the fix). Hold pushes after the report.
- **Demo servers (Manager session thirteen, 2026-11-13): core :9000 + admin :3000 RUNNING for the owner.**
  Admin built on Node 22 from 4c66554b (= main code). Logs: scratchpad core-demo.log / admin-demo.log.
  Leave them up until the manager says the owner is done. No `next build`/`next dev` in this worktree meanwhile.
- **#839 ACCEPTED in principle** (manager 13): lands as an integration (main contracts → window 1 core → admin)
  AFTER #844 and #806. To do: comment on #839 listing every admin spec/flow that activates a store without
  a payment method; then the admin half on a LOCAL side branch against a mock of the proposed shapes —
  no PR until the manager gives the integration sha to cut from.
- Node 22 (v22.23.5): `pnpm install --frozen-lockfile`, `pnpm --filter @platform/auth-sdk fga:seed` (no root
  script), `turbo run build --filter=./packages/*`. Admin 65 files / 1110 tests green on Node 22.
- **PR #833 (code commit 59b68aad; head = this memory commit).** First code commit faf2b4d8. The Fable review
  follow-up 59b68aad syncs the form to a newer `updated_at` prop (a General save no longer makes the next
  Payment save stale) and adds the invoice-off action test. main ec10b3c1 merged in. No more pushes to
  admin/phase6-825-payment-settings.
  - Nits left (#825 stays open): card state read-only from payment.methods; a confirm when turning invoice
    off with no card; credit-risk wording.
  - After it merges, the manager says when to rebuild the run's admin :3000 and enable invoice for brand-d IN
    THE UI (timed), unless the owner's non-UI step came first. Do NOT rebuild before that.
- **#831 MERGED** ec10b3c1; **#824 MERGED** 558eb3b4 (#823 closed); **#822 MERGED** 1eb16721.
- **#825 fix (2026-11-12, Manager session thirteen; Fable review, payments).**
  - Branch `admin/phase6-825-payment-settings` from main e1c993b5.
  - Store › Settings › Payment: `updatePaymentSettingsAction` does refuse (updateStore) → re-read → stale
    `updated_at` refused → `withInvoiceAllowed` (every key kept, `payment.methods` dropped) → PATCH
    `{settings}` only.
  - The core's 422 is said in words. Only `invoice_allowed` + `updated_at` reach the browser.
  - No contract change: StoreInput has no required keys and already has `settings`.
  - The form tracks the last saved value. The first version compared against the prop and stayed disabled
    after a save until the refresh landed; the test caught it.
  - Mutation-checked (merge from {}, stale guard off). Unit 1093/1093.
  - Not built locally (the run's admin :3000).
- **Lesson (tests):** `vi.clearAllMocks()` does NOT clear a `mockResolvedValueOnce` queue; a leftover once-value
  leaked into the next test. Use `mockReset()` for hoisted action mocks, and `waitFor` after a click that
  starts a transition.
- **PR #831 (code commit 307ccfcb; head = this memory commit).** Manager-read: MERGE on green CI. No more
  pushes to admin/phase6-820-default-variant. #820 stays open for the wizard flash.
- **#820 fix (2026-11-12).** Branch `admin/phase6-820-default-variant` from main e1c993b5.
  - `missingCombinations` offers `{}` when no option is named; `variantTitle({})` = "Default".
  - Core check: `validateVariantInput` needs a non-empty sku + title, and `assertOptionsMatch({})` passes.
  - Tests +5, mutation-checked; unit 1080/1080.
  - The cosmetic wizard flash noted in #820 (the Review step re-renders after "Done") is NOT in this PR.
- **Brand D run, category step (admin UI only):** "Kitchen linen" (kitchen-linen) with both products,
  14:39:05Z → 14:39:48Z (43 s); the Store API lists it. Payment #825: the manager's recorded non-UI
  updateStore, which the owner runs; nothing for me.
- **PR #824 (code commit 733788d5; head = this memory commit).** First code commit c973fc14. The review
  follow-up 733788d5 shows the hint only when capped (from the API `total`), and a failed item read is an
  error. main e1c993b5 merged in. After this push: do NOT push to admin/phase6-823-count-sku again; the
  manager queues it on green.
- **Brand D run, later steps (2026-11-12):**
  - Payment: `brand-d` payment.methods [], with no admin path. **#825**, options with the manager (I can't
    mint an owner API token).
  - Second product, the manager's decision: cotton-napkin-set ¥2,480 (COTTONNA-ONESIZE). Created in the UI
    14:23:14Z → 14:24:19Z; stocked by the #823 workaround 14:24:35Z → 14:25:25Z. Both products in stock.
- **#823 fix (2026-11-12, Manager session thirteen; not on the brand D clock).**
  - Branch `admin/phase6-823-count-sku` from main 314e65bd.
  - The count form's SKU search (`count_sku` → `listStockItems({ limit: 100, sku })`), a per-row "Record a
    count" link (`count_item` preselect), and a hint about the 100 cap. Tests +6, mutation-checked; unit
    1081/1081.
  - NOT built locally: the brand D run's admin :3000 serves this worktree's `.next`, so no `next build` until
    the run is over.
- **Brand D stock (manager's option (b), NON-UI, recorded on #823):** 14:10:09Z → 14:11:49Z.
  - The capped select was given Brand D's item from the console. React state was VERIFIED before submitting:
    the first attempt left it on BRANDA-0001-L-OLI, and that attempt was NOT submitted.
  - Then Record count → Reconcile (flagged +50) → Approve.
  - Rotterdam 50 on hand; the Store API says in_stock true.
  - Lesson: a DOM change before hydration does not reach React. Always read the element's `__reactProps` value
    before submitting.
- **Brand D (Japan) timed run, step (a) DONE (2026-11-12, Manager session thirteen).**
  - Clock: 13:45:39Z (wizard opened) → onboarded 13:46:39Z → ACTIVE 13:47:58Z (2 min 19 s) → verified
    13:50:11Z (4 min 32 s).
  - The owner signed in in my browser pane BEFORE the clock: I do not enter credentials, so the owner did it
    once.
  - Store: brand-d (id 9f3c3c2a-42a5-4903-bb1d-fd47e4f6324e), Brand D K.K. (brand-d-kk), JPY / [ja-JP] / JP /
    Asia/Tokyo, domain brand-d.localhost.
  - Set up in the UI: tax JP 1000 bp; shipping standard-jp ¥990; price list "Default JPY" (default-jpy);
    product linen-tea-towel, variant LINENTEA-ONESIZE ¥1,980, published.
  - The Store API with the key answers amount_minor 1980 JPY.
  - The key went to window 10 by message only. It is never in git.
  - Issue **#820** (3 min 27 s on the clock): a no-options product can never get its default variant
    (variant-matrix returns [] for zero options). Workaround "Size: One size". Mine to fix.
  - Core :9000 + admin :3000 (production build) run for the whole run, from main c51e02ba. Stop them only when
    the manager says the run is over.
- **#819 follow-up:** branch `admin/phase6-drop-scope-reload` from main 314e65bd. hq-onboarding.spec drops the
  45 s toPass reload loop: goto Settings, expect the row. NOT run locally (the machine and :3000 belong to the
  run); CI's core leg is the proof.
- **#815 review follow-ups (2026-11-11, Manager session twelve).**
  - Branch `admin/phase6-shipping-followups` from main 97218bd2. **Code sha aac7555b.**
  - `updateShippingOptionAction(storeId, optionId, values)` re-reads the option from the core (stored currency,
    stored row). The client's copy is gone from the signature.
  - The quick create is `createCountryShippingOptionAction`: an inactive `standard-<cc>` in the same currency
    is REACTIVATED (typed name/price, country added back); otherwise the next free code `-2`, `-3`.
  - The JPY "1,980" message is "Type 1980 without separators" (`moneyErrorMessage`'s 3rd arg `typed`).
  - Unit 1075/1075. Mutation-checked.
  - The e2e scope reload loop stays until window 1's scope-cache fix lands; THEN drop it (hq-onboarding.spec,
    the toPass around the Settings read-back).
- **#815 MERGED (2026-11-11)** = 97218bd2 on main, with the screen: **code sha 031b84e4** (memory 66896392).
- **Shipping options admin screen (2026-11-11, Manager session twelve) — BUILT inside #815.**
  - Branch `admin/phase6-shipping-options` from 025a251d (= origin/integration/phase6-809, Admin API 0.4.28).
    Commits go on top for the manager to fast-forward onto integration/phase6-809. NO merge of main here.
  - Built as the approved plan:
    - `src/lib/shipping-options`, wrappers, guard rows, actions, `src/components/shipping-options`;
    - a Settings section after Tax rates (`#shipping-options`);
    - the readiness panel: MISSING_LABELS, `missingShippingCountries`, a per-country quick-create. BOTH
      quick-creates are gated on store_admin by the page, else Needs.
  - The 400 `price_minor` (pointer or plain key) maps to the form's `price`.
  - hq-onboarding.spec: tax → 2nd Activate refused for shipping only → quick-create "Standard" EUR 4.95 →
    Active → read back on Settings (€4.95, NL, active), plus a G1 shipping line.
  - Unit 1056/1056.
  - **Core-mode e2e run locally (machine given): hq-onboarding 2/2 with all G1 lines; csp.spec 3/3.**
  - Local findings:
    1. The core would not boot: "Cannot find module 'zod'" from Medusa 2.21.2. pnpm's hoisted zod link was
       missing after branch switches; `pnpm install --frozen-lockfile --force` (10 min) fixed it.
    2. A store created seconds ago is not yet in the owner's scope (core hq-rbac caches scope ≤ 30 s). The
       spec reloads Settings until it is (toPass, 45 s).
    3. OpenFGA re-seeded (fga:seed) after the morning restart.
  - Mock e2e NOT run locally: the shared Prism (:4011) serves the root checkout's older spec; CI's mock job
    uses the branch spec.
  - Decision: for JPY, "1,980" with a comma is refused as a decimal (parseMoney rejects grouping); "1980" is
    the input.

- **#810 admin half (2026-11-11, Manager session twelve).** Branch `admin/phase6-810-currency` from main
  b517a76d. The three `'EUR'` fallbacks (promotions/new:39, [promotionId]:82, price-lists:126) are
  removed: a failed store read renders ApiStatePanel, with no money input. test/promotions-currency.test.tsx
  (6 tests: JPY → "Amount in JPY, whole units" / Currency JPY; 503 → no form, no EUR); the failed-read
  cases all fail on main's code. Unit tests 1029/1029. The core site (promotions.ts:316) is window 9's.
  **PR #812** (head after merging main, see git log); reviewed: MERGE once green (manager queues it).
- **Brand D pre-flight PR (2026-11-11, Manager session twelve).** Branch `admin/phase6-brand-d-preflight` from
  main b517a76d, Memory-4 only: the "Brand D pre-flight" section below (Japan, JPY), written read-only. The
  earlier draft had never been pushed. **PR #808 MERGED (2026-11-11).** Brand D start message to 4, 5, 10 next.
- **#763 MERGED (2026-11-10)** = c9215997 on main (admin CSP, next 15.5.28, zod 4.6.7).
- **#763 follow-ups (2026-11-10, Manager session twelve).** Branch `admin/phase6-security-followup`
  from origin/main c9215997. Code-only, no machine. **3baabc1d**: middleware.test pins the
  authenticated + refresh forward() paths (CSP on the response, the same nonce/CSP forwarded, the
  refreshed cookie on both the response and the forwarded request; mutation-checked).
  security-headers.test pins KEYCLOAK_URL as read per request. Build-side evidence: the built
  .next/server/src/middleware.js keeps `process.env.KEYCLOAK_URL` (NODE_ENV is the only value
  inlined), and Next's sandbox context.js `buildEnvironmentVariablesFrom` copies the real
  process.env per edge invocation; the image starts with `pnpm start` = `next start`. NOT a
  release blocker. Unit tests 1023/1023. Brand D pre-flight list: see "Brand D pre-flight" below.
  Next: PR "Refs #731" → report the number + head, then checks finished.
- **PR #763 review round 2 (2026-11-10).** Core leg was red again at csp.spec.ts:109: "Onboard the
  brand" is on the wizard's LAST step. **f4214ed0**: the owner case walks steps 1-3 as
  hq-onboarding.spec does and asserts the review button WITHOUT clicking it (Next is client-only, so
  it writes nothing). Machine given by Manager twelve, freed after. Proven locally in core mode:
  csp.spec 3/3 (own core on :9000). First local attempt got 503 "authorization service
  unavailable": this worktree's .env OpenFGA ids were stale (the shared store was recreated 10-25).
  `pnpm --filter @platform/auth-sdk fga:seed` (recorded recovery: reuses the store, new model, 0
  tuples written) fixed it; the core is read at startup, so restart it. TaskStop left the core's node
  alive again; killed by command line (wt-admin + tsx). Next: all checks green → message the manager.
- **PR #763 review fix (2026-11-10).** Manager is now **"Manager session twelve"**
  (local_d36f20d9-945f-4f06-ae74-778b5d585388); eleven stood down. Verdict: the design PASSES, one
  BLOCK: `admin e2e against the core (advisory)` red at csp.spec.ts:97. It waited for a /bi/live poll,
  but LiveTiles polls only when the server's live query answered, and the core CI job has no
  ClickHouse. **6a623a23**: the spec fetches /bi/live from the page (any status; a CSP block rejects).
  Nits taken: production with KEYCLOAK_URL unset/malformed THROWS in the middleware (raw
  process.env, not env.ts's default; NOT in env.ts, since `next build` in the image job has no
  KEYCLOAK_URL); the upgrade-insecure-requests comment is reworded. Unit tests 1020/1020. No machine
  (window 10 holds it): CI's core leg is the proof. Next: message the manager the head, then again
  when ALL checks are green; the queue follows without a second review if the diff is only this.
- **PR #763 (Phase 6 security) — machine run 2026-11-09, READY for Fable review.** Machine handed over
  by the manager and freed after. Build OK, every route ƒ (main had only /_not-found static).
  Mock e2e csp + store-admin + copy-draft + rail: 25 passed / 2 skipped (owner + core-only). The
  csp spec CAUGHT a real violation: zod 4's Function("") JIT probe at schema construction →
  **60231978** `src/instrumentation-client.ts` presets `globalThis.__zod_globalConfig.jitless` (importing
  `config` from zod/v4/core cost ~3.5 kB on every first load; the preset ~60 B), pinned by
  test/zod-jitless.test.ts (child-process control; mutation-checked). Bundle vs origin/main
  (scratch worktree build): shared 102 → 103 kB, middleware 34.2 → 35 kB, +1 kB on 32 routes, +2-3 kB
  on 15 form pages (likely zod 4.5 → 4.6 + next 15.5.28; not split out). Unit 1019/1019. Shared
  mock-admin container on :4011 serves the root checkout's spec (cmp identical) — reused.
  Next: manager's "checks finished" message, then hold all pushes until the merge.
  **Gotchas:** `git worktree remove` of a scratch worktree with node_modules fails "Filename too
  long" AFTER deregistering it; delete with `rd /s /q "\\?\<full path>"` (no prune needed). zod caches
  natively across vi.resetModules(), so a before/after zod test needs a child process.
- **Phase 6 security — STATUS 2026-11-09 (session after the brief below).** Merged main f545f649,
  install + packages + cms built. BUILT, local, unpushed: **6c5145b1** deps (next ^15.5.28, zod
  ^4.6.6; lock resolves next 15.5.28, sharp 0.35.5, zod 4.6.7 deduped for every consumer) and
  **adf49924** headers (src/lib/security/{csp.ts,static-headers.mjs,index.ts}; middleware sets the
  nonce CSP, /auth/error now matched + public; root layout `await connection()`; next.config
  headers() + poweredByHeader false; test/security-headers.test.ts 15; e2e/csp.spec.ts).
  Audit (root `pnpm audit --prod --json`, apps__admin paths — pnpm 10 has no audit --filter):
  before 1 crit / 6 high / 4 mod, after 0 / 3 / 2 (postcss 8.4.31 + source-map-js, pinned exactly
  by next → manager's root override). Allow-list NOT edited: infra/** is window 5's (ownership
  check refuses it) and no entry is stale — next GHSA-2464/p3m5 + sharp still via
  apps/storefront-starter (next 15.5.25, window 3), zod via core 4.2.0. All told to the manager.
  eslint-config-next is not a dependency anywhere. Gate: unit 1017/1017 (--maxWorkers=4), lint,
  typecheck, ownership OK. Manager APPROVED design + no allow-list edits (window 3 bumps the starter). Draft PR first; machine
  after window 10 (build, mock e2e incl. csp.spec,
  bundle). Next: run → push -u → PR "Refs #731" → message manager (PR + head), then checks.
  Decision for review: connect-src 'self' only (the browser never calls the core).
- **NEXT SESSION STARTS HERE — Phase 6 SECURITY task (priority), 2026-11-06.** Manager is now **"Manager
  session eleven"** (local_3be8fff4-518f-456e-b5ad-b3d6844bc9fe); report there. Phase 6 plan:
  docs/plan/phase6-plan.md, tracking #731; the audit finding is window 5's #730. The previous session
  stopped at 86 % context BEFORE building anything: only the branch exists.
  Branch `admin/phase6-security` from origin/main 33cb5b6f (local, no upstream; first push
  `git push -u origin admin/phase6-security`). Setup still to do: `pnpm install --frozen-lockfile`,
  `pnpm -r --filter "./packages/*" build`.
  ONE PR, TWO commits:
  1. Dependencies. `pnpm audit --prod` finds a CRITICAL advisory in apps/admin's `next` 15.5.25, plus HIGH
     ones in postcss 8.4.31, sharp 0.35.4, source-map-js 1.2.1 and zod 4.x.
     - Bump `next` (and eslint-config-next) to the LOWEST patched 15.5.x the advisory names. If none
       exists on 15.5: message the manager with the options BEFORE going to 16.
     - Bump the other vulnerable packages where they are DIRECT apps/admin deps. If only transitive:
       LIST them for the manager (the manager does root overrides).
     - Run `pnpm audit --prod --filter @platform/admin` before AND after and paste both counts.
     - The admin suite, the local e2e and the bundle sizes stay green.
  2. Security headers in apps/admin/next.config.mjs:
     - A strict CSP: no inline script unless nonce-based, `frame-ancestors 'none'`, connect only to the
       core API and the OTel origins (or none).
     - HSTS in production, X-Content-Type-Options nosniff, Referrer-Policy
       strict-origin-when-cross-origin, a Permissions-Policy denying camera/microphone/geolocation, and
       no X-Powered-By.
     - Pattern: the storefronts' `src/lib/csp.ts` + its test. Pin EVERY header in a test.
     - The BI, AI editor (copy drafts) and onboarding pages must still work under the CSP, with no
       console CSP violations in the admin e2e.
  Review: Fable (security). Message the manager twice: PR up, then checks finished; hold pushes after.
  Admin e2e and bundle runs need THE MACHINE: ask the manager first. Check the 5-hour usage before
  each e2e / full-suite run (stop at 80 %). Full admin unit suite: if the default worker count times
  out under background load, `npx vitest run --maxWorkers=4` is the clean proof (see Gotchas).
- **#642 — store-view rail entry for BI (2026-11-02, Manager session ten).** Branch admin/phase5-642 from
  main d6ed17ee. `STORE_SECTIONS` + `bi` after Orders, VIEWER (queryMetrics viewer on store:*); the
  page is window 12's (#604) and they wrap it in StoreSectionGuard id="bi" after this lands. Tests:
  navigation / role-access lists + rail.spec (e2e not run locally; CI runs it). Gate 1002/1002. PR next.
  **PR #693 MERGED = 720e1834 (2026-11-02)**; #642 closed. IDLE until the manager sends a task (this note is
  a local commit, pushed with the next task's first push).
- **#608 — AI product copy drafts, the admin editor (P5.9), 2026-11-01.** Manager is now **"Manager
  session ten"** (local_3c029c3c-f2f4-4f0a-882d-a79c0d74d28f); report there. Branch admin/phase5-608
  from origin/main 423a50d3 (Admin API 0.4.26: draftProductCopy store_staff, ProductCopyDraft; 422
  ai_refused, 429 ai_rate_limited (Retry-After) / ai_budget_exceeded (resets_at), 502 ai_unavailable /
  ai_invalid_draft, 503 ai_disabled / unavailable). Contract CC #664 (closed). Window 1 builds the core
  endpoint; build against Prism. PLAN sent; OPEN Q1 (Product has ONE title/description/seo — save only
  for the default locale?) and Q2 (bullets have no field — join into description as a "- " list?).
  First push with an explicit upstream (`git push -u origin admin/phase5-608`).
  BUILT as WIP (recommended Q1a/Q2a meanwhile; unpushed): api client `retryAfterSeconds` +
  `parseRetryAfter`; wrapper; guard rows draftProductCopy + updateProduct (store_staff, pinned);
  actions draftProductCopyAction / saveProductCopyAction (partial body); `src/lib/copy-drafts`
  (words, save mapping, line diff); product page "Draft copy with AI" card (copy-draft-panel.tsx).
  Tests: unit 35, component 15, Prism 6; README/CHANGELOG. Q3 sent: Prism's draft example is nl-NL
  while the store example default is en-GB, so under Q1a a Prism e2e cannot save — (a) a second
  named en-GB example, (b) save step only on the core, (c) Q1b. e2e waits for the answer.
  ANSWERS (manager 2026-11-01): Q1(a) save for default_locale only, the other-locale line links
  **#670** (per-locale copy); Q2(a) bullets into description as "- " list, seo merged; Q3(a) the
  manager changes draftProductCopy's single example to en-GB (lands with integration/phase5-606-contract,
  Admin API 0.4.27) — merge main when it lands; until then run the e2e on a LOCAL UNCOMMITTED yaml
  copy (example locale en-GB) and `git checkout` the yaml after. Added: #670 link, Copy per field,
  e2e/copy-draft.spec.ts (mock only). Gate: unit 971/971, contract OK (settings :4217 EADDRINUSE once,
  transient). Asked for the machine for the mock e2e. Then: squash, `git push -u origin
  admin/phase5-608`, PR "Closes #608"? — NO: #608 is window 1's + mine; use "Refs #608" unless told.
  **PR #675 opened 2026-11-01** (Refs #608; code aae712c4; opening head 8541177 = main 4fc189ea merged;
  head = this record). Mock e2e on the handover: copy-draft + store-admin 19/19 on a LOCAL en-GB yaml
  copy (restored); first attempt failed on a non-exact label ("Draft Description" also matched the
  Copy button) → exact labels. CI's mock e2e will be RED on the save step until 0.4.27's en-GB
  example is on main — merge main when the manager says it landed. Machine freed.
  **#675 review FINDINGS (2026-11-02), all 7 fixed locally (7b9c4655, f4085864; unpushed, ONE head after
  #673):** ProductForm key=updated_at (+ page test, verified failing without it); stripTrailingList (no
  doubled bullets); nothing pre-ticked; locale note follows draft.locale; ask before replacing an edited
  draft; Title <input>; "Use the drafted <field>" labels, aria-live "copied", focus to draft heading /
  saved status; e2e by product id …0201, server-action POSTs recorded (1 before Save, the 2nd carries
  the edit). Limit told: reload proof impossible on stateless Prism. Unit 980/980. Next: #673 on main →
  merge main (en-GB example) → ask the machine → mock e2e copy-draft + store-admin → push → report.
  Done 2026-11-02: #673 MERGED 10028658 (Admin API 0.4.27, en-GB example) merged in; unit 981/981
  (--maxWorkers=4; default workers time out under ~40 % background CPU); countdown tests split (60 s
  pins the label, 1 s proves re-enable) and the label is awaited (the alert can render while the
  transition still says "Drafting…"). Mock e2e on the committed yaml: copy-draft + store-admin 19/19.
  Machine freed; ONE head pushed (this record); report to the manager.
  **#675 MERGED = ae4fbffd (2026-11-02)** after the re-check OK (final head 6c927fec, queued after
  #677). #608 done end to end. IDLE until the manager sends a task. (This note is a local commit,
  pushed with the next task's first push.)
- **#518 — Integration 3 G1 (tracking #517), 2026-10-20.** Manager is now **"Manager session
  seven"** (local_484d7727-b945-48ba-bb27-0366bd2bbdcc); report there. Merged main 78db5ce (Admin
  API 0.4.22, contracts-v0.4.25), install + build; `fga:seed` run (reused store 01M4ZT6H…, new
  model; no tracked file changed). PLAN sent — wait for the answer. Extend the owner journey in
  `e2e/hq-onboarding.spec.ts` (one TOTP per spec): after Activate → (a) GET {core}/store with the
  wizard's key → the new code; (b) /roles → Stef StoreStaff → store_staff on the new store, read
  back; (c) store-staff token (staff test-cli password grant) → products 200 [] on the new store,
  403 on brand-b. One printed line per step. Ask the manager before the core e2e; check the 5 h
  usage first (stop at 80%). Full admin suite. Parked nits below ride in this PR.
  PLAN APPROVED (+ assert the new store's product list is EMPTY). BUILT: spec steps + `staffToken`
  (staff test-cli password grant) in e2e/staff.ts; nits fixed (warehouse/page.tsx comment,
  admin.ts → Admin API 0.4.22). Next: gate, ask the manager for the machine, core run of
  hq-onboarding + hq-roles + warehouse.
  **Core run 2026-10-20 (machine handed over): 7 passed / 0 failed / 0 skipped, 17.6 s** —
  hq-onboarding 2, hq-roles 2, warehouse 3 (approve preview SKIPPED: no flagged count). G1 lines:
  key → GET /store answers e2e-brand-mvgfpj7u; store_staff shown in the roles UI; 200 (empty) on the
  new store, 403 on brand-b. Core started by me (`pnpm --filter @platform/core dev`), app built
  (111 s) + started on :3200; both stopped, leftovers killed, 3200/9000 free. Push held until the
  manager reviews.
  **PR #523 opened 2026-10-20** (Closes #518; code commit ad12abf; opening head ad6faf0 = the run's
  memory commit; head = this PR-record commit; GitHub closing
  refs [518] only; #517 in prose). Opus reviews. Hold ALL pushes until the manager confirms the merge
  (this note is a local commit). Then report "checks finished".
  **#523 REFUSED by the queue (2026-10-20):** CI core job red at hq-onboarding.spec.ts:91, both
  attempts. Artifact page snapshot: the Assign form showed `alert: identity provider unavailable`
  (503) — the core's assignRole ends the user's Keycloak sessions via the core-admin service account
  and CI never gives the core KEYCLOAK_ADMIN_CLIENT_ID/SECRET (fga:seed's .env from .env.example is
  deleted after only the OPENFGA ids are exported). No role change had ever succeeded in CI. Locally
  .env has them. → REQUEST **#525** (exact ci.yml diff: export the two lines from that .env; the realm
  export's core-admin secret matches .env.example, checked without printing). Admin side: the spec now
  waits for the granted row OR a refusal alert in the form and fails WITH the refusal text (tightened,
  not loosened). Asked the manager whether to push before #525 lands.
  Manager chose (a): #525 applied on main 35245d5 (both jobs that remove .env; secret masked).
  Merged main, pushed the fix 396e133 + this record (head = this commit). Next: quote the G1 lines
  from CI's admin e2e job when green; the manager queues on green.
- **#520 admin commit (tax rates, CONTRACT CHANGE #522), 2026-10-20.** #523 MERGED = 3a3e6fc (#518,
  #525 closed). Cut as ONE commit on origin/integration/tax-rates c420d97 (window 1's core commit,
  cherry-picked by the manager onto 9d39673 = main + the TaxRate examples), on local branch
  `admin/tax-cut` (no upstream — never push to the integration branch from here). Contents: wrappers
  listTaxRates/createTaxRate/updateTaxRate/deleteTaxRate; TAX_PERMISSIONS guard rows (store_admin);
  `src/app/actions/tax-rates.ts`; `src/lib/tax-rates` (schema, words, formatRate,
  readMissingTaxCountries); Store · Settings → Tax rates (list / edit name+bp / delete with the
  last_rate_of_market_country 409 said / add); readiness panel: 409 tax_rates + missing_tax_countries
  → one "Create a rate for XX" form per country, Activate again; ActionResult.missingTaxCountries;
  activationMessage names the countries; e2e onboarding: refused for NL → "VAT 21%" 2100 bp from the
  panel → active → `G1 tax:` line, then G1 key/role/relation. Tests: unit 29 + component 10 + Prism 7
  (round trip un-skipped since 9d39673's examples); contract-form #398-class fixes. Found on the way:
  Prism answered 500 to create/update without a TaxRate example → the manager added them (9d39673).
  Next: gate, ask the manager for the machine, core FROM THIS WORKTREE on :9000 (window 1's readiness
  rule), admin :3200, specs hq-onboarding + hq-roles + warehouse; do NOT migrate (tax_rate exists;
  0201 not applied on the dev DB). Push only after the live run is green; send the sha.
  (Outgoing session messages were paused after 10 in a row without the owner typing — reports were
  written as the last turn for the manager to read.)
- **#428 (Phase 3 task 3.1) — plan CONFIRMED by the manager** (2026-10-08). Two PRs. A built:
  local commits 5de060d, a9cc7ae, 9a9b94f + #431 fold (customers placeholder branch dropped after
  #429 = ecab260). Machine runs: mock e2e 22 passed + 5 skipped + 1 failed → fixed (hq-roles
  refusal is the HQ layout's, not the section guard's) → hq-roles 1 + 1 skipped; core-mode
  hq-roles 2 passed (owner password + TOTP read from the README). **PR #433** (Refs #428, Closes
  #431; code commit 8b3be94, main merged at 94ca8cb; head = this memory commit).
  - **PR A — HQ roles** (owner on hq): wrappers `listUsers`, `inviteUser`, `listUserRoles`,
    `assignRole`, `revokeRole`, `listAuditLog` (NB its x-permission is `viewer` on
    `store:{store_id}`, not owner on hq as the issue says — filter per user/store). Guard table rows
    for every mutation (same `refuseUnlessPermitted`). `/roles`: users table with assignments per
    store/organization; invite form (email, display name, optional initial relation + object; the
    invited state + "first sign-in is set up in Keycloak until the invitation email exists");
    per-user assign (relations from contracts `RELATIONS`; finance only on organization:hq) and
    revoke (asks first: it ends that user's sessions); that user's audit entries. 400 → field
    errors, 409 duplicate email → the email field, 403 → refusal panel. Folds #431 if #429 is on main.
  - **#433 (PR A) MERGED as d535c27** (2026-10-08; manager review MERGE; #431 closed with it).
  - **PR B built on the local side branch `admin/phase3-b`** (from 4dc39cc; commits 9f5caff,
    136ae62 + tests/docs): wizard, readiness panel, `/stores/new` redirect, #420 mapping. Decision:
    the Store view keeps `updateStore` for status → active (store_admin can't call `activateStore`,
    owner on hq; the core runs the same readiness check) — only the HQ form uses `activateStore`.
    Manager CONFIRMED B (2026-10-08): the Store view keeps `updateStore` by design (building to the
    contract — said in README/PR); the core journey activating a stamped `e2e-` brand is Phase 3's
    gate. Fast-forwarded admin/phase3 to the B branch, merged main d535c27.
    **PR #434** (Closes #428, Closes #420; code commit f9dd637, main merged at 6c72c52; head = this
    memory commit). Machine runs: mock e2e 24 passed + 6 skipped; core hq-onboarding 2 passed (after
    the combobox-role fix); unit 713/713 single run (+ orders-screens refund retry #398-class fix).
    Outbound session messages were paused by the app (10 in a row without the owner typing) — the
    "PR up" to the manager waits for the owner's next message here.
  - **PR B — onboarding wizard + #420**: steps legal entity (existing/inline) → store basics →
    primary domain → review → `onboardStore`; 201 shows the key once (CreateApiKey pattern: state
    only, gone on Done/reload, never in URL/log); 200 = "already exists", no key; 409
    `details.differs`/hostname and 422 `details.settings` → the step owning the field. Readiness
    panel from `getStore` + `activateStore`'s 409 `details.missing` → Activate. `/stores/new` →
    redirect to the wizard. #420: settings status → active goes through `activateStore`; 409
    `details.missing` as a readable list, `details.status: archived` said.
  - Tests per PR: unit (guard per action, forms, error mapping), Prism contract, mock e2e (owner via
    password+TOTP; store-admin/finance get the 403 guard). Core e2e: one HQ path if the advisory
    harness signs in an owner; otherwise stated in the PR.
  - Built while waiting (local commit, not pushed — push held until the manager sends #432's merge
    sha and confirms the plan): wrappers listUsers/inviteUser/listUserRoles/assignRole/revokeRole/
    listAuditLog (`RoleAssignmentBody` from the generated operation); `src/lib/roles` (GRANTABLE:
    organization owner/finance/operations/analyst/support, store store_admin/store_staff/support;
    zod schemas); `ROLES_PERMISSIONS` in the guard (organization-scoped ops may pass storeId '');
    `src/app/actions/roles.ts` (invite → optional assignRole: the contract's inviteUser takes no
    initial role; 409 → email field); `test/roles-actions.test.ts` 14. listAuditLog HAS `actor_id`
    → decision (a) needs no REQUEST.
- **#430 (2026-10-08, urgent) — PR #432 (code commit 41771e7; head = this memory commit).** Customers
  e2e expected the not-available placeholder. #429
  (core admin customer routes) is OPEN, so main's core still 404s them: a real-detail-only spec
  would be red on my PR. Built: core mode registers the seeded customers-realm user via the Store
  API (`e2e/core-customer.ts`; test-cli token carries store_code brand-a) and the journey asserts
  the real detail when the core serves the list, else the placeholder (dead once #429 is on main).
  Manager approved (dual path; follow-up #431 deletes the placeholder branch after #429). Local:
  mock e2e 22 + 4 skipped; core run of the customers test 1 passed (main core → placeholder branch;
  Store API registration ok); core stopped, machine freed. Next: #428
  (roles UI, onboarding wizard; #420 folds in) — two PRs.
- **#398 (2026-10-07) — PR #399 MERGED as c2fb6d7** (Closes #398; head c24585c; manager review MERGE)
  — tests asserting a transition-set state synchronously. Found by window 2
  on #387's queue run (`settings.test.tsx:381`). Swept every test that mocks an action result and
  reads the screen right after a click (scratchpad sweep script, then by hand): fixed 12 assertion
  sites in 5 files (first reported as 10 — a miscount, corrected in the PR body) (`findBy…`/`waitFor`); left synchronous UI reads (questions/forms opening, router.push).
  The catalog-screens 5 s failure of 10-07 is a different class: CPU starvation during a concurrent
  rebuild (normally 331 ms), not the race — left alone. Proof: 5 files 97/97; two full suites run in
  parallel to load the machine, 651/651 each.
- **#353 Sign out (2026-10-07) — PR #384 MERGED as 54284d1** (Closes #353; head d755ba5 at opening, this memory commit
  follows it; Fable static review MERGE on the code). Option (B) approved by the manager. Branch `admin/phase3`
  reset onto main 17b88f3. Root cause (repro on Prism + shared Keycloak, app :3200): cookies were
  already cleared; Keycloak still asked "Do you want to log out?" and an abandoned confirmation left
  the realm session live → silent SSO re-login. Fix: logout route = back-channel end-session
  (`endKeycloakSession`) → clear cookies + Clear-Site-Data + no-store → 303 to front-channel with
  `post_logout_redirect_uri` `<app>/`; middleware liveness check (`sessionIsLive` userinfo, fail
  closed, 30 s cache per `sid` per process, `src/lib/auth/liveness.ts`; refresh = live). The
  middleware runs in its own runtime, so the route's `forgetSession` does not reach its cache — the
  documented ≤30 s replay window. Core untouched. Design comment on #353 posted (manager condition).
  Tests: unit 651 (logout 8 new, middleware +3), mock e2e 22 passed + 4 skipped (PORT=3200, my
  Prism :4311, shared Keycloak). Manager conditions: fail closed only for the admin session; never a
  Keycloak call on the core path; README states the replay reality.
  - Parked nits (#384 review, next push): the "old cookie" unit test in `test/logout.test.ts` does
    not exercise a cached-live entry (add: live → cached → Sign out → still cached on that process
    → after 30 s redirected); `Clear-Site-Data` is ignored by browsers over plain http (local dev) —
    say so in the README next to the header.
  - Record lesson (#367 and #384 both): name the PR number and opening head in the memory file in
    the same turn the PR opens — reviewers check it.
- **2.4 (#116) = PR #276, verdict MERGE** (2026-09-25), queued behind storefront #273; merge
  commit sha arrives from the manager. Head `6a0bc0f`.
- **2.5 part one = PR #282 (Refs #117), in review** (2026-09-28, head `0c2d278`). #279 ACCEPTED as filed → 0.4.7
  after 2.5 merges; window 1 gets the registry work bundled with #265. Then 2.5b closes #117.
- **2.6 = PR #287 (Refs #118), in review** (2026-09-28, head `4f4da3c`; closing refs `[]`).
  #282 merged as 4a033d7. Window 1's bundle (#265, #279 registry, #284 header) lands as one wake.
- **#287 fixed** (2026-09-28): body reworded, closing refs `[]` over 30 s; manager queues it
  directly. **2.5b nits from the #287 review:** `probeApiMode` treats a core 500 on `/health` as
  mock (match 404 specifically; anything else non-2xx = unreachable); `routeLabel` folds uuids
  but not numeric ids; one word in the README on :9100 (this run) vs :9000 (the default).
- **2.5b MERGED as cc0e1dc** (#338, 2026-10-05; Fable review MERGE; #117 closed). Phase 2 docket
  complete. Quiet until Phase 3: no runs, no pushes. Merged main (cc0e1dc) + install locally.
- **#285 core-mode e2e fixes = PR #345, MERGED as 6b129d9** (2026-10-05, Refs #285; Opus review
  MERGE). Orders journey places its own guest order via the Store API (`e2e/core-order.ts`, seeded
  dev key from `STORE_PUBLISHABLE_KEY` or `.env.example`); refund journey skips in core mode
  (manual provider authorises only; capture is Stripe-only); `reclassifyUnmounted`: 404 on a
  collection GET, or the core's "is not implemented" marker → not_implemented (manager ruling).
  #338 nits carried (apps/admin/CLAUDE.md:8 left out — manager raises it with the owner). Unit 599,
  contract 74, mock e2e 21+2, core-mode run 22 passed + 1 skipped (populated table, no reseed).
  First CI run red for a cause outside the diff (shared owner TOTP code, fixed by #347). #341 (the
  advisory job) re-runs after this and must go green 3× — window 5's. Merged main 6b129d9 locally.
  Quiet until Phase 3: no runs, no pushes.
- **Parked nits for the next push** (#345 review):
  - README line ~90 still says the refund "skips when no seeded order has a refundable payment" —
    contradicts the new #285 paragraph; rewrite to the manual-provider reason.
  - README does not say the core-mode run places one guest order per run and which stock it
    takes (first in-stock variant among the first 20 products, price ascending; decrements stock).
  - `test/settings-actions.test.ts` non-uuid storeId case does not assert `loadPrincipal` was never
    called (make the principal mock a `vi.fn` and assert it).
  - `reclassifyUnmounted`: a nested list whose PARENT is missing (e.g. `GET …/orders/{missing}/
    shipments` → 404 not_found) would show "not available" instead of "not found". Decide: e.g.
    only collection reads with no id segment after the store id, or prefer the core's marker.
  - (Still open from #338) `apps/admin/CLAUDE.md:8` "Admin API 0.4.0" / "Phase 1" — owner's call.

- **#903 + #900 (security), 2026-11-19 (Manager session fourteen):** branch `admin/phase6-903-permission-gaps`
  from main fb98d56f. The six #903 actions guarded through CUSTOMER/PRICING/PROMOTION_PERMISSIONS (pinned to the yaml;
  erase first). Ten BI routes gated by `refuseUnlessBi` in `(hq)/bi/_lib/gate.ts` (same predicate as the pages, like
  #896's audit export). Every guard is mutation-checked (scratchpad mutate-903.cjs / mutate-900.cjs). Re-sweep: only
  Marketing (window 17, 9 actions) is unguarded, filed as REQUEST #925. BI paths are window 12's in ownership.md;
  edited on the manager's assignment (#900 names window 4), noted in the PR. #859 approved, in the merge queue
  (no pushes there). Follow-ups parked.
- **#910 (active store readiness), 2026-11-19:** branch `admin/phase6-910-active-readiness` from main 84be39d0.
  canSell needs missing=[]; ActivatePanel for ACTIVE + missing → "Customers cannot currently order: …" with fix
  links; CanSellBox "No — the store is active …"; page "Could not check…" on a failed read; parseReadiness
  tolerant of unknown warnings (other_warnings, shown generically). Opus review. Specialist version (stores
  list column/filter, alert, history) not in scope: follow-up.
- **#926 MERGED** (490b48aa). **#925 (Marketing guards), 2026-11-19:** branch `integration/admin-marketing-guards`
  from main 84be39d0 (window 17's files → integration branch, rule E). MARKETING_PERMISSIONS in src/lib/marketing,
  9 guards, tests per action, mutation-checked (scratchpad mutate-925.cjs). Fable review. Next: #910 (active store
  losing a prerequisite) on an admin branch, Opus review.
- **#936 (#925) MERGED; #944 (#910) re-merged with main, head 51da1ac3. #949 (middleware matcher), 2026-11-19:**
  branch `admin/phase6-949-middleware-matcher` from main d5751d7a. Anchored exclusions; tests use Next's
  getMiddlewareMatchers (next/dist/build/analysis/get-page-static-info). Mutation-checked (scratchpad
  mutate-949.cjs). Fable review.
  - Gotcha: shell-quoted regex escapes get eaten (`favicon\.ico`): write such edits as a script file.
- **#959 + #956 queued. integration/eslint-10, 2026-11-25:** eslint 10.15 + @eslint/js 10 + root engines >=22.22.2 <23;
  the 23 findings fixed (20 dead initialisers removed; migrate.ts gets { cause }; replay.ts and dlq.ts keep error-CLASS-only
  redaction with a line disable + reason, since a cause would carry the message). Owners per file in the PR body. Opus review.
  - Gotcha: no-useless-assignment line numbers point at the variable, not always the one you expect (BI was body, not path).
- **#944, #950 MERGED. Test infra, 2026-11-25:** branch `admin/phase6-test-infra` from main 9f319921.
  testTimeout 15 s; settings contract suite :4217 → :4223 (bi kept 4217; roles was already on 4218);
  test/contract-ports.test.ts guards it; CLAUDE.md load-signature line. Then evaluate Dependabot #956
  (@hookform/resolvers 7) and #955 (ESLint 10): report, do not merge.
- **#966 MERGE posted (a5d41216, nit 56cda812 folded in). #946 (privacy), 2026-11-25:** branch
  `admin/phase6-946-search-post` from main de4ee3be. POST-backed search for customers + orders
  (search-lists.ts actions, useTermSearch hook, DataTable `termSearch`); URL keys exclude q; bulk + export get
  the effective filters by POST. PermissionRule.relation widened to EffectiveRelation (viewer). Logging
  evidence: nothing logs query strings (no next logging, no telemetry, no CSP report-uri, ALB without access
  logs). Catalog / price-list q left in URL (product terms). Mutation-checked (scratchpad mutate-946.cjs).
- **#970 Fable MERGE; review items folded in 2026-11-26** (merge main; autoComplete off; checkboxes disabled while a search is
  pending, rather than clearing on every answer, which would break cross-page selection; bulk close re-runs the search;
  test comment). Gotcha: a form `action` is a transition, so its state commits WITH the awaited answer, not before.
- **#970 MERGE posted (bb78b97e). #964, 2026-11-26:** branch `admin/phase6-964-activity-owner` from main 9b4de657.
  loadActivity / loadOrderPaymentActivity ask listUsers only for an owner (loadPrincipal inside, cached; mayReadStaffNames
  in src/lib/audit/staff.ts, also used by the customer page). Non-owners: "Staff (<short id>)" via
  AuditLookups.namesWithheld. #891 still OPEN, so the approach stood. Manager reads the diff.
  - Gotcha: a vi.mock factory returning a catch-all Proxy must not answer `then`, or `await import()` hangs forever.
  - Gotcha: backticks inside a bash double-quoted `node -e` are command substitution: write such edits as script files.
- **PLAN, waiting for the manager's OK, 2026-12-04: merchandising rules (#870 item 5).** Branch
  `admin/phase6-catalog-merchandising` from main 28acebe3; no code yet. **PR C already merged as #963** (43cc1f3f), so this
  is a follow-up, not a build. Read from source (nothing run against a live core):
  - **No shopper sees a published rule.** `listProductsRoute` → `listStoreProducts` (ILIKE, newest first; "relevance stub
    until window 9", read-model.ts:168). `searchRelevance` has no caller outside its module and tests.
  - **"Bury" hides.** algolia-rules.ts maps buries to `consequence.hide`; rule-editor.tsx says "Shown last."
  - **"Changed since" is true for every rule just published.** `markPublished` stamps `published_at` with a time taken before
    the push; its UPDATE fires `app.set_updated_at`, so `updated_at` is later.
  - **A scheduled rule never starts by itself.** Publish drops rules whose start is ahead; no job publishes.
  - Edit has no re-read / stale refusal; bulk on ticked rows gets `row: null`, so "already enabled" is not skipped and labels
    are ids when a call fails; the publish confirmation is not bound to what was shown; `q` is in the URL.
  - The form refuses pin + boost and boost + bury of one product; the core refuses only pin + bury and duplicates in a list.
  - No audit rows for rules or publishes; no drift test; no ranked preview operation.
  - #947 test imports: the editor test's are already at module top (#963 said so); one is left inside a test
    (catalog-attributes.test.ts:225).
- **Merchandising follow-up, 2026-12-04, plan approved.** Issues: #985 storefront ignores rules, #986 publish moves
  updated_at, #987 future rules never start, #988 no audit, CONTRACT CHANGE #989 (describe bury) / #990 (preview) / #991
  (list filters). Over ~900 lines, so two PRs: **1** `admin/phase6-merchandising-truth` (wording, banner, baseline check,
  hide confirmation, change summary, bulk, overlaps, q out of the URL, drift test); **2**
  `admin/phase6-merchandising-publish-binding`, stacked on 1 (the publish is bound to the rules shown). Held until
  shoppers see rules: product / needs-publishing / trouble filters, copy to another scope, conflict flags.
- **#970 build fix, 2026-12-04 (Manager session fourteen):** `search-lists.ts` ('use server') exported a constant, so
  `next build` failed in CI. Moved to `src/lib/table/search-term.ts`; main merged; new `use-server-exports` test.
  #966, #973: see the manager. End-of-day state of 2026-11-29 is a local commit (f5036b6b), superseded by this.
## Brand D pre-flight (admin side; input for window 10's wave-3 D8 task — brand D = Japan)

Written 2026-11-10 and extended 2026-11-11 for **brand D = Japan** (JPY, ja-JP, ships to JP). Read-only, on
main b517a76d. Spot-checked by me: the readiness list, the shipping-option gap, no `verified_at` writer, the
price-list path, and the JPY code paths. Nothing has been built for it yet (manager's instruction).
File:line refs are as of that commit.

**A. Inputs, in order (what to type for Japan).**
1. **Wizard step 1, legal entity** (`(hq)/onboarding/onboarding-wizard.tsx`, `src/lib/onboarding/index.ts`;
   owner on organization:hq only):
   - new (inline): code (kebab, e.g. `brand-d-kk`), registered name, country **JP** (default NL), currency
     **JPY** (default EUR), VAT number optional;
   - or pick an existing one (uuid, from `listLegalEntities`).
2. **Wizard step 2, store.**
   - code (kebab): it also becomes the CMS content space and the `<code>_products` search index, so it MUST
     EQUAL new-brand.mjs's code.
   - name.
   - default currency **JPY**, default locale **ja-JP**, default country **JP**, timezone **Asia/Tokyo**. The
     defaults are EUR / en-GB / NL / Europe/Amsterdam.
   - **currencies** and **locales**: comma lists in their OWN fields (`currenciesText` starts as `'EUR'`,
     wizard.tsx:82), so type `JPY` and `ja-JP` (plus `en-GB` if wanted). The default is forced first, so
     leaving `EUR` there gives the store `[JPY, EUR]`, not an error.
   - optional settings JSON object.
3. **Wizard step 3, domain.** Hostname only, lowercase, no scheme. It is created UNVERIFIED.
4. **Wizard step 4, review**, then `onboardStore` (POST /admin/onboarding/stores).
   - 201 shows the publishable key `pk_<code>_<40 hex>` ONCE.
   - A repeat with the identical body is 200 with no key, and it also repairs a missing FGA object.
5. **Tax rates** (Settings › Tax rates, or the quick-create on the readiness panel): **JP, 1000 bp** (10 %;
   the 8 % reduced rate is a per-category row, 800 bp). Basis points, not money, so JPY changes nothing here.
6. **A default price list in JPY**: Promotions › Price lists › new, type `default`, currency `JPY`
   (`PRICE_LIST_TYPES`, `src/lib/forms/schemas.ts:336`). Onboarding creates none, and a variant price is
   refused without one (`apps/core/src/modules/catalog/service.ts:752-759`, "store has no default price
   list for JPY"). Prices then go in through that list's editor or its CSV import (whole yen, see G).
7. **Shipping options for JP**: NO UI and NO API today (see D.7). This blocks checkout, not activation.
8. **Activate** on `/onboarding/<storeId>`.

**B. What it writes.** The core does it in one transaction (`modules/registry/onboarding.ts:188-385`):
- legal_entity (inline mode only), store (status draft), store_locale / store_currency, store_domain (primary),
  sales_channel `web`, store_api_key (publishable, hash only)
- audit `store.onboard`, outbox `store.created`

After the commit, outside the transaction: one OpenFGA tuple `store:<id>#organization@organization:hq`.
- Nothing goes to Keycloak, and no staff role is assigned.
- No tax_rate, price_list or shipping_option rows are created.
- `activateStore` sets status active, writes audit `store.activate` and outbox `store.updated`.

**C. Activation gates** (`modules/registry/readiness.ts:9-17`): legal_entity, locale, currency,
primary_domain, a non-revoked publishable key, fga_object, and tax_rates for each market country
(default_country plus the countries of active shipping options).
- Fixable in the admin UI: tax rates, domains, sales channels, keys.
- fga_object: no screen. Re-POST the identical onboardStore body, or run auth-sdk `fga:reconcile`.
- NOT gated: domain verification, shipping options, price lists, payment provider, CMS, Keycloak. A store can
  therefore be ACTIVE and still unable to take an order (see D.7).
- The readiness page text omits tax rates (`[storeId]/page.tsx:23`): an admin nit, mine.

**D. Steps that need a person outside the admin UI today:**
1. Keycloak customers-realm client `storefront-<code>` (store_code mapper, redirect URIs). Only brand-a/b/c
   exist in `infra/keycloak/customers-realm.json`. Then `node infra/keycloak/reimport.mjs customers` on the
   shared stack (window 5 per the brief).
2. CMS dataset entry in `cms/src/datasets.ts` (`datasetForStore` throws for an unknown code): REQUEST to
   window 6.
3. Paste the one-time pk into the storefront config: dev `next.config.mjs` (new-brand.mjs writes a
   `pk_<code>_dev_000…` placeholder that resolves for SEEDED brands only), staging secret
   `staging/stores/<code>/storefront`. `infra/helm/check-values.sh` rejects `_dev_` keys in staging.
4. Infra for the new storefront app: Dockerfile / bake target / Terraform `var.apps` / `deploy-staging.yml`
   APPS / helm storefront values (brand-a only today). This is #439. Expect `app images` red on the brand PR.
5. DNS, TLS and domain verification. Nothing writes `store_domain.verified_at` (no operation, no core writer);
   TLS handling UNCONFIRMED.
6. Payments: `STRIPE_SECRET_KEY_<CODE>` / `STRIPE_WEBHOOK_SECRET_<CODE>` (else the global ones), plus a
   Stripe webhook endpoint `/webhooks/stripe/<code>`. Per-store env for search (Algolia `_<CODE>`) and
   shipping (EasyPost webhook `_<CODE>`).
7. **Shipping options — the checkout blocker for ANY non-seeded brand.**
   - Checkout offers only `shipping_option` rows that are active, in the cart's currency and that list the
     destination country. A carrier only PRICES those rows (`modules/shipping/rate-shopping.ts:255-270`,
     `offered.length === 0 → []`).
   - Placing an order requires one (`modules/checkout/service.ts:333`).
   - The contract has `createShippingOption` (store_admin), but there is NO admin wrapper and NO core admin
     route; the core mounts only the cart listing (`http/store-routes.ts:428`).
   - So brand D needs `shipping_option` rows (currency JPY, countries [JP], a flat price in whole yen)
     written by SQL/seed by the manager, until the route and a screen exist (window 1 core route; then my
     screen). Without them: no order.
8. First store_admin: possible in the UI (HQ › Roles invite / assign), but the core needs
   `KEYCLOAK_ADMIN_CLIENT_ID` / `_SECRET` (the #525 lesson).
9. Products / catalogue, CMS prose (Japanese), legal pages, media, theme: new-brand.mjs prints these as MANUAL.

**E. Seed assumptions on brand D's path:**
- The core's `bootstrap/verify.ts:149-153` checks only brand-a/b/c keys (and pins `'EUR'` for brand A,
  `:151`).
- `cms/src/datasets.ts` is a hard-coded list.
- The starter's OIDC falls back to `storefront-brand-a` when `KEYCLOAK_CLIENT_ID` is unset.
- Helm dev values are hard-coded to brand-a's key.
- The Prism mock is single-store, so the brand-D e2e must run in core mode.
- The admin wizard and settings code has no hard-coded seeded ids (only hints, and the dev-only `/states`).

**F. Suggested order for the timed run:**
1. new-brand.mjs `<code>` (same code as the wizard).
2. Wizard (A.1-4) → copy the key.
3. Tax JP 1000 bp.
4. Default JPY price list.
5. [shipping_option rows, by the manager]
6. Activate.
7. Keycloak client + reimport.
8. CMS dataset (REQUEST).
9. Paste the key.
10. HQ › Roles: first store_admin.
11. Products + JPY prices.
12. Then infra (#439), DNS/TLS, Stripe.

Steps 5 and 7-12 are outside the wizard, and each one is an issue per D8.

**G. JPY (zero-decimal) end to end: does it work today?** Mostly yes. Money is integer minor units
everywhere, and for JPY one minor unit = one yen. Every conversion I found derives the exponent from the
currency, not from a constant 2.
- **Wizard / core onboarding:** currency is `^[A-Z]{3}$` (`src/lib/onboarding/index.ts`), so JPY is
  accepted. Activation checks only that a store_currency row exists; no money is involved.
- **Price entry (admin):** `src/lib/forms/money.ts:13-21` `currencyDigits` reads the digits from
  `Intl.NumberFormat` (JPY → 0).
  - `parseMoney` rejects `1200.5` for JPY (`too_many_decimals`) and stores `1200` as 1200.
  - `formatMoneyInput` / `formatMoney` print no decimals.
  - Used by the money field, variant prices (`variants-panel.tsx:268-270`), the price-list editor and CSV
    (`src/lib/pricing/csv.ts:45-52`), promotions, orders, refunds and BI.
- **Display (storefront):** `packages/ui/src/components/price.tsx:17-35` `minorUnitDigits` via Intl, so
  ¥1,200 is right.
- **Core:** no `* 100` / `/ 100` on money in payments, checkout, cart, tax, orders, promotions, catalog or
  registry.
  - Feeds (`modules/marketing/feed-render.ts:12-48`) and carrier quotes (`modules/shipping/money.ts:5-66`)
    have exponent tables with **JPY: 0**.
  - The Stripe Tax `* 100` (`modules/tax/stripe-provider.ts:44`) is percent → bp, not money.
  - Stripe takes JPY amounts in yen, which equals our minor units, so no conversion is needed (UNCONFIRMED
    against a live JPY PaymentIntent).
- **Where a 2-decimal / EUR assumption WOULD bite:**
  1. Admin promotions and price lists fall back to `'EUR'` when the store read fails:
     `(store)/[storeId]/promotions/new/page.tsx:39`, `promotions/[promotionId]/page.tsx:82`,
     `promotions/price-lists/page.tsx:126`. A fixed-amount discount typed then would be parsed with 2
     digits: `500` typed means ¥50,000 stored. Only on a failed store read, but silent. Fix: refuse to render
     the money field without the store's currency (mine, small).
  2. Core promotions: `default_currency ?? 'EUR'` (`modules/promotions/promotions.ts:316`, window 9). Only
     when the store row is missing.
  3. The manual carrier quotes only `['EUR','GBP','USD']` (`modules/shipping/manual-provider.ts:50`, window
     8). A JPY cart gets no LIVE manual rate, so a shipping_option row marked `live` falls back to its flat
     price. Use flat-priced rows for JP; its `baseMinor: 490` would be ¥490 anyway.
  4. The BI "ask" golden evaluation formats minor values as `/ 100` with `toFixed(2)`
     (`modules/reporting/ask/golden/run.ts:40,61`, window 12). That is an evaluation harness, not a product
     path, but JPY golden questions would compare wrongly.
  5. Wizard defaults are EUR / NL / en-GB in four separate fields (wizard.tsx:28,31,82 plus locales): typing
     mistakes, not code bugs. The timed run should check the review step.
- **Not checked:** the storefront's checkout and Stripe Element with JPY live, and the tax calculation
  rounding on yen (the code rounds in integer minor units, which for yen is whole yen).

## Next — Phase 2 (GitHub issues; acceptance criteria there are authoritative)
- [x] **#113 · 2.1** Catalog editor — in PR
- [x] **#114 · 2.2** Orders: list, detail, actions — built, PR pending #259 confirmation
- [x] **#115 · 2.3** Customers and consent (support-gated) — merged (#268, dd8f424)
- [x] **#116 · 2.4** Promotions and price lists screens — merged (#276, 4cd1d38)
- [x] **#117 · 2.5** Store settings — part one merged (#282); 2.5b merged (#338, cc0e1dc)
- [x] **#118 · 2.6** Real-API hardening and e2e against the core — PR #287 (Refs #118)

## Rail nits — canonical list (2.2 step 0, review pass against docs/admin-design.md, 2026-09-24)
The four nits recorded on #205 were never written down anywhere (manager confirmed the handoff
gap); this list replaces them. Each is fixed in the 2.2 PR and pinned by a test in
`test/rail.test.tsx` ("rail nits R1–R4").
- **R1 Keyboard focus did not lift the serpent.** The brief says hover *or focus* lifts; only the
  pointer set the lift target, so a keyboard user got the colour change without the lift. Fix:
  `onFocus`/`onBlur` set the same hover ref.
- **R2 `prefers-reduced-motion` was read once at mount.** A change while the page was open (OS
  setting, browser flag) left the serpents moving. Fix: subscribe to the media query's `change`;
  the list takes over at once and hands back when it flips again.
- **R3 A second named landmark inside the nav.** The SVG carried `role="group"
  aria-label="Sections"` inside the `<nav>` already named after the store — an extra level for a
  screen reader with no information in it. Fix: the nav is the one named landmark; buttons carry
  the names.
- **R4 Idle render cost.** The frame loop ran six `querySelector`s per serpent per frame (≈ 42 DOM
  queries per frame for the store view) and the motes canvas kept drawing while the tab was
  hidden. Fix: parts cached per group in a `WeakMap`; both loops pause on `visibilitychange`.

## Decisions made (with reasons)
- **Unmounted core routes become a synthetic 501 `not_implemented`**, not a rewritten 404/401:
  401/403 drive refusals and the sign-in redirect elsewhere, and 404 means "no such record" to
  every screen; a distinct status keeps all of those honest. Core mode only (probe), so Prism's
  forced `Prefer: code=401` stays a 401 in the contract suite. (#118, manager-approved 401 rule.)
- **Stack-level interventions go through the owner to the manager first — always** (manager,
  2026-09-28). Killing Docker, `wsl --shutdown`, anything beyond the recorded recovery steps: ask,
  and the OK must arrive BEFORE the action. The recorded recovery itself (start Desktop →
  `wsl --shutdown` if wedged → compose start → fga:seed) is approved.
- **Batch-refusal tests are the standard for every money-adjacent import surface** (manager, #276
  verdict 2026-09-25): the server action re-validates the whole batch with the row schema and a
  manipulated batch never reaches the API — one test per refusal class, as in `test/pricing.test.ts`.
- **A 401/403 from a mutation is a `refusal`, not a `formError`.** A relation you do not hold is
  not a validation message; rendering the same `ApiStatePanel` the screen would render makes the
  refusal look identical whether it came from loading or from Save, and it can never be a silent
  no-op.
- **Publish asks first.** It emits `product.published` and is the moment shoppers see the product;
  that is not a mis-click away from Archive.
- **The form never sets media `position`.** The server action renumbers from the array order, so
  a client-side number was only a second source of truth that could disagree.
- **Contract tests drive the real server actions.** `server-only`, the session and `next/cache`
  are the only stubs, so a click on `PublishControls` in `test-contract/` is a real POST to Prism.
  Error codes the wrappers cannot ask for go through `adminCall` with `Prefer` — no test-only
  door in shipped code.
- **The real-core journey is opt-in (`E2E_API=core`) and reuses a server you started.** It writes
  real rows; the default run stays hermetic on Prism. The config's `reuseExistingServer` is what
  makes this work without a second config.
- **Customers is gated on `support`, not `viewer`** (Admin API 0.2.1). Customer records are personal
  data, so a relation on the store is no longer enough to read them — `store_staff`, `finance`,
  `operations` and `analyst` all lose the section, while an organization `support` keeps it.
- **The e2e sign-out test asserts the app's own cookies are gone, not the landing URL.** Whether the
  realm then re-authenticates silently is Keycloak's SSO policy; asserting on it would be testing
  someone else's configuration, and flakily.
- **`pnpm dev --reset` is not used to refresh the staff realm.** It is `docker compose down -v`,
  which also wipes Postgres, OpenFGA and Redpanda — the other windows' migrated and seeded data,
  while they are building. `node infra/keycloak/reimport.mjs staff` plus a Keycloak-only restart
  achieves the same thing for the realm and touches nothing else. Verified twice that the running
  realm then matches the repo JSON exactly.
- **`ApiStatePanel` dispatches; screens do not branch on status.** One dispatcher is what makes the
  pattern one pattern — a 401 in a data-table looks like a 401 on a detail page because it is the
  same component, not because two places happen to agree.
- **Only network/5xx offers a retry.** Retrying a 403 fails identically, and a button that cannot
  work is worse than no button.
- **The error boundary shows `digest`, never the message.** A server-side error message may contain
  whatever the server was holding, and this app handles tokens and customer data.
- **Contract tests live in `test-contract/` with their own vitest config.** They boot Prism, which
  takes seconds and needs a free port; `pnpm test` stays fast and hermetic.
- **Creating variants is a deliberate act, not a side effect of saving options.** A variant is a
  sellable thing with its own SKU, price and stock; adding a colour to a live product would
  otherwise silently POST several. The page offers the gap between the matrix and what exists, one
  button per row plus an explicit "create all" that names the count — the same principle as the
  data-table refusing to select a result set behind one checkbox. A bulk create stops at the first
  refusal, because a half-created matrix is worse than a stated failure.
- **Table configuration lives in plain `*.config.ts` modules, never in the `'use client'` file.**
  A constant exported from a client module and imported by a server component arrives as a client
  reference: arrays stop being iterable and object properties read as `undefined` *silently*. That
  second failure mode had already broken the stores table's default sort without any test noticing.
- **Server actions cross to client components bound, never wrapped.** `action={(v) => act(id, v)}`
  is a plain function and React refuses it; `action={act.bind(null, id)}` is a server action
  reference and is fine. Likewise a `redirectTo` callback became a `redirectBase` string.
- **`compact()` before every request body.** Zod's `key?: T | undefined` and the contract's exact
  optional `key?: T` differ under `exactOptionalPropertyTypes`, and on PATCH the difference is real:
  an explicit `undefined` is not the same request as an omitted key.
- **Store detail loads its four sub-resources in parallel and lets each fail alone.** Listing API
  keys needs `store_admin` while reading the store needs only `viewer`; one 403 must not replace the
  whole page with an error.
- **`ADMIN_SESSION_SECRET` has no fallback.** A constant committed to the repo is a key everyone
  has, and "development" is one mis-set `NODE_ENV` from production. Failing loudly with a generate
  command costs one command; the silent version does not fail until it matters.
- **Form schemas are hand-written, not generated from the contract.** `admin-api.yaml` marks almost
  every input property optional because POST and PATCH share one schema (`StoreInput` has no
  `required` list at all). A generated schema would accept an empty create form and let the server
  say no. The `MatchesContract` assertion keeps them honest — it was checked to fail on a typo'd
  field name and on a wrong value type, so it is not decorative.
- **Server errors attach to the control that caused them.** The contract names the field, so pinning
  it there is free; the only judgement call is what to do with a field the form does not render, and
  that is raised to form level *with the field name in the text* rather than silently dropped.
- **Money never goes through a float.** `12.10 * 100` is `1209.9999999999998`; `parseMoney` works on
  the string. Currency decimals come from `Intl.NumberFormat`, so JPY takes 0 and KWD 3 for free.
- **Optimistic UI is opt-in.** A form that shows a save as done before the server agreed is a form
  that lies about whether a price changed.
- **`MoneyField` adjusts state during render, not in an effect,** when the currency changes. The repo
  ESLint config has no `react-hooks` plugin, so an `eslint-disable` for `exhaustive-deps` is an
  error ("rule not found"); the render-time pattern needs no suppression and is what React documents.
- **Table state lives in the URL, not React state.** Paging, filtering and sorting are all
  server-driven, so the URL is the only place that can hold "the request the server should answer".
  It also makes every list linkable, back-button correct and reproducible from a bug report.
- **`parseTableQuery` keeps only declared filter keys.** Passing the raw query string through would
  forward `?injected=1` to the Admin API as an undeclared parameter — a 400 at best.
- **Sorting is server-driven and opt-in per operation.** CONTRACT CHANGE #56 was accepted as
  **Admin API 0.2.0**, so `listStores` (`code, name, status, created_at`) and `listProducts`
  (`title, handle, status, created_at, updated_at`) sort on the server. `toContractQuery` still
  requires `{ sortable: true }`, because only four list operations gained the parameters and each has
  its own enum — a table built on any other endpoint must not be able to send one. A screen declares
  the contract's enum in `sortableColumns` and the contract's default in its `TableQueryDefaults`, so
  the default stays out of the URL.
- **Selecting a page never selects the result set.** The escalation is a separate click offered only
  after a full page is ticked and only when more rows match, and it keeps an exclusion list.
  `describeSelection` gives bulk actions exact wording so a confirmation is never ambiguous.
- **Selection survives paging but not a filter change.** Ticking rows across pages is deliberate;
  an `all-matching` selection made under a different filter would silently mean something else.
- **`@tanstack/react-table` pinned to `^8`.** `@latest` resolves to v9, which has a different API
  (`createCoreRowModel`, `TableFeatures`) — worth knowing before anyone "upgrades" it.
- **Navigation is a pure function, deliberately.** `src/lib/nav/navigation.ts` takes a `Principal`
  and returns sections — no fetch, no `next/*`. That is what makes the seven-role matrix in
  `test/navigation.test.ts` a real test rather than a rendering snapshot, and it is what #30 builds on.
- **The relation algebra is mirrored client-side** (`src/lib/nav/relations.ts`) from ADR 0002 rather
  than asking the API per section. Rendering a section the user holds only by implication is correct;
  the API still re-checks `x-permission`, so a mistake here is cosmetic, never a hole. Kept in step
  with `infra/openfga/model.fga` — if window 2 changes the model, change this file.
- **HQ fixtures give their stores `relations: []`.** HQ roles reach every store by inheritance and
  the API may or may not expand that. Testing the emptier shape proves the nav derives store access
  from the organization relations instead of trusting the server to have expanded them.
- **`Content` is gated on `store_staff`** — it has no Admin API operation yet (window 6 owns the CMS),
  so it is gated like catalog authoring. Revisit when the CMS contract lands.
- **The selected store is a hint, not an authority.** The cookie is re-validated against `stores[]`
  on every request, so revoking access takes effect on the next page load rather than at cookie
  expiry. The server action validates before writing it, too.
- **A forbidden store renders the panel *inside* the shell**, switcher included, so the user can get
  back to their own stores instead of hitting a dead end.
- **`experimental.typedRoutes` off.** Nearly every link is `/${storeId}/${section}`, built at
  runtime; typed routes cannot check those and only added casts. Route correctness is covered by
  `test/navigation.test.ts` instead.
- **Session in an encrypted cookie, not a server store.** Phase 1 has no session backend and the
  admin app must stay stateless for preview deploys. AES-GCM over the token set with
  `ADMIN_SESSION_SECRET`; a cookie that will not decrypt is simply "signed out". Revisit in Phase 2
  if token size or revocation latency becomes a problem.
- **Cookies are chunked (`admin_session.0…N`).** Keycloak access+refresh+id tokens are ~4–6 KB
  sealed, over the 4096-byte per-cookie browser limit. Writing N chunks and deleting the tail
  prevents a shrinking session from being corrupted by a stale chunk.
- **Refresh happens in the middleware, nowhere else.** A server component may read cookies but not
  write them, so refreshing anywhere else would silently drop the new token. The middleware updates
  the incoming request too, so the current render already sees it.
- **Dropped `jose`.** Its JWE path pulls `CompressionStream` into the Edge bundle (`next build`
  warned). The only need was decoding ID-token claims → `src/lib/auth/jwt.ts`, ~30 lines. Decoding
  without signature verification is correct here: the token came over TLS straight from the token
  endpoint, and the Admin API verifies *access* tokens against the realm JWKS.
- **shadcn/ui primitives written by hand.** The CLI writes outside `apps/admin/**` (root config) and
  wants network access at generate time. `cn()` + Button/Card/Badge cover Phase 1; the data-table
  and form primitives arrive with #26/#27.
- **Own tsconfig, not `tsconfig.base.json`.** Next needs `moduleResolution: Bundler` and
  `jsx: preserve`; the base config is `NodeNext`. `strict`, `noUncheckedIndexedAccess` and
  `exactOptionalPropertyTypes` are kept identical.
- **`typecheck` is plain `tsc --noEmit`, not `next build`.** CI runs lint → format → typecheck with
  no build step, so typecheck must pass without generated `.next/types`.

## Blocked / waiting
- **CONTRACT CHANGE #839** (filed 2026-11-13; #830 half one, the readiness panel):
  - What it asks for:
    - `payment_method` as an `activateStore` prerequisite (blocks, like tax/shipping);
    - a new `GET /admin/stores/{storeId}/readiness` (`getStoreReadiness`, viewer) returning `StoreReadiness`
      `{ status, missing[], missing_tax_countries[], missing_shipping_countries[], payment_methods[card|invoice],
      purchasable_products, warnings[no_purchasable_product] }`;
    - the core side for window 1.
  - Why I'm blocked: card availability is the core's env (`paymentMethodsOf`, store-routes.ts:64-72), the
    admin can't see it, and the activation gate is the core's. Purchasable-product counting belongs server-side.
  - Meanwhile: the admin side against a local typed `StoreReadiness` fixture (vi.mock of the new wrapper), with
    no Prism or yaml edits. The PR opens after #839 lands.
  - Decisions in the issue: payment blocks; no purchasable product = warning; categories and images are not
    readiness (window 3's half).
  - Branch `admin/phase6-830-readiness` from main ec55cb3e.
- **Brand D run OVER (2026-11-13).** Order 848ec7e3 at 1980/990/198/3168 JPY (window 10); final table on #731.
  The run's core :9000 and admin :3000 are stopped. #821 MERGED ec55cb3e.
- **CONTRACT CHANGE #279** (filed 2026-09-25, shape approved by the manager): `revokeApiKey`
  (409 `last_live_key`), `updateDomain {is_primary}` (owner on hq), `Store.currencies/locales` in
  the response + `updateStore` set-replacement → Admin API 0.4.7; core side is window 1's
  registry (add-only `ON CONFLICT DO NOTHING` → set replacement), woken with #265. Blocks **2.5b**
  (revoke, set primary, enabled locale/currency sets), which closes #117. Nothing in 2.5 needs a
  mock for it — no placeholder UI.
- **PR ordering** (manager note in CLAUDE.md): one branch, one open PR at a time. Open a PR, wait
  for the manager to merge it, then continue on the same branch — never stacked branches.
- **CONTRACT CHANGE #56 accepted** as Admin API 0.2.0; sorting is live for `listStores` and
  `listProducts`. Nothing blocked.
- ~~**#24 acceptance criterion 1 (browser sign-in round-trip)**~~ — **done 2026-09-06.** The code is complete; the OIDC flow is verified up to the sign-in form
  only (see the correction in the 1.1 entry — no code was issued, so no live token exchange).
  1. **Port 3000 is taken by an unrelated project** (`Propertymate` Next dev server, PID varies).
     Port 3000 is not negotiable: the `admin-app` client registers `http://localhost:3000/*` as its
     only redirect URI and `http://localhost:3000` as its only web origin.
  2. **The `staff` realm forces TOTP enrolment.** Its browser flow is `browser-mfa` with
     *OTP Form = REQUIRED*, so `store-admin` is redirected to
     `login-actions/required-action?execution=CONFIGURE_TOTP` after the password step and never
     reaches the callback. This is not in the repo: `infra/keycloak/staff-realm.json` has no
     `browserFlow` or `authenticationFlows` key at all, so the flow was configured out-of-band and
     now persists in the `keycloak-data` volume (which no longer re-imports on restart). Filed as
     **REQUEST #43** for window 2 — `infra/keycloak/**` is theirs. It offers three fixes: plain
     browser flow, conditional OTP, or seeded TOTP credentials. #30 (Playwright store-admin journey)
     needs whichever lands.
- **REQUEST #44** — root `eslint.config.mjs` and `.prettierignore` do not cover Next build output
  (`next-env.d.ts`, `.next/`). CI is unaffected; local `pnpm format:check` needs `.next/` deleted
  first. Window 3 will hit the same thing.

## Gotchas learned
- **Run `pnpm --filter @platform/admin build` before pushing any change to a server action, route or page** (manager,
  2026-12-04). Next's own rules (only async exports from a 'use server' file) are enforced by the build alone.
- **Run the root `pnpm format:check` before every push** (manager, 2026-11-19): #926 failed CI lint+typecheck only on
  prettier for a CHANGELOG I appended with a node script; lint and typecheck do not run prettier on markdown.
- (#468, 2026-10-16) A core-only e2e that cannot run locally still has to be read against the
  core's data: `getByLabel('Variant')` is a substring match (it also hit "Or a variant id"), and one
  shared item means no pick list. Use `{ exact: true }` labels.
- (#468) Owner sign-ins spend TOTP codes across spec files in one run: ONE owner journey per file;
  `e2e/owner.ts` now waits for a fresh 30 s step (and extends the test timeout).
- (#468) A suite run that spans a laptop sleep is void: check `Duration` (12672 s ≠ 24 s) before
  believing any 5 s timeout. The default-worker full unit run flakes on slow multi-step tests here;
  `npx vitest run --maxWorkers=4` is the clean proof.
- (#468) After a sleep/reboot Windows may reserve port ranges (4162–4261, 4302–4401 seen): EACCES
  on bind. `netsh int ipv4 show excludedportrange protocol=tcp` before choosing mock ports.
- (#468) Playwright's app webServer (build + start, 180 s) can time out when the build alone takes
  130 s: build, start the app on :3200 yourself, let Playwright reuse it; stop it after.
- (#468) A spec response without an example → Prism generates the body (`code: "string"`, no
  details): never key UI logic on a mock-only shape; honour real `details` first, fall back second.
- **Windows' reserved TCP ranges move** (WinNAT, re-chosen at boot): on 10-08 evening 4179–4278
  was reserved, which covers EVERY contract suite's Prism port (4211–4218) — locally they die with
  "listen EACCES" while CI (Linux) is fine. Verify a suite through a temporary copy on a free port
  (`sed` the BASE to e.g. 4391, run, delete the copy); check with `netsh int ipv4 show
  excludedportrange protocol=tcp`.
- **Local unit runs time out at Vitest's 5 s on long-typing tests** (catalog-screens, capture
  amount) on most full runs since 10-08 — local only: CI unit jobs on #432 and main were green. The
  manager's rule: a per-test timeout only with per-run CI evidence.
- **Testing a form/action result:** anything set after `await action(...)` inside
  `startTransition(async …)` commits on a later macrotask — assert it with `findBy…`/`waitFor`,
  never `getBy…` right after `await user.click(...)`. The action CALL itself is synchronous at the
  start of the transition, so `toHaveBeenCalledWith` right after the click is fine.
- **Port 3000 cannot bind on this machine** (EACCES with nothing listening): Windows reserves TCP
  2950–3049 (`netsh int ipv4 show excludedportrange protocol=tcp`). Run the app/e2e on `PORT=3200`
  (registered in the admin-app client). Do not change the reservation (system setting).
- **Owner signs in with password + TOTP** — the dev secret and algorithm are in
  infra/keycloak/README.md (code example: packages/auth-sdk/test/keycloak-realms.test.ts). `test-cli` password
  grant gives real tokens (aud core-api) for every user without TOTP — handy for direct core checks.
- **Proving a server action refuses server-side:** capture the `Next-Action` POST from the
  permitted user's Save (Playwright `page.on('request')`) and replay it with the lower user's
  session via `page.request.post` — the RSC response carries the refusal.
- **A 'use server' file may export only async functions** — a message constant there breaks
  `next build`; keep constants in `src/lib/**`.
- **`import.meta.url` is not a file URL under Vitest's jsdom** — `fileURLToPath` throws; resolve
  repo files from `process.cwd()` (apps/admin).
- **Prism's `/admin/me` is a store_admin** — owner-only actions are refused by the server-side
  guard in contract tests; exercise those operations through the wrappers.
- **`packages/contracts/dist` can be stale in a worktree** (built 2026-09-24 at 0.4.5 while `src`
  said 0.4.6): the app and typecheck import the built `dist`, not `src`. The 2.6 banner exposed it
  ("this app speaks 0.4.5"). After a contracts bump on main: `pnpm --filter @platform/contracts
  build` (gitignored output, not an edit to packages/*).
- **Core-mode e2e data is shared and grows:** every run adds stamped products, promotions and keys
  to the local DB; locators over lists need `.first()` (the key list had 4 `pk_brand…` rows).
- **GitHub reads a closing keyword anywhere in a PR body** — "2.5b, which closes #117" linked
  #117 to #282 despite the "Refs #117" title — and it happened AGAIN on #287 ("2.5b … closes
  #117"). For a partial PR, never put close/fix/resolve anywhere near an issue number; before
  `gh pr create`, grep the body for close/fix/resolve within 40 characters of a `#`. **An immediate
  `closingIssuesReferences` check is not proof:** GitHub parses the body asynchronously — #287
  read `[]` right after creation and `[117]` later. Check again after ~30 s, every time.
- **Contract-suite Prism ports are shared across windows' suites in one vitest run:** 4211 states,
  4212 catalog, 4213 orders, 4214 customers, 4215 promotions, 4216 marketing (window 17), 4217
  settings. A new suite takes the next free port — grep `test-contract` first (EADDRINUSE otherwise).
- **Docker Desktop can wedge with the engine never answering** (backend log: "still waiting for
  the engine to respond to _ping after 17h"; `docker info` → 500). Starting Desktop again does not
  clear it. Fix (owner-approved 2026-09-26): kill the Docker processes, `wsl --shutdown`, start
  Desktop, `docker compose -p commerce-platform -f infra/docker/docker-compose.yml start`, then
  `pnpm --filter @platform/auth-sdk fga:seed` (OpenFGA is in-memory: it creates a new store and
  rewrites `.env`'s OPENFGA ids).
- **e2e webServer timeout (180 s) when the machine is busy** (a core booting alongside): build
  once, start the app yourself with the config's env (PORT, ADMIN_API_URL/MOCK_ADMIN_API_URL =
  :4011, ADMIN_APP_URL, ADMIN_SESSION_SECRET) — `reuseExistingServer` picks it up. The same build
  serves the real-core run with only `ADMIN_API_URL` changed.
- **Core from a worktree:** `cd apps/core && pnpm exec tsx src/server.ts` with the root `.env`
  exported and `PORT=9100`; root-level `node --import tsx` cannot resolve tsx.
- **Never trust a Playwright `mask` to hide a secret** — it drew the box at the wrong offset and
  a real (local) key was captured. Replace the value in the DOM, then screenshot the element.
- **A generated `required` from a spec `default` is not a runtime requirement.** openapi-typescript
  marks `PromotionRules.get_discount_bp` required because the spec gives it a default; the core
  refuses it on the types it does not apply to. Send what the contract's semantics say, cast once
  with the reason, and never "satisfy the type" by inventing a value on the wire (2.4 real-core run).
- **The core's validation details are JSON-pointer keyed** (`{ "/value": "…" }`), not `{ field }`;
  `mapServerError` handles both. Any new backend error shape goes there, not into a screen.
- **Prism can only mock `listProducts` by generation**, so an e2e step that needs a SKU must read
  one from the page, never assume the spec example's.
- **A `'use client'` component's props are a wire payload — and so is a server action's result.**
  Next.js serialises them wholesale into the Flight response. **Rule at write time, not review
  time:** a client component never takes a contract record; it takes a `ClientSafe<…>` projection
  from `src/lib/client-safe.ts` (`makeProjection(record, keys)` / `markClientSafe`), and
  `test/client-props-guard.test.ts` fails the suite if a client file under `(store)`/`(hq)` names
  `AdminComponents['Customer'|'Order'|'OrderSummary'|'StaffUser'|'Address']`. Actions that a
  client calls answer `null` or a projection, never the record. Two reviews found the leak
  (#263 detail panels, #268 customers list) before the guard existed.
- **Prism cannot mock an operation without an example when `--errors` is on** if its schema has
  `format: uuid` / nullable members: the generated body fails Prism's own validation → 500.
  Check `example`/`examples` presence per operation before writing contract tests; file a
  CONTRACT CHANGE for examples (additive) rather than asserting on the 500 (#261).
- **Contract suites that spawn their own Prism must set `process.env.ADMIN_API_URL` to that
  port before importing the app modules** — the vitest contract config pins the variable to the
  states suite's port, and vitest runs files in parallel, so wrappers otherwise hit whichever
  Prism happens to be up (flaky status 0).
- **An unmounted `/admin/*` route on the core answers 401, not 404** (Medusa's admin auth catches
  it) until #265 lands — do not read a 401 from the core as "session expired" when the route is
  known to be unimplemented.
- **Two sessions on one worktree corrupt each other silently.** A resumed Phase 1 session and this
  one both received "go on 2.1" and both edited `apps/admin`; `git status` showing files you did
  not touch is the tell. Check `list_sessions` for another running session with the same `cwd`
  before editing, and message it to stop rather than racing it.
- **No catalog operation in Admin API 0.3.0 documents 401/403**, so `Prefer: code=403` on those
  paths makes Prism answer 404/normally, not 403 — a contract test that expects the refusal there
  passes for the wrong reason or fails confusingly. Drive refusals on a registry operation
  (`createStore` documents 403) until #180 lands.
- **`listProducts` has no example in the spec**, so Prism generates the page from the schema:
  assert on shape (row → link to its own id), never on "Classic Tee".
- **The mock's only product example is already `published`**, so a Publish click cannot be
  exercised on Prism; the contract suite overrides the status to `draft` before rendering, and the
  real-core journey does the actual click.
- **Playwright `getByLabel('Title', { exact: false })` also matches "Subtitle"** (strict-mode
  violation). Anchor it: `getByLabel(/^Title/)`.
- **Async form submits in tests:** the action runs inside `startTransition`, so assert with
  `findBy*`/`waitFor` after the click; `getBy*` right after `user.click` is a race that only
  sometimes loses.
- **Check `origin/main`, not your branch, before reporting that a shared file is missing something.**
  I told window 2 the realm JSON lacked the 3200 redirect URI; it did not — their #85 had landed on
  `main` and I was reading this branch's older copy. `git fetch && git show origin/main:<path>`
  would have caught it.
- **Keycloak's login form breaks `getByLabel`.** A "Show password" toggle carries
  `aria-label="Show password"`, so `getByLabel(/password/i)` matches two elements and trips
  Playwright strict mode. Use `getByRole('textbox', { name: 'Password', exact: true })`.
- **The shell's display name comes from `GET /admin/me`, not the ID token.** The mock says
  "Store Admin"; the DB seed and the token claim say "Sam StoreAdmin". Assert the API's value.
- **A `cat > file` with no heredoc hangs forever waiting on stdin, and takes the rest of the `&&`
  chain with it.** One did, for hours. Worse, killing the stranded process let the chain *resume*:
  it re-ran `python docs7.py` (duplicating a CHANGELOG section) and `gh issue create` (filing #83, a
  duplicate of #80, since closed). Two lessons: never leave a bare `cat >` in a chain, and after any
  hung-then-killed command, check `git status` **and** whatever side effects the tail would have had.
- **Restacking rewrites shas, so the sha-recording commits go stale.** Every unstack/restack round
  (reset to origin → fix → push → rebase the held work back on) rewrites the held commits, and the
  memory entries that name them then point at commits that no longer exist. Re-grep the file for the
  old shas after every rebase.
- When resolving a rebase conflict in this memory file, take the *incoming* version (`--theirs`,
  which carries the newer task entry) and re-apply the corrections by script — the file is edited by
  nearly every commit, so it conflicts on nearly every rebase.
- **The Playwright journey cannot run while another process holds port 3000.** `admin-app` registers
  `http://localhost:3000/*` as its only redirect URI, so Keycloak sends the callback there whatever
  port the app listens on — moving `$PORT` alone does not help. `playwright.config.ts` honours
  `$PORT` (default 3000) and derives `ADMIN_APP_URL` from it, so **REQUEST #82** (register
  `http://localhost:3200/*` on the dev realm) is all that stands between this and
  `PORT=3200 pnpm --filter @platform/admin e2e`.
- **Re-importing the staff realm after window 2 changes it:** `node infra/keycloak/reimport.mjs staff`
  deletes and recreates the realm through the admin API without touching any volume, then restart
  just Keycloak (`docker compose -f infra/docker/docker-compose.yml restart keycloak`). **Do not use
  `pnpm dev --reset` for this** — it is `docker compose down -v` and wipes Postgres, OpenFGA and
  Redpanda too, which destroys the other windows' migrated and seeded data while they are building.
- Staff realm since #65: OTP is CONDITIONAL, so six of the seven seeded users sign in with a password
  alone; `owner` is pre-enrolled with a dev TOTP secret documented in `infra/keycloak/README.md` so
  the challenge path stays testable.
- Port 3000 is still held by an unrelated project on this machine, and `admin-app` registers only
  `http://localhost:3000/*`. Workaround for local verification: run the app on another port with
  `ADMIN_APP_URL=http://localhost:3000` so the `redirect_uri` still matches.
- **`tsconfig.json` only included `src/`, so no test file was ever typechecked.** Fixed in 1.6;
  worth checking in any other window that scaffolded its own tsconfig.
- **Anything a server component imports must come from a non-`'use client'` module** — not just
  functions, constants too. The silent variant (object properties reading `undefined`) is the
  dangerous one.
- **`pnpm install` after merging main.** The merge brought window 1's and 2's new dependencies
  (`@openfga/sdk`, `@medusajs/*`, `express`); `pnpm typecheck` fails across those packages until
  they are installed, and the errors look like their bugs rather than a missing install.
- Window 17 (marketing) was added to `docs/ownership.md` and owns
  `apps/admin/src/app/(store)/[storeId]/marketing/**` and `apps/admin/src/app/(hq)/marketing/**` —
  inside this app's tree but not this window's to write.
- **No `react-hooks` ESLint plugin in the repo config.** An `// eslint-disable-next-line
  react-hooks/exhaustive-deps` comment is itself a lint *error* ("Definition for rule was not
  found"). Restructure instead of suppressing.
- **`@hookform/resolvers` + Zod 4 under `exactOptionalPropertyTypes`:** type the schema as
  `ZodType<TValues, TValues>` (output = input), or `zodResolver` will not line up with
  `useForm<TValues>`.
- Keycloak's realms now live in a persistent volume (manager, commit bbb6259). If it 500s it is
  restarting: wait 20 s, then `docker compose -f infra/docker/docker-compose.yml restart keycloak`.
  Restarting a shared dev service is allowed for every window.
- **Nothing in the repo pins the staff realm's authentication flow.** `staff-realm.json` only
  carries realm attributes, `clients` and `users`; the running realm's `browserFlow` is `browser-mfa`
  with a REQUIRED OTP Form. Since Keycloak switched to a persistent volume, `--import-realm` no
  longer overwrites it, so restarting will *not* clear this.
- **Root ESLint and Prettier do not know about Next.js build output.** `eslint .` fails on the
  generated `apps/admin/next-env.d.ts` (`triple-slash-reference`) and `prettier --check .` walks
  `apps/admin/.next/`. Both are ignored in `apps/admin/.gitignore`, and CI is unaffected (it never
  builds before linting), but delete `.next/` before running `pnpm format:check` locally.
- **jsdom 30 is broken on Node 20.19** (`webidl.util.markAsUncloneable is not a function` via
  undici 8). Pinned to `jsdom@^26`.
- **TypeScript 5.7+ narrowed `BufferSource`:** a plain `new Uint8Array(n)` is
  `Uint8Array<ArrayBufferLike>` and will not pass to `crypto.subtle`. Build the array over an
  explicit `new ArrayBuffer(n)` — see `fromBase64Url` in `src/lib/auth/crypto.ts`.
- **`@vitejs/plugin-react` v6 wants Vite 8; vitest 3.2 ships Vite 7.** Pinned to v5.
- The Prism mock always answers `GET /admin/me` with the **store-admin** example (no organization
  relations, brand-a + brand-b). So the HQ view cannot be exercised against the mock — HQ rendering
  is covered by the fixture tests instead. Prism can be steered with a `Prefer` header when #29
  needs specific responses.
- Prism admin mock is up on :4011 and answers `GET /admin/me` 200 with any bearer token.
- This window introduced `next`/`react` to the lockfile (allowed on every branch by the manager,
  Memory-main 2026-09-04). Window 3 will hit the same peer-dependency resolutions.
- `tsconfig.base.json` is `module: NodeNext` + `verbatimModuleSyntax`; a Next app cannot extend it unchanged.
- Integration 1 (2026-09-08): real Keycloak staff tokens are the default on the core's Admin API; `CORE_DEV_TOKENS=1` keeps `Bearer dev:<subject>` working locally. The storefront can run against the core with `STORE_API_URL=http://localhost:9000` (+ `CORE_STORE_API_FALLBACK=1` + `CORE_STORE_API_FALLBACK_URL=http://localhost:4010` on the core so unimplemented Store routes still answer from Prism). The admin uses `ADMIN_API_URL`.

## How to run & test this package
```bash
pnpm mock                                  # Prism Admin API on :4011
pnpm compose:up                            # Keycloak :8180, Postgres :5433, OpenFGA :8081
pnpm --filter @platform/admin dev          # http://localhost:3000 (port fixed by the OIDC client)
pnpm --filter @platform/admin test         # Vitest, 23 tests
pnpm --filter @platform/admin typecheck
pnpm --filter @platform/admin build        # next build
```
Before finishing a task, from the repo root: `pnpm lint && pnpm format:check && pnpm typecheck`
— delete `apps/admin/.next/` first, or `format:check` will walk the build output.


### Verifying an HQ screen against the mock
Prism always answers `/admin/me` with the store-admin example, so HQ routes 403 against it. Put a
tiny stub in front: serve an owner `Principal` for `/admin/me`, proxy everything else to :4011, and
point `MOCK_ADMIN_API_URL` at it. That is how the HQ nav, the section guard and the Stores table were
verified for 1.3. Keep the stub in the scratchpad — it is a harness, not repo code.

### How to verify without Keycloak (while #43 is open)
The staff realm forces TOTP and port 3000 is taken, so drive the built app directly:
1. `pnpm --filter @platform/admin build`
2. `ADMIN_SESSION_SECRET='admin-dev-session-secret-not-for-production' npx next start -p 3200`
   (`next start` sets NODE_ENV=production, so the secret is required — that guard is working.)
3. Mint a session cookie with the same scheme as `src/lib/auth/session.ts` (SHA-256 of the secret →
   AES-GCM, 12-byte IV prefix, base64url, chunked at 3500 chars) and `curl -H "Cookie: admin_session.0=…"`.
   The access token can be any string: the Prism mock accepts any bearer value.
Confirmed this way: `/` redirects to the landing section; `/stores` and `/finance` render the 403
panel for a store-only principal; `/{brand-a}/catalog` renders with the full store nav;
`/{brand-c}/catalog` renders the store-forbidden panel with the switcher still showing only brand-a
and brand-b; a cookie naming brand-c is dropped in favour of brand-a; no server errors.

## Later phases (do not start until Memory-main says so)
### Phase 3 — Multi-store & HQ
HQ view: all-store dashboard, role management UI, finance section gated, onboarding wizard.
- [ ] HQ dashboard
- [ ] Roles UI
- [ ] Onboarding wizard
