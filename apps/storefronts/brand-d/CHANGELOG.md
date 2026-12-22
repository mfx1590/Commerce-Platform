# Changelog — @platform/storefront-brand-d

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
- Unit suite: **780 → 803**, all from the synced tests: `test/display-text.test.ts` (10)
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
- Unit suite: **758 → 780**, all from the synced tests.

## Unreleased — 2026-11-13 · the money test this brand needed most (#834)

- **`test/brand-money.test.ts`** (9 tests): brand D sells in **JPY**, which has no minor unit, so
  `¥1,980` is `1980` and never 198000. Every other brand is two decimals, which is exactly why a
  `/ 100`, a `* 100` or a `toFixed(2)` added for a plausible reason would look right in brands A, B
  and C and be wrong by a factor of 100 here.
- **Mutation-proved rather than asserted.** Each of the three regressions was applied to the built
  formatter and the suite re-run: a digit count hard-coded to **2** → caught; `amount_minor / 100`
  → caught; `amount_minor * 100` → caught. The file was restored byte-for-byte afterwards and the
  check reports that it was.
- It also carries the D8 order's own figures — 1980 + 990 shipping + 198 tax = 3168, tax added
  rather than included and shipping untaxed — so a change that breaks the arithmetic has to break a
  test naming the order it came from.
- Why a unit test and not the suites that exist: the visual baselines provably cannot see it (a
  currency symbol is **37 px** against a ~111 px tolerance, #814; a decimal point is smaller), and
  the e2e that would catch it needs a core plus a store with stock, a payment method, two products,
  two categories and an image (#830). This one needs none of that and runs on every CI job.

## Unreleased — 2026-11-12 · brand D, created in the D8 onboarding proving run

- **Generated** by `apps/storefronts/brand-b/scripts/new-brand.mjs` from brand B: 260 files in **one
  second**. Japan, **JPY**, `ja-JP` only, port 3104, jurisdiction JP. `sync --check` reports the
  manifest current; typecheck is clean and the unit suite is **749 passed / 3 skipped on the first
  run, with no edits**.
- **The first brand whose store was created in the onboarding wizard** rather than seeded
  (`brand-d`, `9f3c3c2a…`, legal entity "Brand D K.K."), and the first in a **zero-decimal**
  currency. Measured against that store: the Store API answers
  `{ amount_minor: 1980, currency: "JPY" }` and the PDP renders **￥1,980** — no decimal yen
  anywhere. `packages/ui`'s `minorUnitDigits` takes the digits from CLDR, so nothing in the
  storefront had to change for a currency with no minor unit.
- **Two generated values were wrong and are fixed here by hand**, both in `playwright.config.ts`:
  - `SUPPORTED_LOCALES` was the template brand's `en-GB`. The e2e server warms up on the app's
    default locale, so the entire suite died in warm-up — twelve rounds of
    `warm-up N: page failed` with nothing naming the locale, and the comment directly above the
    wrong line had been rewritten to say "Now they run against brand D's own locale and market".
    **#826**, fixed in the generator in the same change so the next brand does not pay it.
  - `E2E_SHIP_ADDRESS_JSON` was a Manchester address. This store ships **JP only**, so the funnel
    specs would have filled an address it refuses and timed out on "No delivery options are
    available for this address" — which reads like a checkout bug.
- **The publishable key in `next.config.mjs` cannot work** and must not be replaced in place: it is
  the seeded-database form, and a wizard-created brand's key is real and one-time. It comes from
  `STORE_PUBLISHABLE_KEY` in the environment (**#827**). Nothing git-tracked in this brand has ever
  held the real key.
- **Starting this brand against a core needs four environment values**, each failing separately
  (**#828**): `STORE_API_URL`, `STORE_PUBLISHABLE_KEY`, a loopback `SITE_URL` (a build carrying
  `E2E_LOCAL_IMAGES` refuses otherwise) and `KEYCLOAK_URL` (#783). The README lists them.
- **e2e against the real core: 10 passed, 3 failed, 1 skipped**, and none of the three is this app.
  Two wait on the store offering no payment method at all (`payment: {"methods": []}` — #825), so
  the funnel cannot complete; the third needs a second listed product. The CSP suite is **5 passed,
  1 failed**, that one failure being the same payment gap.
- **After #821's delta review:**
  - **`perf/store.example.json`** — without it `scripts/perf.mjs` falls back to the contract's
    brand A store (EUR, `en-GB`/`de-DE`) while Lighthouse asks for `/ja-JP/…`, so the perf leg
    measures 404s (#447's failure). The example is this store's real shape, with `card` and
    `invoice` so the funnel pages are measurable.
  - **The dead publishable key is gone from both config files**, and the generator no longer writes
    one for a brand outside `SEEDED_BRANDS` (#827). The comment claiming
    `SEED_IDS.publishableKeys.brandD` was doubly wrong: that constant does not exist, and the value
    it described authenticated as nothing.
  - **Three generated comments said brand B's facts under brand D's name** — "sells in en-GB only",
    "ships GB only", "GBP prices", and an `e2e/journey.spec.ts` this brand does not have. All
    corrected; the missing journey spec is now stated as the gap it is rather than described as
    filled. Same class as #826: the substitution rewrites the sentence and not the fact.
- `messages/ja-JP.json` is a copy of `en-GB` and **untranslated**. Without the file the app does not
  render at all, so the generator copies it; every string in it is English.
