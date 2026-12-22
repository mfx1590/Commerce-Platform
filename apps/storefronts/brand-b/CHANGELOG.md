# Changelog — @platform/storefront-brand-b

## Unreleased — 2026-12-22 · an accessibility gate (#995)

- **`e2e/a11y.spec.ts`** — axe over WCAG 2.1 AA (`wcag2a`, `wcag2aa`, `wcag21a`, `wcag21aa`) on the
  home page in every locale this brand routes, the product list, the first product page and the
  empty cart. Failures name the rule, each node's selector and axe's own failure summary. The
  sibling of brand A's (#140), which exists because Lighthouse scored 1.00 on two URLs while a real
  AA failure shipped in components neither of them rendered — and a brand ships its own theme,
  fonts and tokens, so brand A passing says nothing about this one.
- **Locale-generic**: paths come from `LOCALES` and `localePath()` rather than brand A's hard-coded
  `/en-GB`, so the same file works in every brand whatever its market.
- **The product page is discovered from the listing**, not named: a handle that exists in one
  catalogue need not exist in another, and a 404 would turn the scan into a green test of an error
  page. Every page asserts its own status is under 400 for the same reason.
- **Nothing is suppressed, and that is measured rather than assumed.** Brand A suppresses `dlitem`
  and `definition-list` for a defect inherited from the starter's home page (REQUEST #286). That
  markup is fixed: brand A's home page and brand B's both pass with the list emptied, in every
  locale they route, and this suite passed in CI with nothing suppressed. The empty list is pinned
  by a test so it cannot grow quietly, and `color-contrast` is never suppressible.
- `@axe-core/playwright` added as a devDependency, as brand A has it.

## Unreleased — 2026-12-22 · the hero button gets a background (#1035)

- **The hero video's pause/play button had no background at all.** `hero-loop.tsx` asked for
  `bg-background/80`, and the kit's colours are bare `var(--ui-color-*)` values, for which Tailwind
  3.4 generates no CSS when an `/opacity` modifier is applied — so the `text-foreground` label sat
  straight on the moving footage and was unreadable over bright frames. Now a solid `bg-background`
  (window 3's REQUEST #1035, with the same fix landing in the starter and `packages/ui` under
  #1039).
- This leaves the file one line ahead of the starter until that lands; the next re-sync brings the
  starter's own copy of the same fix.
- **The field border failed WCAG 1.4.11.** `input` was mist (`#dfe3df`) — 1.21:1 on chalk, 1.11:1
  on muted, which is decorative-rule contrast, not the 3:1 a component boundary needs. It is now
  `#838887`: mist carried roughly halfway to slate, so it stays in Stonecrop's own grey-green
  family, at **3.35:1 on chalk and 3.08:1 on muted** — the same margins brand A's `input` has.
  `border` keeps mist, because it only draws decorative rules.
- **`test/brand-theme.test.ts` is new, and is why this will not happen again.** Brand A has had one
  since its own contrast work; brand B had none, which is exactly how a 1.21:1 border shipped. It
  recomputes the ratios from the tokens that actually ship — field boundaries on every surface, AA
  for every label pair, and the two numbers the token comment publishes.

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
- Unit suite: **883 → 906**, all from the synced tests: `test/display-text.test.ts` (10)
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
- Unit suite: **854 → 883**, all from the synced tests.

## Unreleased — 2026-11-13 · the generator writes a brand's README, CHANGELOG and CLAUDE.md (#829)

- **`new-brand.mjs` now emits the three documents it never emitted.** Brands A, B and C have them
  because each README grew by hand alongside the brand; brand D was the first generated and
  reviewed in one sitting, and the gap showed at once.
- **The README's `bundle-budget:start`/`end` markers are the load-bearing part.**
  `scripts/bundle-budget.mjs` writes its table between them and FAILS without them — so brand D's
  hand-written README turned its own perf leg red while Lighthouse passed and every budget was
  inside its threshold. A generated README carries the markers, and a test asserts it.
- The README also carries the **four environment values** a brand needs to serve a store from a
  real core (#828) and the command that works — twelve minutes of the D8 run went on rediscovering
  those one refusal at a time.
- **The warnings are derived, not boilerplate.** `CLAUDE.md` gets the zero-decimal money warning
  only when the currency genuinely has no minor unit (CLDR via `minorUnitDigitsFor`, so JPY yes,
  USD no), the single-locale `SUPPORTED_LOCALES` warning only for a one-locale brand (#826), and
  the "not in the seed" warning only for a brand outside `SEEDED_BRANDS` (#827). A warning that
  applies to every brand is read by nobody.
- **The generated markdown is prettier-clean by construction** (`mdTable` pads cells the way
  prettier does), so a new brand passes `pnpm format:check` before anyone runs `--write` over it.
  Verified by generating a throwaway brand and checking all three files, then deleting it.
- The run log no longer prints a seeded dev key for a brand that is not in the seed; it says where
  the key comes from instead.

## Unreleased — 2026-11-11 · re-synced for #793 (every response carries the policy)

- **Re-synced from the starter** (#793): `src/lib/route-handlers.ts` and its tests, the
  `KEYCLOAK_URL` boot check in `src/instrumentation*.ts`, `ZoneBoundary` without
  `stopPropagation`, and the cart page's zone-aware link. `sync --check` clean; no dependency moved.
- **`e2e/visual.spec.ts` takes its paths from the locale helper** and asserts each page is the page
  it means to shoot before taking any screenshot (#797, which this brand's re-sync filed). A 404 can
  no longer be baselined as a passing full-page shot.
- **README bundle table re-synced from this PR's own legs.** #793 costs this brand **0.1 kB** on
  two routes (`account` 136.8 → 136.7, `checkout/review` 135.7 → 135.6 — both _down_); the other
  17 rows are unchanged. The legs report `bundle budget PASS` either way, since that check compares
  routes and budgets rather than sizes.
- **CSP e2e: 6 passed**, up from 3 passed / 1 skipped. The account/Keycloak test now **runs** rather
  than skipping — the shared stack's host ports were dead on 2026-11-10 and came back after the
  owner's Docker restart — and #790's two new cases are covered: back and forward across the
  checkout boundary each land on their own zone's document, and a path under a route-handler prefix
  with no handler answers a plain-text 404 that still carries the policy.
- Visual baselines **unchanged** after the spec's path change.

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
  `/[locale]/[...rest]/page` row (**125.1 kB** of the 145 kB default). The CSP middleware and
  `ZoneBoundary` cost about **0.8 kB** on every route: the PDP goes 140.6 → **141.4 kB** of
  its 144 kB budget, the tightest of the set, and every route stays inside its budget. No budget was
  touched (#348).
- **The visual suite now comes from the starter** (#781): full pages at `maxDiffPixelRatio` **0.0001**
  (was 0.002) plus five element shots. The starter commits no baselines of its own, so each brand
  keeps its own under `e2e/__screenshots__/`.
- **Brand B took all eight baselines for the first time**, each reviewed. One thing to know when
  reading them: `pnpm mock` serves the **contract's** example store, which is brand A's, so the
  header, footer and prices in these PNGs say "Brand A" and `EUR`. What they capture is brand B's
  **theme and layout** — the green tokens, the type, the spacing — over shared example data, and
  re-taking them with the documented command reproduces exactly this. A faithful catalogue needs a
  core (`E2E_STORE_API_URL`), which is how the e2e runs in CI.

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
- **This app now has `test/sync-merge.test.ts` at all.** Its `package.json` is generated, its merge
  module and manifest were here, and nothing checked that the three agreed — only brand A had the
  test, so a hand edit here would have been reverted by the next sync with no warning in between.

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
  a local build, and the table is generated from a build. Every route grew: the PDP **139.7 → 140.6
  kB** of its 144 kB budget and the cart **140.2 → 141.1** of 145, the two tightest. `bundle budget
PASS` on the leg. The budgets themselves are untouched (#348).

## Unreleased — 2026-10-09 · brand B's perf store example (#448)

- **`perf/store.example.json`**, so brand B's perf measurement stops depending on luck. The perf
  gate measures against the Prism mock, whose `GET /store` example is brand A — and brand B worked
  only because `en-GB` happens to be one of brand A's two locales. It measured brand A's EUR store
  under brand B's name. Now it measures brand B: GBP, `en-GB`, GB, and brand B's own seeded theme
  (`#047857`), which matters because Lighthouse scores accessibility on contrast.
- Fields come from the seed (`SEED_IDS.stores.brandB`, `seedId(2, 6, 1)` for the sales channel), not
  from the contract example.
- The e2e exclusions are gone (#441): `seo-head.spec.ts`, the two locale-plural checkout tests and
  the four NL-address funnel tests all run now, the last of those on a **Manchester** address from
  `E2E_SHIP_ADDRESS_JSON`. Brand B has its `<head>` metadata coverage back.

## Unreleased — 2026-10-09 · brand B created from the starter (#437)

- **Cloned** from `apps/storefront-starter` with the brand's own copy of
  `scripts/sync-from-starter.mjs`: `220 copied, 0 merged, 0 preserved, 4 excluded` from 224 tracked
  starter files; `sync --check` reports `manifest is current`.
- **Identity derived from brand A's preserved files, not the starter's**, so B inherits the fixes A
  earned: the path-depth adjustments, `numberOfRuns: 5` (#348), the `STORE_PUBLISHABLE_KEY ??=` line
  in `playwright.config.ts` (#382) and the deliberate refusal to import `RUNTIME_SITE_URL` (#379).
  Port **3102**, `@platform/storefront-brand-b`, B's seeded publishable key.
- **One locale.** `SUPPORTED_LOCALES=en-GB` is a runtime default in `next.config.mjs` —
  `src/i18n/routing.ts` is synced and defaults to `'en-GB,de-DE'`, so a brand that sells one locale
  has to say so through the environment rather than by editing a synced file.
- **Theme: Stonecrop** (a working name). `src/brand/tokens.ts` carries B's own palette — Chalk,
  Slate, Moss, Mist, Brick — a **system font stack** (no font binaries: no licence to track, and
  #348 found A's hero LCP is render-delay bound) and squarer radii. `src/brand/config.ts` differs
  from the starter in name and description only, exactly as brand A's does.
- **`cms/brand-b/`**: the document **set** mirrored from brand A — home, `about`, `made`, the
  `winter-weight` campaign, navigation, footer and four legal documents. **Ten documents, not
  twenty**: A's twenty is ten per locale across two locales, and B sells one. All ten resolve and
  validate against the shared schema (`resolved 10 / dropped 0 / errors 0 / invalid 0` with a
  placeholder cloud name; `dropped 10 / invalid 0` without one).
- **Legal pages cite UK law** — Consumer Rights Act 2015, Consumer Contracts Regulations 2013, UK
  GDPR / Data Protection Act 2018, ICO — not the German statutes brand A's imprint carries, because
  B's legal entity is GB. They are drafts: **17 `[[PLACEHOLDER]]`s, 14 distinct**.
- **Media manifest declares seven slots with no `bytes`, `sha256`, `width` or `height`**: brand B's
  stills have not been generated and a made-up digest would be a false record. The manifest's own
  `source` and `generator` fields say `NOT YET GENERATED`.
- **Placeholder launch gate** (`test/launch-gate.test.ts`, `LAUNCH_GATE=1`): skips without the flag,
  fails with it naming every placeholder by name, count and file. It scans **all** of
  `cms/brand-b/content/*.json`, not only the imprint — which is how it caught
  `[[COMPANY_LEGAL_NAME]]` in `footer.json`'s copyright line. Brand A has the same gate.
- **`e2e/journey.spec.ts`** asserts what makes this app brand B rather than the starter: it serves
  `en-GB` and does **not** serve `de-DE` as that locale, and its prices render in **pounds** (a euro
  price would mean the wrong publishable key). The inherited starter specs cover the funnel.
- **`LAUNCH.md`** with a section 0 brand A does not have: the brand's real name and the copy review
  are owner actions, because the name and the prose here are a developer's first draft.
- **`ONBOARDING-GAPS.md`** — the input to #438: what a script can do, what it must ask, the six traps
  that cost time, the two CI legs that needed nothing, and what a brand _not_ already in the seed
  still needs.
- Verified: lint, `format:check`, typecheck clean; brand B **582 passed / 3 skipped**; brand A
  unchanged at **765 passed / 3 skipped**; `perf_apps` lists `apps/storefronts/brand-b`.
