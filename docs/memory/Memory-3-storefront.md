# Memory 3 — Storefront starter & UI kit

Window: 3 · Key: `storefront` · Branch prefix: `storefront/` · Model: Opus (owner decision 2026-09-04)
Last updated: 2026-11-13 · Contracts: **contracts-v0.4.30** (Store API 0.5.9 has `listProductRecommendations`) · **Manager = "Manager session thirteen"** (twelve stood down 11-13) (message it, never the owner). **#731 DONE (PR #760 = `134022bf`).** **#762 DONE as a finding** (nothing shipped; draft #777 closed; framework script bytes are the floor). **#766 DONE** (PR #781 = `36dc0841`). **#782 DONE** (PR #783 = `1a564824`). **#790/#797 DONE** (PR #793 = `1f27419e`). **#805 (nits) DONE** (`b517a76d`). **Brand D findings IN PROGRESS** (#837 DONE = PR #838 merged `0fc7476c`; #830 DONE = PR #840 merged `79914780`; now the blank-strings sweep, 0.16.5). Phase 6 (#731): **#620 DONE — PR #732 merged = `3404252d`** (2026-11-06; flaky perf-store-example test; issue closed by hand, the keyword did not link). Phase 5: **#609 DONE — PR #727 merged = `0391a388`** (2026-11-05; rails + analytics; brand re-sync filed for window 10). Earlier: #446 (PR #451 = `0ed6b7d`, 2026-10-10) — recorded in local commit `a11a4680`, kept on LOCAL branch `storefront/phase3-local-a11a4680`. Still open: #358's live proof (Stripe keys). Machine NOT mine.

## Identity (does not change)

Owned paths (write):

- `apps/storefront-starter/**`
- `packages/ui/**`
- plus `docs/memory/Memory-3-storefront.md`, `.claude/CLAUDE.local.md`, `pnpm-lock.yaml` (allowed by scripts/check-ownership.sh)

Reads:

- packages/contracts (mock API, types from `@platform/contracts/store`)
- design tokens export

Never touches:

- apps/core
- apps/admin
- cms/ schemas

## Mission — Phase 2 (Commerce complete, brand 1 live)

Storefront polish for real API, SEO, structured data, sitemap, performance budget.

Wave C — starts when cms 2.2 and core 2.2 have merged.

## Done

- [x] **1.1 (#17) `packages/ui`: tokens, primitives, ThemeProvider** — commit `3306861`, PR #39.
      `defaultTokens` → `--ui-*` CSS variables; `ThemeProvider` (+ `parseTheme`, `mergeTokens`,
      `tokensToCssVars`, `cssVarName`); `Button`, `Input`, `Select`, `Card` family, `Dialog` (focus
      trap) + `DialogFooter`, `Badge`, `Price` (+ `formatMoney`, `minorUnitDigits`), `Skeleton`;
      `cn`, `variants`; `@platform/ui/preset` Tailwind preset. 35 Vitest tests green, typecheck,
      lint and prettier clean, `pnpm --filter @platform/ui build` emits dist/.

- [x] **1.2 (#18) Starter app skeleton, typed Store API client, brand override pattern** — commit `7b0a75f`
      (+ `b04a605`, `fba1cd4`, `80832fd`). Merged into main on 2026-09-05 **inside PR #39**, not as its own
      PR — see the worktree gotcha below. Issue #18 auto-closed by the commit trailer.
      Next 15 App Router on :3100 (React 19, Tailwind 3 via the kit preset); route groups `(shop)`
      `/` `/products`, `(checkout)` `/cart` `/checkout` with its own funnel chrome, `(account)`
      `/account`, `(content)` `/pages/[slug]` placeholder, plus `not-found`. Root layout resolves
      `store.theme` + `brandTokens` through `ThemeProvider` on `<body>`. `src/lib/store-api/` covers
      every Store API operation. Verified live against `pnpm mock`: `/` renders **Brand A** and its
      theme colour `#1E40AF` reaches `--ui-color-primary`; all routes 200, unknown route 404;
      `next build` green offline. 16 app tests + 37 kit tests.

- [x] **1.3 (#19) PLP + PDP against the mock, images via next/image** — commit `f5cb924`, PR #64.
      `/products` (search, category, sort, pagination) and `/categories/[handle]` share one
      `ProductListView`; `/products/[handle]` renders gallery, breadcrumb, description, tags and the
      `VariantPicker`. `src/lib/catalog.ts` (tagged reads + query parsing) and `src/lib/variant.ts`
      (pure resolver). 34 new tests → 50 in the app. **Lighthouse mobile, production build, against
      `pnpm mock`: PLP performance 99–100 (LCP 1.8–2.0 s, TBT 60–80 ms, CLS 0, a11y 100, SEO 91),
      PDP performance 100 (LCP 1.5 s, TBT 60 ms, CLS 0, a11y 100, SEO 100).**

- [x] **1.4 (#20) Cart + checkout steps against the mock** — commit `076d2e7`, PR #66. Cart at `/cart` (line items, quantity, remove); steps
      `/checkout/{address,shipping,payment,review}` with `/checkout` routing to what the cart needs;
      confirmation at `/orders/[orderId]`. All mutations are server actions in `src/lib/actions.ts`.
      `Idempotency-Key` stored as `<cartId>:<key>`. Error mapping for 409 out_of_stock / 402
      payment_failed / 409 cart_completed. Playwright journey green (4 consecutive runs incl. a cold
      build). 23 new unit tests → 72 in the app.

- [x] **1.5 (#21) Account + order history, Keycloak customers realm** — commit `73354a9`, PR #76. OIDC code+PKCE (S256) against realm `customers`, public client
      `storefront-brand-a`; route handlers `/account/{sign-in,callback,sign-out}`; tokens in an
      httpOnly cookie. `/account` = profile + addresses, `/account/orders` = history with `Price`
      and an empty state. `returnTo` restricted to same-site paths. Playwright: sign-in as seeded
      Jane, order `#1000` listed, sign-out ends the SSO session — 6 e2e green, 3 consecutive runs.
      16 new unit tests → 89. **Also REQUEST #68:** `next.config.mjs`, `start` honours `$PORT`,
      new `GET /health`.

- [x] **1.6 (#22) i18n (next-intl) + multi-currency** — commit `126ff6d`, PR #96.
      Locale routing under `src/app/[locale]/` with next-intl 4; catalogues `en-GB`/`de-DE`;
      `hreflang` + per-locale canonical; money formatted in the request locale; currency cookie
      validated against `store.currencies` and fixed on the cart at creation; language/currency
      switchers server-rendered. Route handlers (`/health`, `/auth/*`) stay outside the locale tree.
      35 new unit tests → 124, plus two e2e specs; 8 Playwright specs green.

- [x] **1.7 (#23) Playwright suite + Lighthouse config** — commit `82a1e8a`, PR #97.
      Config and docs only: infra's job (#80/#87) already runs the journeys. `lighthouserc.json`
      with the budgets; REQUEST #84 (conditional Chrome channel); account specs required when `$CI`
      is set. **Measured (2026-09-07, median of 3, mobile, production build):**
      PLP `/en-GB/products` perf **96**, a11y 100, LCP 2.08 s, TBT 187 ms, CLS 0;
      PDP `/en-GB/products/classic-tee` perf **99**, a11y 100, LCP 2.05 s, TBT 30 ms, CLS 0.
      First run was 89/85 — see the client-message fix below.

- [x] **1.8 (#62) UTM / referrer capture into `cart.metadata.attribution`** — commit `8e22664`, PR #101. Captured in the middleware into `sf_attribution` (httpOnly, 30 days); first
      touch never overwritten, last touch updated, no cookie without a marketing signal. Sent at
      `POST /store/carts` and via `PATCH` before `complete`. Verified live: campaign landing →
      cookie, second campaign → `last` only, ordinary visit → no cookie; Prism accepts the body on
      both endpoints (201/200). 20 new unit tests → 157. **CONTRACT CHANGE #100 filed:** `metadata`
      is absent from contracts-v0.1 entirely, contrary to the issue's premise.

- [x] **Follow-up to #100** — the local `metadata` type extension in `src/lib/cart.ts` is deleted;
      the bodies now come straight from the contract (Store API 0.2.0). `CartMetadata` had to become
      a type alias: the contract declares `metadata` with an index signature, and only a type alias
      gets the implicit index signature that satisfies it. No behaviour change. Commit `b8c613d` —
      it landed **inside PR #101**, which was still open when it was pushed, rather than the separate
      small PR the manager asked for: one branch means one open PR.

- [x] **2.1 (#109) Real Store API wiring** — commit `016d056`, **PR #204 merged** (merge commit
      `f6ac558`, 2026-09-09). Closes #102; folds in REQUEST #169 (`9cb3204`, `@platform/ui` 0.3.0),
      REQUEST #178 (`a52e635`) and #167's documentation lines (`f050020`) as three self-contained
      commits in the same PR. All 12 CI checks green, Playwright included.
      The core is the default backend (`STORE_API_URL` wins, `MOCK_API_URL` selects Prism, the
      unconfigured default moved from the mock to `http://localhost:9000`). `currency` (Store API
      0.3.0) is sent on `listProducts`/`getProduct` from the reconciled currency cookie, so PLP/PDP
      prices follow the switcher. Error mapping gained 401 `unauthorized` /
      `invalid_publishable_key` / `forbidden` and 409 `conflict`. `picsum.photos` allowed in
      `remotePatterns` scoped to `/seed/**`. The Playwright journey is data-independent.
      213 app tests (15 files) + 47 kit tests green; lint, typecheck, format, `next build` green.
      **Not verified: the e2e run against the core** — see In progress and #203.

- [x] **2.2 (#110) SEO: metadata, structured data, sitemap, canonical/hreflang** — commit
      `9192ac4`, **PR #254 merged** (merge commit `0184334`, 2026-09-21); closes #110 and #199.
      Three commits: `50c2b2c` CSP (#199), `9192ac4` the task, `e812908` the `form-action` fix for
      sign-out that CI's account e2e caught. (This entry first said `1c17497` — see the gotcha on
      amending a commit to record its own SHA.)
      `src/brand/config.ts` (new, **fourth brand-override layer — announced to window 10**) holds
      the static identity so root metadata never awaits `GET /store`. `src/lib/seo.ts` is the pure
      core: `alternatesFor` (canonical + `hreflang` + `x-default`), `canonicalFor`, `productJsonLd`
      (one `Offer` per variant), `breadcrumbJsonLd`, `organizationJsonLd`, the sitemap paging maths.
      `/sitemap.xml` is a hand-written index over Next's `/sitemap/<n>.xml` pages; `/robots.txt`
      refuses everything outside production. PDP gains `Product` + `BreadcrumbList` JSON-LD and an
      `next/og` share card; home gains `Organization`. CSP imports `EMBED_HOSTS` from
      `@platform/cms` so it cannot drift from window 6's Studio validation.
      292 app tests (21 files) + 47 kit tests; lint, typecheck, format, `next build`, Playwright
      (5 passed / 4 skipped — Keycloak not running locally) and Lighthouse all green.

- [x] **2.3 (#111) Performance budget in CI and image pipeline** — commit `a77fd86`, **PR #256
      merged** (merge commit `009e250`, 2026-09-24). Two further commits in it fixed defects that
      existed only in a built image: `5d64315` (CSP per request in the middleware — sign-out was
      blocked in every deployed image) and `cb30ed5` (robots.txt per request, indexing opt-in).
      `pnpm --filter @platform/storefront-starter perf`: production build against the mock, bundle
      budget, `next start`, Lighthouse CI, server always stopped, one exit code, both gates always
      run. **Proven both ways:** PDP bundle budget 100 kB → exit 1, LCP budget 100 ms → exit 1 (a
      real measurement failure, ~2 050 ms), restored → exit 0, via both `pnpm perf` and plain
      `node scripts/perf.mjs`. `bundle-budget.json` + `scripts/bundle-budget.mjs` (no dependency):
      home 130.5, PLP 136.0, PDP 139.0, cart 139.5 kB, budgets measured + ~5 kB. `ProductImage` is
      the image-CDN seam; `@platform/ui/image-loader` subpath (kit 0.4.0). Fonts and third-party
      scripts: a documented zero budget the CSP enforces. **Also fixes two defects in 2.2 that exist
      only in a built image** (see Decisions): the CSP moved to the middleware, robots.txt is per
      request and opt-in. REQUEST to window 5 filed with the PR (perf job + Helm values).
      312 app tests (24 files) + 47 kit tests; lint, typecheck, format, `next build`, e2e green.

- [x] **2.4 (#112) Marketing hooks: referral landing, review display, feed-friendly PDP data** —
      PR pending (SHAs go in the next commit). **Closes Phase 2 for this window.**
      `/r/{code}` outside `[locale]` and excluded from the middleware matcher: records the code as a
      marketing touch through the same `readTouch`/`mergeAttribution` path as `?ref=`, so it reaches
      the order as `cart.metadata.attribution.*.ref` with no contract change. Code and `?to=` both
      narrowed (`src/lib/referral.ts`); 302 so the hop is never cached. PDP review block
      (`src/lib/reviews.ts`, `src/components/product-reviews.tsx`) renders nothing without data,
      states the rating as text with the stars `aria-hidden`, `<time datetime>` per review; reviews
      read from `product.attributes.reviews` until **CONTRACT CHANGE #270** lands. Window 6's
      `HomeContent` mounted on `/` (REQUEST #178) so campaign embeds reach the shop. Feed data (GTIN,
      brand, per-variant availability) already shipped in 2.2's JSON-LD. Plus the three #256 review
      nits — see Decisions. 339 app tests (26 files) + 47 kit tests; lint, typecheck, format,
      `next build`, `perf`, and the new `/r/` e2e (3 specs) green.

- [x] **#274 Page metadata in `<head>` for every user agent** — commits `e78a1a5` (priceString
      nit), `dca3201` (the fix), `865ce22` (SEO budget 95); **PR #299 merged** (merge commit
      `39e7321`, 2026-10-02). `htmlLimitedBots: /.*/` in `next.config.mjs`; the middleware gives a
      request with no `User-Agent` a placeholder one, because Next never consults the pattern for
      it. `e2e/seo-head.spec.ts` asserts byte offsets on raw responses; `test/seo-head.test.ts` pins
      the pattern. Evidence, against the Docker mock on 127.0.0.1:4010: e2e 40/40 red on the old
      config and 40 passed with the fix; Lighthouse SEO 100/92/92 → 100/100/100 on PLP and PDP,
      performance 99–100 both ways; probe 60/60 rows in `<head>`, warm first byte 9–16 ms (before:
      10–24 ms). The reviewer rebuilt the branch and reproduced all of it. **Named gap, still open:
      a content route answering 200 was never probed** — no Sanity dataset exists anywhere.
      JSON-LD stays in `<body>` on purpose. **The 95 gate shipped in this PR did not guard the fix**
      — see the LHCI gotcha; corrected in the #286/#278 PR.

- [x] **#286 + #278, with the rider from #299's review** — commits `09e5cac`, `33e48f3`; **PR #305
      merged** (merge commit `cf25d16`, 2026-10-02). #286: `StoreFacts`
      (`src/components/store-facts.tsx`), one padded `Card` per fact, `dl > div > dt/dd`;
      `test/store-facts.test.ts` asserts the rendered structure. #278: `mergeSlots` exported and
      tested with fixtures; starter-only assertions in `test/starter-defaults.test.ts` under
      `describe.runIf(package name is the starter's)` — the reviewer saw it skip in a clone. Rider:
      `categories:seo` uses `aggregationMethod: "pessimistic"` (the 95 gate from #299 passed the
      broken build on its best run; now RED on the pre-#299 config, `found: 0.92, all values: 1,
      0.92, 0.92`); empty `User-Agent` case in `e2e/seo-head.spec.ts`; "median of three" texts
      corrected. **Performance, accessibility, LCP and CLS stay on LHCI's default (best run)** —
      manager's ruling 2026-10-02; `ci.yml`'s wording is routed to window 5.

- [x] **#302 Sitemap origin baked at build** — commits `6beef05`, `5cc8854`, `9a0cc3a`, `990cbaf`;
      **PR #309 merged** (merge commit `2f7ff9e`, 2026-10-02) after one BLOCK. Both sitemap routes
      are `force-dynamic` (upstream reads stay cached, ~5 ms per request); `robots.txt` and the
      pages' canonicals were measured and were never affected. `scripts/e2e-server.mjs` builds with
      `SITE_URL=https://build-time.invalid` and starts with the runtime one, and leaves
      `.next/e2e-build.json`; `e2e/runtime-origin.spec.ts` asserts presence, then **equality with
      the expected runtime origin**, then absence of the build host, for sitemap `<loc>`s and
      alternates, the robots `Sitemap:` line and canonicals — and skips with a reason (fails on CI)
      against a build that was not made that way. The e2e server runs with
      `ROBOTS_ALLOW_INDEXING=1`. The BLOCK: my first robots test could not fail (no origin in a
      bare `Disallow: /`) and nothing compared against the expected origin.

- [x] **#304 + #306 The journey asserts the order it placed; honest sort, filter and account
      tests** — commits `1166715`, `f1d1782`, `3f6695a`, `0d0510f`, `f88269a`; **PR #316 merged**
      (merge commit `c50c61e`, 2026-10-02). Hooks in `src/lib/test-hooks.ts` (money in minor units)
      on listing cards, the add-to-cart form, cart/review/confirmation lines, totals, confirmation
      header. `checkout.spec.ts`: product chosen by `data-purchasable` (first of up to 12; fails
      with `Seed stock exhausted — reseed`); lines and total captured at review and required on the
      confirmation, with an order number on the page and the order **id** in the URL; sort/filter
      on results, core-only (skips with the reason on the mock, fails under two products or one
      price); `clickWhenReady` and explicit deadlines for window 10's two flakes. `account.spec.ts`:
      the Prism-only assertions are in a test labelled mock-only.
      **What was actually run, and when:** the final tree (contracts 0.4.8) — lint, typecheck, 383
      unit tests, format, bundle budget; full e2e on the mock 65 passed / 2 skipped; checkout +
      account on the core 10 passed / 1 skipped; five consecutive bounded passes each of the
      journey and the sort test on the core, all green. **The four mutation checks** (confirmation
      quantity +1; no stock; `sort` not sent; `category` not sent) **ran before the rebase onto
      contracts 0.4.8 and before the flake fix, and were not repeated.** The perf gate was not run
      locally (manager: CI's run is enough).
      **Seed stock used on 2026-10-02: nine units of `BRANDA-0036-ONE-SIZE-WHI` (alpine-backpack),
      11 → 2** — plus one unit earlier the same day for the first core run of the spec. Six of the
      nine were agreed; three (orders 1073–1075) were wasted when an interrupted five-pass command
      kept running and the next run overlapped it. The manager tops the seed up before
      Integration 2.

- [x] **#298 Redirects use the configured site origin; `SITE_URL` fails closed** — commits
      `59e3505`, `205d347`, `42ca120`, `0e79a3c` and the memory commits between; **PR #320 merged**
      (merge commit `79b491c`, 2026-10-03) after one draft round. `siteUrl()` is the one definition
      (returns the origin; the localhost default only for `NODE_ENV=development`/`test` and the
      build phase, everything else throws `SiteUrlError`); `src/lib/site-origin.ts`
      (`siteOrigin`, `urlOnThisSite` with both safe-path layers) is used by sign-out, the callback,
      `/r/{code}` and the middleware's attribution; sign-out never fails (no return address, one
      log line). Measured: 15/15 redirect rows on the public origin whatever the headers; no
      attribution cookie for in-shop navigation; route tests 18 red → 20 green. The six riders
      from #316's review, plus the **warm-readiness gate** in `scripts/e2e-server.mjs` (Playwright
      waits on `:<PORT+1000>/`, served only after a page and a chunk answered under 1 s twice) —
      the local `page.goto` timeouts were a cold server under start-up load, settled by CI
      (65/2, 44.1 s), not by the branch. Go-live: production Helm values must set `SITE_URL`
      (#297). Seed stock 2026-10-03: one unit (alpine-backpack 2 → 1, order 1081).

- [x] **#293 The sitemap lists CMS pages, legal pages and live campaigns per locale** — commits
      `910ad1e`, `6c294b2` and the records fix `80a760e`; **PR #322 merged** (merge commit `9617832`,
      2026-10-03) after one BLOCK on records only. `contentEntries()` reads window 6's
      `routedDocuments` per locale through a reader built with `createReader` (never `getCms()`);
      `campaignIsLive` gates campaigns per request; `sitemapUrls()` is the one expansion from paths
      to URLs and both `force-dynamic` routes count it. **Unverified: content in a SERVED sitemap**
      — no Sanity dataset exists anywhere; brand A sees it first on re-sync. Parked nits: "leaves at
      the next revalidation" should say on the next request; README blank line / section; the
      empty-in-empty-out test; the `SLUG` regex drops a slug with a dot.

## In progress

- [ ] **e2e readiness: correct, not fast (manager fourteen 12-22), branch `integration/e2e-readiness` (from main), PR (number in the PR; head = this commit).** Old rule (#298 review, 0e79a3ce): page + chunk each < 1000 ms twice within 120 s; it was a proxy for "the cold first render is done", and on a loaded machine it never came true (window 10: brands C and D could not run). Now: page 200 HTML with lang + a chunk ref, that chunk 200 JavaScript, twice in a row; 60 s per request, 5 min deadline; the failure names each target and its last answer; redirect fails at once. Playwright webServer timeout 900 s (covers next build). Proof on the real starter build (scratchpad ready-proof.mjs): 1.5 s delay proxy + 200 busy procs, old NOT READY at 124.6 s, new READY at 12.2 s; chunk moved away, new NOT READY naming it (Next answers 400). CPU load alone (200 procs on 22 cores) did NOT slow a warm server past 1 s: the delay proxy is the deterministic case. Brands: the 3 files copied byte for byte + playwright.config comment/timeout. warm-urls.mjs (Lighthouse) keeps its speed rule. #1037 closed from #1039. NEXT: report the head; stop until the manager writes.
- [ ] **Contrast matrix, packages/ui 0.4.2 + starter 0.16.7 (manager fourteen 12-22), branch `integration/ui-contrast-matrix` (from main `6badbb3f`), PR #1039 (approved 12-22, queued). Opus review.** No text pair fails AA (kit lowest: success on muted 5.22; secondary/accent are fills, not text surfaces). Fixed: `input` #e3e6ea → #878e99 (3.30 on bg/card, 3.03 on muted; 1.4.11); Dialog backdrop `bg-foreground opacity-50` (the /50 modifier on a var() colour emits NO CSS: no scrim existed); starter hero-loop button solid `bg-background`. Tests: packages/ui palette-contrast (matrix + source scan of kit/starter/brands for /opacity on kit colours; four brand hero-loop copies are dated exceptions); starter kit-classes-compile (real Tailwind over the sources → jsdom computed styles). 4 mutants caught. REQUEST #1035 (window 10): brand hero-loop copies + brand B `input` mist 1.21. Screenshots: apps/storefront-starter/docs/contrast-1035/. NEXT: report the head; stop until the manager writes.
- [ ] **Template-form flake (manager fourteen 12-06, resumed 12-22), branch `admin/phase6-template-form-flake` (from main `33167cce`), PR #1031 (head f5e0646f, approved 12-22, in the merge queue).** The test "a new updated_at under the open form > after its own save it says Saved" failed in loaded full runs: neither the status nor the alert was shown. Traced: the hook had saved=true, but the rerender to the new `updated_at` never rendered, and React warned that a component suspended inside an un-awaited `act`. `user.click` returns before the save's async transition is done; a sync `rerender` then is held. Not a product bug. Fix (test only): the save is held by hand and settled in `await act`; the rerender is in `await act`; plus "refreshed page inside the save (refresh → startTransition(rerender))" and "edit during the save → dropped". 3 mutants caught. Measured with scratchpad flake-loop.cjs: the describe repeated 50 times in ONE vitest run, with 12 busy node processes. Before: 3/50 and 12/50 (with tracing on). After: 0/50 twice. DONE: approved and queued.
- [ ] **Marketing D3 — HQ segment templates + create from template (#870 wave 1 item 6; manager fourteen 12-04), branch `integration/marketing-templates` (from main `fa955820`; #974 and #976 merged), PR (number in the PR; head = this commit). Opus review.** Three code commits: templates CRUD, create from template, #976 nits. `segments/_template.ts` = templates in words, `summariseTemplate` (bound confirmation text, blocked reasons); locked rows = `DraftPredicate.locked`; `useEditNotice` = saved / dropped notices around a form keyed by `updated_at`. `createSegmentAction` now needs explicit rules and refuses `template_id` and an "everybody" group row. Limits: #975, #992, #993. 12-06 Opus BLOCK fixed in one push: updateSegmentAction refuses a NEW everybody group row (a stored one does not block a rename); the template round-trip test is byte for byte; the delete text says copies lose their link and count as changed. Nits left for later (on the PR): moving a store-bound row between groups, an unknown stored field blocks every save. NEXT: the manager queues it; item 6 is then complete; stop until the manager writes.
- [ ] **Marketing D2 — segments create/edit/refresh/delete/bulk (#870 wave 1 item 6; manager fourteen 11-29), branch `integration/marketing-segments` (from main `a67574be`; D1 #974 not merged yet, so the stale helper lives in `src/lib/marketing/segment-edit.ts` — fold it into D1's `edit.ts` once both land), PR (number in the PR; head = this commit). Fable review.** #975 filed (CONTRACT CHANGE: expected_updated_at / If-Match on the five full-object PATCHes; manager decides). Found: the segment page passed an inline async arrow as `save` (broken), fixed by binding. Next: D3 HQ segment templates (Opus). **12-04 Fable BLOCK (four items + nits) fixed in one push:** absent rules / description kept (absent, null and `{}` rules = every customer to the core); total spent major↔minor with the store currency; date round-trip exact; refresh held while dirty; editor keyed by `updated_at`; typed count of a bulk delete checked on the server (`BulkAction` passes it as a third argument, destructive only). #984 filed (previewSegment relation + small-cell rule). D3 waits for the manager's go. **12-04 later: #974 MERGED; #976 `d9d01a22` Fable-APPROVED; main merged into it** (shared files keep both sides; one copy of `UUID` / `refuse` / `readFailure` in `_actions.ts`; CHANGELOG entry at the end). **NEXT = D3 on `integration/marketing-templates` from main, only after the manager says #976 is merged** (plan approved; #992, #993 filed). Decided for D3: no "Total spent" and no customer-group row offered in a template (a stored one kept byte for byte, read-only, removable; amount shown in each store default currency); create from template shows the amount in THAT store's currency and needs the bound confirmation; a foreign "is not one of" group row refuses direct create and a second button opens New segment prefilled with the template's rows (no template_id, said on the page); no bulk delete; `segmentIsStale` folds into `isStale`; create-from-template is its own commit. #976 nits go into D3: a non-midnight instant shows only its day; "Saved…" stays after a refresh; say when a remount discarded unsaved edits.
- [ ] **STATE 2026-12-04 (manager fourteen).** #974 (Marketing D1): budget currency accepted; re-review item pushed (head = this commit): an errored feed is not saved until a status is chosen (the core refuses `error` and writes `draft` when status is omitted; core side on #870). Same push: the campaign and feed forms remount on `updated_at`, because a page refresh under an open form sent old values with the new `updated_at`, past the stale check. **#976 (D2 segments, Fable review) has the same gap** (`updateSegmentAction` is bound with the page's live `updated_at`, the form keeps its state): told the manager; do NOT touch #976 until its verdict arrives, then key `SegmentEditor` by `updated_at` there. #975 (conditional write) waits for the manager. NEXT: D3 = HQ segment templates (owner on organization:hq; reads are viewer → section-gated; typed delete; stale check; create a store segment from a template), Opus; not started. After D1+D2 land, fold `segmentIsStale` into `edit.ts` `isStale`.
- [ ] **Marketing D1 — campaigns & feeds edit/delete/bulk, attribution range (#870 wave 1 item 6; manager fourteen 11-26), branch `integration/marketing-campaigns-feeds` (from main `43cc1f3f`), PR (number in the PR; head = this commit). Opus review.** Plan approved: D1 → D2 segments (Fable) → D3 HQ templates (Opus), on integration/* (window 17 not running; keep its README/CHANGELOG conventions). Manager additions: lost-update guard = re-read + compare `updated_at` before the full-object PATCH ("reload, nothing was saved"); bulk delete skips launched with the reason; attribution CSV aggregates only + currency in header (tested); spend actuals note on the campaign screen; "not possible" items → #870 comment. `src/lib/marketing/edit.ts` holds the pure helpers. D2 next: segment edit/delete (409 names the campaign)/refresh before→after (materialize is synchronous, returns materialised_count), bulk refresh/delete; D3: templates list/edit/delete (owner on hq; reads are viewer → section-gated).
- [ ] **Catalog PR C — search merchandising rules (#870 wave 1 item 5; manager fourteen 11-25), branch `integration/catalog-merch-rules` (from main `f47683d7`, #948 merged), PR (number in the PR; head = this commit). Opus review.** `/{storeId}/catalog/merchandising`: states live/disabled/scheduled/ended (= what a publish does), never published / changed since, deleted/draft/archived products flagged; URL filters scope/state/category_id/q over the full list (API has no filters/paging); editor (scope fixed on edit; pins ordered, boosts 1–100, buries; product picker = listProducts q via searchProductsForRuleAction, refuseUnlessSection catalog — `viewer` is not a guard relation); bulk enable/disable/delete via runStoreBulkAction (listPage re-reads + filterRules); publish: read back, per rule published only if stamped ≥ start−5 s, skipped with reason, else not confirmed; API-count mismatch said; 409 / 5xx / read-back failure each said. Names: getProduct per id, cap 300. 7 mutants killed. First commit `f5e02c3c` + later: #947 UI tests paste instead of type (imports were already hoisted). Docker up 11-25: manager asked for `fga:seed` — NOT run (shared-stack write needs the owner in-session; PR C needs no live work).
- [ ] **Catalog PR B — product images (#870 wave 1 item 5; security; manager fourteen 11-19), branch `integration/catalog-media` (from main `d5751d7a`), PR (number in the PR; head = this commit). Fable review.** Upload = server action (CSRF kept): guard createMediaUploadParams+addProductMedia → ids → alt required → size ≤ 10 MiB → magic-byte sniff → signed params server-side (signature never returned) → size vs max_bytes, format vs allowed_formats → upload_url must be api.cloudinary.com/v1_1/<cloud>/image/upload → fetch redirect:'error' 60 s → secure_url on res.cloudinary.com → addProductMedia ("uploaded but not attached" said). bodySizeLimit = 10 MiB + 64 KiB envelope (media-limits.mjs; applies to all actions; explained in PR). CSP img-src adds exactly https://res.cloudinary.com. Edit page's ProductForm gets `mediaInPanel`: no URL list and `media` stripped (updateProduct REPLACES media). Copy-link test: CopyLink alone + findByRole. 6 mutants killed. Next: PR C merchandising rules (Opus review), "Publish to search" honest per rule.
- [ ] **#870 wave 1 item 5 — Catalog as a specialist tool, PR A (attributes) of A → B (media) → C (merchandising); manager fourteen OK 11-19. Branch `integration/catalog-attributes` (from main `38bfa8c3`), PR (number in the PR; head = this commit); Opus review.** #927 MERGED (84be39d0). Gaps filed as ONE #870 comment (delete variant, unarchive #901 open, rule preview, rules filter/paging, multi-file upload, shared media). Built: lib/catalog/attributes.ts (HS_CODE 6/8/10 digits + normalizeHsCode, COUNTRY + normalizeCountry, parseWhole, compareAtWarnings = warning only, missingVariantData / productDataGaps / describeGaps, SEO_KEYS + mergeSeo keeps other keys, canonicalProblem https-or-path, attributeRows / attributesFrom / duplicateKeys, parseTags); variantCreateSchema + dimensions_mm / hs_code / origin_country / weight ≥ 0; productCreateSchema + seo / attributes (records); actions: dimensions compacted, seoRefusal (canonical) in create/update; VariantEditor replaces the inline row (also FIXES compare_at dropped on save); product-details-fields.tsx (tags, SEO with htmlFor labels + aria-describedby counters, attributes); catalog list Variant data column + CSV columns. Plan change: no URL "missing data" filter (listProducts cannot) → column + CSV. Yaml: no patterns for hs_code / origin / dims; the core checks origin + weight only. PR #947 (first head `83e0a2b1`). REVIEW 11-19 (Opus) = BLOCK, MONEY, fixed in one push: splitPrices / pricesToSend (only default list (PriceList.type default, from listPriceLists on the page) at min_quantity 1 editable; tiers / sale lists read-only with list + min qty; prices sent only when changed; lists unreadable → none editable; cleared = not removed, said); canonical // and / refused; server schema dims all-or-none; dims / HS / origin checked + sent only when changed. A mutant survived until a test listed the sale / tier row FIRST: order-independent tests matter for "one per currency" rules. Hold PR B until #947 is in. Next: PR B media (Fable): bodySizeLimit = max_bytes ceiling, magic bytes, signature server-only, no URL uploads, CSP img-src https://res.cloudinary.com pinned by the headers test, alt required.
- [ ] **BI v2 screens wave 1 (#869/#871; owner-facing; manager fourteen 11-19), branch `integration/bi-v2-screens` (from main `fb98d56f`, #924 = Admin API 0.4.30), PR (number in the PR; head = this commit). Opus review, then the owner looks.** #913 MERGED. Plan sent first. Built under `apps/admin/src/app/(hq)/bi/_v2/` (model.ts pure state/format/shape, queries.ts bodies, api.ts movers + inventory + metricsCsv(?labels=true), actions.ts CSV gated by refuseUnlessBi = HQ bi section (analyst) / refuseUnlessSection(store, bi), queries rebuilt server-side; components shell/overview/products/inventory/bi-export) + 6 thin pages (HQ /bi/{overview,products,inventory} with HqSectionGuard; store /<id>/bi/... with StoreSectionGuard) + BiNav on both existing dashboards. ExportCsvButton got `cap`. API facts: generated MetricQuery REQUIRES dimensions + limit; inventory overrides bounds velocity 7–90 / lead 0–180 / cover 0–180 / dead 14–365; inventory limit max 500; labels come back in JSON; movers ranked per currency block. Not possible (said on screen): country/channel/category → orders drill, customer GROUP filter (customer_type only), causes, incoming (#878). FINDING for window 12: (hq)/bi/export route.ts has no own gate (relies on API scope). Tests bi-v2-model 17, -actions 9, -views 17; admin 1426; mutants gate/narrow/currency caught. fga:seed not run (shared-stack write needs the owner in-session). GOTCHA: CHANGELOG entries now APPEND at the end of Unreleased. PR #927 (first head `808cc35e`). Manager notes 11-19 in the next commit: Inventory first in BiNav, inventoryAnswer one-liner (need = stock_out+low+reorder), CopyLink (saved views later; off on the existing dashboards: window 12's bi-page test calls server components as functions → a client hook there throws), #900 = window 4 fixing the BI route handlers. REVIEW 11-19 (Opus) = BLOCK, fixed in one push: sentence "N need ordering (M out of stock, K low)" + outage "Cannot compute what to order right now"; displayUnitOf (bp: *_rate_bp = percent, other bp = ratio → items/order 2.14); NOT_COMPUTED for every unknown (never 0/—); byUrgency default sort (stock_out, low by cover, rest; nulls last; API asked days_of_cover asc, ordered per page); PARAMETERS_SOURCE_WORDS; labelOf fallback "unknown". Root pnpm format:check run before the push. Tests model 26, views 19, actions 9; admin 1436.
- [ ] **Bulk capture (#870 wave 1 item 2, money, own PR; manager 11-18), branch `integration/admin-bulk-capture` (from main `6bfb4379`), PR (number in the PR; head = this commit). Fable review. PR #913 (first head `44911e20`; review-fix commit = this commit). REVIEW 11-18 (Fable) = BLOCK, fixed in one push: preview dropped when the ticked ids change after it (+ send filters to still-ticked), non-stripe provider not capturable + out of totals, a throw in any bulk row = unknown (runBulk, generic), amount_minor always sent, results CSV + amount_minor/currency/payment_id (BulkRowResult.extra). Tests bulk-capture 23, bulk-capture-ui 9; 4 more mutants caught.** #904 MERGED 11-17 = `273a835e`. capturePayment = store_admin@store; core capture is idempotent (payment row FOR UPDATE; captured row = replay → route 409 "payment is already captured", no Stripe call, nothing written; Stripe idempotency key capture_<payment_id>; different amount after an outage → 409; fraud hold 409; manual provider 422). Built: lib/orders/bulk-capture.ts (planCapture: the ONE authorised payment, amount = min(current total, authorisation), partial → amount_minor else empty body; not capturable: already captured / none / two authorised / currency mismatch / total 0; totalsByCurrency, describeTotals (formatMoney per currency + store locale; en-GB shows JP¥, ja-JP ￥), capturedMessage); actions/bulk-capture.ts (previewBulkCaptureAction reads only; bulkCaptureAction gets the confirmed {id, amountMinor, currency}, refuses up front, principal ONCE + refusalFor per row, re-reads + re-plans each row, changed amount → skipped no call, 409/422 in API words, 0/5xx unknown never retried; ids ≤100 uuid); orders/bulk-capture.tsx (ticked only, ≤100, preview → typed capturable count → exact amounts; BulkReportPanel / OutcomeUnknownPanel extracted from bulk-action.tsx). Tests bulk-capture 20 + bulk-capture-ui 8; mutation-checked (cap, totals across currencies, retry). GOTCHA: under heavy machine load the userEvent component suites time out (catalog/onboarding/tax-rates/copy-drafts failed only in a loaded full run); rerun when quiet before calling it a regression.
- [x] **DONE 11-17 (manager fourteen): all six decisions below built — exact count + filters in words, typed count for Archive/Cancel, results CSV, Export CSV ≤1000 (server action + refuseUnlessSection; formula-cell guard), catalog defect fixed for ALL 7 catalog actions, audit → #903 (customers update/ERASE, pricing 2, promotions 2), CONTRACT CHANGEs #901 (unarchive) + #902 (listPromotions status). Tests +30 (table-export 14, bulk-ui 16 total); admin 1267. fga:seed NOT run (shared-stack write needs the owner in-session; code-only work). Was:** PAUSED 11-13 ~19:05 (owner: 5-hour limit); build with the manager decisions received during the pause (session thirteen, NOT yet built):** (1) bulk CAPTURE = its own small PR after PR 1 (ticked rows only, ≤100, never all-matching; preview with count + per-currency totals; each row = the order's CURRENT total capped at its authorization, stated in the preview; unknown never retried; Fable review). (2) Catalog guard fix stays in PR 1, named in the PR as a DEFECT FIXED; grep the other action files for the same gap (list them; fix in files already touched, file the rest). (3) The confirm dialog always states the exact count and, for all-matching, the filters it acts on in words; bulk Archive + bulk Cancel need a second confirmation (type the count or a second click: my call) since neither has an undo; FILE the CONTRACT CHANGE for unarchive. (4) The results panel is exportable as CSV (id, result, message). (5) Orders collision OK (window 4 touches orders/[orderId] line items + e2e); mine rebases on conflict. (6) FILE the listPromotions status-filter CONTRACT CHANGE now (i.e. after the reset). OWNER'S BAR for every table touched: state in the URL, page size, column toggle kept, an Export CSV of the current filtered list where the API pages (cap stated), every filter usable without editing the URL. Then open the PR (none yet; branch head before this note 4d3c6ec5) and report PR up + head, then checks finished. #879: manager MERGE, in the queue behind #880.
- [ ] **#870 wave 1 item 2 (part 1) — tables: bulk actions, page size, filters on Orders + Catalog (ADMIN task, manager 11-13), branch `integration/admin-tables` (from main `517fc6c7`), PR #904 (first head `c1b622de`; review-fix commit = this commit). REVIEW 11-17 (Fable) = BLOCK, narrow, fixed in one push: bulk-cancel copy said nothing about CAPTURED payments (cancel only voids authorisations) and claimed cancelled orders are skipped (the core returns 200 for them → core gap #905) → question rewritten; status BEFORE read (list row, or getOrder for ticked ids), already cancelled = skipped without a call; message from the returned payment_status (voided / captured or partially_refunded = "refund needed" / refunded / no payment) via lib/orders/cancel-outcome.ts; BulkAction try/catch → "outcome unknown — reload and check", never retried (ExportCsvButton too); principal loaded ONCE per bulk action + pure refusalFor per row (React cache() does not memoise inside a server action body); date range says "whole days, UTC". Tests bulk-actions 25, bulk-ui 20, table-export 14; admin 1276.** Plan sent to the manager first (operationIds per entity). Built: lib/table/bulk.ts (pure: BulkSelection, resolveSelection — rows ≤500 uuids / all-matching re-runs the list, refuses total drift and >500; outcomeOf 409→skipped, 401/403→refused, 0/5xx→unknown never retried; runBulk concurrency 4; describeReport/sortForReport) + bulk-server.ts (runStoreBulkAction: refuse up front, filter whitelist = table's FILTER_KEYS, per-row refuseUnlessPermitted, revalidate). components/table/bulk-action.tsx (ask with count, optional required reason, report failures-first, Close clears selection; DataTable bulkActions now gets {clear}) + url-filters.tsx (SelectFilter, DateRangeFilter whole UTC days → date-time). DataTable page-size picker 20/50/100 (+ a hand-set limit). Catalog: bulk Publish (store_staff) / Archive… (store_admin), category filter; FIX: single-row publish/archive had NO server-side check → CATALOG_PERMISSIONS (yaml-pinned) in the guard. Orders: bulk Cancel… (store_admin, one required reason; 409 = skipped), placed from/to filter. Capture NOT in this PR (money → own PR + Fable; manager had not answered yet). Tests: bulk-actions 20, bulk-ui 11; mutation-checked (per-row check, whitelist, drift). Existing tests touched: product-media (server-only mock), orders-screens (bulk-orders mock). PR 2 = promotions enable/disable (listPromotions has NO status filter → CONTRACT CHANGE to file), customers group + filter, campaigns launch/end + filters, feeds publish + filters, users q. #879 (stock movements) review fixes pushed at `3f841fc4`; #894 (atomic transfer CONTRACT CHANGE) and #895 (warehouse gaps) filed.
- [x] **#879 MERGED (main, by 11-17). #870 wave 1 item 1 — HQ › Warehouse stock movements (ADMIN task, manager 11-13), branch `integration/admin-stock-movements` (from main `71b0c625`, main merged after = `62c13ee7`; integration/* may write apps/admin, a storefront/ prefix fails ownership), PR #879 (code commit `45d57a6b`; head = this memory commit). Independent review = Fable (inventory).** createStockMovement (POST /admin/inventory/movements, {variant_id, warehouse_id, delta, reason receipt|adjustment|transfer_in|transfer_out|cycle_count, note?} → 201 InventoryLevel after; x-permission operations on organization:hq; NO idempotency key, NO transfer op; addressed by VARIANT). Core (admin-routes.ts:216 → inventory createStockMovement): one tx, ledger row store/variant null + actor + note, audit row, stock.moved; refuses delta 0 (400), on_hand < 0 (409 "on_hand would go negative"), unknown variant (404); does NOT refuse below reserved → REQUEST #877 (window 1/11). Built: lib/warehouse movementSchema (kind adjust|receive|transfer + sku), poolIn/afterMove/moveRefusal/describeMovementError; WAREHOUSE_PERMISSIONS.createStockMovement (yaml pin test covers it); lib/api createStockMovement; actions moveStockAction (guard → schema → FRESH listStockItems({sku}) matched by id → variants[0] → floor check → call; transfer: out at source, in at dest; dest refused → compensating transfer_in at source with note; compensation fails → stranded message; dest status 0/≥500 → NO write, "check the destination's ledger"); StockMovementForm (Move stock button per row; now/after; live refusal; success → router.push ledger with list query kept); page passes active warehouses + listQuery; items with no variant show why. Store › Inventory: "Ledger" link per row only when canOperate. Tests: stock-movements.test.ts 49, stock-movement-form.test.tsx 13 (was 38 + 9 before the review); mutation-checked (below-reserved off → 4 fail; compensation off → 1 fail; unknown-outcome branch off → 4 fail; pending guard off → 1 fail). REVIEW 11-13 (independent Fable) = BLOCK on one defect, fixed in the review commit: an unknown outcome (status 0 = includes a reset AFTER sending; 5xx) on a single move or a first leg went through mapServerError ("try again") → describeMovementError now says "Outcome unknown … check the item's ledger before repeating it" (movementOutcomeUnknown in lib, shared with the second leg) + revalidatePath on every API failure (409 too). Same push: confirm step above CONFIRM_MOVE_ABOVE = 100 (alertdialog with after-state, keyed to the exact values), MAX_MOVE_QUANTITY = 100 000 (schema + form), compensation note names the destination warehouse id + keeps the operator note, submit/send return early when pending. Follow-ups filed after the push (atomic transfer CONTRACT CHANGE; warehouse specialist gaps under #870). e2e (advisory, core mode): owner journey opens Move stock to the live refusal and closes (never submits: pooled dev DB is read-only); store admin: no Ledger link. Admin unit 1194; typecheck + lint OK. Pending with the manager: transfer atomicity CONTRACT CHANGE (transfer op or Idempotency-Key) — recommended as follow-up. GOTCHA: `pnpm typecheck` in apps/admin showed updateShippingOption missing until `pnpm turbo run build --filter=@platform/contracts` (stale generated types after a fresh branch).
- [x] **#848 DONE (merged, 11-13). Test tooling, starter 0.16.6 + ui 0.4.1, branch `storefront/phase6-test-tooling` (from main `78c69dd9`), PR (see the PR; head = this memory commit). One dependency per commit: `df7fea16` jest-dom ^6.6.3 → ^7.0.1 (packages/ui; the starter has none), `4a687caa` jsdom 26.1.0 → 31.0.1 (starter exact pin, ui ^31.0.1).** Manager 11-13, code-only. @axe-core/playwright is NOT in the starter (only brand-a ^4.13.0 = window 10): asked the manager, recommended leaving it to window 10's re-sync; (b) a new starter a11y spec = its own task. Lockfile audit (scratchpad lockdiff.mjs + importers.mjs: packages added/removed, max version per name, importer resolution changes): commit 1 only removes the deprecated jest-dom 6.10.0 (7.0.1 already there for admin); commit 2 adds jsdom 31.0.1 + its 18 deps, removes nothing, downgrades nothing. Side effects, both no-ops: other importers' vitest snapshots now name jsdom 31 as vitest's OPTIONAL peer (only admin/starter/brands/ui run jsdom and all declare it); brand-a's vitest snapshot swapped to the jiti 1.21.7 variant (postcss.config.mjs needs no jiti; Tailwind 3 has its own) — brand-a suite run here: 983 pass. jsdom ≥30 engines node ^22.22.2 (root engines >=22.12 = not mine; CI 22 + laptop 22.23.5 fine). No test change needed. Unit starter 795, ui 47; typecheck + lint OK. GOTCHA: `pnpm --filter X add -D pkg@ver` re-resolved unrelated peers (medusa/fdir dropped picomatch, a vitest jiti variant moved); editing the specifier by hand + `pnpm install --lockfile-only` gave the minimal diff.
- [x] **#846 DONE: merged = `18f7ff41` (2026-11-13). Brand D sweep: blank Store API strings + #838 nits, 0.16.5, branch `storefront/phase6-empty-strings` (from main `79914780`), PR #846 (code commits `d694d70f` + review fixes `a06782b4`; head = this memory commit). Hands off after the push.** Manager 11-13, code-only, one PR. No Store API string has minLength; the wizard leaves several empty and `??` stops at "". New `src/lib/text.ts` (NO imports, client-safe; cart-line uses it): firstText (moved from seo.ts, re-exported there; folds ASCII whitespace only, keeping U+3000/NBSP = nit 1), firstBlock (JSON-LD description keeps paragraphs = nit 2), productName→handle, categoryName→handle, storeDisplayName→"Storefront", imageAlt→name. Fixed: PDP (title/seo.title, h1, breadcrumb, alt, subtitle/brand/description render nothing when blank), opengraph-image, category title, catalog-filters links, product-card, cart-line (title→variant_title→sku), home h1, checkout layout + defaults Logo/copyright/country, review + order shipping name/carrier "—", shipping radio name→code, i18n fallbackLocale, checkout-page country, JSON-LD name/brand/category. test/display-text.test.ts (10, wizard fixture). REVIEW 11-13 (independent Opus) = BLOCK, fixed in `a06782b4`: (1) MONEY: checkout-page `firstText(default_country) ?? 'NL'` pre-filled NL for a store with "" → now checkoutCountry(store, cart) = default_country → cart.country → '' (customer must choose); 'NL' only when store === null; a test per branch. (4) JSON-LD omits a blank category (no handle there); test/blank-strings-render.test.ts = rendered markup (PDP no empty <p>/no Description h2/no alt=""/handle h1; metadata seo {} + seo.title ""; cart line → variant title → SKU; shipping radio → code), mutation-checked against main (PDP + cart line fail). Parked nits (manager: not now): "Storefront"/option code are English on a ja-JP site (a message would be better); fallbackLocale chain. CMS strings: the manager files the REQUEST for window 6; do not touch. Unit 795. NOT swept (not mine): src/lib/cms footer/navigation `store?.name ?? ''`, cms/metadata `metaTitle ?? title`, (content) h1s = window 6; left on purpose: variant option.name legend, inline line-item title next to variant title.
- [x] **#830 DONE: PR #840 merged = `79914780` (3 green live runs). #830 stays open for #839. (my half: specs fail fast), 0.16.4, branch `storefront/phase6-830-fail-fast`, PR #840, code commit `04479ef3` (main merged after).** e2e/support/preconditions.ts: storePrecondition / preconditionError ("Store precondition not met: <what>. This is the store's data or settings, not an app failure") / (was missingPaymentMethod; now classifyPayment, see REVIEW). advanceToReview reads the provider radios (server-rendered; label = .font-medium) after settleOn and throws naming method + offered + GET /store payment.methods (card: + Stripe test key) instead of 180 s on check(). Stock search keeps the "Seed stock exhausted — reseed" phrase. Listing spec: 2 products, a category, a product outside it asserted BEFORE the first click; two prices stays on the sorted lists (a paged default order could differ: no change to what passes). local-images: named. Unit test pins the wording (8). Synced files: journey.ts, preconditions.ts, checkout.spec.ts, local-images.spec.ts, the unit test. Code-only. REVIEW 11-13 (independent Opus) = BLOCK: messages could call an app failure the store's. Fixed in code commit `26cfa9df` (LOCAL until #838 merges; then merge main, resolve 0.16.3/0.16.4 + CHANGELOG + this file, ONE push): classifyPayment reads GET /store on the failure path only (storeApiConfigFromEnv with E2E_STORE_API_URL else MOCK_API_URL ?? :4010; stripePublishableKey for card) → precondition only when payment.methods lacks it / absent / card without key; lists it or read failed → plain app failure. Listing asserts "All products" h1 before readCards; local-images asserts PDP 200 + add-to-cart before counting images. Unit 761 (11 in the new file). After the push: manager collects 3 green live runs (no "Store precondition not met" line, same counts as main) before queueing. GOTCHA: node -e / heredoc templates ate a regex escape (the backslash before a slash vanished) and broke a quote again: use the Edit tool for regexes.

- [x] **Brand D findings — PR A DONE: PR #838 merged = `0fc7476c` (2026-11-13), #837 closed. Branch `storefront/phase6-brand-d-findings`.** PR A = **PR #838** (REQUEST #837, 0.16.3; code commits 73a0fe54 + review fix 4eb343a5 — surrogate-safe cut, JSDoc; head = this memory commit; reviewed MERGE on green, branch handed off, no more pushes): firstText/metaDescription/productDescriptionText/productMetaDescription in src/lib/seo.ts; PDP meta = seo.description → non-empty subtitle → description, trimmed, ≤160 at a word boundary + …; JSON-LD full text; category + root layout guarded; tests fail on the old chain (5, mutation-checked). PR B = #830 on its OWN branch from main (manager 11-13), not after A. Code-only: no machine. OpenFGA reset 11-12: fga:seed before any live run.

- [x] **#793 review nits — DONE, PR #805 merged = `b517a76d`. (refs #731), 0.16.2, branch `storefront/phase6-793-nits`.** Route-handler walk: route.(ts|tsx|js|jsx|mjs) + samplePath (groups dropped, [...x], [[...x]]); home visual marker = section[aria-labelledby="store-facts"] (a 404 has an h1); matcher test loads next/dist/build/analysis/get-page-static-info defensively + a guard test with an instruction (mutation-checked). Code-only. NOTE 11-11: Docker restarted, OpenFGA came back EMPTY: run `pnpm --filter @platform/auth-sdk fga:seed` in this worktree before ANY live run. Node 22 move approved (window 5, CI first; after the owner installs Node 22).

- [x] **#790 + #797 — DONE, PR #793 merged = `1f27419e` (2026-11-11). CSP follow-ups, 0.16.1, branch `storefront/phase6-790`, code commit `2839950c`; draft PR.** Every response carries the CSP (matcher only skips /_next, /_vercel; src/lib/route-handlers.ts passes real handlers through, other /api /auth /r /health paths → text/plain 404 + CSP; list tested vs disk; matcher tested via Next's getMiddlewareMatchers). Prod boot refuses without KEYCLOAK_URL (instrumentation; skipped in next build). ZoneBoundary: preventDefault only (Link calls onClick, then returns on defaultPrevented). Cart Checkout = plain <a>. e2e: Payment Element checked on REVIEW (core + TEST key only); back/forward across the boundary; handler-prefix 404s. #781: rail deadline 5000 ms in e2e env; README baseline/Chrome note; NO starter .gitignore for __screenshots__ (it syncs to brands) — the manager added the ROOT line. REQUEST #797 folded in (visual.spec uses localePath + asserts 200 and a page marker before any shot; mutation-checked: a 404 path fails on the 200 check). Machine run 11-11 (shared stack ports DEAD after standby: private Prism :4025, Keycloak unreachable): full e2e 69 passed / 17 skipped (core-only, Keycloak, opt-in visual); visual take + rerun 3/3. Can NOT run here: anything needing Keycloak (account journeys, csp account test) or the core (card payment, order lifecycle, Payment Element). Root .gitignore ignores the starter __screenshots__ (manager).

- [x] **#782 — DONE, PR #783 merged = `1a564824` (2026-11-10). Nonce + strict-dynamic CSP, 0.16.0, branch `storefront/phase6-782-nonce-csp`, PR #783; review fixes in code commit `9aad8db0` (first code commit 4fede7d8).** REVIEW (11-10, Fable + manager) BLOCKED 3: (1) URL accepts `;` in a host → directive injection: now a strict grammar + full policy pinned per zone; (2) per-route frame-src WITHDRAWN (broke embeds after soft nav from a strict page) → TWO ZONES: checkout/* + orders/* Stripe-only, rest Stripe + embeds; ZoneBoundary (root layout) makes crossings hard both ways (capture-phase click → location.assign; pathname-zone change → reload); e2e asserts a new document entering/leaving, fails without it; (3) unanchored matcher let /authors /apiary /healthy skip → whole-segment exclusions + unit test. Also: Stripe *.js.stripe.com (Stripe guide 2026-11-10), form-action throws in prod without KEYCLOAK_URL (e2e-env, perf, rail-timing pass the local value), 404 status, srcdoc note. Earlier notes:  Build prerenders ONLY /_not-found, so no route changed rendering mode. Done: prod script-src nonce + strict-dynamic (+ Stripe host as CSP2 fallback), no unsafe-inline/eval; base-uri none; middleware forwards the nonce (Next also stamps from the response header: forwarding is redundant, harmless); file paths now matched (missing-file 404 gets the policy); [locale]/[...rest] catch-all → the store's localised 404 (was Next's static default, no nonce). Frames: manager decision (b): WILDCARD_EMBED_DOMAINS framer.app/framer.website/builder.io; embed routes = home, campaign/*, pages/*, legal/* (the CMS-block pages); everything else Stripe-only, strict by default. SCRIPTS.md inventory + Frames residual. REQUEST #784 (window 6, keep EMBED_HOSTS in step). e2e/csp.spec.ts 3/3 on a prod build, mutation-checked (un-nonced inline script → fails on every page; a fixed wrong nonce does NOT fail because Next stamps the same value). Full e2e 72/8 skipped. Perf: laptop A/B and CI ×3 (9 runs/side) no change beyond noise. CI failure on draft was only the README bundle table lacking [...rest]; synced from CI.

- [x] **#766 — DONE, PR #781 merged = `36dc0841` (2026-11-10). Visual suite tolerance, 0.15.3, branch `storefront/phase6-766`.** Measured (scratch harness: Playwright's own comparator at zero tolerance, N repeat runs + injected CSS): jitter = 0 px on every shot, starter AND brand A; h1 700→500 = 0.00022–0.00079 full page, 0.021–0.113 h1 shot; brand A h1 typeface swap 0.00037–0.00080 / 0.021–0.137 (brand A's h1 is a single subset weight: a CSS weight change renders identically). Chosen: full page 0.0001, element shots (h1 all pages, PLP card, PDP add-to-cart button) 0.002. Proof: with h1 500 injected in globals.css, all 6 shots fail. Starter commits NO baselines (the sync copies tracked files over the brands'). Next: PR, report (PR + sha + machine free), then the nonce-CSP design note.

- [x] **#762 — DONE as a FINDING, nothing shipped (2026-11-10).** Draft PR #777 (inlineCss) CLOSED per the manager's rule: neither the interleaved laptop A/B nor CI (9 runs/side vs main) moved the worst run beyond noise; the first −187/−265 claim was CPU drift (benchmarkIndex 1297–3600, CPU at 1400/3800 MHz). Cause on #762 (comment 6766536765): Next puts every chunk <script async> in <head>; Lantern pessimistic counts ~145 kB as blocking the h1; framework ≈ 700–770 ms, app chunks 125–270, images 0; floor (no JS) 1289/1452. Lantern bimodal (paint before doc end → ~1250): NOT to be engineered. Main CI worst of 9: PLP 2255 / PDP 2219. Revisit at next 16. Manager re-scopes #739/#762 to "known limit". NEXT: #766.

- [x] **#731 — DONE, PR #760 merged = `134022bf` (2026-11-10). Starter next ^15.5.28 (security), 0.15.2, branch `storefront/phase6-next-15528`.** Resolves next 15.5.29 + sharp 0.35.5 (verified in node_modules); fixes GHSA-2464 (crit), GHSA-p3m5, GHSA-wq5f (sharp). Only the starter importer moved in the lockfile. Unit 655/655, lint, typecheck green. No machine slot (window 10 measuring), so option B: **draft PR #760**, code commit `8e78770` (CI runs on pull_request only; a bare push gets none). CI 19/19 green on 8e78770, starter perf leg: bundle PASS + Lighthouse PASS on Next.js 15.5.29; README table synced from that leg (every route +0.5–1.4 kB; PDP 141.1/144, cart 141.6/145). The README check compares routes and budgets, NOT sizes, so a stale table never fails CI. Next: push, mark ready, report head, report again when green; then #762, then #766 (not before #760 merges). The allow-list entries (infra, window 5) go only after admin + starter + brands are all bumped.

- [x] **#620 — DONE, PR #732 merged = `3404252d`. Flaky `perf-store-example` test, 0.15.1, branch `storefront/phase6-620`.** Cause measured: CPU-bound repeated work inside one test (4x yaml.parse of the 79 kB spec + 2 Ajv builds): 216–396 ms quiet, 1.6–1.8 s in the full suite, >5 s on a loaded runner. Fix: `storeValidator` (Map cache per spec text) + parse/compile/overlay-parse once at collection time. After (final file): the test 1–7 ms in 20/20 green file runs, slowest test in the file 60 ms; full suite 655/655 twice with it at 1 ms. Next: PR "Closes #620", report twice.

- [x] **#609 — DONE, PR #727 merged = `0391a388` (2026-11-05). P5.10 recommendation rails (PDP + cart), 0.15.0, branch `storefront/phase5-609-rail`.**
      Built: `listProductRecommendations` on the client (variant_ids joined with commas), `src/lib/recommendations.ts`
      (never throws; 300 ms deadline that also aborts; `RECOMMENDATIONS_TIMEOUT_MS`), `RecommendationRail` (unchanged
      `ProductCard`; returns null when empty) + client `RecommendationTracker` (IntersectionObserver view once, delegated
      click by `data-rail-position`), `src/lib/analytics/` (local event definition, `STOREFRONT_ANALYTICS_CONSENT_MODE`
      analytics|strict, dataLayer + `platform:analytics` sink, no network). Unit 647/647 (20 new). REQUEST #725 to
      window 16 for the tracking-plan `client_events` entries. **Manager APPROVED option A (11-05)** + condition: measure the added server time. Machine runs done 11-05 (then reported machine free): bundle PASS (PDP 139.8 / cart 140.3 kB); e2e 69 passed / 8 core-only skips; perf PASS (PDP 99/100/100, LCP 2.06-2.22 s, CLS 0); rail-timing PDP added p50/p95 293/292 ms, cart 297/289 ms (deadline 300), rail 20/20 normal, 0/20 slow; Prism upstream ~3 ms, so the overlap is NOT shown. The starter has no LAUNCH file: the 8.3 line goes in the PR brand list for window 10. **PR #727 UP 11-05, head `f2c8d15`** (main merged at 9c40832); manager told (PR up). Review 11-05 (Fable + manager): ONE fix — a malformed 200 body threw inside .then(ok, fail) and escaped the race (PDP/cart 500); fixed with fromResponse + .then().catch(), 5 tests; README rail-timing slack wording. NEXT: report again when every check has finished; then HOLD all pushes until the manager confirms the merge (this memory note is a LOCAL commit, push it only after). Brands: window 10's re-sync (list in README).

- [x] **#449 — DONE, PR #450 merged = `e0cd978` (2026-10-09 12:08 UTC), code commit `0267a04`, head
  `d4a364f`; 15/15 checks green.** A fresh session on 2026-10-10 was started with a stale message
  (it described the fix as uncommitted): verified merged, issue closed, and no NL literal left in any
  spec (only the default in `e2e/support/ship-address.ts`, `MOCK_CART_LINE1`, and unit-test fixtures).
  The hand-over note as written, for the record: Done and pushed: `reviewAddressLine1()` + `MOCK_CART_LINE1` in
  `e2e/support/ship-address.ts` (tested), `checkout.spec.ts` asserts it, `card-payment.spec.ts` fills
  the configured postcode; CHANGELOG 0.14.2; lint/format/typecheck/609 unit green. **Nothing
  uncommitted on disk** (this note is a local commit, not pushed). **Next step for the fresh
  session:** wait for PR #450's CI; when every check has finished, message "Manager session five"
  with the results and quote the starter's live-job counts (expect 75 = 67 passed / 8 skipped);
  hold pushes until the manager confirms the merge; then record the merge sha here (Done) and stay
  quiet. Next task after that, only when the manager says: #446 (four synced unit tests hard-code
  en-GB).

- [x] **#441 + #440 (2026-10-09) — DONE, PR #445 merged = `d67349a` (code commit `c5386d1`).** Plan as confirmed: Each part with
  a test that fails first; brand A + starter behaviour byte-identical (same suite counts).
  1. **DONE locally (this commit): #441 part 2 (security, FIRST):** `src/lib/auth/oidc.ts` — `KEYCLOAK_CLIENT_ID` unset → the
     documented dev default `storefront-brand-a` ONLY where `siteUrl()` allows its default
     (NODE_ENV development/test, `next build`); anywhere else throw (`OidcConfigError`, the
     `SiteUrlError` shape). The starter's own e2e runs `next start` → `playwright.config.ts` webServer
     env passes `KEYCLOAK_CLIENT_ID ?? 'storefront-brand-a'` explicitly (brands set their own).
  2. **DONE locally: part 4** (`src/i18n/locale-config.mjs` = the one definition; `scripts/e2e-warm.mjs` warms `/${defaultLocale}`, a 3xx fails at once naming `location`; `e2e/support/locale.ts` `localePath`/`localeUrl` replace every en-GB prefix literal; a brand must set `SUPPORTED_LOCALES` in its PRESERVED playwright.config.ts — the Playwright process never loads next.config): `scripts/e2e-server.mjs` warm-up path = `/${defaultLocale}` from the app's routing
     (SUPPORTED_LOCALES / DEFAULT_LOCALE through a tiny plain module both can import, or the env with
     the same default); a **3xx is NOT warm** — fail at once naming the `location`. Synced specs take
     the prefix from one `e2e/support/locale.ts` helper (43 literals in 8 files).
  3. **DONE locally: part 1** (list: 75 tests default, 51 with SUPPORTED_LOCALES=en-GB): `seo-head.spec.ts` + `checkout.spec.ts` derive the locale list from routing; the
     hreflang count = locales + 1 (x-default); the German test runs only when `de-DE` is configured
     (skip with the reason otherwise).
  4. **DONE locally: part 3** (`e2e/support/ship-address.ts`): `completeAddressStep` takes the address from `E2E_SHIP_ADDRESS_JSON` (validated),
     default the NL address; the four funnel tests unchanged for the starter.
  5. **DONE locally: part 5 + #440** (`src/i18n/catalogue.ts`; plus sign-out clears the cookie BEFORE resolving the provider, so an unset client id never keeps a customer signed in): `test/i18n.test.ts` expects one catalogue per configured locale (and one
     exists for each); `vitest.config.ts` passes `SUPPORTED_LOCALES` / `DEFAULT_LOCALE` from the env
     with today's defaults; `src/i18n/request.ts` fails loudly naming the missing catalogue (not a
     bare MODULE_NOT_FOUND 500).
  Gates per part (lint, format, typecheck, unit); one mock e2e run at the end with the machine
  granted (starter counts unchanged).

- **Docket (manager, 2026-10-03), one PR at a time: #293 (PR six) → #312 (waits for the core's
  #303 PR C; the `refreshTokens` / `tokenEndpoint` narrowing to the provider half rides with it).**
  Standing rules: plan-paste anything over ~20 calls. Push only after the previous PR merges and
  the manager confirms no queue is running. No `docker exec`. No closing keyword in a commit
  message unless that commit finishes the issue. Never attempt stack recovery from this window.
  **One window measures at a time: until the manager says the machine is mine, git and file work
  only. Every run: output to a file, started detached, polled with a bounded loop; no step waits
  on a pipe or on a server's lifetime. Ask before a perf gate.**

- **#312 / PR #329 — review BLOCK (manager, 2026-10-03 night), fixed in `0bfac3f`:** (1)
  `placeOrderAction` set `mode` only after `asCustomerOrGuest` resolved, so a 409 thrown by the
  customer attempt was mapped as `'guest'` and the link message was unreachable. Now
  `asCustomerOrGuest` takes `onAttempt(mode)` (called before each attempt) and the action records
  it. And `mapCompletionError` gives the link message only for a `conflict` with **empty
  `details`** — the core's `anotherCustomers()`; promotion last use (`details.promotion_id`) and
  key reuse across carts (`details['Idempotency-Key']`) keep the generic text. A
  `details.reason` in the contract would be cleaner — offer as a CONTRACT CHANGE if asked.
  `test/place-order-action.test.ts` (5) drives the action with network, cookies and session mocked;
  red against the old wiring and against dropping the details rule. Unit 503, typecheck, lint,
  format pass. (2) Memory line 4 made true with the shas. Code-only; no e2e re-run (machine not mine).
- **#312 — 2026-10-03, manager: core PR C (#325) merged as `5997584`.** `storefront/phase2` was
  fast-forwarded to `storefront/hold-312` and merged with origin/main `2a0f828` (clean);
  `pnpm install --frozen-lockfile`, typecheck (starter + ui) and 496 unit tests pass — nothing broke
  against Store API 0.5.2. Package CLAUDE.md's token allow-list updated to the four calls.
  **Machine granted later on 2026-10-03; run, all detached and bounded:** lint, format, typecheck,
  496 unit — pass. 0.12.7 changelog corrected (pre-PR-C core ignored the token, 201). New core-only
  e2e: **stale-session purchase** (cookie's accessToken replaced with `stale`; asserts order placed
  and the session cookie gone); the journey moved into a `buy()` helper in account.spec.ts. Mock
  e2e full: 66 passed / 2 skipped, then on the final tree 66 / 3 skipped. Probe: core with PR C
  answers `POST /store/carts` + `Bearer stale` with **401**. **Core run (account spec):** first
  attempt 1 failed — PDP served **stale cached stock** for alpine-backpack (0 on the core) from
  `.next/cache/fetch-cache` kept from the earlier core run; the app said "That item just sold out",
  correct. Cleared the fetch cache, second run **5 passed / 1 skipped**: signed-in journey bought
  `BRANDA-0101-ONE-SIZE-OLI` (alpine-beanie), **order 1088, linked** (`public.order.customer_id`
  set, read-only query); stale-session journey, same SKU, **order 1089, guest**, and the server log
  carried the fallback line exactly once. Seed used: 2 units of alpine-beanie (15 → 13). Own core
  started and stopped; :9000/:3100 free.
  History below (the "nothing run" title is from before the first run):
- **#312 — CLIENT CHANGE WRITTEN. Local-only branch `storefront/hold-312` on top of
  `storefront/phase2` (= PR #322's head). Its PR waits for the core's #303 PR C (window 1; core
  merges first — coordinate with the manager) and goes up after #322 merges.** Store API 0.5.1:
  `createCart` and `completeCart` take an OPTIONAL customer token; a token that is sent but invalid
  is a 401, never ignored; a cart linked to another customer is a 409 `conflict` at completion.
  - `allowsCustomerToken(path, method = 'GET')`: `/store/customers*`, `GET /store/orders/{id}`,
    plus exactly `POST /store/carts` and `POST /store/carts/{id}/complete` (`isCartCompletePath`,
    five segments). `RequestOptions` is now exported from the store-api index.
  - `src/lib/customer-link.ts` `asCustomerOrGuest(call, deps?)` → `{ result, mode }`: token from
    `getAccessToken()`; on a `StoreApiError` with status 401 it `clearSession()`s, warns one line
    without the token, and calls once more as a guest; a second 401 propagates; other errors
    propagate untouched. Used by `getOrCreateCart` (cart.ts) and `placeOrderAction` (actions.ts;
    the same idempotency key on both attempts).
  - `mapCompletionError(error, mode)` in checkout.ts: `conflict` as the customer → the link-conflict
    message (sign out and place as a guest, or start a new cart); otherwise `mapCheckoutError`.
  - OIDC: `refreshTokens`, `postToken` take `OidcProvider`; `tokenEndpoint` takes `Pick<…,'issuer'>`.
  - Tests written: `customer-link.test.ts` (6), additions to `store-api.test.ts` (allow-list by
    method, token on both calls, none as a guest, refused on `updateCart`) and `checkout.test.ts`
    (`mapCompletionError`). README (client, accounts, cart sections), CHANGELOG 0.12.7.
  **Run on 2026-10-03 (machine granted), all bounded and detached:** lint, typecheck, 496 unit
  tests, format — pass (one fix: `RequestOptions` was already re-exported from the store-api
  index). The journey helpers moved to `e2e/support/journey.ts`, shared by `checkout.spec.ts` and
  `account.spec.ts`, which gained **a signed-in purchase**: sign in, then the journey; accepts both
  correct outcomes (linked, or guest after a 401) and names the one that must never happen — a
  signed-in customer who cannot buy. Full mock e2e through the gate: **first run 9 failed** (all
  `page.goto` / `browserContext.clearCookies` timeouts in the first seconds, with the machine at
  91–100% CPU through the build phase — browser-side calls, not the server; the gate had reported
  warm), **second run 66 passed / 2 skipped**. **Core run (account spec only, one unit):** 4
  passed / 1 skipped; the signed-in purchase bought `BRANDA-0036-ONE-SIZE-WHI` (alpine-backpack),
  order 1082, stock **1 → 0, now out**. **The guest fallback was NOT exercised:** the core at
  contracts 0.4.8 (before PR C) *ignores* the token — measured directly, `POST /store/carts` with
  `Authorization: Bearer not-a-token` answers 201, same as with no token — so the storefront sent the
  token, the core placed a guest order, and no `refused the customer token` line appeared. The
  401 path is covered by the unit tests only until a core that implements 0.5.1 is available;
  the one ready-made way to see it live is a core with PR C and a deliberately stale session.
  **Next for #312:** hold on `storefront/hold-312` until the manager says core PR C is on main;
  then rebase onto `storefront/phase2`, re-run the gates, one core run (expect the linked order
  and, with a stale session, the fallback line), push, open the PR (body may close #312).
  alpine-backpack is at 0: the journey moves on to the next listed product by itself.
  Constraints from the issue: no token in logs, URLs or client-component props (none of the three
  touched files is a client component); a guest cart completed after sign-in must still work.

- **2.1 (#109) is code-complete and in PR; one acceptance criterion could not be verified.**
  See Done below for what shipped. **The e2e run against the core did not happen: the core does not
  boot on main** — `apps/core/src/jobs/index-products.ts` (window 9, `d258257`) is a CLI script with
  no Medusa job `config`, and the `JobLoader` refuses the boot before :9000 ever binds. Filed as
  **#203** and confirmed there with a clean reproduction: the bootstrap check, Redis, the fallback
  proxy and every other Medusa loader succeed first, so it really is only that file. Everything else
  in 2.1 is green against the mock, and the suite is written so the same spec runs against the core
  the moment it starts. **Re-run this the day #203 lands** — it is 2.1's one unmet acceptance
  criterion and nobody else will notice it is outstanding:
  `E2E_STORE_API_URL=http://localhost:9000 pnpm --filter @platform/storefront-starter e2e`.
  PR #204 merged with the gap recorded in its description.

- **2.2 (#110) — SEO ≥ 95 deviation ACCEPTED by the manager (2026-09-21):** the budget stays at 90;
  the README records the deviation and the partial-prerendering revisit. Background, kept for the
  revisit: **"Lighthouse SEO ≥ 95" is not reliably reachable on these routes.**
  What I found, measured rather than assumed: Next emits page metadata in `<head>` only when it
  resolves before the shell is flushed; otherwise the tags are appended to `<body>` and React hoists
  them at hydration. The DOM is correct either way — every e2e assertion passes — but Lighthouse's
  `meta-description` audit and a raw-HTML crawler see nothing. Taking `GET /store` out of the root
  layout's metadata removed the biggest cause, and it is a real improvement. It did **not** make
  placement deterministic: both catalogue routes still render dynamically because pricing reads the
  currency cookie, so with a cold fetch cache the metadata can still be flushed late. **The same
  build measures SEO anywhere between 92 and 100.** A 95 gate would therefore be flaky, so the
  budget stays at 90 and the README explains why. Making it deterministic means making the catalogue
  routes statically renderable, i.e. taking per-request currency out of the server render — a trade
  against the behaviour 2.1 shipped deliberately, and the manager's call, not mine. Worth revisiting
  when partial prerendering is stable in Next.

<!-- superseded plan, kept for the record:
- **1.3 (#19) PLP + PDP — plan written, waiting for the owner to confirm before building.**
  Bigger than the ~20-tool-call budget in CLAUDE.md, hence the stop. Plan:
  1. `src/lib/catalog.ts` — `listProducts`, `listCategories`, `getProduct` wrappers with cache tags
     (`products`, `categories`, `product:<handle>`) and `revalidate`; all fetching on the server.
  2. `src/lib/variant.ts` — the option → variant resolver (`product.options` × `variants[].options`),
     plus `isAvailable` from `in_stock` / `available_quantity`. Pure and unit-tested.
  3. Components: `ProductCard` (next/image, `Price` with `compare_at_price` strike-through),
     `ProductGrid`, `Pagination`, `SortSelect`, `CategoryFilter` — filter/sort/pagination as plain
     links driven by `searchParams`, so the first render needs no client JavaScript.
  4. Routes: `/products` (page, category, sort, q), `/categories/[handle]`, `/products/[handle]`
     (option selectors as one small client component, `notFound()` on `isNotFound`).
  5. Caching: relax the root layout's `force-dynamic` so PLP/PDP can render statically with
     `revalidate` + tags; keep `getStoreOrNull` non-throwing so `next build` still works offline.
  6. Lighthouse mobile on PLP and PDP against `pnpm mock` — Chrome is present at
     `C:/Program Files/Google/Chrome/Application/chrome.exe`, so `npx lighthouse` can run without
     adding a dependency (the `lighthouserc` and `@lhci/cli` belong to task 1.7). Numbers recorded here.
  7. Tests for the resolver and the search-param parsing; README/CHANGELOG; PR.
-->

## Next — Phase 2 (GitHub issues; acceptance criteria there are authoritative)

- [x] **#446 — DONE, PR #451 merged = `0ed6b7d` (2026-10-10), code commit `1c9b14c`, 0.14.3; 15/15 checks green.** `route-origin.test.ts`
      (×2: `/${defaultLocale}/account`), `seo.test.ts` (one alternate per configured locale, `x-default` on
      the default, count = locales + 1) and `cms-content.test.ts` (metadata in the default locale) import
      `locales` / `defaultLocale` from `@/i18n/routing`. **Measured, unit suite (609 tests):** before —
      default 609 pass; `SUPPORTED_LOCALES=en-US` 5 failed (these 4 + i18n's catalogue test); `en-GB`
      alone 1 failed (seo). After — default 609; `en-GB` 609; `de-DE,en-GB` 609; `en-US` 1 failed =
      i18n's "ships one per configured locale", correct (the starter has no en-US catalogue). Lint,
      format:check, typecheck (22 tasks) green. **One unexplained one-off:** the first default run after
      the edit failed i18n's "covers every namespace a client component asks for" (a test that walks
      `src/`, untouched by this change); output not kept, immediate re-run and three other runs green,
      four suites were run back to back. No e2e, no build.

- [ ] **Nit from the review of #403 ("not now"):** the hero's `<video>` could also carry `poster` (moot
      while the server-rendered poster sits under the overlay).

- [ ] **Nits from the review of #375 (manager: "not now"):** `e2e/order-lifecycle.spec.ts` falls back to
      the documented `operations` dev-fixture password — env-only (`E2E_STAFF_USERNAME` /
      `E2E_STAFF_PASSWORD`) would be cleaner; its `json()` helper puts the Admin API error body into
      assertion messages — keep those PII-free (status + machine code only).

- [ ] **#351 (Integration 2a) — `cb2fef0`, PR #362: 15/15 checks green, CLEAN, reported to the manager (old + "Project manager handoff" session).** Confirmation page: `OrderConfirmationHeader` —
      "Order #N has been placed and is being processed", follow it in Order history (signed in) or
      keep the order number (guest); no email / "confirmed" claim (order is `pending`, nothing sends
      email until Phase 4); contact email shown as a plain detail (`data-testid="order-contact"`,
      which the checkout journey now reads instead of the header). Address step pre-fills the
      signed-in customer's email (`checkoutEmailDefault`, best-effort). 0.12.10. Lint, format,
      typecheck, 525 unit; **no e2e run (machine not mine) — the checkout journey's email check moved
      to `order-contact` unverified in a browser.**
- [ ] **#358 — ruling (manager, 2026-10-06, reconciling two sessions): the store decides via
      `Store.payment.methods` ('card' | 'invoice', Store API 0.5.4, optional on GET /store);
      `STOREFRONT_ALLOW_INVOICE` stays as the INTERIM fallback only when the property is absent
      (removed in a follow-up after #350/#354); Element on the REVIEW step; confirmPayment then
      placeOrderAction with the same key; an abandoned 3DS leaves the cart intact with a recoverable
      message; Stripe packages pinned; the card spec prints one line saying why it skipped. All in
      `5d66699`: `paymentOptions(store)`, `src/lib/card-payment-messages.ts` (`stripeLocale`,
      `cardErrorMessage`), lockfile pinned with a 2-line diff (a plain `pnpm install` re-resolved
      Medusa/Vitest peers — reverted; edit the specifiers and verify `--frozen-lockfile`). Lint, format,
      typecheck, 548 unit. PR body must state the ruling.**
- [ ] **#358 — CODE WRITTEN `d199fdd` on the LOCAL branch `storefront/358-local` (on phase3 `cd06681` +
      memory). NOT pushed: phase3 waits for #362's merge. Manager: "continue as planned" → (A) invoice
      behind `STOREFRONT_ALLOW_INVOICE=1`, (B) Element on the review step. 0.13.0; lint, format,
      typecheck, 542 unit. **Not run: anything in a browser** — the Payment Element, 3DS modal
      selectors in `e2e/card-payment.spec.ts` (`iframe[title="Secure payment input frame"]`,
      `__stripeJSChallengeFrame` → `stripe-challenge-frame`, input names number/expiry/cvc/postalCode)
      are from Stripe's docs, unverified; the CSP too. Needs the owner's test keys in .env + the machine.
      After #362 merges: rebase/move onto phase3 (or merge main into it), merge main, push, PR "Closes #358".
      REQUEST sent: root .env.example to list the two variables.** History: PLAN written 2026-10-06 (CLAUDE.md: > ~20 calls → plan first). Facts: core
      `createSession(stripe)` = manual-capture PaymentIntent, `automatic_payment_methods` with
      redirects off, same intent updated on a new amount; `authorize` at completion: amount/currency
      check, confirms server-side only from `requires_confirmation`, `requires_capture` = authorized,
      **`requires_action` = failed** → the browser must confirm (3DS in Stripe's modal) BEFORE
      `completeCart`. Contract `Store` has **no payment setting** (no invoice flag).
      Plan:
      1. Deps `@stripe/stripe-js` + `@stripe/react-stripe-js` (lockfile is mine).
      2. Publishable key read server-side at runtime: `STRIPE_PUBLISHABLE_KEY_<STORE CODE>` else
         `STRIPE_PUBLISHABLE_KEY` (the core's `NAME_<CODE>` convention); public by design, passed
         as a prop. No key → no Card option.
      3. Payment step: choose Card (when a key) / Pay on invoice (when allowed); the choice creates the
         session (`createPaymentSession(stripe|manual)`).
      4. **Element lives on the REVIEW step** (an Element cannot survive a page change, and Stripe
         wants confirmation at the final action): "Place order" = `stripe.confirmPayment({ redirect:
         'if_required' })` in the browser → on `requires_capture` call `placeOrderAction` (same
         idempotency key) → order `authorized`. `client_secret` passed as a prop (Stripe's design).
      5. Errors, recoverable: declined (Element's message), 3DS abandoned (`payment_intent_authentication_failure`),
         409 `price_changed` (recreate the session, return to review), 402 from completion; never a
         second order (same key; a confirmed intent is reused by the core).
      6. CSP (`src/lib/csp.ts`, runtime — not next.config): script `https://js.stripe.com`; frame
         `https://js.stripe.com https://hooks.stripe.com`; connect `https://api.stripe.com`. Nothing wider.
      7. Mock path: Prism returns a `pi_3Mock` session → Element cannot load against it; under the mock
         (no key) only invoice/manual shows, so the mock e2e stays unchanged.
      8. e2e (core + keys only, skip loudly otherwise): `pm_card_visa`-equivalent card 4242…, a 3DS card
         4000 0027 6000 3184 through Stripe's test modal; declined 4000 0000 0000 0002.
      9. README (running with test keys), CHANGELOG, unit tests (key resolution, invoice gate, error
         mapping, CSP), three clean passes when the keys + machine come.
      **Decisions asked:** (A) where "Pay on invoice allowed" lives — CONTRACT CHANGE `Store.payment`
      (e.g. `{ invoice_allowed: boolean }`, core-owned) vs a storefront env flag for now
      (`STOREFRONT_ALLOW_INVOICE=1`, default off); (B) Element on the review step (recommended) vs payment step.

- [x] **DONE in #351 (`cb2fef0`).** Nits from the review of #334 — carry into the NEXT push, not on their own (manager, 2026-10-05):**
      (1) `playwright.config.ts`: `Number(process.env.E2E_WORKERS)` is NaN on garbage — validate
      (positive integer, else ignore or throw with the reason); (2) its comment says the 4-worker
      suite took 1.2 min, the PR said 1.7 (the diagnostic pass was 1.2, the accepted passes 1.6–1.9 —
      say that); (3) CHANGELOG 0.12.9 says sign-in "more than 5 s", the PR said over 15 s (the first
      failure was the 5 s default expect; with the 15 s deadline it still timed out — say over 15 s).
- [ ] **#247 (cart recovery page) — moved to Phase 3** by the manager: only useful once recovery
      emails are sent.

- [x] **DONE — PR #334 merged as `c2d984a` (2026-10-05).** #327 — 2026-10-04: on `storefront/phase2` as `2f083bf` (0.12.9) + `a767a9d` (spec
      `e2e/local-images.spec.ts`: images present, all the placeholder, no non-local request, nothing
      proxied — not yet run). Plan when the machine is mine: preflight (processes, :3100/:9000), own
      core detached + /health poll, STORE_PUBLISHABLE_KEY + E2E_STORE_API_URL=http://127.0.0.1:9000,
      then three sequential full `playwright test` runs, each a fresh e2e-server build (so a clean
      fetch cache), each logged to its own file with a hard timeout; stop the core after. First check
      a flagged build refuses `SITE_URL=https://x.example` (instrumentation exit). Seed: each full
      core pass buys ~4 units (checkout journey + 2 account purchases + …) — check stock first.**
- [x] **(history, superseded by the entry above)** #327 (REQUEST from window 10, manager decision on the issue) — CODE WRITTEN, committed
      `08b3240` on the local-only `storefront/hold-327` (on top of PR #329's head `e594fc6`),
      CHANGELOG/version 0.12.8 there — **renumber to 0.12.9 when moved (#326 took 0.12.8 on 2026-10-04)**.
      NOT pushed, NOT run against anything. Order changed 2026-10-04: #326 first, then this.**
      - `src/lib/e2e-images.ts`: `E2E_LOCAL_IMAGES` (exactly `1`, inlined via next.config `env`);
        `ProductImage` sends every remote `src` (picsum and the CDNs) to `/e2e-placeholder.svg?w=`
        (`public/`). `e2eServerEnv` sets the flag for build and server.
      - Refused in production: `src/instrumentation.ts` → `instrumentation-node.ts` exits at start
        when the build has the flag and runtime `SITE_URL` is missing / not loopback. NODE_ENV
        cannot be the line (the e2e server is `next build` + `next start`).
      - `e2e-server.mjs` deletes `.next/cache/fetch-cache` before each build (the stale-stock hit).
      - `networkidle` gone: `hydrated(page)` waits for `<html data-hydrated="true">` set by
        `HydrationMarker` (root layout effect; the app has no Suspense/loading.tsx, so one root
        commit hydrates the page). Used by `settleOn` and `clickWhenReady` (journey.ts).
      - Run without the machine: typecheck, eslint, **508 unit** pass; the `ProductImage` test is red
        with the flag branch removed.
      **Unverified until the machine is mine:** (1) `next build` + `next start` with the flag — that
      `register()` really runs at `next start` and exits on a public SITE_URL (try `SITE_URL=https://x.example`),
      and no Edge-runtime warning; (2) a run's network log has no picsum / cloudinary / unsplash
      request (Playwright `page.on('request')` or the trace); (3) acceptance: **three consecutive
      full passes, 0 failures, against the core**; full mock e2e too. Then merge main, PR
      "Closes #327" on the manager's confirm. Brand A inherits by sync (`public/` is new — tell
      window 10); window 10 aligns its own specs.

- [x] **#326 — DONE, PR #331 merged as `a6d6b84`.** `test/starter-defaults.test.ts`
      imports `@/brand/*` at top level, so a clone whose `tokens.ts` uses `next/font/local` fails to
      collect the file before `runIf` is consulted. Fix: dynamic `await import(...)` inside each `it`
      of the gated block. Brand A then drops its sync exclusion. **Written and committed as
      `bdc92e0` on the local-only `storefront/hold-326` (off origin/main `2a0f828`; CHANGELOG
      0.12.8, version 0.12.8). Verified: passes in the starter; fails when a token override is added;
      skips (2 skipped) with a clone name and a `tokens.ts` that throws at import. Typecheck green.
      After #312 merges: move onto `storefront/phase2`, merge main (CHANGELOG/version will conflict
      with 0.12.7 — keep both entries, 0.12.8 on top), gates, PR "Closes #326".**
      **2026-10-04 (order changed by the manager: #326 before #327): cherry-picked onto
      `storefront/phase2` as `3d25ced`, 0.12.8 above 0.12.7; lint, format, typecheck, 503 unit pass;
      PR "Closes #326". `storefront/hold-326` can go once it merges.**

- [ ] **Parked nits from the review of #309 (manager: "not now"):** the build marker describes the
      build on disk, not the running process; an out-of-range `/sitemap/N.xml` answers 200 empty
      after a full catalogue walk; a cold cache can be walked by several requests at once; the
      10k-product cap truncates silently; CHANGELOG indentation in the 0.12.3 entry (fixed in
      passing).
- [ ] **Review nit from #254, still deferred by the manager ("not now"):**
      `apps/storefront-starter/.gitignore` lists `.lighthouseci/` twice. (The other one — the layout
      comment citing a `test/seo-head.test.ts` that did not exist — is fixed in the #274 commit.)

## Decisions made (with reasons)

- **One definition of "a path on this site", plus an origin assertion at every redirect.** The rule
  lived in two copies (`safeReferralTarget`, `safeReturnTo`) and the copy shipped an open redirect;
  it now lives in `src/lib/safe-path.ts`. Two layers on purpose: `isSafeInternalPath` is a claim
  about strings and can be reasoned around again, while `isSameOrigin` on the built URL is what the
  browser will actually do. A future redirect target must use both.

- **CONTRACT CHANGE #270 ACCEPTED as filed (manager, 2026-09-24), all four decisions approved**,
  landing in the next contracts batch after 2.4 merges. One constraint added at landing: `author`
  must be a name **provided or chosen at review time, never derived from customer PII** — so when
  the typed field arrives, do not fall back to `customer.first_name` or anything from the account.
  The producer route is separate (marketing reviews are already moderated Admin-side) and gets wired
  when real review data exists; until then the block rendering nothing is the approved behaviour, and
  no `aggregateRating` is emitted.

- **The referral code is recorded through the existing touch path, not a parallel one.** `/r/{code}`
  builds the same `readTouch` input a `?ref=` visit would, so first-touch preservation, the 4 KB cap
  and the no-PII rule are inherited rather than re-implemented — and window 17's reporting reads the
  field it already reads.
- **A referral link is public input twice over.** The code is shape-checked (no dots: a dot reads as
  a file extension to the middleware matcher) and `?to=` must be a path on this site, because an open
  redirect on a referral link lets anyone borrow the brand's domain. An unusable code still
  redirects: a mistyped link is a customer worth keeping, and it simply records nothing.
- **The review block renders nothing, not an empty state.** "No reviews yet" on every product of a
  new catalogue announces that nobody has bought anything. And **no `aggregateRating` in JSON-LD**
  until the data is real — Google treats an uncorroborated rating as a rich-result violation, and an
  average of `0` would read as "rated zero out of five".
- **Every route is in the bundle budget, via `routes.default`.** An unlisted route was silently
  unchecked, which is how a budget quietly stops protecting anything; but requiring an entry per
  route would fail windows 6 and 13 for a file they are not allowed to edit.
- **The README's budget table is generated and verified.** Budgets had two copies — the file and a
  hand-written table — free to drift. The block is now rendered from the measurement, and the gate
  fails if the routes or budgets differ. Only the budget column is enforced: failing a build because
  a first-load figure moved 200 bytes would train everyone to ignore it.

- **Nothing that differs per environment may be decided at build time.** The deployment model is
  one image, configured per environment at runtime (Helm `env:` per values file). Anything baked by
  `next build` — `next.config.mjs` `headers()`, static routes, prerendered pages — therefore carries
  the build machine's values everywhere. Two 2.2 defects were exactly this: the CSP's `form-action`
  held `http://localhost:8180` in every deployed image (sign-out blocked everywhere), and a static
  `robots.txt` said `Allow: /` in every image (`next build` always runs with
  `NODE_ENV=production`, so the "outside production" check never fired). The fix is structural: the
  CSP is built per request in the middleware, robots.txt is `force-dynamic`. **The earlier advice to
  make `KEYCLOAK_URL` a build argument was wrong** — a build argument cannot carry per-environment
  values into one image — and the REQUEST says so rather than quietly dropping it.
- **Indexing is opt-in (`ROBOTS_ALLOW_INDEXING=1`), not inferred.** A forgotten flag on production
  is noticed the same day; staging in an index outranks the real site and takes weeks to undo.
- **The image-CDN seam is a client component, not `images.loaderFile`.** A loader file switches the
  app to `loader: 'custom'`, and Next then disables `/_next/image` entirely — every non-Cloudinary
  image would 404. A `loader` prop cannot be passed from a server component (functions do not
  serialise). `ProductImage` chooses per image on the client side of that boundary.
- **The bundle budget counts layouts; `next build`'s column does not.** Next's "First Load JS"
  counts only a page's own entry (~1.6 kB less per `[locale]` route). A budget on Next's figure
  under-counts exactly the header and footer a brand grows.
- **Lighthouse runs as an exact `npx` pin, not a devDependency.** `@lhci/cli` added ~950 lockfile
  lines; a devDependency puts that in every install of every window for one CI job.
- **Tools are resolved, not looked up on `PATH`.** `perf.mjs` runs Next's CLI through
  `require.resolve` + `process.execPath`, because `next` is on `PATH` only under `pnpm`; run with
  plain `node`, the server never started and the script reported it as a Lighthouse failure.

- **Brand identity is build configuration; everything priced or per-store stays API data.**
  `src/brand/config.ts` exists because metadata that awaits `GET /store` resolves too late to reach
  `<head>`. The line is drawn at identity (name, description, canonical origin) — prices,
  availability, locales and the theme still come from the Store API, so a brand cannot drift from
  what it actually sells by editing a config file.
- **A relative `seo.canonical` from the API is localised; an absolute one is obeyed.** The API
  returns a locale-less path because it does not know which locale is rendering, and using it
  verbatim pointed the canonical at a URL that only redirects. An absolute value is a deliberate
  cross-site pin (a syndicated product naming its origin) and is left alone.
- **The sitemap is paged in URLs, not products**, because every path appears once per locale — the
  distinction is invisible until a two-locale store passes 2 500 products. `/sitemap.xml` is a
  hand-written index because Next publishes none for `generateSitemaps`, and both read the same
  `sitemapPaths()` so the index can never advertise a page that 404s.
- **A failed catalogue read degrades the sitemap instead of failing it.** A short sitemap costs
  crawl efficiency; a 500 tells the crawler the whole file is broken and it backs off from all of it.
- **The CSP imports `EMBED_HOSTS` from `@platform/cms` rather than copying the host list.** It is
  the same list window 6's Studio validates an editor's embed URL against, so a copy that drifts
  would either block an embed the Studio accepted or permit one it rejected.
- **The Lighthouse SEO budget is 95 and is checked against the worst of three runs.** It was 90
  from 2026-09-21 to 2026-10-01 because the score moved between 92 and 100 on one build; #274
  found the cause (streamed metadata) and removed it. "Worst run" is not pedantry: the defect is
  absent on run 1 and present on runs 2 and 3.

- **A test may assert on our own copy; it may never assert on the dataset.** That is the line the
  Phase 1 e2e crossed, and it is why the suite could not run against the core: the fixture's product
  name, handle, price and SKU were baked into the journey, along with the mock's stateless cart that
  always opened checkout at the payment step. The journey now takes whatever the first product is,
  reads its name off the page, and drives whichever step it lands on. Message-catalogue copy, roles
  and structure are ours and are stable; a product name is not.
- **`currency` is passed into the catalog reads explicitly rather than resolved inside them.**
  `src/lib/catalog.ts` stays free of `next/headers`, so it remains a pure, directly-testable module;
  the two call sites (PLP view, PDP loader) resolve `getCurrency(await getStoreOrNull())`, both of
  which are `cache()`d per render, so metadata and page still share one request. Both PLP and PDP
  route groups already read a cookie in the layout, so nothing became dynamic that was not.
- **The unconfigured default is the core, and `MOCK_API_URL` is what selects Prism.** Precedence is
  `STORE_API_URL ?? MOCK_API_URL ?? core`. Playwright and CI set `MOCK_API_URL` explicitly, so they
  keep their contract-example run without needing the stack, while a developer who configures
  nothing gets the real thing — which is the behaviour that was wrong before.
- **The attribution cookie is capped by reducing `last`, never `first`** (#102). Values are
  truncated on both touches first; only if that still does not fit is `last` reduced to the fields
  that identify a campaign. The first touch is what acquired the customer, so it is the one that
  must survive — the same reasoning that makes `mergeAttribution` never overwrite it.
- **The `content` namespace merge is tolerant of window 6 not having shipped yet** (#178). A hard
  `import` of `src/lib/cms/messages/<locale>.json` fails the whole request while that folder is
  empty; next-intl's own behaviour for a missing message is to log and render the key, so failing
  louder than the library does would turn "window 6 has not shipped its strings" into a broken
  storefront rather than an untranslated `(content)` route.

- **PR flow (manager ruling, 2026-09-05, also in Memory-main global gotchas): ONE branch per window.**
  Stay on `storefront/phase1` for the whole phase. After each task: commit, open a PR from that
  branch, **wait for the manager to merge it (merge commit)**, then continue on the same branch — the
  next PR then contains only the new task. Never create stacked per-task branches; GitHub allows one
  open PR per branch, and stacking makes the merge order fragile. Window 3 got this wrong once: PR #47
  was opened from `storefront/phase1-task-1.2` and has been closed and the branch deleted.

- **Tokens live only as CSS custom properties.** `ThemeProvider` writes `--ui-<group>-<name>` as
  inline styles on its wrapper; the Tailwind preset maps `bg-primary`, `text-2xl`, `rounded-md`, …
  onto them. A brand therefore restyles at runtime from API data — no rebuild, no per-brand CSS
  bundle, which is what ADR 0004 (storefront per brand) needs.
- **`ThemeProvider` is hook- and context-free** (no `createContext`, no `'use client'`), so it works
  as the root of a React Server Component tree. Consequence: there is no `useTheme`; client code
  reads tokens through CSS variables. `Dialog` is the only `'use client'` module.
- **`Price` takes an explicit `locale` prop** (default `en-US`) instead of reading a context — keeps
  it server-renderable on PLP/PDP. Task 1.6 will inject the request locale from next-intl.
- **`Store.theme` is free-form JSON in the contract**, so `parseTheme` narrows it: unknown groups,
  unknown keys and non-string values are dropped. No CONTRACT CHANGE needed — the token shape is
  owned by `@platform/ui` (`BrandTokens`).
- **Native `<select>` for `Select`** — correct keyboard/screen-reader behaviour everywhere, works in
  a no-JS form post, and no popover library to maintain.
- **`Dialog` renders in place, not in a portal**, so it inherits the ThemeProvider's CSS variables.
- **Only two runtime deps added** (`clsx`, `tailwind-merge`); `cva` is replaced by a 20-line local
  `variants()` helper in `src/lib/variants.ts`.
- React 19 (matches Next 15) as a peer dependency; dev deps: Testing Library (react/dom/user-event/jest-dom), jsdom, @types/react(-dom).
- **The API client is the only module that knows the base URL, the key and the headers.** Pages get
  typed data; `Result<K>` / `Query<K>` / `Body<K>` are derived from `operations` in
  `@platform/contracts/store`, so a contract change is a compile error at every call site rather
  than a runtime surprise.
- **Customer tokens are allowlisted by path** (`allowsCustomerToken`): only `/store/customers/*` and
  `/store/orders/{id}` may carry a bearer token; anything else throws before the request is sent.
  Task 1.5's AC becomes a property of the client instead of a habit.
- **Phase 1 renders every route per request** (`dynamic = 'force-dynamic'` in the root layout): the
  layout itself calls `GET /store`, so prerendering would bake one snapshot and force the mock to run
  during `next build`. Task 1.3 adds per-route caching with fetch tags where it pays off.
- **`getStoreOrNull` never throws** — an API outage renders a readable card, and `next build` works
  offline. `getStore` (throwing) stays for pages that should 404/500.
- **Slot registries are lazy getters** (`getComponents()` / `getLayouts()`), because a default layout
  asks for a component slot; a getter keeps that independent of module evaluation order.
- **Brand override = three layers**: `src/brand/tokens.ts` (design tokens), `src/brand/{components,layouts}`
  (slots), and whole route files under `src/app/`. Documented in the app README with what a brand
  must *not* do (patch the kit, add business logic, import the starter after generation).
- **Tailwind 3 with a JS preset**, not Tailwind 4's CSS-first config: the kit's preset is a plain
  object mapping utilities onto the `--ui-*` variables, and v3 consumes it without a rebuild story.
- **`(content)` and `(account)` get layouts and placeholder pages only** — windows 6 and 13 own them
  later (docs/ownership.md); the routes exist so navigation and the 1.7 smoke suite are complete.

- **`force-dynamic` belongs on pages, not on the root layout.** On a layout it forces `no-store` on
  every fetch below it, which would silently defeat the cache tags. It now sits only on `/`, `/cart`,
  `/checkout` and `/account` — pages with no cacheable data of their own that would otherwise be
  prerendered with the store baked in (CI builds with no API reachable at all). PLP/PDP cache at the
  fetch layer and `next build` still needs nothing running.
- **Listing state lives in the URL**, parsed by `parseListParams` and rebuilt by `listHref`. Filters,
  sort and pagination are links and a GET form, so the first render needs no JavaScript, every view
  is shareable and crawlable, and the PDP's `VariantPicker` is the only client component in the
  catalog.
- **The option → variant resolver is pure and lives outside React** (`src/lib/variant.ts`), so the
  server render and the client picker cannot disagree. `withOption` drops an option that a new choice
  makes impossible instead of leaving the selection stuck on a combination no variant satisfies.
- **Query strings are narrowed before they reach the API** — an unparseable `page`, `limit` or `sort`
  falls back to the default rather than producing a 400 from a hand-edited URL.

- **Checkout step reachability does not depend on `payment_session`** (accepted by the manager on
  2026-09-06 in the review of PR #66). The session is a PSP artifact
  with its own lifetime, not customer input: the customer picks a *method* at the payment step, and
  `placeOrderAction` creates the session immediately before authorising. Gating review on it would
  strand a customer whose session expired between steps — and it also made the review step
  unreachable against the stateless mock, which is what surfaced the problem.
  **Window 7 must revisit this for hosted fields:** Stripe needs `client_secret` while the customer
  is still on the payment step, so the session has to exist *before* review, not at place-order.
  Related: `createPaymentSessionAction` currently redirects and returns nothing, so the
  `client_secret` from `POST …/payment-session` is discarded — window 7 will need it on that page.
- **The idempotency key is stored as `<cartId>:<key>`** and validated on read, so a stale cookie can
  never attach a previous cart's key to a new order. Cleared on success.
- **Errors are mapped from the contract's `code`, never from messages** (`mapCheckoutError`), so the
  409/402 handling the AC asks for is a pure, unit-tested function rather than string matching.
  The `out_of_stock` payload is `details.available` — **not** `available_quantity`, which is the
  field name on `Variant` and the wrong guess I originally made (caught in review of #66).
  `available_quantity` is kept only as a fallback.
- **Open question for Phase 2 — the idempotency key is not rotated after a `402`.** A customer who
  clicks "try another method" retries `complete` with the same key. If the core caches error replies
  per key, that replays the decline instead of attempting the new payment; if it only caches
  successes, the retry is correct and the key is what stops a double charge. **Windows 7 and 1 own
  the decision in Phase 2**; the storefront follows whatever the core guarantees. Raised by the
  manager reviewing #66; no code change now.
- **Playwright drives the system Chrome (`channel: 'chrome'`)** instead of downloading browsers, and
  starts a *production* build — `next dev` differs enough around caching and server actions that a
  green dev run proves little.

- **`NextResponse.redirect()` defaults to 307, which preserves the request method.** Sign-out is a
  POST, so the browser was re-POSTing to Keycloak's logout endpoint, which does not end an SSO
  session that way: the customer was signed straight back in on their next visit. Fixed with an
  explicit 303. Caught by the e2e, not by review.
- **The account e2e specs run serially.** They share one Keycloak fixture user, and the sign-out
  test ends that SSO session server-side — in parallel it bounced a sibling test back to the login
  form mid-flow. That is what the first full-suite failure was.
- **Sign-out is POST-only**, so a prefetch or an image tag cannot sign a customer out, and
  `safeReturnTo` accepts only same-site paths so sign-in cannot become an open redirect.
- **No silent token refresh.** Cookies cannot be written during a render, so a page with an expired
  token redirects through `/account/sign-in`; Keycloak's SSO session makes that invisible to the
  customer. Window 13 can revisit with a server-side session store — the session currently lives in
  the cookie and is therefore bounded by ~4 KB.

- **Supported locales are build config, reconciled with the store at render.** Routing has to be
  decided in middleware, before any API call, so `SUPPORTED_LOCALES` (default `en-GB,de-DE`) drives
  the prefix and `assertStoreOffersLocale` 404s anything the store does not offer.
- **`localePrefix: 'always'`** — one canonical URL shape, no duplicate content between `/products`
  and `/en-GB/products`, and `hreflang` alternates that all look the same.
- **The cart is created in the request locale and the chosen currency**, not the store defaults —
  the contract fixes both at creation, so a `/de-DE` shopper paying in GBP must get a `de-DE`/`GBP`
  cart. `country` stays the store's: it is the market, not a preference.
- **Formatting follows the URL locale, not `store.default_locale`.** Using the store default meant
  `/de-DE` rendered `€19.99`; the acceptance criterion is exactly this, and it was wrong until the
  live check caught it.
- **Anything derived from a cookie must be *read back* from the cookie, not re-derived from the
  store.** The switcher and the footer showed `store.default_currency` while the cookie and the cart
  held the customer's actual choice: every layer was individually correct and the UI still lied.
  Review of #96 caught it; `test/currency-roundtrip.test.ts` now walks switcher → cookie → cart.
- **Currency is a cookie, not a path segment.** The same URL priced in EUR or GBP is the same page,
  so it does not belong in the URL; it is validated against `store.currencies` before use and fixed
  on the cart at `POST /store/carts`, as the contract requires.
- **Route handlers stay outside `[locale]`**: `/health` must answer the probe without a redirect and
  `/auth/*` has a callback URL registered with Keycloak. Everything else redirects through
  `redirectLocalized`.

- **`NextIntlClientProvider` ships the whole catalogue unless told otherwise**, and that alone kept
  PLP and PDP under the Lighthouse budget (89/85, on blocking time — LCP and CLS were always fine).
  Passing only the namespaces the `'use client'` components use took PDP TBT from 530 ms to 30 ms.
  The budget earned its place immediately: nothing else would have surfaced this.
- **Playwright browser choice is conditional** (REQUEST #84): local Chrome, CI chromium.
  `infra/ci/run-e2e.sh` decides what to install by grepping the config for a pinned
  `channel: 'chrome'`, so that literal must not appear in the source when CI runs — it is computed.

- **First touch is never overwritten; last touch always is.** Crediting the last campaign for the
  first one's work is the entire failure mode this feature exists to avoid, so it is a property of
  `mergeAttribution` and is tested directly, not an incidental result of the write order.
- **Only the referrer's origin is stored.** A full referring URL routinely carries a query string
  with an email address in it; the origin is all attribution needs, and a test asserts no PII
  survives serialisation.
- **Attribution is refreshed onto the cart before `complete`, and never fatally.** `complete` has no
  request body (see #100), so the last touch has to be `PATCH`ed onto the cart first; a failure
  there is logged and swallowed, because losing a marketing attribute must not cost the order.

## Blocked / waiting

- Nothing blocking. 1.1 and 1.2 are merged; 1.3 is planned and waits only on the owner's go-ahead
  (CLAUDE.md's ~20-tool-call rule).
- Both filed issues are **accepted and on main** (merged into this branch on 2026-09-05):
  - **CONTRACT CHANGE #41** — `Store.theme` is documented as the `BrandTokens` shape; examples and
    the seed use the singular group names. Manager ruling: **keep the plural aliases in `parseTheme`
    as tolerance through Phase 1**; revisit in Phase 2.
  - **REQUEST #46** — `**/.next/` in `.prettierignore` and `**/next-env.d.ts` in the root eslint
    ignores. The local papercut below is gone.

## Gotchas learned

- The kit colours are bare `var(--ui-color-*)`: Tailwind 3 emits NOTHING for `bg-x/50` on them (no rule, no warning). A class-name test cannot see it; compile the real config and read computed styles (jsdom does not resolve var(): substitute the token values first). (12-22)
- `user.click` (RTL turns act off for user-event) returns before an async `startTransition` has finished; a plain `rerender` then can be held back ("suspended inside an act scope, but the act call was not awaited") and the DOM stays old, under load only. Hold the async work with a hand-made promise, settle it in `await act(async () => …)`, and rerender inside `await act`. To measure a flake fast: repeat the describe N times in one vitest run with busy processes, not the whole suite. (12-22)
- A state update made DURING render (the "compare with the previous prop" pattern) can be undone by an earlier no-op `setState(sameValue)` still in the queue: the notice showed for one render and vanished (D3, `useEditNotice`). Use an effect with a ref for it. (12-04)
- A stale check compares `updated_at`, so the form must send the `updated_at` of the values it SHOWS. Client state survives `router.refresh()` / `revalidatePath` while props do not: key an edit form by `updated_at` (#675, #974), and test it with `rerender` + a newer record. (12-04)
- A `datetime-local` value has no zone: parsed in a server action it is read in the SERVER's zone (#963 BLOCK). Convert to an instant in the browser; send an untouched value back exactly (the input drops seconds); the server refuses zone-less strings. Test with `process.env.TZ` pinned to a non-UTC zone (assert the offset), and restore it in afterAll. (11-25)
- jsdom does not see user-event's uploaded files for a `required` file input's validity: clicking submit silently does nothing. Use `fireEvent.submit(form)` in tests. An `<img alt="">` has no `img` role (presentational): query it by tag. (11-19)
- **A stable wrong page baselines perfectly (2026-11-11, #797):** brand C's visual suite shot its 404 (hard-coded /en-GB). Assert status 200 + a page-specific element before any screenshot. And a demo that changes SUPPORTED_LOCALES stops the e2e server (its warm-up 404s) rather than exercising the spec: mutate the path instead.
- **WHATWG URL is not a CSP-source validator (2026-11-10, #783):** new URL("https://a.example;script-src-elem").origin equals the input; validate tokens with a strict grammar and pin the whole policy string (a Map-based test hides a duplicate directive).
- **A per-route CSP binds to the first document (2026-11-10, #783):** a soft navigation keeps the old policy both ways; zone crossings must be full page loads, enforced and e2e-asserted.
- **A CSP violation watcher must outlive navigations (2026-11-10, #782):** a list in window resets on every full load; use page.exposeFunction. And a mutation that changes the nonce consistently proves nothing; inject an un-nonced inline script instead.
- **A new route changes the bundle README table (2026-11-10):** the gate fails on "lists different routes" even when every size is in budget; sync the table in the same PR.
- **Lighthouse on this laptop: record benchmarkIndex per run (2026-11-10, #762).** The CPU can sit at 1400 of 3800 MHz (index 1300–3600); the slow-CPU runs ARE the worst runs, so a before/after measured at different times can show a fake −200 ms. Interleave A/B (both builds served at once, alternate single runs), and use the CI perf leg (it prints LCP + benchmark per run) as the independent check; CI runners also differ (~2400 vs ~4100).
- **A test timeout that only fires under load is usually CPU work inside the test (2026-11-06, #620):** compare the test alone vs inside the full suite (`--reporter=verbose`); move fixed setup (YAML parses, schema compiles) to collection time, which has no per-test timeout, instead of raising the timeout.
- **`.then(ok, fail)` does not catch what `ok` throws (2026-11-05, #727 review):** a never-throws helper needs `.then(ok).catch(fail)`, and a 200 body is untrusted input — validate the shape before touching `.items`.
- **Another session's Prism can hold :4010 with an OLD store spec (2026-11-05):** `/store/recommendations` answered
  NO_PATH_MATCHED. Playwright reuses an existing :4010 locally, so point `MOCK_API_URL` at a private Prism
  (e.g. :4120, `prism mock packages/contracts/openapi/store-api.yaml --port 4120`) and never kill the other one.
- **React 19 hoists `<link rel="preload" as="image">` for an eager `<img>`** in renderToStaticMarkup — strip it before
  comparing markup in a test. The real `ProductCard` is lazy (no priority), so rails add no preloads.

- **`pnpm add` in this monorepo re-resolves unrelated peer suffixes** (Medusa, Vitest) in the lockfile
  — three times now. Revert the lockfile and hand-add only the importer entries, then prove it with
  `pnpm install --frozen-lockfile` (#358, #445, #448).

- **`@platform/cms` lives in `cms/`, outside `packages/*`** — `pnpm --filter "./packages/*" build` skips it. After
  merging a window-6 change, also `pnpm --filter @platform/cms build`, or `src/lib/cms/*` shows TS errors
  for exports that exist (#385: `HeroVideo`, `CLOUDINARY_VIDEO_URL_PATTERN`).
- **`test/cms-render.ts` (window 6) calls function components directly**, so a hook-using client
  component inside a CMS tree crashes it (`useState` of null). Keep hooks in a `'use client'` island
  exported through `memo(...)` — the renderer flattens object-typed elements (#330).

- **Admin API 503 `authorization service unavailable` / `FgaValidationError` = this worktree's .env has
  no OpenFGA ids.** `pnpm --filter @platform/auth-sdk fga:seed` (reuses the shared store, writes the
  ids into .env), then restart the core. Check the raw response before trusting a read: a dry run
  printed `settings: {}` from an error body.
- **The seeded `owner` has OTP** — the test-cli password grant answers `invalid_grant` for it. Use the
  staff user that holds the operation's relation (e.g. `store-admin` for updateStore on brand-a).

- **`next/dynamic` called from a SERVER page does not lazy-load a client component**: it still
  server-renders it and lists its chunk in the page's entry (`app-build-manifest.json`), so the bundle
  budget counts it. Lazy means a `'use client'` wrapper with `next/dynamic(..., { ssr: false })`
  (#365: 140 → 134.8 kB).

- **Prism keeps no state: every cart example has `payment_session: null`.** A placement rule of "no
  session → back to the payment step" loops on the mock (review → payment, #365's CI). The customer's
  choice is remembered per cart instead (`src/lib/payment-choice.ts`).
- **Escaped backticks: never `sed 's/\`/`/'` and never a quoted heredoc with backslash-backtick.**
  GNU sed reads backslash-backtick as "start of buffer" and prefixed EVERY line with a backtick (twice on
  2026-10-06). Write files with the Write tool, or repair with Python (`chr(92)+chr(96)`), keeping
  `newline=''`.

- **Never write a secret-shaped literal anywhere — tests, memory, PR bodies, commit messages.**
  gitleaks scans every branch's full history in CI, so one quoted Stripe-key-shaped string in a
  memory commit (2026-10-06, #365) turned the secret scan red on every open PR until the manager
  extended the allowlist. Describe it instead ("the sk_test fixture"); test fixtures for "a wrong
  key" use shapes no rule matches (e.g. 'not-a-publishable-key').

- **The e2e build keeps `.next/cache/fetch-cache` between runs**, so a core run can render stock
  cached by an earlier core run (CATALOG_REVALIDATE): the PDP said purchasable, the core said 0,
  add-to-cart answered "That item just sold out". `rm -rf apps/storefront-starter/.next/cache/fetch-cache`
  before a core run that follows another one. Candidate for #327's e2e-flag work.

- **An interrupted or rejected command may still be running.** On 2026-10-02 the owner stopped
  one of my steps; the five-pass e2e loop I had launched carried on in the background, and the
  next run overlapped it: `:3100` already held, `chrome-error://`, `Cannot find module
  .next/server/middleware-manifest.json`, and three real orders nobody asked for. **Before any
  run after an interruption: list the processes started from this worktree (PowerShell
  `Get-CimInstance Win32_Process`, filter the command line on `wt-storefront`) and check `:3100`
  is free.** A leftover `passes` log is not evidence either way.
- **Never start a server in a command that waits for it.** Starting the core with the Bash tool's
  background mode looked like a 24-minute hang to the manager, because the step never returned.
  Start it detached, return, then poll `/health` in a separate, bounded loop (60 s). Every e2e
  invocation gets a hard `timeout` as well as Playwright's `--global-timeout`.
- **The core can fail to boot with `Cannot find module 'zod'`, from Medusa's own code**
  (`@medusajs/medusa/dist/api/admin/property-labels/validators.js`). Medusa has no `zod` linked
  beside it and resolves it only through pnpm's hoisted `node_modules/.pnpm/node_modules/zod`;
  this worktree's install had no such entry (the main checkout did). `pnpm install
  --frozen-lockfile --force` recreated it — and took 15 m 41 s, during which nothing else can run.
  Not an `apps/core` import; reported to the manager for routing. Check
  `ls node_modules/.pnpm/node_modules/zod` before planning a core run.
- **Another window's core may not be there.** The core on `:9000` belongs to whoever started it.
  When the other windows stop, a core run needs my own: `CORE_STORE_API_FALLBACK=1
  CORE_STORE_API_FALLBACK_URL=http://127.0.0.1:4010 pnpm --filter @platform/core dev`, detached,
  and stopped afterwards.

- **A "does not contain X" assertion needs a "does contain the thing that would carry X" in
  front of it.** My robots.txt origin test passed on a file with no origin in it at all
  (`Disallow: /`), and the sitemap test compared the index with its own pages, which agree just
  as well when both are wrong. Assert presence, then equality with a value computed in the test,
  then absence — and run the test against the defect it is for. Second time the reviewer caught
  a check of mine that could not fail (the first: the LHCI gate).
- **One window measures at a time.** While another window is taking timed runs: file edits and
  git only — no builds, tests, e2e, Lighthouse or servers — until the manager says the machine is
  free.
- **An e2e run against the core needs `STORE_PUBLISHABLE_KEY` in the shell**, not only
  `E2E_STORE_API_URL`: the app's built-in default key is the mock's, and the core answers 401 to
  it. The seeded key is in the repo-root `.env` (which Next does not read). Export it; never print
  it.
- **Prism answers `GET /store/products` with the same example for every `sort` and `category`**,
  and its cart, review and order examples agree with each other. So against the mock a journey
  can prove rendering and consistency, never ordering, filtering or that an order was placed. A
  test that cannot fail against a backend must skip there with the reason, not pass.

- **`next build` still prints the prerender marker for `/sitemap/[__metadata_id__]` after
  `force-dynamic`.** `generateSitemaps` lists the ids like `generateStaticParams`, so the route
  table shows `/sitemap/0.xml` under it. Nothing is prerendered: no `.body`/`.meta` file exists
  under `.next/server/app` and `prerender-manifest.json` has no sitemap route. Check the
  artefacts, not the table.

- **LHCI checks an assertion against the BEST run unless told otherwise** (`aggregationMethod`
  defaults to `optimistic`; `@lhci/utils/src/assertions.js`). "Median of three" was written in
  three places here and was never true. Worse, I raised the SEO budget to 95 in #299 and called
  it a guard: the broken build scores 100, 92, 92, and best-of-three passes it. **A gate is only
  proven by running it against the defect and watching it fail** — I showed the e2e red and
  never the gate. Caught by the reviewer of #299.
- **An empty header value and a missing header are different requests** and Next treats both as
  "no user agent". `node:http` sends `user-agent:` with an empty value when asked to; the spec
  covers both.

- **Next streams `generateMetadata` into `<body>` for any user agent outside `htmlLimitedBots`
  (15.2+), and never consults the pattern for a request with no `User-Agent`.** The older entries
  below that call head placement "timing-dependent" describe the symptom, not the cause: streamed
  metadata is a race the first request to a route after boot can win, so a single curl or
  Lighthouse's run 1 says HEAD and everything after says BODY. Probe with byte offsets, at least
  twice, with a real browser user agent — and with none (`node:http`; `fetch` and Playwright's
  client always send one).
- **Git Bash rewrites an argument that starts with `/` into a Windows path** (`/en-GB` became
  `C:/Program Files/Git/en-GB` inside a node script's argv). Prefix `MSYS_NO_PATHCONV=1` or do not
  pass URL paths as arguments.
- **After a reboot Windows can reserve TCP 3020–3419** (`netsh interface ipv4 show excludedportrange
  protocol=tcp`), which covers :3100 and the brands' :3101–3103: `next start` dies with
  `listen EACCES 0.0.0.0:3100`. It is a system setting — report it, do not fix it. A probe that
  needs no fixed port can run on a spare one (`PORT=4100`); Playwright and `perf` take
  `E2E_BASE_URL` / `PERF_PORT`.
- **`pnpm mock` failing with `EADDRINUSE 0.0.0.0:4010` while nothing listens there** means the dead
  Docker backend still holds the port. The mock that counts is the Docker one; do not start a second.

- **URL parsing strips tab, newline and carriage return *before* parsing, so `/\t/evil.example`
  resolves to `https://evil.example`.** A path guard that checks only the leading characters cannot
  see it, and `searchParams.get()` decodes `%09`/`%0A`/`%0D` into exactly those characters. This was
  a live open redirect in `/r/{code}?to=` **and** in sign-in's `returnTo` (worse: followed after
  authentication). Reject control characters, and re-check the resolved origin before redirecting.
  Caught in review of #273, not by me.
- **A literal control character breaks its own guard's source.** Writing `\u2028` into a regex
  literal as the real character makes TypeScript report "unterminated regular expression literal"
  (it ends the line), and a literal `\x00`–`\x1f` class trips ESLint's `no-control-regex` — which is
  a good rule, because that pattern is usually a typo. Checking code points in a small loop says
  what is refused and survives any editor.

- **The perf gate failed on its own defaults, and I reported it green from a stale run.** 2.3 added
  `perf` and changed `robots.txt` to `Disallow: /` unless `ROBOTS_ALLOW_INDEXING=1`, in the same PR.
  The `perf` run I quoted happened before the robots change; afterwards Lighthouse's
  `is-crawlable` audit fails and SEO drops from ~92 to **58**, so the CI job in REQUEST #257 would
  have failed the first time it ran. `perf` now sets the variable, because it measures the
  configuration that ships. **Re-run every gate after the last change in a PR, not after the last
  change you happened to be thinking about.**

- **A `public/*.html` file would be served with no CSP.** The middleware matcher skips anything with
  a file extension and the policy now lives only in the middleware, so a static HTML page in
  `public/` is a document with no policy at all. This app ships no `public/`; a brand that adds one
  must serve such a page as a route rather than widen the extension rule, which exists to keep the
  middleware off every image and script.
- **A route outside `[locale]` needs the middleware matcher changed, not just the file.** Without
  adding `r/` to the exclusion, `/r/CODE` is rewritten into `/en-GB/r/CODE` and 404s. Unit tests
  cannot see this — it is why `/r/` has an e2e spec.
- **Walking a rendered tree in a test stops at a child component** unless the walker invokes it: the
  `aria-hidden` stars live inside `<Stars>`, so the first version of the a11y assertion passed
  vacuously against a tree that did not contain them. A test helper that silently sees less than the
  page does is worse than no test.
- **A namespaced `getTranslations` mock must carry the namespace.** Mocking it as
  `() => (key) => key` makes every assertion about a message key match the wrong string, so the test
  agrees with itself and not with the page.

- **`next.config.mjs` `images.loader: 'custom'` disables `/_next/image` entirely** — requests to
  it 404, including for hosts `remotePatterns` allows. A "custom loader with a fallback to the
  optimiser" cannot exist; choose the loader per image instead. Verified with a production server.
- **Middleware reads `process.env` at runtime** (unlike `next.config.mjs` `headers()`): built with
  no `KEYCLOAK_URL`, started with the staging value, the middleware-set header carried the staging
  origin. `next.config.mjs` `env: {…}` is the way to hand it a genuine build-time constant.
- **A package barrel without `sideEffects: false` is not tree-shaken.** Importing three pure
  functions from `@platform/ui` cost 1.5 kB of first-load JS per image route; a dedicated subpath
  export cost 0.2 kB. The bundle budget is what surfaced it.
- **Python reading a heredoc on Windows mis-decodes non-ASCII**, so a `str.replace` anchored on text
  containing `──` or `—` silently fails to match a UTF-8 file. Anchor on ASCII-only lines, or write
  the script with the Write tool and run it with `python -X utf8`.
- **`git show origin/main:path` is mangled by Git for Windows** (`origin\main;path`); prefix
  `MSYS_NO_PATHCONV=1`.
- **The deployed storefront has never had `SITE_URL` set** (Helm dev/staging values), so its OIDC
  redirect URI is `http://localhost:3100/auth/callback` — sign-in cannot work there. Phase 1 code,
  window 5's values; in the 2.3 REQUEST.

- **Never amend a commit to record that commit's own SHA.** Amending changes the SHA, so the value
  just written down is immediately false — 2.2 was recorded as `1c17497` while the commit that
  merged is `9192ac4`, and the manager caught it in review. A commit cannot contain its own hash.
  Record a SHA in the *next* commit, or write "this commit" and let the log answer.

- **`form-action 'self'` breaks OIDC sign-out, silently and only in a browser.** Chrome evaluates
  `form-action` against the URL **after** redirects, so a POST to our own `/auth/sign-out` that
  answers `303` to Keycloak's `end_session` endpoint is blocked outright — the local cookie is
  already gone, the SSO session survives, and the customer is signed straight back in. Nothing on
  the page looks wrong; `curl` sees a perfectly good 303. Caught by the account e2e on CI (which
  requires Keycloak, where locally it skips) and reproduced in the browser console. The policy must
  list the identity provider's origin.
- **`headers()` in `next.config.mjs` is evaluated at BUILD time**, even though `next start` loads
  the config file at runtime — the headers are written into the routes manifest. Verified by
  building with one `KEYCLOAK_URL` and starting with another: the built-in value wins. Anything
  environment-dependent in a header must therefore be set at image build time, or moved to the
  middleware (which the matcher would limit to non-`/auth`, non-`/api` routes).

- **`localhost` resolves to `::1` on this machine and nothing listens there.** Every local HTTP
  check must use `127.0.0.1` — `curl http://localhost:4010/store` returns 000 while the Prism
  container is plainly up and serving, and `lighthouserc.json` could not connect to a running
  server until its URLs were changed. This wasted real time twice, and it is also why a "the core is
  not answering" conclusion should always be confirmed from the process log rather than from curl.
- **Next puts page metadata in `<head>` only when it resolves before the shell is flushed.**
  Otherwise the tags go at the end of `<body>` and React hoists them at hydration: the DOM is
  correct, every Playwright assertion passes, and Lighthouse's `meta-description` audit still fails.
  It is timing-dependent, not a static property — the same build scores 92 with a cold fetch cache
  and 100 with a warm one. Do not conclude "fixed" from one curl; measure repeatedly.
- **`generateSitemaps()` serves `/sitemap/<n>.xml` and publishes no `/sitemap.xml` index.** A
  `robots.txt` pointing at `/sitemap.xml` therefore advertises a 404. Verified by requesting it,
  not assumed.
- **Lighthouse writes `.lighthouseci/` into the package**, which `pnpm format:check` then flags in
  26 files. Gitignored locally; the root `.prettierignore` line belongs to the main window, and CI
  never sees the directory, so it is only a local annoyance — worth folding into 2.3's REQUEST to
  window 5 if the Lighthouse job ever shares a runner with the format check.

- **`/tmp` is shared by every worktree on this machine — never use a predictable name there.**
  All windows run on one Windows box, so `/tmp/<something>.log` is one file for all of them.
  Hit twice on 2026-09-09: `/tmp/pr-body.md` still held **window 5's** infra PR text when I went to
  create mine (`gh` would have opened the PR with the wrong body if the write had not failed first),
  and `/tmp/core-dev.log` was being written by **window 9's** core in `../wt-search`, so I was
  reading another window's boot errors as though they were mine. Same hazard class as the shared git
  stash. Use the session scratchpad directory instead; if a temp file must be read back, check it is
  really yours (the paths inside a stack trace name the worktree that produced it).
- **The core does not boot on main (2026-09-09, issue #203).** `apps/core/src/jobs/index-products.ts`
  is a CLI script with no `config` export, and Medusa's `JobLoader` scans `src/jobs/` at boot and
  requires one from every file: "Config is required for scheduled jobs", before :9000 binds. Nothing
  caught it because the core's tests mount `mountCoreMiddleware` on a bare Express app and never run
  Medusa's loaders — the hq-rbac lesson again. **Check :9000 answers `/health` before planning any
  work that depends on the core.**
- **`playwright.config.ts` sets the app server's env explicitly**, so the repo-root `.env` is not
  what decides the backend in an e2e run. Next only reads `apps/storefront-starter/.env*` anyway;
  the root `.env` reaches a process only when something loads it (the core does, via `loadDotenv()`).
  A worktree has no `.env` of its own until `pnpm dev` writes one — `cp .env.example .env` is enough
  to run the core locally, and it is gitignored.
- **`page.waitForURL(<pattern matching the current URL>)` returns immediately**, so a loop that
  advances through steps re-processes the step it is already on: the second pass clicks a button the
  first submit has already disabled (`aria-busy`), and the click hangs until the test times out.
  Wait for the URL to *change* (`(url) => !url.pathname.endsWith('/' + step)`), not merely to match.
- **Server-action forms detach their submit button at hydration** (`useActionState` replaces the
  server-rendered form), so a click landing in that window fails with "element was detached from the
  DOM". Waiting for the step's `<h1>` and `networkidle` before acting is what makes it deterministic.
- **Rebuild `@platform/contracts` before believing a typecheck failure about contract types.** The
  generated sources are committed but the `dist/` the app resolves is not, so a freshly merged
  contract version reports as missing properties (`'currency' does not exist on type …`) until
  `pnpm --filter @platform/contracts build`. Running package scripts directly also skips turbo's
  `^build`, which is why the cms suites fail to resolve `@platform/cms` unless it is built first —
  the root `pnpm test --filter …` does it for you.

- **`metadata` does not exist anywhere in the Store API spec** (`grep -c metadata store-api.yaml`
  → 0), despite issue #62 stating it was free-form in contracts-v0.1. `completeCart` has no request
  body at all either. Check the spec before believing an issue's description of it —
  CONTRACT CHANGE #100. Prism accepts the extra field because no schema sets
  `additionalProperties: false`, which is what makes building ahead of the contract possible here.
- Heredocs mangle `
` inside string literals (the operator's own memory says as much). Multi-line
  string fixtures belong in a file written with the Write tool — `test/fixtures/directives.ts`.

- **A conflicted branch means GitHub runs no CI at all** — PR #96 sat with zero checks, not failing
  ones, because `pnpm-lock.yaml` conflicted with main. Merge main *before* asking for review, or the
  greens being reported are from a stale commit. Resolve the lockfile with `git checkout --theirs
  pnpm-lock.yaml && pnpm install`, never by hand.
- Layout/component slots are React Server Components and one may be `async` (the footer reads a
  cookie), which `ComponentType` cannot express — `src/lib/slots.ts` types them as
  `(props) => ReactNode | Promise<ReactNode>`.
- The app's `tsconfig` sets `jsx: preserve` for Next, so Vitest needs `esbuild: { jsx: 'automatic' }`
  or importing a component in a test fails with "React is not defined".
- An async server component can be tested by calling it directly and walking the returned element
  tree — no DOM, no RSC renderer. That is how the switcher's selected value is covered.

- **next-intl logs `MISSING_MESSAGE` and renders the key name — it does not throw.** A typo ships as
  visible rubbish and every end-to-end assertion still passes; `checkout.confirmation.deliveryAddress`
  did exactly that. `test/i18n.test.ts` now resolves every `t('...')` call against the catalogue, and
  the check was verified by deleting a key and watching it fail.
- `redirect()` from `next/navigation` drops the locale prefix and lands on a route that does not
  exist. Use `redirectLocalized`, and **`return`** it: `await` does not narrow control flow, so TS
  reports "function lacks ending return statement" and the code after it stays reachable.
- Vitest cannot resolve next-intl's own `next/navigation` import from inside pnpm's isolated store;
  `test.server.deps.inline: ['next-intl']` makes Vite resolve it from the app.
- Moving pages under `[locale]` means the root layout moves too — `<html lang>` has to be the locale
  being rendered, so `app/layout.tsx` is deleted and `app/[locale]/layout.tsx` is the root.

- The realm seeds Jane's username as **`jane@example.com`**, not `jane` as issue #21 says; the
  password is `jane`. Keycloak's login page needs `#username` / `#password` locators — a
  label-based locator matches the password input *and* its "Show password" toggle.
- Keycloak is a container, not a `pnpm` script, so Playwright does not start it. The account specs
  skip when it is unreachable unless `E2E_REQUIRE_KEYCLOAK=1` — CI must set that (task 1.7) or a
  missing dependency would pass quietly.
- **Never run `pnpm dev --reset` while other windows are building.** It is
  `docker compose down -v`: it wipes every volume (Postgres, Redpanda, Keycloak) and then exits
  without bringing the stack back up, destroying the other windows' database and seed state.
  `pnpm dev --down` stops without wiping; `pnpm dev` boots and re-seeds.
- **Keycloak now persists realms** (`KC_DB: dev-file` in the keycloak volume, "imported once, then
  kept"). A restart no longer re-imports them, so the note in Memory-main's global gotchas about
  re-importing on every start is out of date. The only refresh paths are
  `node infra/keycloak/reimport.mjs <realm>` or wiping the `keycloak-data` volume.
- **Compose mounts `../keycloak` from *this worktree*.** Re-importing or recreating Keycloak from a
  worktree whose realm JSON is behind main installs the stale realm for everybody. Check
  `git diff origin/main -- infra/keycloak/` before touching Keycloak, and merge main first.

- **The Prism mock is stateless and answers from the contract's examples.** `CartWithItem` already
  has email, address and a delivery option, so the e2e journey enters checkout at the payment step;
  a PATCH never changes what the next GET returns. Any flow whose guard depends on state the mock
  cannot persist will loop — that is how the payment-session gating bug above was found. It also
  means `GET /store/products/{handle}` returns the example for *any* handle, so a 404 path cannot be
  exercised end to end.
- The e2e journey failed **once**, on the very first (cold, 4-worker) run, then passed four times
  including a fresh cold build. The artifacts were cleared before I could read them, so the cause is
  not established — worth watching when task 1.7 puts this in CI.
- `redirect()` signals by throwing, so in a server action it must be called **outside** the
  `try/catch` around the API call, or the redirect is swallowed as a failure.
- Writing a cookie is only allowed in a server action or route handler, never while rendering a
  page — hence `getCart()` (read, page-safe) being separate from `getOrCreateCart()` (action-only).

- **Lighthouse must be run against `next start`, never `next dev`** — dev is unoptimised and scores
  meaninglessly low. Chrome is at `C:/Program Files/Google/Chrome/Application/chrome.exe`; set
  `CHROME_PATH` and use `npx -y lighthouse@12 … --chrome-flags="--headless=new --no-sandbox"`; no
  dependency needed (the budgeted `lighthouserc` belongs to task 1.7).
- **Next streams metadata into `<body>` when the root layout's `generateMetadata` is async**, and it
  is here because it awaits `GET /store` for the title template. React hoists the tags at hydration,
  but Lighthouse only counts metas in `<head>`, so the PLP scores `meta-description` = 0 even though
  the tag is present and correct in the DOM (verified). Cost: SEO 91 instead of 100 — performance,
  the actual acceptance criterion, is unaffected. **Phase 2 SEO task: take the brand name from build
  config instead of the API so root metadata is static.**
- The API returns `seo.canonical` as a *path*; without `metadataBase` Next emits it relative and
  crawlers reject it. `metadataBase` is set from `SITE_URL` (default `http://localhost:3100`).
- The mock's product media are `res.cloudinary.com/demo/...` URLs that 404, so PLP/PDP show empty
  image boxes and Lighthouse reports `errors-in-console`. Mock data, not a defect.
- `next build` fails with `EPERM … .next/trace` while a dev or start server is running on the same
  `.next`. Stop the server first (`netstat -ano | grep :3100`, then `taskkill //PID <pid> //F`).

- **All worktrees share one object database and one set of refs** (`.git` here is a gitdir pointer to
  `commerce-platform/.git/worktrees/wt-storefront`). A branch is therefore *not* private to a
  worktree: commits made here on `storefront/phase1` are immediately visible to the manager's
  checkout, which can merge them without a push. That is how tasks 1.1 and 1.2 both landed in PR #39
  even though 1.2 was deliberately never pushed. Practical rule: **committing to the window branch is
  publishing.** If work must not be merged yet, do not commit it to `storefront/phase1` — keep it
  uncommitted or on a differently named local branch.

- `exactOptionalPropertyTypes: true` in `tsconfig.base.json`: an optional prop that is forwarded
  (`variant?: 'a' | 'b'`) must be typed `… | undefined` at the receiving end, or TS2379.
- `@testing-library/user-event` under `moduleResolution: NodeNext`: `import userEvent from …` types
  as the module namespace and `.setup` is missing. Use the named export
  `import { userEvent } from '@testing-library/user-event'`.
- ESLint `no-irregular-whitespace` fires on a literal NBSP inside a regex. `Intl` separates the
  amount and the currency symbol with U+00A0 (or U+202F), so tests must normalise with the escapes
  `/[  ]/g`, never the raw characters.
- Test files are not in the build `tsconfig.json` (`rootDir: src`). `tsconfig.test.json` typechecks
  them; `typecheck` runs both.
- `tsc` preserves the `'use client'` directive in `dist/`, so the compiled package works as a Next
  client boundary.
- Writing files with `Bash` heredocs mangles backslash escapes in this environment — use the Write
  tool for source files (matches the note in the operator's own memory).
- The mock's Brand A theme is `{"colors": {"primary": "#1E40AF"}}` — group `colors`, while the kit's
  group is `color`. `Store.theme` is free-form in the contract, so this is not a contract violation:
  `parseTheme` now accepts the plural spellings as aliases, and **CONTRACT CHANGE #41** proposes
  documenting the `BrandTokens` shape and fixing the example. Not blocking.
- Tailwind loads `tailwind.config.ts` through jiti, which resolves package exports with the `require`
  condition. An ESM-only `exports` map with just `types` + `import` fails with "subpath is not
  defined"; `@platform/ui` now also declares `default`.
- `@platform/ui` must be listed in `transpilePackages` in `next.config.ts`, and its `dist/**/*.js`
  must be in Tailwind's `content` globs, or the kit's classes are purged.
- The app tsconfig overrides the repo base: `moduleResolution: Bundler`, `module: ESNext`,
  `jsx: preserve`, `noEmit`. Next needs those; the base's NodeNext does not work for an App Router app.
- Vitest needs the `@` alias declared in `vitest.config.ts` — tsconfig `paths` alone is not enough.
- `next build` must not need the API: with `force-dynamic` plus `getStoreOrNull`, it does not.
- Next's generated artefacts (`.next/types/**`, `next-env.d.ts`) used to fail the root
  `pnpm lint` / `format:check`; fixed on main by REQUEST #46 (2026-09-05). No workaround needed any
  more — but if the root checks ever complain about generated files again, that is the cause.
- After the manager applies a contract change, `pnpm install && pnpm --filter @platform/contracts build`
  before typechecking: the generated types are committed, but the local `dist/` the app resolves is not.
- Integration 1 (2026-09-08): real Keycloak staff tokens are the default on the core's Admin API;
  `CORE_DEV_TOKENS=1` keeps `Bearer dev:<subject>` working locally. The storefront can run against
  the core with `STORE_API_URL=http://localhost:9000`
  (+ `CORE_STORE_API_FALLBACK=1` + `CORE_STORE_API_FALLBACK_URL=http://localhost:4010` on the core so unimplemented Store routes
  still answer from Prism). The admin uses `ADMIN_API_URL`.

## How to run & test this package

```bash
# kit
pnpm --filter @platform/ui test        # 37 tests, jsdom
pnpm --filter @platform/ui typecheck   # src + test
pnpm --filter @platform/ui build       # dist/ (the app's Tailwind scan needs it)

# storefront (needs the kit and contracts built once: pnpm --filter @platform/contracts build)
pnpm mock                                          # Prism Store API on :4010
pnpm --filter @platform/storefront-starter dev     # :3100
pnpm --filter @platform/storefront-starter test    # 157 tests
pnpm --filter @platform/storefront-starter e2e     # Playwright, starts mock + prod build itself
pnpm --filter @platform/storefront-starter typecheck
pnpm --filter @platform/storefront-starter build   # next build, works offline

pnpm lint && pnpm format:check         # from the repo root
```
