# Changelog — @platform/storefront-brand-a

## Unreleased — 2026-12-22 · the hero button gets a background (#1035)

- **The hero video's pause/play button had no background at all.** `hero-loop.tsx` asked for
  `bg-background/80`, and the kit's colours are bare `var(--ui-color-*)` values, for which Tailwind
  3.4 generates no CSS when an `/opacity` modifier is applied — so the `text-foreground` label sat
  straight on the moving footage and was unreadable over bright frames. Now a solid `bg-background`
  (window 3's REQUEST #1035, with the same fix landing in the starter and `packages/ui` under
  #1039).
- This leaves the file one line ahead of the starter until that lands; the next re-sync brings the
  starter's own copy of the same fix.
- **Two dead suppressions deleted from `e2e/a11y.spec.ts`.** It suppressed `dlitem` and
  `definition-list` for the starter's `dl > div > div > dt` home-page markup (REQUEST #286). That
  markup is fixed: with the list emptied the home page passes in both locales, and brand B's passes
  too. The test that demanded exactly those two ids went with them — a pinning test is what keeps a
  suppression alive long after it stops being needed, which is the failure mode it is supposed to
  prevent.

## Unreleased — 2026-12-22 · e2e readiness from starter 0.16.8 (window 3, integration branch)

- The e2e server is ready when the app serves its page and one of its chunks **correctly** twice in a
  row, no longer "each under 1000 ms". That rule never came true on a loaded machine. Copied byte for
  byte from the starter: `scripts/e2e-warm.mjs`, `scripts/e2e-server.mjs`, `test/e2e-warm.test.ts`.
  `playwright.config.ts`: the `webServer` timeout is 15 min, so the script's own message shows.
  The reasons and the proof are in the starter's CHANGELOG, 0.16.8.

## Unreleased — 2026-11-13 · re-synced for #846 and #806

- **Re-synced from `apps/storefront-starter`** at main `78c69dd9` (starter 0.16.4 → 0.16.5):
  254 copied, 1 merged, 10 preserved, 4 excluded. `sync --check` reports the manifest current and
  no preserved file drifted.
- **#846 — a blank Store API string no longer renders an empty tag.** No Store API string has a
  `minLength` and the onboarding wizard leaves several empty, so a `??` fallback stopped at `""`.
  The new `src/lib/text.ts` is the one place that decides: product title → handle, category name →
  handle, store name → `Storefront`, image alt → product name, blank `seo.title` → product name,
  and a blank subtitle, brand or description renders **no element at all** rather than an empty
  `<p>` or a "Description" heading over nothing. `firstText` folds ASCII whitespace only, so an
  ideographic space (U+3000) in Japanese text survives; `firstBlock` keeps JSON-LD paragraphs.
- **#846 — the checkout country is pre-filled from the store, never hard-coded.** `checkoutCountry`
  takes the store's `default_country`, else the cart's own `country`, else nothing, so the customer
  chooses. `NL` remains only for a store that could not be read. This is the one of these fixes
  that costs money rather than looks wrong: a blank `default_country` used to pre-fill `NL`, and a
  Japanese customer saving an NL address silently gets the wrong shipping options and the wrong tax.
- **#806 — `@types/node` is on `^22.20.5`** and the repo requires Node `>=22.12 <23`. This re-sync
  did not move it: #806 had already updated each brand's `package.json`, so the merged
  `package.json` came out unchanged and what this commit refreshes is
  `scripts/starter-manifest.json`, which still recorded `^20.19.0`.
- Unit suite: **983 → 1006**, all from the synced tests: `test/display-text.test.ts` (10)
  and `test/blank-strings-render.test.ts` (13).

## Unreleased — 2026-11-13 · re-synced for #838 and #840

- **Re-synced from `apps/storefront-starter`** at main `79914780` (starter 0.16.1 → 0.16.4):
  251 copied, 1 merged, 10 preserved, 4 excluded. `sync --check` reports the manifest current, no
  preserved file drifted, and **no dependency moved** — `@types/node` stays on `^20.19.0`, because
  the Node-types bump arrives with #806 and gets its own re-sync.
- **#838 — the PDP, category and JSON-LD meta description now fall back properly.** This is the
  defect brand D found against a real core: the chain stopped at an empty `subtitle`, because `??`
  falls past `null` and `undefined` but not past `''`, and `product.description` was never
  considered at all. Six `seo-head` cases failed on a product that had a description all along.
  Brands A, B and C never saw it because every seeded product has a non-empty subtitle.
- **#840 — a spec that needs something from the store now fails fast and says which thing.** The
  new `e2e/support/preconditions.ts` and its tests arrive in all four brands. That is the second
  half of #830: the brand D run spent **180 seconds** per test watching `locator.check` time out on
  a radio that would never render, because the store had no payment method — a silent timeout that
  reads like a frontend bug. It now names the precondition instead.
- Unit suite: **954 → 983**, all from the synced tests.

## Unreleased — 2026-11-11 · re-synced for #793 (every response carries the policy)

- **Re-synced from the starter** (#793): `src/lib/route-handlers.ts` and its tests, the
  `KEYCLOAK_URL` boot check in `src/instrumentation*.ts`, `ZoneBoundary` without
  `stopPropagation`, and the cart page's zone-aware link. `sync --check` clean; no dependency moved.
- **`e2e/visual.spec.ts` takes its paths from the locale helper** and asserts each page is the page
  it means to shoot before taking any screenshot (#797, which this brand's re-sync filed). A 404 can
  no longer be baselined as a passing full-page shot.
- **README bundle table re-synced from this PR's own legs: nothing moved.** #793 adds
  `route-handlers.ts` and a boot check and costs this brand **0.0 kB** on every route — all 19 rows
  are byte-identical to #800's. The legs report `bundle budget PASS` with the table as committed.
- **CSP e2e: 6 passed**, up from 3 passed / 1 skipped. The account/Keycloak test now **runs** rather
  than skipping — the shared stack's host ports were dead on 2026-11-10 and came back after the
  owner's Docker restart — and #790's two new cases are covered: back and forward across the
  checkout boundary each land on their own zone's document, and a path under a route-handler prefix
  with no handler answers a plain-text 404 that still carries the policy.
- Visual baselines **unchanged**: all three full pages and all five element shots still match, at
  the 0.0001 / 0.002 tolerances, after the spec changed how it builds its paths.

## Unreleased — 2026-11-10 · re-synced onto the nonce CSP and the starter's visual suite (#783, #781)

- **Nonce + `'strict-dynamic'` CSP arrives from the starter** (#783, starter 0.16.0): `src/lib/csp.ts`,
  `src/lib/csp-zone.ts`, `src/middleware.ts`, `src/components/zone-boundary.tsx`, the localised
  `[locale]/[...rest]` 404 route, `SCRIPTS.md` and the tests. `script-src` no longer carries
  `'unsafe-inline'`; the two frame zones (checkout = Stripe only, everywhere else = Stripe plus the
  vetted embed hosts) are crossed by a full page load in both directions.
- **This app adds no scripts of its own, so `SCRIPTS.md` needs no brand rows.** Audited before the
  sync: `next/script`, `<script`, `dangerouslySetInnerHTML`, `srcdoc`, inline handlers, `eval` and
  `new Function` return **zero** hits across `src/brand/**` and this brand's CMS content. Editor-side
  embeds stay window 6's (REQUEST #784).
- **CSP e2e on the production build: 3 passed, 1 skipped.** No violation on home, PLP, PDP, cart,
  checkout, the payment step or a CMS page; the cart → checkout click produces a **new document**
  with the Stripe-only policy and "continue shopping" a new document with the embed policy; the
  locale 404 answers **404** and carries the policy. Skipped: the account/Keycloak test, because
  Keycloak is not reachable from this laptop — it runs in CI, where `E2E_REQUIRE_KEYCLOAK` makes it
  an error rather than a skip. The Stripe card step also reports itself skipped on a mock run, which
  is #783's own stated blind spot.
- **`KEYCLOAK_URL` is now required for a production build** (`form-action` fails loudly without it).
  This brand's Helm values set it in both environments that exist — `values-dev.yaml` and
  `values-staging.yaml`. **No app in this repo has a `values-prod.yaml` yet**, so there is nothing
  in-tree to confirm for production; when that file is written it must carry `KEYCLOAK_URL`
  (`infra/helm/**`, window 5; recorded on #342).
- **README bundle table re-synced from this PR's own CI perf legs**, including the new
  `/[locale]/[...rest]/page` row (**125.3 kB** of the 145 kB default). The CSP middleware and
  `ZoneBoundary` cost about **0.8 kB** on every route: the PDP goes 140.8 → **141.6 kB** of
  its 144 kB budget, the tightest of the set, and every route stays inside its budget. No budget was
  touched (#348).
- **The visual suite now comes from the starter** (#781): full pages at `maxDiffPixelRatio` **0.0001**
  (was 0.002) plus five element shots. The starter commits no baselines of its own, so each brand
  keeps its own under `e2e/__screenshots__/`.
- **Brand A: the five element baselines are new, and the three full pages passed at 0.0001
  unchanged.** That is worth stating plainly — the tolerance went 20× tighter and the baselines
  committed in #765 still match, so nothing was re-taken to make the suite green. The new shots are
  `home-h1`, `plp-h1`, `plp-card`, `pdp-h1`, `pdp-button`, each reviewed: serif medium headings
  (#765), the PLP card with its local placeholder image and €19.99, and the dark "Add to cart".
- **Two of this app's own tests needed fixing, both caused by the sync and both real.**
  `test/brand-i18n-seo.test.ts` renders the real `[locale]/layout`, which now mounts `ZoneBoundary`
  — a client component with hooks — so it is stubbed exactly as `HydrationMarker` already was; what
  the component actually does is asserted in `e2e/csp.spec.ts`, which #783 mutation-checked. And the
  route inventory demanded a published slug for the new `[...rest]` catch-all, which by construction
  has none: it is the 404. It is excluded through a named `NOT_ADDRESSABLE` set, with a new test
  that every entry in that set really is a route that calls `notFound()` and renders nothing else —
  so the exclusion cannot quietly swallow a real page later.

## Unreleased — 2026-11-10 · a Dependabot PR that bumps a starter package is no longer red (#758)

- **The comparison that made it red is narrowed.** `test/sync-merge.test.ts` asserts that this app's
  committed `package.json` agrees with the merge rules, by re-merging from
  `scripts/starter-manifest.json` — which it passes as _the starter_. The rule "the starter's value
  wins for a shared key" therefore read the version out of the manifest and demanded this app match
  it. Dependabot edits every `package.json` and never the manifest, so every PR of its for a starter
  package reverted its own bump and failed (#747, #755). Now the **version string of a dependency
  both this app and the manifest declare is ignored** in that comparison.
- **Why that is safe, and not just convenient.** `mergePackageJson` reads `previousStarter` only for
  key membership (`key in previousStarter`); it never reads a value out of it. The manifest's
  versions were authoritative in no code path — only in this one assertion. The live starter is the
  authority, and `sync --check` enforces it on demand, keys and values.
- **Everything else stays byte-exact**, and the file proves it rather than claiming it: a table of
  five mutations runs against the narrowed comparison **and** the byte-exact one it replaced. A
  dropped synced dependency, a changed synced script body and a reordered dependency block are
  caught; a hand-added dependency and an edited `dev` port are caught by neither, because the merge
  keeps a key only this app declares and `dev` is identity (the port is asserted directly in the
  next test). In the committed state the two comparisons are **equivalent**, which is the evidence
  the narrowing opened no hole; with a bump in the tree the byte-exact one differs for every row,
  which is the construction that made those PRs red.
- The commit shape of a bump is documented in the README — starter first, then each brand's sync,
  then a non-frozen `pnpm install`.
- **The masking is guarded by shape, after #789's review found the first version too broad.** It
  replaced a shared key's value _whatever it was_, so `"@platform/cms": "workspace:*"` could be
  swapped for `git+https://…`, an `npm:` alias or a tarball URL and this assertion no longer
  noticed — where the byte-exact comparison it replaced did, and nothing else in CI would. A value
  is masked only when **both** this app's and the manifest's are plain semver ranges (no `:`, no
  `/`), so every protocol value stays byte-exact. Four more mutation rows cover it, including the
  reverse direction: a `workspace:` dependency repointed at a registry range.
- Still invisible, and said plainly in the README: a **downgrade** inside plain semver reads exactly
  like a bump. The production audit gate is what catches a version with a known advisory.

## Unreleased — 2026-11-10 · next 15.5.29 + sharp 0.35.5 from the starter (#731)

- **Re-synced from `apps/storefront-starter`** (#760): `next` `^15.5.4` → **`^15.5.28`**, which
  resolves to **15.5.29** and pulls **sharp 0.35.5** as next's optional dependency. That clears
  **GHSA-2464-fhr4-w9xw** (critical — its `infra/security/audit-allowlist.json` entry expires
  2026-11-20), **GHSA-p3m5-59mp-jv5r** (high) and **GHSA-wq5f-xc86-pv6w** (high, sharp < 0.35.5).
  Lockfile-wide: `pnpm why next -r` finds **one** version of next and `pnpm why sharp -r` **one** of
  sharp, so no importer is left on a vulnerable range.
- **The bump arrived through `scripts/sync-from-starter.mjs`, not by hand.** `next` is a
  starter-manifest package, so `package.json` and `scripts/starter-manifest.json` have to move in the
  same step: editing the dependency by itself leaves the manifest claiming the old specifier, and
  `test/sync-merge.test.ts` fails on exactly that. `sync --check` reports the manifest current.
- The same sync picked up the starter's `scripts/perf-store-example.mjs` validator cache (#620) —
  the `Store` Ajv schema is now compiled once per spec text instead of per assertion. It was already
  on main and had simply not reached this brand yet.
- **README bundle table re-synced** from this PR's own CI perf leg — there was no machine slot for
  a local build, and the table is generated from a build. Every route grew: the PDP **139.9 → 140.8
  kB** of its 144 kB budget and the cart **140.4 → 141.3** of 145, the two tightest. `bundle budget
PASS` on the leg. The budgets themselves are untouched (#348).
- **Two of brand A's tests had too little timeout margin for a cold CI run, and were failing other
  windows' PRs.** `test/brand-fonts.test.ts` › "the committed faces are a fresh build of the
  committed sources" spawns the build and re-subsets both faces through harfbuzz-wasm: ~3.5 s with a
  warm turbo cache, but **5855 ms and then 5884 ms** against vitest's default 5000 ms on a PR where
  turbo had no cache and all 29 tasks started at once — which is any PR that touches the root
  `package.json` or the lockfile. Turbo then cancelled another package's suite, so a thin margin
  here reddens work that has nothing to do with brand A. Both that test and the two cases in
  `test/brand-i18n-seo.test.ts` that import and render the **real** `app/[locale]/layout` (one of
  which crossed 5 s at 5078 ms in the same run) now carry an explicit **30 s** timeout with a
  comment saying why. The margin is deliberately much wider than the overrun: a loaded runner is not
  a reason to stop checking that a committed binary matches its source.

## Unreleased — 2026-11-09 · the shipped faces are generated and 55% smaller (#739)

- **`src/brand/fonts/*.woff2` are now GENERATED** by `scripts/build-fonts.mjs` from the OFL variable
  sources under `src/brand/fonts/source/`. **90.6 kB → 40.8 kB.** Newsreader is pinned to `wght` 500
  and Hanken Grotesk's axis is trimmed to 400-700, because `packages/ui` defines 400/500/600/700 and
  nothing anywhere asks for 300. Both are subset to a derived charset. The typeface **pairing** is
  untouched; the heading **weight** is not — see the next entry.
- **Serif headings now render medium (500) where they rendered bold (700) and semibold (600).**
  This is a visible change and the first version of this work claimed it was not. `theme.css` is an
  element rule; Tailwind's `.font-bold` is a class and outranks it, so the 33 synced headings
  carrying `font-bold`/`font-semibold` — including the LCP `<h1>` — had been rendering 700/600 for
  brand A's whole life while `theme.css` and DESIGN.md §3 said medium. Measured in a browser: the
  PDP `h1` computes to `500` with brand A's rule and `700` with that one rule removed at runtime.
  The medium design is now **enforced**: `h1[class]` out-specifies a utility class without
  `!important`, and `font-synthesis-weight: none` stops a 500-only face being smeared into a fake
  bold — the weight property only, because the `font-synthesis` shorthand would also disable
  synthetic italic and brand A ships no italic face. `test/brand-fonts.test.ts` pins both halves,
  and the `win32` visual baselines are refreshed.
- **Four typographic characters added to the charset** for 0.39 kB: `’ ‘ – …`. Runtime Store API and
  CMS text is written by people, and a product called "Men’s" was falling back to the fallback face
  for that one glyph, which reads as a rendering bug rather than a font choice.
- `test/brand-fonts.test.ts` rebuilds both faces and compares hashes, so a hand-edited or stale
  binary fails review. `fonts/README.md` records the source hashes, `subset-font@2.9.0` and the OFL.
- **The charset is derived, and the derivation caught two things a list would have missed:** the
  scan of brand A's catalogues found **U+201E**, the low-9 quote `de-DE` opens quotations with; and
  asking `Intl` what brand A's own locales and seeded currency emit found **U+20AC**, which appears
  in no committed string because prices are formatted at runtime — subsetting on the catalogues
  alone would have put a tofu box on every price. Printable Latin-1 is kept as the floor for the
  product names that arrive from the Store API.
- **Why this is not the whole fix.** The worst run went 2674 → 2539 ms (PLP) and 2752 → 2582 ms
  (PDP) against a 2500 ms budget, so it is still over on the worst run while passing the gate's
  best-of-five. With the faces removed entirely the worst run is 2163 / 2233, so brand A is within
  ~300 ms of budget before it loads a single brand byte; the remainder is the shared `h1` render
  delay (~1.4 s in CI for every brand) and is tracked starter-side. The budget was **not** widened.
- `display: 'swap'` is kept deliberately: the cost was font bytes contending for simulated
  bandwidth, not the swap repaint, so `optional` would have removed no bytes and would have broken
  `e2e/visual.spec.ts`, which awaits `document.fonts.ready` on purpose.

## Unreleased — 2026-10-08 · re-sync at main 2e35674: brand A takes the hero rendering (#330)

- **Re-sync**: 209 copied, 1 merged, 10 preserved, 4 excluded (from 224 tracked starter files).
  **Zero preserved-file drift** — `sync --check` reported one package.json key before the run and
  "manifest is current" after, so nothing needed porting by hand this time.
- **#403, the hero rendering (window 3's half of #330).** `src/lib/cms/components/hero.tsx` wraps the
  poster in `HeroMedia`; `src/components/hero-media.tsx` and `src/components/hero-loop.tsx` are the
  island; `src/lib/cms/hero-video.ts` is the reader-side policy (a stored `video` without an image,
  or with a URL that is not a Cloudinary video URL, is exposed **without** the video); `src/lib/csp.ts`
  gains `media-src 'self' https://res.cloudinary.com`; plus the loop's messages in both locales.
  **So #386's placed loops now have something that renders them.**
- **Both of brand A's REQUESTs to the starter arrived in the same sync.** Worth noting because both
  came out of #348:
  - **#389 — `@lhci/cli` 0.14.0 → 0.15.1.** The pinned version errored six audits on every run,
    including every audit that identifies the LCP element.
  - **#390 — `scripts/perf.mjs` now warms every measured URL** (`scripts/warm-urls.mjs`) before
    Lighthouse, instead of waiting only on `/health`.
- Verified: lint, `format:check`, typecheck clean; unit **764 passed / 2 skipped** (739 before — the
  25 synced tests all pass); mock e2e **83 passed / 35 skipped**, exit 0.

### Why the mock run cannot show the loop — three reasons, the first by design

1. **The island refuses to mount under `E2E_LOCAL_IMAGES`** (`hero-media.tsx`, #327), and brand A's
   `scripts/e2e-env.mjs` sets that on **every** e2e run so no request leaves the machine. A mock e2e
   run therefore can **never** show the loop, deliberately — there is a test for exactly that
   (`hero-media.test.ts`: "never mounts the loop under E2E_LOCAL_IMAGES").
2. **No Sanity project locally**, so there is no CMS content to carry a hero at all. The run logs
   `[cms] SANITY_PROJECT_ID is not set: rendering without CMS content`.
3. **No Cloudinary cloud name**, so `resolve-media.mjs` drops the video at seed time anyway (proved in
   #386: 22 media placed with a cloud name, all 22 dropped without one).

**What is proved locally** is the island's behaviour, by unit test rather than by eye:
`hero-media.test.ts` covers poster-first, mounting only after `load`, the visible pause/play control,
removal when reduced motion is switched on _later_, the poster alone under
`prefers-reduced-motion: reduce` with the video never created, and the `E2E_LOCAL_IMAGES` refusal;
`cms-hero-video.test.ts` covers the reader policy in 12 cases. All of them pass in the 764.

**Seeing a loop actually play needs a Sanity project and a Cloudinary account** — both owner actions
already on `LAUNCH.md`, neither of which this PR can supply.

## Unreleased — 2026-10-07 · brand A's two hero loops are placed (#386)

Window 6's REQUEST, with the schema half on main as `@platform/cms` 0.5.0 (PR #385).

- **Content.** Both heroes gain their loop, in **both locales**: `home.json`'s home hero takes
  `home-hero-shirt-loop-8s`, `campaign.json`'s autumn hero takes `campaign-autumn-hero-loop-8s`.
- **The home hero's still moved, and a block took its place.** A loop is only valid over the still
  the manifest records as its `poster`, and `home-hero-shirt-loop-8s`'s poster is `home-hero-02`
  while the hero showed `home-hero-01`. The poster wins — it is the video's real first frame, and
  `media/manifest.json` mirrors media generated outside the repo, so correcting it there would
  falsify the manifest rather than fix the content. Because `home-hero-02` was already used by the
  `imageBlock` further down the page, the two stills were **swapped** rather than one moved onto the
  other: the hero takes `home-hero-02`, the block takes `home-hero-01`, and neither still appears
  twice. (A test now pins that no still is used twice on the home page.) The campaign hero already
  showed its poster, so it did not move.
- **`scripts/resolve-media.mjs` gains a `heroVideo` branch.** It resolves to a Cloudinary
  `/video/upload/` URL, keeps every existing error, and adds three: a slot that is not a video, a
  video anywhere but a hero, and a loop whose hero image is not its poster. The branch runs **before**
  the image branch, because a `heroVideo` also carries a `mediaSlot` and would otherwise be rejected
  as "is a video, not an image". `walk` now passes the parent object down, which is what lets the
  pairing be checked at all.
- **No alt text on a loop, by design.** The video is `aria-hidden` and the poster's alt is what the
  hero says to a screen reader, so the resolver applies no alt rule to a video and the content test
  exempts loops — and now asserts they carry **no** alt, so nobody writes alt text a screen reader
  never reaches.
- **The pairing is checked even with no cloud name set.** A mis-paired loop is an authoring mistake,
  not a deployment one; it must not stay hidden wherever Cloudinary happens to be unconfigured.
- Tests: 8 added (24 in `brand-media.test.ts`), **738 passed / 2 skipped** overall. The resolver
  places 22 media now (18 stills + 4 loops) and drops all 22 without a cloud name, both still passing
  `validateDocument` against cms 0.5.0.
- **Not rendered yet.** Rendering is window 3's (#330); until it lands a placed loop simply is not
  rendered and the poster is the hero. `DESIGN.md` §7 says so.
- **Not hand-written here:** `src/lib/cms`'s `hero-video.ts` and the reader's two-line change are the
  starter's and arrive on the next re-sync.

## Unreleased — 2026-10-07 · take the hardened order-lifecycle spec (#382)

- **One-file re-sync** of `e2e/order-lifecycle.spec.ts` from the starter (#383, window 3's hardening
  of the spec whose `store:undefined` 403 surfaced on #379). 202 copied, 1 merged, 10 preserved, 4
  excluded; the only files that moved are that spec and `scripts/starter-manifest.json` (starter
  0.13.1 → 0.13.2). `sync --check` reports the manifest current, and the 10 preserved files —
  `playwright.config.ts` included — are untouched.
- What the hardening adds, all of it worth having here:
  - `GET /store` now goes through `json()`, so a non-ok response **fails at the call** instead of
    yielding `undefined` three calls later as a misleading 403.
  - `store.id` is asserted to be a UUID, so `store:undefined` cannot propagate again.
  - The spec **skips with a stated reason** when `STORE_PUBLISHABLE_KEY` is absent, rather than
    running with an empty key.
  - `json()` no longer puts the raw error body in the assertion message — it extracts the contract's
    `code` / `message`, so **an order's personal data cannot land in a CI log**.
- **Brand A's half of the pair stays:** `playwright.config.ts` still sets `STORE_PUBLISHABLE_KEY` for
  the test process (#382). The spec's new skip makes a missing key legible; it does not supply one.
  Without brand A's line the spec would now **skip** rather than fail — which would quietly stop
  proving #372. Keep both.

## Unreleased — 2026-10-07 · the perf gate measures five runs, not three (#348)

**`lighthouserc.json`: `numberOfRuns` 3 → 5. The LCP budget is unchanged at 2500 ms.** Nothing is
loosened; the gate is made able to meet its own acceptance bar.

### What the gate was actually failing on

Measured from the **uploaded `.lighthouseci` reports of 16 CI legs** (48 runs per page), not from the
job logs:

| page                          | asserted (best of 3)                  | individual runs |
| ----------------------------- | ------------------------------------- | --------------- |
| `/en-GB/products`             | min 1977 · median 2168 · **max 2452** | 1977 – **2970** |
| `/en-GB/products/classic-tee` | min 2115 · median 2162 · max 2443     | 2115 – 2621     |

A single PLP run exceeds 2500 ms **29% of the time**. LHCI asserts the **best of N** for a `max`
assertion, so with N=3 a leg fails when all three draws land high: **2.5% per leg, which is a 53%
chance of at least one failure in 30 consecutive legs.** The issue's acceptance criterion was
therefore unreachable at the old setting — not because the page is slow, but because the estimator is
too noisy: the run-to-run spread (~1000 ms) dwarfs the margin to the threshold (~50 ms).

With **N=5** the same distribution gives **0.21% per leg — 6.1% over 30 legs**, with the 2500 ms
budget untouched. Cost: two more Lighthouse runs per URL, about +1.8 min on the brand A perf leg.
(For the record, the alternative of raising the threshold to 2600 — which would still clear the worst
asserted value ever observed, 2570.6, and sit far below the worst observed run, 2970 — gives 3.3%.
N=5 was chosen because it reaches the same place without weakening the budget.)

### The LCP element is text, not an image — the issue's hypothesis does not hold

Lighthouse 12.8.2 names it: `<h1 class="text-3xl font-bold leading-tight">All products</h1>`.
Phases: **TTFB 471 ms · Load Delay 0 · Load Time 0 · Render Delay 2060 ms** — **81% is render
delay**, and a text LCP has nothing to preload or prioritise. `font-display` passes, TBT is 90 ms,
and the one render-blocking resource is a 4.9 KB Next stylesheet (est. 574 ms).

**There is also no image to optimise.** The PLP carries exactly one `<img>`, pointing at Cloudinary's
**demo** account; it answers with 506 bytes and `naturalWidth: 0` — it fails to load. So the gate
measures a page with no working imagery, and **when real imagery lands (#330) the LCP will get worse,
not better.** That is a further reason not to spend the margin on a threshold today.

`experimental.inlineCss` was tried and **rejected on measurement**: in Next 15.5 with webpack it does
not take effect — the served HTML still carries `<link rel="stylesheet">` and zero inline `<style>`,
and the apparent LCP gain was run-to-run noise.

### Two things that are not ours, filed as REQUESTs

- **The perf gate's LCP diagnostics are broken on every run, everywhere.** The pinned `@lhci/cli`
  0.14.0 errors six audits — `largest-contentful-paint-element`, `prioritize-lcp-image`,
  `lcp-lazy-loaded`, `render-blocking-resources`, `layout-shifts`, `non-composited-animations` — with
  `Required TraceElements gatherer ... Dependency "RootCauses" failed`. Reproduced locally, so it is
  not a CI quirk. **Nobody can diagnose an LCP regression in any storefront until this is fixed**;
  identifying the element above needed a separate Lighthouse 12 run. `LHCI_VERSION` lives in
  `scripts/perf.mjs` (the starter's).
- **The first Lighthouse run of every leg is cold.** `perf.mjs` waits only for `/health` and never
  warms the measured URLs; CI run 1 showed TBT **1125 ms** against 77 and 72 for runs 2–3, with
  `benchmarkIndex` 1483 against ~2400. The sibling `scripts/e2e-server.mjs` already warms a page and
  a chunk twice before tests start. Warming the two measured URLs would attack this variance at its
  source and might let N=3 stand.

### Acceptance

The issue also asks for **30 consecutive green brand A perf legs**, counted from CI across PRs after
this lands — that cannot be shown in the PR that makes the change, and no laptop Lighthouse run
substitutes for it. The 16 legs measured here were all green on the asserted value (0/16 above 2500);
the three known failures (asserted 2570.6, 2565, 2529) predate this window.

## Unreleased — 2026-10-07 · the specs get brand A's publishable key (#379)

- **`playwright.config.ts` sets `STORE_PUBLISHABLE_KEY` for the test process**, beside the `SITE_URL`
  line and for the same reason: brand A's identity has to reach Playwright's process, not only the
  server. `next.config.mjs` has always defaulted it for the app, so this gap was invisible until a
  spec needed it.
- **What it fixes.** The synced `e2e/order-lifecycle.spec.ts` reads `GET /store` with
  `'X-Publishable-Key': process.env.STORE_PUBLISHABLE_KEY ?? ''`. CI sets no such variable for the
  Playwright process, so against the core it sent an **empty** key, received a 401 **it never
  checked**, and then asked the Admin API for `viewer on store:undefined` — a 403 that reads like a
  permissions bug and is really a missing variable. `journey.spec.ts` never hit it because it carries
  the same fallback itself. Brand A's leg is the only place that spec runs, which is why brand A
  found it.
- The value is the same dev **publishable** key as `next.config.mjs` — public by design and already
  in this repo. Keep the two in step.
- Window 3 hardens the spec separately (**#382**: assert `ok()` with status and body on `GET /store`
  and every admin call), so the next missing variable fails where it happens instead of three calls
  later. Not blocking this.

## Unreleased — 2026-10-06 · re-sync at main e7f2f3e: order status, card payment, invoice from the store (#372)

**PR [#379](https://github.com/mfx1590/Commerce-Platform/pull/379)**, reviewed head `771f35d`
(static review: MERGE on the code — the sync faithful across 16 compared blobs, the
`RUNTIME_SITE_URL` reasoning verified, #372's assertions present). Merged `origin/main` `5b119ff`
afterwards for the gitleaks allowlist, below.

- **Re-sync**: 202 copied, 1 merged, 10 preserved, 4 excluded (from 217 tracked starter files).
  Brings the starter's #372/#375 half and the card-payment work from #365/#367:
  - **Order status on the confirmation (#372)** — `src/components/order-confirmation-header.tsx`,
    `orderConfirmationHooks` gains `data-order-status`, and `confirmation.bodyByStatus` /
    `confirmation.status` message groups in **both** locales. `e2e/order-lifecycle.spec.ts` arrives
    with it: place an order, ship it, deliver it, and assert the confirmation says `processing` then
    `completed` — by the hook _and_ by the rendered `Status: …` text.
  - **Card payment** — `card-payment.tsx`, `card-payment-lazy.tsx`, `card-payment-messages.ts`,
    `payment-choice.ts`, `payment-options.ts`, `checkout-email.ts`, the review step's Payment
    Element and `price_changed` alert, CSP allowances for Stripe, and `e2e/card-payment.spec.ts`.
    Dependencies `@stripe/react-stripe-js`, `@stripe/stripe-js` and `jsdom` came in with the
    package.json merge.
  - **`STOREFRONT_ALLOW_INVOICE` is gone (#372).** Which methods the checkout offers now comes from
    `Store.payment.methods` (Store API 0.5.4); contracts are at **v0.4.12**.
- **Preserved-file drift, ported by hand:** `~ playwright.config.ts` — took the starter's
  `workersFromEnv()` validation (`E2E_WORKERS=0` or `=two` used to mean "Playwright's default"
  silently). **Did not** take its new `import { RUNTIME_SITE_URL }`: that module reads
  `process.env.SITE_URL` in a module-level `const` and ES imports run before the importing module's
  body, so the import would freeze the starter's `:3100` before brand A's `??= :3101` ran and send
  every redirect out of the brand. Documented in the README and in the file, because the sync will
  report this file again next time.
- The other 9 preserved files were clean; `sync --check` ends "manifest is current".
- Verified: lint, `format:check` and typecheck clean; unit **730 passed / 2 skipped** (up from 687 —
  the 43 synced tests all pass); mock e2e **83 passed / 35 skipped**, exit 0. `order-lifecycle.spec.ts`
  and `card-payment.spec.ts` both skip without the core by design, so the **core leg on the PR is the
  proof of the status assertion**.
- **The two red checks on `771f35d`, and what they were.**
  - _secret scan (gitleaks), 2 findings_ — the sync copies the starter's `payment-options.test.ts`
    verbatim, and its two wrong-key fixtures (the secret-key and restricted-key shapes) live there to assert a
    non-publishable key is **refused**. The file is byte-identical to the starter's and every literal
    is a prefix plus a dictionary word, so nothing here is key material. Fixed on main in `5b119ff`
    by widening the allowlist path to every brand clone — **not** by editing the literals, which would
    diverge from the starter and be overwritten by the next sync. Merged in here.
  - _live auth + end-to-end, 1 failed_ — `e2e/order-lifecycle.spec.ts:99`, and **not a storefront
    fault**. The storefront half passes: the order is placed on the core, the confirmation renders,
    and `data-order-status` is correctly neither `processing` nor `completed`. It fails on the test's
    own admin setup, at the first Admin API call —
    `GET /admin/stores/{id}/orders/{id}` → `503 {"code":"internal","message":"authorization service
unavailable","details":{"reason":"FgaValidationError"}}` — i.e. the core's Admin API
    authorization through OpenFGA. That spec is byte-identical to the starter's. Note that the
    starter's own leg prints "order-lifecycle skipped: no core", so **brand A's leg is the first place
    this spec has ever executed**; #372's assertion found a real failure on its first real run.
    Raised with the manager; core/auth territory, not brand A's.

- **Local-only gotcha, not a code problem:** the first mock run failed two checkout specs at
  "Pay on invoice". Port 4010 on this laptop is held by a **Docker-published Prism from 2026-10-01**,
  predating `Store.payment.methods`, and Playwright's `reuseExistingServer` adopted it — so the app
  saw a store with no `payment` and correctly rendered "no payment method available". Re-running with
  `MOCK_API_URL`/`MOCK_STORE_PORT`/`MOCK_ADMIN_PORT` on 4310/4311 is green. CI is unaffected:
  `reuseExistingServer` is off there, so it always starts a fresh mock from the current spec.

## Unreleased — 2026-10-06 · the order total is compared with the review step, not with arithmetic (#374)

- **`e2e/journey.spec.ts` no longer adds delivery by hand.** The buy test asserted
  `order total == cart total + delivery row`, reading both off the page. The arithmetic carried an
  unstated promise — that delivery is untaxed — and #352 (delivery charged at the goods' VAT rate,
  merging as #373) broke it: the core answered 2661 where the spec demanded 2057 + 499, and a
  correct app failed by exactly the €4.99's 21% VAT.
- **What it compares now:** the confirmation against the **review step** — the last page that states
  the price, and the first that states it with delivery chosen. `completeCheckout()` captures the
  review step's totals with `captureOrder()` before clicking _Place order_ and returns them; the
  confirmation's total, lines and currency are asserted equal to those. Both sides are read from the
  page in minor units, so the assertion holds whatever the core decides delivery and tax are, on
  today's main and after #373, with no edit either way. This is the comparison brand A's own
  `checkout.spec.ts` and the starter's have always made.
- The cart stays in the chain as a **bound**, not an equation: priced before delivery existed, it can
  only say the order is not cheaper than the goods. The confirmation's delivery row is still
  asserted present, for whatever it cost.
- `completeCheckout()` now **fails loudly if the review step never rendered**, instead of leaving the
  caller's total assertion comparing against nothing and passing.
- Checked and clean, **not edited** (window 3's): `apps/storefront-starter/e2e/checkout.spec.ts`
  already compares the confirmation with the review step. No spec in the starter's suite, and none
  of brand A's others, does arithmetic on money.

## Unreleased — 2026-10-05 · launch checklist (#144)

- **`LAUNCH.md`**: domain/DNS, certificates, env and secrets, the Keycloak customers client, Stripe,
  the search index, the CMS dataset, imagery (Cloudinary), analytics and consent, legal pages,
  monitoring and alerts, and rollback. Each item has an owner window, a verification command or URL,
  and its state on 2026-10-05. It includes the two go-live gates waived from #142 (content routes
  on staging, Google Rich Results) and the owner actions: Cloudinary upload, the 48 legal
  placeholders and the lawyer review, and the consent decision.
- **Dry run:** the staging dry run could not be run, because no deployed environment exists and
  brand A is not in the deploy matrix. The laptop dry run (10 checks, all passing, plus the
  placeholder count) is recorded in the file.
- README: the stock budget is about five units per full run (checkout, the journey buy, order
  history, and the two buys `account.spec.ts` gained with #312).

## Unreleased — 2026-10-05 · re-sync at main 6f5019f; three clean passes (#142, #143)

- **Re-sync**: 188 copied, 1 merged, 10 preserved, 4 excluded. Brings #312 (customer token on cart
  create and completion), #326 (`starter-defaults.test.ts` imports inside `runIf`, so the exclusion
  is dropped and the file skips itself here) and #327 (local placeholder images under
  `E2E_LOCAL_IMAGES`, hydration readiness, a clean fetch cache per e2e build, the 4-worker cap).
- **The drift report caught both preserved-file changes** (`~ next.config.mjs`,
  `~ playwright.config.ts`). Ported by hand: the `E2E_LOCAL_IMAGES` build constant, and the worker
  cap (4 locally, CI default, `E2E_WORKERS` overrides).
- **Brand A's own specs no longer wait on network idle**: `a11y.spec.ts`, `journey.spec.ts`
  (order history included) and `visual.spec.ts` use `hydrated()`. The visual spec also waits for
  its images to finish loading.
- **Order history now goes through the placement-time link.** Checked read-only: order #1123,
  placed by pass 1's order-history test, has `customer_id` set to the customer's row and is not a
  guest order. The test's comment says so.
- `test/brand-i18n-seo.test.ts` stubs the starter's `HydrationMarker` (a `useEffect`-only client
  component) where it calls the layout as a function.
- **Three consecutive full passes against the core, each from a clean fetch cache: 91 passed /
  0 failed, three times** (2.1, 1.6 and 1.5 min), with 22 skipped each, all gated by design:
  content routes without `CMS_DATASET`, opt-in visual baselines, and mock-only tests on a core run.

## Unreleased — brand A imagery

- `cms/brand-a/media/manifest.json` covers the 19 premium stills and 2 hero loops: source path, bytes, sha256, aspect, Cloudinary public id, and alt text in en-GB and de-DE for each placed slot. No binaries are in the repo.
- Content refers to images by **slot**. `cms/brand-a/scripts/resolve-media.mjs` resolves slots at seed time using `CLOUDINARY_CLOUD_NAME_BRAND_A` or `CLOUDINARY_CLOUD_NAME`. With neither set, optional images are left out with one warning; a required image is an error. Placed: the heroes on home, about, cloth and the autumn campaign, four image blocks and the home Open Graph image (18 per seed across both locales).
- `cms/brand-a/scripts/upload-media.mjs` is for the owner: it verifies sha256, signs uploads, and with no credentials only prints the plan.
- `test/brand-media.test.ts` (16 tests; the 16th, cloud-name validation, from the #335 review). `test/cms-brand-content.test.ts` now validates the resolved documents, which are what the seed sends.
- `DESIGN.md` §7 Imagery: treatment, proportions by placement, alt-text rules, and the reduced-motion and pause rules for the hero loops. The loops wait on REQUEST #330, an optional video field on the CMS hero.

## Unreleased — #143 order history against the core

- `e2e/journey.spec.ts` "order history": sign in as the realm's verified customer, buy one unit through
  the UI, and assert the core-served history lists **that order id** at the confirmation's total, then
  open it from there. It reaches the history through the core's verified-email match: brand A does not
  have #312 yet, so the order is a guest order. Two units of stock per full-suite run now.
- Proven 2026-10-04 against the core: green (1 passed), and red with a wrong order id ("not in the
  history", 0 of 1).
- README: the backend table now shows `/store/customers*` on the core (#325), and order history is
  documented as real. Added a gotcha: rebuild the workspace packages after merging main.

## Unreleased — 2026-10-03 · re-sync from the starter at main 4c4aa80

- **Re-sync**: 176 copied, 1 merged, 10 preserved, 5 excluded. Brings #299, #305, #309, #316,
  #317, #320, #321, #322 (metadata in `<head>`, store facts, per-request sitemap, routed CMS
  documents in the sitemap, redirects and preview redirects from `SITE_URL`, fail-closed origin,
  warm-readiness e2e server).
- **Preserved files had drifted and silently missed starter fixes**, so each was rebuilt from the
  starter with only brand values kept: `next.config.mjs` (gains `htmlLimitedBots`, CSP frame
  hosts, security headers, the picsum seed host), `src/brand/config.ts` (fail-closed `siteUrl()`),
  `playwright.config.ts` (`scripts/e2e-server.mjs` with build-vs-runtime `SITE_URL` and the
  readiness port) and `lighthouserc.json` (pessimistic SEO at 0.95).
- **`SITE_URL` is no longer defaulted** in `next.config.mjs`: a default would defeat #320's fail
  closed and answer `localhost:3101` from a real deployment. A production brand A without it now
  answers 500; the e2e config derives it from `APP_URL` (the starter's support file defaults to
  :3100, which would have sent sign-in and sign-out redirects to the wrong port).
- `e2e/routes.spec.ts`: the #274 placement pin went red as designed and is replaced by an
  assertion that description, canonical and hreflang are in `<head>` on brand A's routes,
  **content routes included**.
- `test/brand-i18n-seo.test.ts`: the `STATIC_PATHS` pin is replaced by the real inventory — brand
  A's authored dataset fed through the synced `contentEntries`: 2 pages, 4 legal pages and the live
  campaign, each in both locales; the campaign drops out after `endsAt`.
- Sync lists: `test/slots.test.ts` is no longer preserved (#278 resolved upstream);
  `test/starter-defaults.test.ts` is excluded (starter-only, and its imports evaluate brand fonts;
  REQUEST #326 asks window 3 to move them inside the `runIf` block).
- **SEO re-measured**: 1.00 on all 12 Lighthouse runs (worst of three per URL), hreflang in
  `<head>` in the raw bytes on 280/280 checks. Details in the README.
- `e2e/routes.spec.ts` placement check is case-insensitive (React writes `hrefLang=`), and its
  content routes follow the same `CMS_DATASET` gate as the route test.
- **Preserved-file drift is now reported.** Each sync records the starter's git blob id per
  preserved file in `scripts/starter-preserved.json`; the sync and `sync --check` list every
  preserved file whose starter counterpart changed since. Report only — it never fails a suite.
  `scripts/preserved-drift.mjs` + 5 tests.

## 0.6.0 — 2026-10-02 · task 2.5 (#143, partial — see below)

- **`e2e/journey.spec.ts`** — browse → buy against the **core**, covering what the inherited
  `checkout.spec.ts` does not: PLP sorting and category filtering **with an observable effect**, PDP
  variant selection, and a placed order whose server-produced values are asserted.
  - sorting asserts the listing is **actually ordered by price**, not merely that the URL changed;
  - the category filter compares **totals from the API**, because the listing is paginated and an
    earlier version compared 24 cards against 24 cards and proved nothing;
  - the buy test places a real order and ties it to the cart **arithmetically**: the order total is
    the cart total plus a shipping amount that is itself a line on the confirmation. They are not
    equal, and should not be — delivery is chosen after the cart. Asserting equality was wrong about
    the app, and failed with €40.54 vs €45.53, exactly one delivery option apart.
- **Which backend answers what is now documented per route** in the README. Running "against the
  core" does not mean every request reaches it: with `CORE_STORE_API_FALLBACK=1` the core proxies
  what it does not mount. The core answers `/store`, `/store/products*`, `/store/carts*` (a real
  UUID) and `/store/orders/{id}`; **Prism answers `/store/customers/me` and the `/store/orders`
  list** (#303). Keycloak is real throughout.
- **Order history against the core is NOT verified**, and is no longer claimed. `account.spec.ts`
  asserts `jane@example.com` and `Order #1000` — both Prism-served, the latter a hard-coded dataset
  value — so it proves the Keycloak journey and nothing about the core's customer routes.
  REQUEST **#306** asks window 3 to split the file; the core gap is **#303**.
- **Stock budget stated**: the buy test consumes one unit per run from a shared seed, so it buys
  from the deepest-stocked variant in the catalogue, chosen by property at runtime.
- `playwright.config.ts` forwards `STORE_API_URL` into the `webServer` env, mirroring the starter.
  Locally invisible (`reuseExistingServer`), but in CI (#295) the run would have booted against
  Prism while reporting as a core run.
- README: corrected the stale `#212` references and a Stone hex (`#746C60` → `#6B6357`).
- **Flake check, taken on a quiet machine** (windows 1 and 3 idle by arrangement, CPU 0–12% sampled
  immediately before, fresh core and storefront, every run bounded with `--max-failures=1` and
  `--global-timeout`):

  | Full-suite pass | Result                                                                           |
  | --------------- | -------------------------------------------------------------------------------- |
  | 1               | 34 passed, 21 skipped, exit 0                                                    |
  | 2               | 34 passed, 21 skipped, exit 0                                                    |
  | 3               | 33 passed, 1 failed, 21 skipped — `checkout.spec.ts:182`, the **starter's** file |

  `journey.spec.ts` passed **5/5 in every one** of those passes, and five consecutive standalone
  passes besides. The single failure is the starter's, reported with its fix on **#304**.

- **Three flakes found and fixed in this app's own spec**, each one a real defect in the test rather
  than the app:
  - add-to-cart asserted the cart URL on Playwright's 5 s default; it is a server action writing
    through to the core, so it now waits for the button to be enabled and allows 30 s;
  - a sort-link click was dispatched before the page was interactive and silently swallowed;
  - `getByText(productTitle)` resolved to the document's `<title>`, and scoping to `<body>` did not
    help because this app streams metadata into the body (#274) — the order line is now located by
    `getByRole('listitem')`, which also made asserting the quantity natural.
- **An earlier worker cap was reverted.** It was measured while another window was building and
  running Lighthouse on the same machine, so the evidence for it was worthless; the real causes were
  the three test defects above.
- The buy test now requires **10+ units** on the variant it buys and names the shortfall if the seed
  drains, instead of failing as a navigation timeout. Stock measured 2026-10-02: the starter's
  target `alpine-backpack` is at 18 (from ~35); the deepest in the first 20 products is 49.

## 0.5.1 — 2026-10-01 · parked review nits

Housekeeping from the #289 and #291 reviews, built while the shared stack was unavailable. No
behaviour change to the storefront; two real defects in the content and one in a script.

- **The footer repeated every legal page, in both locales.** The "Help" column carried
  `/legal/imprint` and `/legal/returns`, which `legalLinks` already listed. Brand A has no other
  help pages authored, so the column had nothing of its own to say and is gone; a test pins that no
  footer destination appears twice.
- **`seed-content.mjs` now refuses to write without `--yes`.** `createOrReplace` is idempotent with
  respect to the files, which is not the same as safe — it replaces whatever is in the dataset, so a
  re-run silently overwrote an editor's work in the Studio. The destructive path is opt-in and the
  refusal explains itself; `--dry-run` is unchanged.
- **`lastReviewed` no longer implies a legal review.** The field is required by window 6's schema
  and renders as "Last reviewed {date}", which contradicted this app saying the copy is unreviewed.
  It means _last edited in this repository_, now documented in `cms/brand-a/README.md` and asserted.
- **Hero and block CTAs joined the link-resolution walk**, which previously covered navigation and
  footer only while the README claimed "every internal link".
- **The `productStory` block is asserted positively**, not merely checked for absence of its
  "not available" state — which an empty block would have passed.
- **The contrast surface matrix no longer double-counts.** `card` equals `background`, so four of
  twelve generated cases were exact duplicates. Surfaces are de-duplicated by value, with a tripwire
  that fails if the two ever diverge, so the matrix widens on its own instead of under-covering.

## 0.5.0 — 2026-09-30 · task 2.4 (#142, partial — see below)

- **`e2e/routes.spec.ts`** renders public routes in both locales against a real server — 200,
  `<html lang>`, self-referencing canonical, full alternate set. **Local only**; nothing in CI runs
  it. 8 of 22 route renders execute (the four catalogue routes × two locales); the 14 content-route
  renders skip without a seeded Sanity dataset and are **unverified**. This began as a unit test and
  the attempt is recorded in the suite: calling each route's `generateMetadata` in vitest means
  standing in for Next's request scope (`cookies`, `headers`, catalogue, CMS), at which point the
  test renders stubs rather than the app.
- **`test/brand-i18n-seo.test.ts`** (43 tests) keeps what a unit can answer: the route inventory
  **derived from the filesystem** so a new route cannot be silently skipped, the root layout
  emitting the right `<html lang>` per locale, the sitemap module emitting both locales with their
  language maps; **both** message catalogues checked
  for key parity, placeholder parity and actual translation — `src/lib/cms/messages/` was
  unchecked before; JSON-LD priced in **EUR** with minor units converted, `Organization` named from
  `brandConfig`, breadcrumbs absolute and locale-prefixed; the sitemap paging boundary.
  Five falsifying mutations, all red.
- **The `package.json` manifest test is no longer a repo-wide tripwire.** It now asserts only
  self-consistency — the manifest parses and carries the fields the merge reads. The manifest is by
  definition the starter _as of the last sync_, so differing from today's starter is a correct
  state; the freshness question moved to **`node scripts/sync-from-starter.mjs --check`**, run by
  whoever is syncing. Verified both ways and it writes nothing.
- README gained the generated bundle-budget table the re-synced script now requires.
- **#142's first criterion is met only in part**, and is not ticked: route rendering is verified for
  the four catalogue routes in both locales; the seven content routes are unverified for want of a
  seeded dataset. Everything else in that criterion — translation completeness across both
  catalogues, the derived inventory, `<html lang>` per locale — is verified.
- **Two further criteria of #142 are NOT met, and are named:** Lighthouse SEO is **0.92** against a required
  ≥ 95 (sole failing audit `meta-description`, blocked on **#274**), and hreflang is not effective
  on the content routes — in `<body>` where Google ignores it, and absent from the sitemap
  (**#293**). Both are the starter's to fix; both are diagnosed with evidence on their issues.

## 0.4.1 — 2026-09-29 · merge-mode deletions (#288 follow-up)

- **The `package.json` merge now honours deletions.** A key the brand had and the starter did not
  was ambiguous — either the brand added it, or the starter removed it and the brand was holding a
  corpse — so anything deleted upstream survived in every brand forever. Found in the #288 review.
- `scripts/starter-manifest.json` (generated, committed) records the starter's `package.json` at
  each sync. A key present there and absent now was deleted upstream and is dropped; a key in
  neither is the brand's own and stays. **With no manifest nothing is dropped**, because deleting a
  real dependency for lack of evidence is the worse failure.
- Nine tests. The three deletion cases share a paired brand-only assertion, because a merge that
  simply dropped everything brand-only would otherwise pass a deletion test on its own; plus the
  starter-rename case, starter-can-re-add, non-mutation of the record, and a drift check on the
  committed manifest.
- **An identity key is never deleted**, even when the record says the starter dropped it: a starter
  rename of `dev` to `dev:web` looks exactly like a deletion and would otherwise have taken brand
  A's `--port 3101` with it. A key both sides carry stays starter-managed and goes when the starter
  drops it.
- The manifest drift check compares only the key sets the merge actually reads — `scripts` and the
  dependency blocks — never `version`. This file runs in the root `pnpm test` on every PR, so
  comparing whole objects would have turned _other windows'_ branches red whenever window 3 bumped
  the starter version.
- Verified end to end, not only in unit tests: deleting `bundle-budget` from the starter and
  re-syncing drops it from this app while `sync`, the 3101 dev port and the package name survive.

## 0.4.0 — 2026-09-28 · task 2.3 (#141)

- **Real CMS content for brand A**, in `cms/brand-a/content/` — 20 documents, every one in both
  `en-GB` and `de-DE`: the `home` page feeding the storefront's `CmsHome` slot, two content pages
  (`about`, `cloth`), the four EU legal pages (`imprint`, `privacy`, `terms`, `returns`),
  navigation, footer, and the `autumn-cloth` campaign landing. Copy is written to
  `src/brand/DESIGN.md`'s voice; German is genuine prose, not translated-looking English.
- **`cms/brand-a/scripts/seed-content.mjs`** pushes them, reusing `@platform/cms`'s _pure_ exported
  helpers rather than reimplementing credential handling. Documents are validated before anything is
  sent, and `--dry-run` (also the no-credentials path) prints the payload instead.
- **`test/cms-brand-content.test.ts`** (50 tests) is the acceptance criterion: it reads the same
  JSON the seed script does, validates each document against window 6's schemas, and renders them
  through the real route components — `HomeContent`, `pages/[slug]`, `legal/[slug]` and
  `campaign/[slug]`, every document in both locales — with no Sanity credentials, because
  `CmsReader` is an interface. The campaign tests pin the clock, because that route 404s outside
  its schedule and an unpinned test would rot on `endsAt`. It also asserts locale parity, that no German document is a copy of its English twin,
  that every navigation and footer link resolves to an authored document or a real app route, and
  that no route falls back to its empty state.
- The axe suite now scans four content routes too — a legal page in each locale, a content page and
  the campaign landing — skipped unless `CMS_DATASET` is set. They were deliberately absent in 2.2,
  when they were 404s. Note this means CI does not yet run them: nothing sets `CMS_DATASET`.
- **The legal documents are not lawyer-reviewed** and say so in `cms/brand-a/README.md`. No
  registration number, VAT identifier or company name is invented; every such value is a marked
  `[[PLACEHOLDER]]`. The guard scans for anything bracket-shaped and requires it to be well-formed
  (so `[[Register Court]]` and `{{VAT_ID}}` fail), pins the full required set per document kind —
  not just the five §5 DDG fields — and rejects anything resembling a register number, VAT id,
  email, phone number, street address or postcode. It is mutation-tested four ways. The statutory fourteen-day withdrawal period is stated as the law
  requires; brand A's own thirty-day free EU returns are presented as additional to it.
- Corrected the stale claim that this app has no Dockerfile — window 5 delivered it via REQUEST
  #197 and the compose build uses it.

## 0.3.0 — 2026-09-28 · task 2.3 part 1 (#141)

- **Re-synced from the starter** (154 copied, 1 merged, 11 preserved, 4 excluded), carrying in
  **#273's open-redirect fixes** that this app had been missing — `src/lib/safe-path.ts`, the OIDC
  callback and middleware hardening, `src/lib/cms/safe-href.ts` — plus the referral routes, product
  reviews, and the CMS home slots (window 6's REQUEST #178) that 2.3's content will fill.
- **`package.json` is now MERGED rather than preserved** (`scripts/merge-package-json.mjs`).
  Preserve is all-or-nothing: it kept the brand's identity and also froze everything the starter
  added afterwards, which is how this app missed `perf` and `bundle-budget` for a whole task before
  2.2 found the gap by hand. Identity survives (name, version, the 3101 dev port, brand-only
  scripts and dependencies); scripts and dependency versions track the starter.
- `test/sync-merge.test.ts` (13 tests) asserts **both halves** — a starter script arrives, a
  dependency bump arrives, a new top-level field arrives; the brand name, version, dev port,
  brand-only script and brand-only dependency all survive — plus non-mutation, sorted dependency
  blocks, and byte-level idempotency against the real files, so a re-sync produces no diff.

## 0.2.1 — 2026-09-28 · task 2.2 review fixes (#140, PR #280)

Three defects from review, two of which were the code disagreeing with `src/brand/DESIGN.md`.

- **WCAG AA regression fixed.** Stone on the `muted` surface measured **4.36:1** — below AA and
  below the kit default it replaced — in the neutral `Badge` and the CMS hero eyebrow. Stone is now
  `#6B6357`: 5.40:1 on Paper, 4.98:1 on `muted`. Missed because the first tests only checked text
  against the page and Lighthouse audits only the PLP and PDP, where neither component renders.
  The suite now walks **every text token against every surface it can land on**.
- **`input` split from `border`.** A form-field edge identifies a UI component (WCAG 1.4.11, 3:1);
  a divider does not. They shared one value at 1.28:1, leaving every field edge in checkout
  effectively invisible. `input` is now `#8F8676` — 3.28:1 on Paper, 3.03:1 on `muted`.
- **DESIGN/tokens drift closed.** §2 claimed "five, named, and no sixth" while the tokens shipped
  nine hex literals. The document now owns the four derived values (`muted`, `border`, `input`,
  `destructive`) with each one's measured ratio, and a test fails if a colour token ships a hex the
  design does not name. §4 now names `xl`, and the false "a 1px Stone rule" claim is corrected.
- **`radius.full` collapsed to 2px.** Review asked why `Badge` was still a pill: `rounded-full`
  resolves to this token, its only user in `@platform/ui` is `Badge`, and **no avatar component
  exists** — so §4's "kept for avatars" exemption guarded nothing and rounded the one component it
  reached.
- **The display face now actually renders.** Newsreader was loaded but unused: nothing in the kit or
  the starter asks for `font-serif`, so 58 kB shipped to render nowhere while §3 described it
  carrying headings. `src/brand/theme.css` (one rule, element selectors) puts headings on it. Found
  by the new visual baseline — which is what that suite is for.
- **#140's own acceptance criteria**, which the first PR description replaced with its own list:
  - **axe in the e2e suite** — `e2e/a11y.spec.ts`, five pages plus a contrast re-scan of the PDP,
    full WCAG 2.1 A/AA, zero `color-contrast` violations. Local only for now: CI does not run the
    spec until window 2 lands #212's opt-in. Two rules are suppressed with a documented, issue-linked allowlist:
    `dlitem` + `definition-list`, one inherited starter defect (REQUEST #286).
  - **Visual regression snapshots for home/PLP/PDP** — `e2e/visual.spec.ts`, platform-keyed and
    opt-in via `E2E_VISUAL=1`. Tolerance tightened from 0.01 to 0.002 after 0.01 proved loose
    enough to sleep through the entire heading typeface changing.
  - **Dark-mode decision** — a documented no for brand A in Phase 2, with reasons and what would
    overturn it (DESIGN.md §4b).
  - **Favicon / OG defaults** — `src/app/icon.svg` and `src/app/opengraph-image.tsx`, in the brand
    palette rather than the kit's dark neutral, with tests pinning their colours to the tokens.
- README: the repro commands now include the two build steps and the `ROBOTS_ALLOW_INDEXING=1`
  requirement.

## 0.2.0 — 2026-09-25 · task 2.2 (#140)

- **Re-synced from the starter** ahead of the theme: 148 copied, 10 preserved, 4 excluded. Brings
  in storefront 2.2-2.4 (SEO/JSON-LD/sitemap/robots, CSP, perf + bundle budgets, the `(content)`
  campaign and legal routes, Cloudinary media) and **#254's `src/brand/config.ts`**.
- **Brand A's design**, authored in `src/brand/DESIGN.md` — no Figma exists, so the document is the
  design and is written before the code. Calm editorial D2C apparel; explicitly not the admin's
  dark Medusa rail and not the generic AI storefront.
- **Palette**: five named values — Paper `#F7F4EF`, Ink `#23201B`, Clay `#9C4A32`, Sage `#5F6B57`,
  Stone `#746C60`. Every pair measured against WCAG 2.1; Stone was darkened from `#7A7266` after it
  measured 4.32:1. Primary is Ink, not the accent.
- **Type**: Newsreader over Hanken Grotesk, self-hosted as Latin-subset woff2 under
  `src/brand/fonts/` (OFL 1.1, licences beside them) and loaded with `next/font/local` — the build
  stays hermetic and no page view reaches `fonts.gstatic.com`. Newsreader ships weight-only: the
  optical-size axis costs 74 kB on a face that only sets headings.
- **Shape**: radius collapses to 2px, all four shadow tokens to `none`.
- Fonts are wired through `tokens.ts`, not a component slot — the checkout and account layouts
  render no `Header`, so a slot-injected font would drop out at checkout. Verified in the build
  output and the served HTML, not assumed (DESIGN.md §5).
- `brandConfig` names the brand (**Fieldnote**) and its description, so the title template and
  Open Graph tags land in `<head>` without an API round trip (#254's mechanism).
- **New** `test/brand-theme.test.ts` (21 tests): recomputes every contrast ratio DESIGN.md
  publishes from the tokens that actually ship, asserts the shape/type tokens, and asserts the
  faces are loaded from local woff2 rather than a CDN. `next/font/local` is mocked — it is a
  build-time transform with no runtime implementation.
- Added the `perf` and `bundle-budget` scripts and pinned `@lhci/cli` to 0.14.0, matching the
  starter: `package.json` is on the PRESERVE list, so it had silently missed them.
- `test/slots.test.ts` temporarily deviates and is preserved on sync — the starter's copy asserts
  this brand's override files are empty, which is false by construction in a clone (REQUEST #278).
- Measured on a production build: performance 0.99 / 0.97 — **superseded, see 0.2.1**, which
  re-measured 0.96 / 0.96 after the review fixes — accessibility **1.00**, SEO 0.92,
  CLS 0.0000 / 0.0001 (PLP / PDP); bundle budget green on all seven routes.

## 0.1.0 — 2026-09-09 · task 2.1 (#139)

- Generated from `apps/storefront-starter` 0.8.1 (ADR 0004) via the new
  `scripts/sync-from-starter.mjs`: 110 tracked starter files copied; `Dockerfile` (window 5's
  path — REQUEST filed for the image), `README.md`, `CHANGELOG.md` and `CLAUDE.md` excluded.
- Brand A identity: package name, port **3101** (`dev` script, `start.mjs` default — `start`
  still honours `$PORT` for the image contract), `SITE_URL` and `STORE_PUBLISHABLE_KEY`
  (`pk_brand-a_dev_00000000000000000000`, the packages/db seed key) as runtime defaults in
  `next.config.mjs`, Playwright/Lighthouse URLs on :3101. `KEYCLOAK_CLIENT_ID` keeps the
  starter's `storefront-brand-a` default. `/health` inherited.
- The complete diff-against-starter list lives in the README and is enforced by the sync
  script's preserve/exclude sets.
