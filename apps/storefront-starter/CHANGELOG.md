# Changelog — @platform/storefront-starter

## 0.16.8 — 2026-12-22 (window 3, e2e readiness: correct, not fast)

- **The e2e server is ready when it serves the app correctly, not when it is quick.** The rule was
  "a page and a chunk each under 1000 ms, twice in a row, within 120 s". On a loaded machine it never
  came true while the app was serving fine: brands C and D could not run at all (even an untouched
  `seo-head.spec.ts`), and brand B passed by luck (46 ms, then 1475 ms).
  - **Why it was a speed rule (#298 review, `0e79a3ce`).** Playwright started its workers seconds
    after `next build`, and the first specs timed out on 10-second cold first renders. The warm-up's
    own requests are what fixed that: they pay for the cold work so no spec does. The 1000 ms was
    only a proxy for "the cold work is done".
  - **Now** (`scripts/e2e-warm.mjs`): the page answers 200 as this app's HTML (the locale's `lang`,
    a `/_next/static/chunks/*.js` referenced), and one of those chunks answers 200 as JavaScript.
    Both must pass twice in a row. Each request may take 60 s, and the deadline is 5 min after
    `next start`. A failure names each target that never answered correctly and what it last
    returned. A redirect still fails at once.
  - Playwright's `webServer` timeout is now 15 min (it covers `next build` too), so the script's own
    message is the one you see.
  - **Proven against this app's production build**, with old and new on the same server:
    - every answer delayed 1.5 s, with 200 busy processes on 22 cores: the old rule gave up after
      124.6 s; the new one was ready in 12.2 s;
    - a chunk the page loads moved away: never ready, "…/webpack-….js answered 400".
  - **Brands get it in this PR:** `scripts/e2e-warm.mjs`, `scripts/e2e-server.mjs` and
    `test/e2e-warm.test.ts` are copied byte for byte (they were identical before), plus the same
    `playwright.config.ts` comment and timeout. No re-sync is needed.
  - `scripts/warm-urls.mjs` keeps its speed rule on purpose: it warms URLs before a Lighthouse
    measurement, where speed is the thing measured, and it gates no merge.

## 0.16.7 — 2026-12-22 (window 3, contrast matrix; @platform/ui 0.4.2)

- **The hero video's pause/play button gets its background.** It was `bg-background/80`, which
  Tailwind emits nothing for (the kit's colours are bare `var()`s), so the label sat straight on the
  video. Now solid `bg-background`. The four brands' copies are REQUEST #1035.
- Inherited from @platform/ui 0.4.2: darker form-field edges (`input` #878e99, 3:1 on every surface)
  and a working Dialog backdrop.
- `test/kit-classes-compile.test.ts` compiles this app's real Tailwind config over the Dialog and
  hero-loop sources, loads the CSS into jsdom and checks the computed styles: the backdrop has a
  background and opacity 0.5, the panel and everything above it are not faded, and the old
  `/opacity` classes produce no rule.
- Before/after screenshots (a harness page using the kit's real components and this app's Tailwind
  build; the hero frame is a bright stand-in for video): `docs/contrast-1035/`.
- **On brand re-sync:** brands C and D get the darker field edges; every brand gets the Dialog
  backdrop (it comes from the kit, not from a brand file). Brands A and B keep their own `input`
  (B's fails, also on #1035). The hero button changes in a brand only through #1035.

## 0.16.6 — 2026-11-13 (window 3, test tooling)

- Dev only: `jsdom` 26.1.0 → 31.0.1 (exact pin kept). It backs the two `@vitest-environment jsdom` suites (`hero-media`, `card-payment-remount`); no test change was needed, and all 795 tests pass. jsdom ≥ 30 declares `node: ^22.22.2 || ^24.15.0 || >=26`. That is stricter than the root `engines` (`>=22.12 <23`), but CI's `22` and the laptop (22.23.5) are both above it. No runtime dependency moved.

## 0.16.5 — 2026-11-13 (window 3, brand D sweep: blank Store API strings, plus the #838 nits)

- **No empty tag from a blank Store API string.** No Store API string has a `minLength`, and the onboarding wizard leaves several empty (`seo: {}`, `subtitle: ""`, blank alt and brand). A `??` fallback stops at `""`. Each rendered fallback now goes through `src/lib/text.ts`:
  - product title → handle (PDP h1, breadcrumb, card, JSON-LD, share card); a blank category name omits the optional JSON-LD `category`;
  - category name → handle (title, filter links);
  - store name → `Storefront` (logo, copyright, home h1);
  - image alt → product name (PDP gallery, card);
  - blank `seo.title` → product name (page title, share card);
  - blank subtitle, brand or description → no element at all (was an empty `<p>`, or a "Description" heading over nothing);
  - blank shipping name or carrier → `—` or the option code;
  - blank `default_locale` → the built-in default;
  - **checkout country (#846 review):** the address form pre-fills the store's `default_country`, else the cart's own `country`, else nothing, so the customer must choose (`checkoutCountry`). It never pre-fills a hard-coded country for a store that answered. A blank `default_country` pre-filling `NL` would let a Japanese customer save an NL address unnoticed: wrong shipping options and tax. `NL` stays only for an unreachable store, as before.
- **#838 nits.** `firstText` folds ASCII whitespace only, so an ideographic or no-break space in Japanese or French text is kept. The JSON-LD description keeps its paragraphs (`firstBlock`).
- **Moved:** `firstText` moved to `src/lib/text.ts`, a module with no imports so client components (the cart line) can use it without pulling in the brand config. It is still re-exported from `src/lib/seo.ts`.
- **Tests:** `test/display-text.test.ts` covers the helpers on a wizard-shaped product (10 tests). `test/blank-strings-render.test.ts` checks rendered markup (13 tests):
  - the PDP renders no empty `<p>`, no Description heading over nothing, no `alt=""`, and a handle h1;
  - metadata with `seo: {}` and with `seo.title: ""`;
  - the cart line falls back to the variant title, then the SKU;
  - the shipping radio falls back to the option code;
  - one test per branch of `checkoutCountry`.

  The PDP and cart-line tests fail on main's code.

## 0.16.4 — 2026-11-13 (window 3, #830: specs fail fast on a missing store precondition)

- **The payment step no longer waits 180 s for a method the store does not offer.** `advanceToReview` reads the step's radios first and, when the wanted one (invoice, or card) is missing, fails at once. Brand D's proving run (`payment.methods: []`) spent 180 s per payment spec on `locator.check`. Which failure it is comes from the store, not the page (#840 review): the test reads `GET /store` itself (`classifyPayment`). It reports a store precondition only when `payment.methods` lacks the method (or, for card, the run has no Stripe test key). A store that lists the method, or a `GET /store` that cannot be read, is a plain app failure, because the app also shows "no invoice" when its own read fails.
- **One wording for every store precondition:** `Store precondition not met: <what>. This is the store's data or settings, not an app failure…`, from `e2e/support/preconditions.ts` (`storePrecondition`, `preconditionError`, `classifyPayment`, `paymentError`). Used by the stock search in `openPurchasableProduct`, the listing spec (two products, a category, a product outside it, two prices) and the local-images spec (a product image).
- **Asserted before the first click:** the listing spec checks its category preconditions there, not after the filter navigation, and only after the "All products" heading has rendered (an error page has no cards either). The two-prices check stays on the sorted lists, so nothing that passed before fails now. The local-images spec asserts that the product page answered 200 and rendered before counting images.
- **Tests:** `test/e2e-preconditions.test.ts` pins the messages and the classification: methods lacks it, absent, lists it, read failed, and card without a key (11 tests). (0.16.3 is #838.)

## 0.16.3 — 2026-11-13 (window 3, REQUEST #837: descriptions past an empty field)

- **The PDP meta description falls past an empty subtitle to `product.description`.** The order is `seo.description` → subtitle → description, each step skipped when missing **or empty after trimming**, then sized to 160 characters at a word boundary with an ellipsis (`productMetaDescription` in `src/lib/seo.ts`). Before, `seo?.description ?? subtitle ?? undefined` stopped at an empty subtitle (the onboarding wizard's default), so brand D's products rendered an empty description, and `product.description` was never considered.
- **The product JSON-LD** takes the same choice in full (`productDescriptionText`), and no longer emits `"description": ""`.
- **Category metadata and the root layout's default description** go through the same helper: an empty value emits no description rather than an empty one.
- **Sizing never splits a character (#838 review):** lengths are UTF-16 units and text without spaces (Japanese) is always hard-cut, so the cut backs off one unit rather than end on a high surrogate (an emoji, a non-BMP kanji such as 𠮷). Tests cover a CJK no-space text and the surrogate boundary; mutation-checked.
- **Tests:** `test/seo.test.ts` covers the wizard product, a whitespace-only subtitle, an empty SEO description, all-empty and sizing. Mutation-checked: five fail on the old chain.

## 0.16.2 — 2026-11-11 (window 3, #793 review nits; refs #731)

- **`test/route-handlers.test.ts` finds every route handler Next would serve:** `route.(ts|tsx|js|jsx|mjs)`, not only `route.ts`. A handler folder becomes a request path with route groups dropped and catch-all (`[...x]`) and optional catch-all (`[[...x]]`) segments sampled. `samplePath` has its own cases.
- **The visual spec's home marker is page-specific:** home's store-facts section, not "any h1", which the 404 page also has.
- **`test/middleware-matcher.test.ts` loads Next's private `getMiddlewareMatchers` defensively.** A guard test fails with an instruction if a Next upgrade moves or reshapes it, and the matcher cases are skipped instead of crashing the file (mutation-checked).

## 0.16.1 — 2026-11-10 (window 3, #790: CSP follow-ups)

- **Every response carries the policy.** The middleware matches everything but `/_next` and `/_vercel`. `src/lib/route-handlers.ts` passes the real route handlers through and answers any other path under `/api`, `/auth`, `/r` or `/health` with a plain-text 404 (they used to render the locale 404 with no policy). `test/route-handlers.test.ts` keeps the handler list equal to the disk. `test/middleware-matcher.test.ts` now tests the matcher as Next compiles it (`getMiddlewareMatchers`).
- **A production server without a usable `KEYCLOAK_URL` refuses to start** (`src/instrumentation-node.ts`): no more "every page 500, `/health` green". Skipped during `next build`.
- **`ZoneBoundary` no longer stops propagation.** `preventDefault` alone stops Next's `<Link>`, and a link's own `onClick` (e.g. analytics) still runs. No cross-zone link has one today. The cart's "Checkout" is a plain anchor (no wasted prefetch of a page that is always a full load).
- **`e2e/csp.spec.ts`:**
  - the Payment Element is checked on the **review** step, where it mounts (core + Stripe TEST key runs); `SCRIPTS.md` corrected;
  - new: back and forward across the checkout boundary land on each zone's own document;
  - new: handler-prefix paths answer a plain-text 404 with the policy, and `/health` stays 200.
- **Visual suite, REQUEST #797:** the three pages use the app's own default locale (`e2e/support/locale.ts`), not a hard-coded `/en-GB`. Brand C (en-US only) was screenshotting its 404 page, and the full-page shot passed because a 404 is perfectly stable. Before any screenshot each page must answer **200** and show its own content (home: its h1; PLP: a product card; PDP: the add-to-cart form), so a stable wrong page can never baseline again.
- **Visual suite (#781 review):**
  - the e2e server gives the recommendation rail a 5 s deadline, so a slow call cannot remove it from the PDP shot;
  - the README says a baseline belongs to one machine and Chrome version;
  - the README explains why the starter does not gitignore `e2e/__screenshots__` (its `.gitignore` is synced into the brands).

## 0.16.0 — 2026-11-10 (window 3, #782: nonce-based CSP)

- **`script-src` is a per-request nonce plus `'strict-dynamic'`**, with no `'unsafe-inline'` and no `'unsafe-eval'` in production. `base-uri 'none'`. The middleware forwards the nonce to Next, which stamps its scripts. No route changed rendering mode: the build prerenders only `/_not-found`, and every `[locale]` document was already dynamic.
- **`SCRIPTS.md`**: the inventory of every script and how it is authorised, plus the "Frames" section with the residual.
- **Frame hosts:** bare `https` origins, plus wildcards only for `WILDCARD_EMBED_DOMAINS` (`framer.app`, `framer.website`, `builder.io`). Every other wildcard, path, `http` or credentials entry is refused and logged once. The embed hosts apply everywhere except the checkout zone (see the review fixes below; this replaced an earlier per-route scoping).
- **Behaviour changes:**
  - an unknown `/<locale>/…` path renders the store's own localised 404 (`[locale]/[...rest]`), not Next's static default;
  - the middleware also runs on file paths, so a missing file's 404 carries the policy.
- **Tests:**
  - `e2e/csp.spec.ts`, on a production build: zero violations and interactivity across home, PLP, PDP, cart, checkout through payment, a CMS page, the 404s and the signed-in account page. Mutation-checked: an un-nonced inline script fails it on every page.
  - unit tests for the policy, the nonce, and each frame-host refusal and route.
- **Perf:** interleaved local A/B and CI perf leg ×3 against main show no change beyond noise. The bundle table gains the `[...rest]` route (sizes from CI).

- **Review fixes (#783):**
  - **Directive injection closed.** Frame hosts must match a strict grammar (`https://`, a lower-case host whose last label starts with a letter, an optional port; `*.` only for the named builders). WHATWG `URL` accepted `;` in a host, so `https://a.example;script-src-elem` would have injected a directive. The full production policy string is now pinned per zone in a test, with each directive appearing once.
  - **Two zones replace the per-route embed scoping.** The checkout zone (`checkout/*`, `orders/*`) frames Stripe only; everything else, cart and account included, frames Stripe and the embed hosts. Crossing between them is a full page load both ways (`src/components/zone-boundary.tsx` in the root layout; e2e asserts a new document with the right policy on entering and leaving checkout, and fails without it).
  - **The middleware matcher's exclusions are whole path segments**: `/authors`, `/apiary` and `/healthy` used to skip it and render a 404 with no policy (`test/middleware-matcher.test.ts`).
  - **Stripe's list follows Stripe's security guide** (checked 2026-11-10): `https://*.js.stripe.com` added to `script-src` and `frame-src`.
  - **`form-action` fails the request in production when `KEYCLOAK_URL` is missing or malformed.** The e2e server, `pnpm perf` and `rail-timing` pass the local stack's value.
  - The locale 404 is asserted to answer status 404. `SCRIPTS.md` says that raw-HTML (`srcdoc`) embeds no longer run inline scripts.
  - The unused `x-nonce` request header is gone.

## 0.15.3 — 2026-11-10 (window 3, #766: visual suite tolerance)

- **`e2e/visual.spec.ts` in the starter** (it was brand A's only).
  - Full-page shots of home, PLP and PDP at `maxDiffPixelRatio: 0.0001` (was 0.002).
  - New element shots at `0.002`: the h1 on every page, the first product card on the PLP, and the add-to-cart button on the PDP.
  - Tolerances are from measurement: repeat-run jitter is 0 pixels on one machine and build. One h1 weight step (700 → 500) is 0.0002–0.0008 of a full page and 0.021–0.113 of the h1 shot. A heading typeface swap is 0.0004–0.0008 / 0.021–0.137. The old 0.002 let both pass; now all six affected shots fail on the weight step.
- `playwright.config.ts`: per-platform `snapshotPathTemplate`, as brand A.
- The starter commits no baselines, because the sync would copy them over each brand's. The README says what the suite can and cannot catch.
- **Brands:** `e2e/visual.spec.ts` is synced (it replaces brand A's local copy). `playwright.config.ts` and each brand's baselines are preserved. Each brand takes and commits baselines for the new element shots (window 10).

## 0.15.2 — 2026-11-09 (window 3, #731: next security bump)

- **`next` ^15.5.4 → ^15.5.28** (resolves to 15.5.29). This fixes GHSA-2464-fhr4-w9xw (critical) and GHSA-p3m5-59mp-jv5r (high), which affect next ≤ 15.5.27 and were patched in 15.5.28. next's optional `sharp` now resolves to **0.35.5**, which fixes GHSA-wq5f-xc86-pv6w (high, sharp < 0.35.5); next 15.5.28+ requires `^0.34.3 || ^0.35.5`, so the vulnerable 0.35.4 cannot be selected. No code change: the unit suite, lint and typecheck pass unchanged.
- **Bundle:** every route grows by 0.5–1.4 kB with next 15.5.29, and all stay within budget. The tightest are the PDP (141.1 of 144 kB) and the cart (141.6 of 145 kB). The README table is synced from the CI perf leg of draft PR #760 (run 42621594671, Next.js 15.5.29 on ubuntu): there was no machine slot for a local build.
- Only the starter's importer moves in `pnpm-lock.yaml`. The brands reach this through window 10's next re-sync; until then they still lock next 15.5.25 and sharp 0.35.4, as the admin does until window 4's PR.

## 0.15.1 — 2026-11-06 (window 3, #620: flaky perf-store-example test)

- **Cause:** `validateStoreExample > refuses a wrong example loudly` parsed the 2 100-line Store API YAML four times and built two Ajv validators inside one test. That work is CPU-bound: about 0.3 s on a quiet laptop, 1.8 s inside the full suite, and past Vitest's 5 s default on a loaded CI runner. No spawn, no network, no import inside the test.
- **Fix, not a timeout:** `scripts/perf-store-example.mjs` builds the `Store` validator once per spec text (`storeValidator`, cached in a `Map`). The test parses the spec, builds the validator and parses the overlaid spec once, at collection time, which has no per-test timeout. The test now takes 1–24 ms. Two new tests assert the cache, both that it is reused and that it is never stale.
- The brand copies of `scripts/perf-store-example.mjs` pick this up in the next brand re-sync (window 10).

## 0.15.0 — 2026-11-05 (window 3, #609: recommendation rails)

- **PDP "Frequently bought together" and cart "You may also like"** from `listProductRecommendations`, rendered with
  the unchanged `ProductCard` (`src/components/recommendation-rail.tsx`). The rails are server-rendered and hidden
  when empty. The fetch starts as soon as its anchor is known and runs in parallel with the rest of the page.
- `src/lib/recommendations.ts` `loadRecommendations` never throws: a 404, 5xx, network error or timeout gives an
  empty rail. It aborts at `RECOMMENDATIONS_TIMEOUT_MS` (default 300 ms). PDP rails are cached for 60 s (tag
  `recommendations`); cart rails are `no-store`.
- New `StoreApiClient.listProductRecommendations`, which sends `variant_ids` as one comma-separated value. New types
  `RecommendationList` and `RecommendationKind`.
- **Analytics:** `recommendation_viewed` and `recommendation_clicked`, carrying the served `kind` and the `surface`,
  with no identity of any kind (`src/lib/analytics/`, a local definition until REQUEST #725 lands). The default
  sink is `window.dataLayer` plus a `platform:analytics` DOM event, and it makes no network request.
  `STOREFRONT_ANALYTICS_CONSENT_MODE`: `analytics` (default) or `strict` (nothing tracked); an unknown value throws.
- A 200 whose body is not the contract shape (null, `{}`, `items` not an array, an unknown `kind`) is an empty rail, not a 500 (`fromResponse`, and `.catch` after `.then` so nothing thrown while reading a body escapes; #727 review).
- Catalogue namespace `recommendations` (en-GB, de-DE).
- An unknown `STOREFRONT_ANALYTICS_CONSENT_MODE` fails `next build` / `next start`: `next.config.mjs` calls `src/lib/analytics/consent-mode.mjs`, the one parser the render path also uses.
- `scripts/rail-timing.mjs` (needs the machine and a build): PDP and cart server time with the recommendations call normal vs held past the deadline by a delay proxy, p50 / p95 over 20 requests; exits 1 if the added p95 exceeds the deadline + 150 ms.
- Tests: `test/recommendations.test.ts` (26) and `e2e/recommendations.spec.ts` (server HTML, layout shift, view and
  click events, cart rail).

## Unreleased — 2026-10-18 (window 13, #473 PR: #501 review nits)

- The export download link carries the locale prefix (`exportDownloadPath`; no middleware redirect any more) and the
  exports panel's status rule is the pure `exportStatus`, both unit-tested in `account/account.test.ts`.

## Unreleased — 2026-10-18 (window 13, #472: data exports)

- **Your data exports** on `/account` (`src/components/account-exports.tsx`, Store API 0.5.8 `listMyExports`): each
  request with its state (being prepared / ready until a date / expired / too large) and a Download link for the
  ready ones. The download is the route handler `src/app/[locale]/(account)/account/exports/[exportId]/route.ts`:
  it calls `getMyExport` with the session token (never in the browser) and streams the JSON as an attachment,
  `no-store`; the Store API's 404 / 410 pass through. Catalog namespace `account.exports` (en-GB, de-DE).

## Unreleased — 2026-10-18 (window 13, #471: consent ledger)

- **Your consents** on `/account` (`src/components/account-consents.tsx`, Store API 0.5.7 `getMyConsents` /
  `putMyConsents`): one row per purpose with its state — never asked, allowed on a date, declined on a date — and
  a checkbox; an unticked box is an explicit "no". The form sends the privacy-policy version the page displays:
  `PRIVACY_POLICY_VERSION` in the environment (`unversioned` when unset; keep it equal to the store's
  `settings.privacy.policy_version`). Catalog namespace `account.consents` (en-GB, de-DE).

## Unreleased — 2026-10-18 (window 13, #470: account self-service)

- **Address book: edit and remove.** Each saved address has an edit form (every field, blank optional ones clear;
  a default is moved by ticking it on another address) and a two-step remove
  (`src/components/account-address-forms.tsx`; `updateMyAddress` / `deleteMyAddress`, Store API 0.5.6).
- **Privacy section** on `/account` (`src/components/account-privacy.tsx`): "Download my data" (`requestMyExport`;
  the file is announced by email) and "Delete my account" (typed confirmation `DELETE`, then `deleteMe`, the local
  session is cleared and the customer lands on the new `/account/deleted`, which offers the Keycloak sign-out).
- Server actions in `src/app/[locale]/(account)/account/actions.ts` through the client's generic `request`;
  `src/lib/store-api` is unchanged. Pure rules + unit test next to them (collected once REQUEST #484 widens the
  vitest include).

## 0.14.3 — 2026-10-10

Issue #446. Test-only.

- **Four unit tests take the locale from the app's routing, not the starter's literals.**
  `test/route-origin.test.ts` (the two sign-in fallbacks land on `/<defaultLocale>/account`),
  `test/seo.test.ts` (alternates: one entry per configured locale, `x-default` on the default, the
  count is locales + 1 — no longer assuming two) and `test/cms-content.test.ts` (page metadata in
  the default locale) import `locales` / `defaultLocale` from `src/i18n/routing`. A brand can now
  pass `SUPPORTED_LOCALES` / `DEFAULT_LOCALE` to vitest (#441 part 5's plumbing) without a red
  suite. The starter's own run is unchanged: 609 tests, same assertions for `en-GB,de-DE`.

## 0.14.2 — 2026-10-09

Issue #449. Test-only.

- **The checkout journey's review assertion follows the configured address.** `checkout.spec.ts`
  asserted the NL street literally, so brands B and C — whose journeys type their own
  `E2E_SHIP_ADDRESS_JSON` (#441 part 3) — failed that one test on the core. It now asserts
  `reviewAddressLine1(enteredAddress)`: the configured `line1` when the journey typed the address,
  the contract example cart's (`MOCK_CART_LINE1`) when the backend already had one (the mock).
  `card-payment.spec.ts` enters the configured postcode. No NL literal is left outside
  `e2e/support/ship-address.ts`.

## 0.14.1 — 2026-10-09

Issue #447. Tooling only. New dev dependencies, exact and already in the lockfile: `yaml` 2.9.0,
`ajv` 8.20.0, `ajv-formats` 3.0.1.

- **The perf gate measures a brand against its own store.** With `perf/store.example.json` present,
  `scripts/perf.mjs` validates it against the Store API spec's `Store` schema, starts Prism on
  `PERF_MOCK_PORT` (4012) from a temporary spec copy whose `GET /store` example is that file, and
  runs the build and Lighthouse against it; every exit stops that Prism. Brand C's `/en-US` routes
  404'd against brand A's example, so its warm-up never succeeded. Without the file nothing changes
  (the starter and brand A).
- Tests: `test/perf-store-example.test.ts` — present (the copy carries the example, one line differs),
  absent (`null`), invalid (not JSON; schema violations named).

## 0.14.0 — 2026-10-09

Issues #441 (parts 1–5) and #440. No contract change. **A production server must now name its
Keycloak client.** The starter's own behaviour and brand A's are unchanged otherwise (same suites,
same counts).

- **The OIDC client id fails closed** (`oidcClientId`, `OidcConfigError`): `KEYCLOAK_CLIENT_ID` unset
  falls back to the documented `storefront-brand-a` only where `siteUrl()` allows its own default
  (NODE_ENV development / test, `next build`); anywhere else it throws. A brand that forgot it used to
  sign customers in through brand A's client — sessions bound to `brand-a`'s store. Sign-out drops
  the local session before resolving the client, so a misconfiguration never keeps anyone signed in.
  The starter's e2e server (`next start`) gets the client from `playwright.config.ts`.
- **One locale definition** (`src/i18n/locale-config.mjs`) for routing, the e2e server and the specs.
  `scripts/e2e-warm.mjs` (moved out of `e2e-server.mjs`) warms `/<default locale>` and **fails at once
  on a 3xx, naming the `location`** — brand C's `/en-GB` answered `307 → /en-US/en-GB` and the old loop
  spun 120 times before blaming latency. Every `/en-GB` literal in the synced specs now goes through
  `e2e/support/locale.ts`; `seo-head.spec.ts` and `checkout.spec.ts` take the locale list from it (the
  hreflang count follows), and the German test skips with the reason when `de-DE` is not configured.
- **The checkout journey ships to the brand's address**: `E2E_SHIP_ADDRESS_JSON` (validated), the NL
  address by default (`e2e/support/ship-address.ts`).
- **Catalogues follow the configured locales**: `test/i18n.test.ts` checks one exists per configured
  locale (it passed in a brand with none); `src/i18n/catalogue.ts` fails naming the missing file
  instead of a bare `MODULE_NOT_FOUND`; `vitest.config.ts` passes `SUPPORTED_LOCALES` (and
  `DEFAULT_LOCALE` when set) from the environment.
- Tests: `test/auth.test.ts` (client id), `test/route-origin.test.ts` (sign-out order),
  `test/locale-config.test.ts`, `test/e2e-warm.test.ts`, `test/ship-address.test.ts`,
  `test/i18n-request.test.ts`, `test/i18n.test.ts` — each red before its change.

## 0.13.5 — 2026-10-07

Issue #330, the rendering half (window 6's CMS half is #385, `@platform/cms` 0.5.0). No contract change.

- **A hero can play a muted video loop over its poster** (`HeroMedia`, `src/components/hero-media.tsx`,
  mounted around the hero image in `src/lib/cms/components/hero.tsx`) when the reader hands it a
  `hero.video`:
  - the poster renders as before, sizes the box (no layout shift) and stays the LCP candidate;
  - no `<video>` exists until the page's `load` event, so nothing about it is requested before the
    first paint; then `muted loop playsInline autoPlay preload="none" aria-hidden`, with a visible
    pause / play control (WCAG 2.2.2);
  - **`prefers-reduced-motion: reduce` → the poster alone, the video never requested**; switching the
    preference on later removes the loop;
  - the URL goes through the shared Cloudinary loader, width capped at 1600 (`c_limit`);
  - never in an end-to-end build (`E2E_LOCAL_IMAGES`), so no e2e request leaves the machine.
- **CSP:** `media-src 'self' https://res.cloudinary.com` — without it `default-src 'self'` would block
  every loop.
- Tests: `test/hero-media.test.ts` (jsdom): both motion settings, the late switch to reduce, the
  control, no video / e2e build, the URL; red when the reduced-motion check is removed. CSP test for
  `media-src`. Mock journeys unchanged (the e2e runs have no CMS).

## 0.13.4 — 2026-10-07

Issue #390 (REQUEST from window 10). Tooling only.

- **The perf gate warms every measured URL before Lighthouse** (`scripts/warm-urls.mjs`, used by
  `scripts/perf.mjs`): each URL in `lighthouserc.json` must answer under a second twice in a row —
  the rule `scripts/e2e-server.mjs` already uses — within 120 s, or the gate fails rather than measure
  a cold server. `/health` answering never meant the measured routes had been rendered, so run 1 paid
  their first render (CI: PLP TBT 1125 ms on run 1 against ~75 ms on runs 2 and 3).
- Tests: `test/warm-urls.test.ts` (streak, reset on a slow or failed answer, deadline).

## 0.13.3 — 2026-10-07

Issue #389 (REQUEST from window 10). Tooling only.

- **The perf gate's Lighthouse CI is pinned to `@lhci/cli` 0.15.1 (Lighthouse 12.6.1)**, in
  `scripts/perf.mjs` and the `lighthouse` script. 0.14.0's Lighthouse crashed its `TraceElements`
  gatherer against current Chrome, so six audits errored on every run — among them the three that
  name the LCP element. Measured locally with the gate itself: all six populate, the assertions pass
  unchanged, and the PLP's LCP element is its `<h1>` ("All products"), not a product image (PDP: the
  product's `<h1>`).

## 0.13.2 — 2026-10-07

Issue #382. Test-only; no app change.

- **`e2e/order-lifecycle.spec.ts` fails loudly instead of acting on `store:undefined`.** `GET /store`
  and every Admin API call are asserted `ok()`; a failure names the call, the HTTP status and the
  contract's error `code` / `message` — never the raw body, which could carry personal data. The store
  id must be a uuid before the admin calls start.
- **No `STORE_PUBLISHABLE_KEY` → one printed line and a skip** (`[e2e] order-lifecycle skipped: no
STORE_PUBLISHABLE_KEY …`). The run supplies the key: brand A's `playwright.config` sets it for its
  core leg (window 10). An empty key used to reach the admin calls and come back 403.

## 0.13.1 — 2026-10-06

Issue #372 (#350 follow-up). Store API 0.5.4. No contract change.

- **The confirmation page shows the order's status** — `Order.status` as the core reports it,
  translated (en-GB / de-DE), never worked out in the browser: a `Status:` line (`data-testid="order-status"`)
  and `data-order-status` on the confirmation header. The sentence above it follows the status, so a
  delivered or cancelled order is no longer described as "being processed".
- **New `e2e/order-lifecycle.spec.ts` (core only):** places an order by invoice, then ships and
  delivers it through the Admin API as the seeded `operations` user (createShipment → pickShipment →
  packShipment → updateShipment `shipped` → `delivered`; no label for the manual carrier) and asserts
  the confirmation shows **Processing** after shipping and **Completed** after delivery. On the mock it
  prints one line saying why and skips. Brand A runs it in its core leg after the sync.
- **The interim `STOREFRONT_ALLOW_INVOICE` switch is gone** (#358's ruling): the core returns
  `Store.payment.methods` now. Absent means card on the key alone, never invoice; every e2e run keeps
  an invoice path through the store itself (the seed's `invoice_allowed`, the mock's example store).

## 0.13.0 — 2026-10-06

Issue #358 (Integration 2a). Reads Store API 0.5.4's optional `Store.payment.methods` when present
(contracts-v0.4.11, the generated `Store` type). New dependencies, pinned: `@stripe/stripe-js` 10.0.0,
`@stripe/react-stripe-js` 7.0.0.

- **Card payment with Stripe's Payment Element** (hosted fields; card data never reaches this app).
  The store decides what is offered (`Store.payment.methods`); Card also needs a Stripe publishable
  key here (`STRIPE_PUBLISHABLE_KEY_<STORE CODE>`, else `STRIPE_PUBLISHABLE_KEY`; only
  `pk_test_`/`pk_live_` values). Where the store does not say yet, the interim
  `STOREFRONT_ALLOW_INVOICE=1` (default off) decides Pay on invoice — removed in a follow-up. The
  choice is re-checked on the server.
- **The review step confirms the card in the browser, then places the order** with the cart's one
  idempotency key (3-D Secure in Stripe's modal; an already-authorised intent is not confirmed
  again). Declines are Stripe's messages; an abandoned 3-D Secure says nothing was charged and the
  cart is unchanged. Both recoverable on the page.
- `placeOrderAction` never picks a method for the customer. The payment step remembers the
  customer's choice for this cart (`checkout_payment` cookie, `<cartId>:<provider>`); at "Place order" a
  missing or failed session is renewed **only for an invoice the customer chose**, and only while the
  store offers it (a backend may keep no session — Prism answers every cart with `payment_session:
null`). A card session, or no recorded choice, goes back to the payment step. `409 price_changed` is mapped (back to review with a message) and refreshes a card
  session.
- **A new client secret remounts the Payment Element** (`key` on `<Elements>` and on the review
  page's `<CardPayment>`): react-stripe-js ignores a changed `clientSecret` on a mounted
  `<Elements>`, so after `409 price_changed` recreated the session the Element would have confirmed
  the stale intent (review of #365). `test/card-payment-remount.test.ts` (jsdom, new dev dependency
  `jsdom` 26.1.0, the UI kit's version) is red without the key.
- **The card form is its own chunk, fetched only when it mounts** (`CardPaymentLazy`: a client
  component with `next/dynamic` and `ssr: false`). Stripe's packages had pushed the review route's
  first load to 139.6 kB against its 139 kB budget. `next/dynamic` from the server page was not
  enough — measured 140 kB, the Stripe chunk still in the page's entry; with the client wrapper the
  route measures 134.8 kB and an invoice checkout never downloads Stripe's code.
- **CSP:** `https://js.stripe.com` (script, frame), `https://hooks.stripe.com` (frame),
  `https://api.stripe.com` (connect). Nothing wider.
- The e2e server allows invoices; the journey chooses Pay on invoice explicitly. New
  `e2e/card-payment.spec.ts` (core + Stripe test key only, skips with the reason otherwise): 4242,
  3-D Secure 3184, 3-D Secure abandoned then 4242, declined 0002 then 4242; prints one line with
  the reason when it skips.
- Tests: `test/payment-options.test.ts`, the CSP's Stripe hosts, action-level tests for the session
  rules, `price_changed` and `createPaymentSessionAction`'s server-side check.

## 0.12.10 — 2026-10-06

Issue #351 (REQUEST, manager's walk-through of order #1136). No contract change.

- **The confirmation page says only what happened.** It no longer claims the order "is confirmed"
  (it is `pending` until the core confirms it) or that a confirmation was sent (nothing in the
  platform sends email yet — notifications are Phase 4). It now says the order has been placed and
  is being processed, and where to follow it: Order history for a signed-in customer; for a guest,
  keep the order number. The page shown when an order cannot be read no longer points at "the link
  from your confirmation email". The order's contact email is shown as a plain detail. New
  `OrderConfirmationHeader`; en-GB and de-DE.
- **Checkout pre-fills a signed-in customer's email** in the address step when the cart has none
  (`checkoutEmailDefault`, from `GET /store/customers/me`); any failure leaves it empty.
- Tests: `test/order-confirmation-header.test.ts` pins the wording in both locales, signed in and
  as a guest (red against the old sentence); `test/checkout-email.test.ts`. The checkout journey
  now finds its own email in the order's contact detail.
- Review nits from #334: `E2E_WORKERS` must be a positive integer (garbage fails the config with the
  reason instead of becoming `NaN`); the timings in `playwright.config.ts` and the 0.12.9 entry
  below now match the PR (4-worker passes 1.6–1.9 min; sign-in over 15 s).

## 0.12.9 — 2026-10-04

Issue #327 (REQUEST from window 10; manager decision on the issue). No contract change.

- **e2e images stay on the machine.** Under `E2E_LOCAL_IMAGES=1` — set by `scripts/e2e-server.mjs`
  (`e2eServerEnv`) for the build and the server — `ProductImage` resolves every remote `src` to
  `/e2e-placeholder.svg` (new `public/` file) through `localPlaceholderLoader`
  (`src/lib/e2e-images.ts`). Production behaviour is unchanged: without the flag the loaders are
  the same as before.
- **The flag is refused in production.** `src/instrumentation.ts` exits the server at start when the
  build carries the flag and the runtime `SITE_URL` is missing or not loopback.
- **A clean data cache per e2e build.** `e2e-server.mjs` deletes `.next/cache/fetch-cache` before
  `next build`; a core run had rendered a product as in stock from the previous run's cache.
- **No `networkidle` in the specs.** `settleOn` and `clickWhenReady` wait for the control and for
  `<html data-hydrated="true">`, set by the new `HydrationMarker` in the root layout.
- Tests: `test/e2e-images.test.ts` (flag parsing, the loader, `ProductImage` with and without the
  flag — red when the flag branch is removed —, the loopback rule, the boot refusal) and the env
  helper's flag.
- e2e: `e2e/local-images.spec.ts` — the listing and a product page show images, every one is the
  placeholder, and no request the browser made went to a host other than the app (nor through the
  optimiser to a remote URL). Runs on the mock and on the core.
- **Deadlines for the first wave of a full core run.** With 11 workers on one server a listing took
  17.7 s and a sign-in round trip over 15 s (0.1 s alone). `signIn()` now waits, with
  `NAVIGATION_TIMEOUT`, until the browser is back on the storefront with the page loaded; the
  "Order history" navigations take the same deadline; the sort-control test takes
  `LISTING_TIMEOUT` like its sibling. The first three core passes failed 1 each on exactly these.
- **At most 4 Playwright workers locally** (`playwright.config.ts`; `E2E_WORKERS` overrides, CI
  keeps Playwright's default). Eleven workers on one Next server saturated it: with the deadlines
  above the next core pass still failed 9 (`page.goto` timeouts in the first wave). With 4 the
  same suite passed 69/0, and faster.

## 0.12.8 — 2026-10-04

Issue #326 (REQUEST from window 10). No contract change. Test-only.

- **`test/starter-defaults.test.ts` no longer evaluates a clone's `src/brand/**`.** The brand
  modules are imported inside the `runIf`-gated tests instead of at the top of the file, so a brand
  whose `tokens.ts` calls `next/font/local` at module scope collects the file and skips it rather
  than failing collection. In the starter both assertions still run, and adding an override still
  turns them red. Brand apps can drop their sync exclusion for this file.

## 0.12.7 — 2026-10-03

Issue #312 (Store API 0.5.1, CONTRACT CHANGE #310). **Needs the core's #303 PR C (#325) to be live**
for the order to be linked; a core before PR C ignores the token on these two calls and answers 201,
so the order is placed as a guest. A 401 for a refused token comes only from a core with PR C, and
this change turns it into one guest call.

- **The customer token goes on `createCart` and `completeCart` when a customer is signed in.** The
  cart, and the order placed from it, are linked to the customer at the core, so the order shows
  in their history without an email match. A guest cart completed after signing in is linked at
  completion. `allowsCustomerToken` now takes the method: exactly `POST /store/carts` and
  `POST /store/carts/{id}/complete` are added, by method and exact path; every other cart
  operation still refuses the token.
- **A refused token is a stale session, not a lost sale.** On a 401 `asCustomerOrGuest`
  (`src/lib/customer-link.ts`) drops the session and makes the call once more as a guest — once,
  never in a loop. The same idempotency key covers both completion attempts: a 401 placed nothing.
- **A 409 `conflict` at completion on the customer attempt, with empty `details`, is the link
  conflict** (cart linked to another customer, or a replay by another customer; nothing placed)
  and is shown as a recoverable error with the two ways out, by `mapCompletionError`. The core's
  other completion conflicts (a promotion's last use, `details.promotion_id`; a key reused on
  another cart, `details['Idempotency-Key']`) keep the generic text, and so does any `conflict`
  as a guest. `placeOrderAction` learns which attempt threw from `asCustomerOrGuest`'s
  `onAttempt` — it used to pass `'guest'` for an error thrown by the customer attempt, so the
  link message was unreachable (review of #329).
- `refreshTokens` and `tokenEndpoint` take the provider half of the OIDC config, so a token refresh
  can never depend on `SITE_URL` (#298 follow-up).
- Tests: the allow-list by method, the token on both calls and on neither as a guest, the 401
  retry and its single-shot rule, the 409 mapping in both modes and for the other conflicts, and
  `test/place-order-action.test.ts`, which drives `placeOrderAction` itself through a 409 on the
  customer attempt (red against the old wiring).
- e2e (`account.spec.ts`): a signed-in purchase (either backend), and a core-only **stale-session
  purchase** — the session cookie's access token is replaced with one the core refuses; the order
  is placed as a guest and the session cookie is gone afterwards. The journey's steps are shared
  from `e2e/support/journey.ts` with `checkout.spec.ts`.

## 0.12.6 — 2026-10-03

Issue #293. No contract change. Uses window 6's `routedDocuments`, `campaignIsLive` and
`RoutedDocument` from `@/lib/cms` (#300, on main since #317).

- **The sitemap lists CMS content.** Published `page` and `legal` documents and live
  `campaignLanding`s appear under `/pages`, `/legal` and `/campaign`, each in the locales it is
  published in and with `hreflang` alternates for exactly those locales. noIndex documents and
  the `home` page are filtered by the reader; a campaign outside its schedule, or with a schedule
  that cannot be parsed, is left out here by the reader's own `campaignIsLive`. A CMS failure
  costs the content entries only. The reader is built with `createReader`, never `getCms()`,
  which reads the preview cookie.
- **One expansion from paths to URLs.** `sitemapUrls()` replaces the `paths × locales` arithmetic
  that was written out in both `sitemap.ts` and the index route. With documents that are not in
  every locale that product over-counts, and the index would advertise an empty page at the
  boundary; both now count the same list. Both routes stay `force-dynamic` (#302).
- **Brands:** `STATIC_PATHS` is unchanged, so a test pinning it stays green; what changes on
  re-sync is that content routes appear in the served sitemap.

## 0.12.5 — 2026-10-02

Issue #298. No contract change. **Go-live blocker for sign-in behind the ingress.**

- **Redirects go to this site's configured origin, not to the request's.** In a route handler
  `request.nextUrl.origin` is the pod's own address — `localhost:3100` whatever `Host` says — so
  behind the ingress sign-out gave Keycloak `http://localhost:3100/` as the return address, the
  sign-in callback sent authenticated customers to `https://localhost:3100/…`, and every
  `/r/{code}` referral link landed on localhost. All three now build their target with
  `urlOnThisSite()` (`src/lib/site-origin.ts`) from `SITE_URL`, read at request time, never from
  `Host` or `X-Forwarded-Host`, and still through both layers of the safe-path rule.
- **`SITE_URL` fails closed, as an allow-list.** `siteUrl()` no longer answers
  `http://localhost:3100` on a server that was not told its origin: it throws `SiteUrlError`.
  The default remains only under `NODE_ENV=development`, `NODE_ENV=test` and during `next build`;
  `staging`, an empty or missing `NODE_ENV` and anything misspelt throw too. It returns the
  origin, never the raw value, so a `SITE_URL` with a path cannot make `siteUrl()` and
  `siteOrigin()` disagree. A `SITE_URL` that is not an absolute
  http(s) URL is refused everywhere. **Deployments must set `SITE_URL`** (the Helm values for dev
  and staging already do); `pnpm start` by hand needs it too.
- The OIDC callback URI uses the same definition (`siteUrl()`), where it had its own copy of the
  fallback that ignored a brand's fixed origin.
- The referral route compares the `Referer` against the configured origin, so a click from the
  shop's own pages is no longer recorded as an external referrer.
- A unit test per route handler (`test/route-origin.test.ts`), called as behind the ingress: the
  request's origin, a hostile forwarded host and the public origin are three different strings.

From the review of #316 (tests and docs; no behaviour change):

- **A mock e2e run can no longer talk to the core by accident.** A shell that exported
  `STORE_API_URL` overrode the mock: the core-only tests skipped "because Prism" while the
  journey spent real seed stock. `scripts/e2e-env.mjs` drops the variable unless
  `E2E_STORE_API_URL` names the core, as `scripts/perf.mjs` already did.
- **The journey ties the confirmation to its own run.** Every run bought the same SKU, one of
  it, to the same address, so a redirect to an earlier run's order would have passed. Against
  the core the run enters an email only it uses and the confirmation must name it; on both
  backends the cart must be empty afterwards.
- **The category test fails when nothing is outside the category**, where "everything shown
  belongs" would hold for a filter that does nothing.
- **The journey and the listing test set their own test timeout**; under Playwright's 30 s
  default the 30 s server-action deadline could never be used in full.
- Docs: the `data-*` hooks ship in production builds, and four of them are not text on the page
  (`data-order-id`, `data-category`, `data-availability`, `data-purchasable`); 0.12.4 said the
  order _number_ matches the URL — it is the order _id_.
- **The e2e server reports ready only once it is warm** (`scripts/e2e-server.mjs`). Playwright
  waited on the app's URL and started its workers on a cold server seconds after `next build`;
  on a laptop the first tests then timed out on 10 s documents and chunks while CI passed. The
  script now answers a separate readiness URL only after a page and a static chunk have each
  answered under a second twice in a row.

## 0.12.4 — 2026-10-02

Issues #304 and #306. No contract change. Tests and test hooks only — no behaviour change.

- **The journey asserts the order it placed.** `e2e/checkout.spec.ts` stopped at the
  confirmation's heading, which wrong lines, a wrong total or someone else's order would pass.
  It now captures lines, quantities and total (minor units) at the review step and requires the
  confirmation to show the same ones under an order number that is on the page, for the order
  whose **id** is in the URL. Mutation-checked: a confirmation showing one unit too many fails it.
- **The product is chosen by reported stock.** Against the core every run places a real order
  and nothing cancels it, so "the first product" was drained run by run. The journey takes the
  first listed product the storefront reports as purchasable, and fails with
  `Seed stock exhausted — reseed` when none of the first twelve is. A core run costs one unit;
  the README says so.
- **Sort and filter are asserted on results, where that is possible.** Against the core: prices
  non-decreasing, then non-increasing, the two orders differing; a category lists the product
  it was taken from and nothing outside it. Fails with fewer than two products. Against the mock
  it is skipped with the reason — Prism answers every query with the same example.
  Mutation-checked against the core: dropping `sort` or `category` from the request fails it.
- **`e2e/account.spec.ts` says which backend answers what** (#306). The profile and order-history
  assertions (`jane@example.com`, `Order #1000`) are Prism's examples even in a core run, so they
  moved to a test labelled mock-only that does not run against the core; sign-in, return URL,
  session and sign-out stay as they were. The core-backed version waits for #303.
- **Two flakes in the journey spec, same shape** (window 10's measurements on #304: the cart step
  failed about one run in three, the sort click one in four, on a quiet machine). A click was
  dispatched before the page could act on it, and the 5 s default of `toHaveURL` is too tight
  for a server action that writes through to the core. Every click that starts a navigation now
  goes through `clickWhenReady` (visible, enabled, network quiet), and the URL expectations have
  explicit deadlines: 30 s after "Add to cart" and "Place order", 15 s after a link.
- **Test hooks** (`src/lib/test-hooks.ts`): `data-*` attributes on listing cards, the add-to-cart
  form, cart/review/confirmation lines, the totals table and the confirmation header.
- **Brands:** all of it arrives by re-sync; a brand's own journey spec can read the same hooks.

## 0.12.3 — 2026-10-02

Issue #302. No contract change.

- **The sitemap no longer serves the build machine's origin.** `/sitemap.xml` and
  `/sitemap/<n>.xml` were prerendered by `next build` and revalidated hourly, so for the first
  hour after a deploy every `<loc>` and `hreflang` alternate pointed at the origin the image was
  built with (`http://localhost:3100`). Both routes are now `force-dynamic`; the upstream reads
  stay cached, so a request is a ~5 ms render. `robots.txt` and the pages' canonical/alternate
  links were checked and were not affected.
- **The e2e server is built with one `SITE_URL` and started with another**
  (`scripts/e2e-server.mjs`, used by `playwright.config.ts`), and `e2e/runtime-origin.spec.ts`
  asserts that the sitemap's `<loc>`s and alternates, the `Sitemap:` line of `robots.txt` and the
  pages' canonicals **equal the runtime origin**, and that the build origin is in none of them.
  Red on the old sitemap routes, green now. `test/sitemap-dynamic.test.ts` pins both routes in
  the unit run. The e2e server runs with `ROBOTS_ALLOW_INDEXING=1`: without it `robots.txt` has
  no `Sitemap:` line and nothing about it could be asserted (review of #309 — the first version
  of the spec only checked that the build origin was absent, which an origin-less file passes).
- **The origin spec cannot pass vacuously.** Against a server that was already running and was
  built the ordinary way it could not fail, so it now checks a marker `e2e-server.mjs` leaves
  next to its build: no matching marker means skipped with a printed reason locally, and a
  failure when `CI` is set.
- **Brands:** picked up on re-sync (`src/app/sitemap*`, `scripts/e2e-server.mjs`,
  `playwright.config.ts`). A brand that fixes its origin in `src/brand/config.ts` is unaffected.

## 0.12.2 — 2026-10-01

Issues #286 and #278, and three corrections from the review of #299. No contract change.

- **The Lighthouse SEO budget is now checked against the worst of the three runs.** LHCI's default
  aggregation is `optimistic` — the best run — so the 95 budget added in 0.12.1 did not guard the
  metadata fix it was added for: the old build scores 100, 92, 92 and passed. `categories:seo` sets
  `aggregationMethod: "pessimistic"`; against the pre-fix config the gate now fails (`found: 0.92,
all values: 1, 0.92, 0.92`) and `test/perf-budget.test.ts` pins the setting. The other budgets
  keep the default. **"Median of three" in `perf.mjs`, `CLAUDE.md`, the README and earlier entries
  of this file was never what the gate did**; the first three are corrected.
- **`e2e/seo-head.spec.ts` covers an empty `User-Agent` header** as well as a missing one. The
  middleware already handled it; nothing tested it.
- README: blocking metadata is also waited for on soft navigations, not only on first loads.

- **Home page store facts are a valid description list** (#286). Each fact was a `Card` with a
  `CardContent` inside it, so the markup was `dl > div > div > dt` — HTML allows one wrapper, not
  two, and every term was detached from its list: axe `dlitem` and `definition-list`, both serious,
  on the home page of every locale. The facts are now `StoreFacts` (`src/components/store-facts.tsx`),
  one padded `Card` per fact, and `test/store-facts.test.ts` asserts the rendered structure.
  Lighthouse never reported it because the home page is not among the URLs it audits.
- **`test/slots.test.ts` no longer asserts what a brand's files contain** (#278). `test/**` is copied
  into every brand app while `src/brand/**` is the brand's own, so "this app overrides nothing" was
  false by construction in any clone. The slot mechanism is now tested with fixture overrides
  (`mergeSlots` is exported for that) and against whatever the app overrides; the starter-only facts
  moved to `test/starter-defaults.test.ts`, which runs only when the package name is the starter's.
  **Brands:** a clone can drop its local copy of `slots.test.ts` and take both files from the sync —
  no exclude-list entry is needed.

## 0.12.1 — 2026-10-01

Issue #274. No contract change.

- **Page metadata is in `<head>` for every user agent.** Title, description, canonical, the
  `hreflang` alternates and the og/twitter tags were written into `<body>` on every route for
  browsers, Lighthouse and Googlebot: since Next 15.2 `generateMetadata` is streamed unless the user
  agent matches `htmlLimitedBots`, and the default pattern covers little more than link-preview
  bots. Google ignores `hreflang` outside `<head>`, so the locale annotations were invisible to it.
  `next.config.mjs` now sets `htmlLimitedBots: /.*/`, and the middleware names a request that
  arrives with no `User-Agent` header, which Next would otherwise always stream.
- **`e2e/seo-head.spec.ts`** asserts the byte offset of each tag against `</head>` in the served
  HTML — raw requests, twice per route, five user agents including none, both locales — and
  `test/seo-head.test.ts` pins the pattern in the unit run. The root layout's comment cited that
  unit test before it existed and attributed head placement to the wrong cause; both are corrected.
- **Lighthouse SEO budget 90 → 95** (`lighthouserc.json`), ending the deviation from #110 recorded
  on 2026-09-21. Measured against the mock, three runs per URL: SEO was 100, 92, 92 on both the
  listing and the product page and is 100, 100, 100 on both; performance 100/99/99 and 99/99/99
  before, 100/99/99 on both after; server response time 19–30 ms warm before, 17–25 ms after.
- **Brands:** a brand app picks this up from `next.config.mjs` and `src/middleware.ts` on re-sync. A
  test that pins the old placement (metadata after `</head>`) is expected to fail afterwards and
  should be turned round to assert `<head>`.
- **JSON-LD price for currencies that are not two-decimal.** `priceString` knew only JPY and KRW as
  zero-decimal, so a VND or CLP offer was published a hundred times too low and a KWD or BHD one
  ten times too high. It now uses the kit's `minorUnitDigits` — the same exponent `Price` divides
  by — so the structured price cannot disagree with the one on the page.

## 0.12.0 — 2026-09-24

Task [storefront] 2.4 (issue #112), contracts `contracts-v0.4.4` (Store API 0.3.1). Closes Phase 2
for this window. Files **CONTRACT CHANGE #270** (customer-facing review shape).

- **`/r/{code}` referral landing.** Records the code as a marketing touch and redirects; the code
  reaches the order as `cart.metadata.attribution.*.ref`, so nothing in the contract or in window
  17's reporting changes. Outside `[locale]` and excluded from the middleware matcher, so a shared
  link carries no locale and takes no second hop. Both inputs are narrowed: a code is 4–64 of
  `[A-Za-z0-9_-]` (an unusable one still redirects, recording nothing), and `?to=` must be a path on
  this site — another origin, `//host`, a backslash or another `/r/` link all fall back to `/`. 302
  so the hop is never cached.
- **PDP review block.** Renders nothing when there are no reviews rather than an empty state. Rating
  as text with the stars `aria-hidden`, one `<article>` per review in a list, `<time datetime>` dates.
  The Store API has no review shape, so reviews come from the product's `attributes.reviews` and
  every field is validated — a record without a usable id or a 1–5 rating is dropped. No
  `aggregateRating` in JSON-LD until the data is real.
- **CMS home content** (REQUEST #178): window 6's `HomeContent` is mounted on `/` above the store
  facts, so hero, blocks and campaign embeds reach the shop and not only `(content)`. Nothing renders
  until a `home` page is published, and a CMS failure is caught — `/` must always render.
- **Feed-friendly PDP data** confirmed: GTIN, brand and per-variant availability already ship in the
  PDP's `Product` JSON-LD from 2.2, which is the per-SKU shape window 17's feeds want.

**Security fix — open redirect through control-character stripping** (found in review of #273,
both instances). WHATWG URL parsing strips tab, newline and carriage return before parsing, so
`?to=%2F%09%2Fevil.example` resolved to `https://evil.example/` while passing a guard that only
rejected `//` and backslashes. The same guard existed in **two** copies, and the second —
sign-in's `returnTo`, followed _after_ the customer authenticates — had the same hole.

Both now use one `isSafeInternalPath` in `src/lib/safe-path.ts`, which refuses any control character
(plus DEL and U+2028/U+2029), and both redirect sites assert the resolved origin with `isSameOrigin`
before navigating. Two layers because the first is a rule about strings and could be reasoned around
again; the second is what the browser actually does. Covered by unit tests that state the exploit for
the three characters that really are stripped — and say plainly that the others are defence in depth,
not a demonstrated bypass — plus an e2e asserting the rejected target lands exactly on `/`.

**Fix — the perf gate failed on its own defaults.** `perf` now runs with
`ROBOTS_ALLOW_INDEXING=1`, because it measures the configuration that ships to production. Without
it `/robots.txt` serves `Disallow: /` and Lighthouse's `is-crawlable` audit fails, taking SEO from
~92 to **58**. 2.3 introduced the gate and the robots change in the same PR and measured only before
the robots change, so the "perf PASS" reported there was from a stale run and the CI job in
REQUEST #257 would have failed on its first run.

Review follow-ups from #256:

- **The bundle budget now checks every route.** A route with no entry uses `routes.default`
  (145 kB); an unlisted route used to be silently unchecked, and requiring an entry per route would
  fail windows 6 and 13 for a file they cannot edit.
- **One source of truth for the budget table.** The README block is generated
  (`bundle-budget --sync-readme`) and the gate fails if the routes or budgets in it drift from
  `bundle-budget.json` — proven by changing a budget without syncing. First-load figures are
  informational and not enforced, so a few bytes on a dependency bump is not a red build.
- **The `public/*.html` CSP gap is documented.** The middleware skips anything with a file
  extension, so a static HTML file in `public/` would be a document with no CSP. This app ships no
  `public/`; the README says to serve such a page as a route rather than widen the matcher.

## 0.11.0 — 2026-09-21

Task [storefront] 2.3 (issue #111), contracts `contracts-v0.4.4` (Store API 0.3.1). Also fixes two
2.2 defects that only exist in a **built image**, found while writing 2.3's REQUEST to window 5.

**Fixes — both affect every deployed storefront built from main since #254:**

- **Sign-out was blocked in every deployed environment.** The CSP lived in `next.config.mjs`
  `headers()`, which `next build` evaluates once and bakes into the routes manifest. Images are built
  once and configured per environment at runtime (Helm sets `KEYCLOAK_URL` per environment), so every
  deployment carried the build machine's `form-action 'self' http://localhost:8180` and blocked the
  303 to its real identity provider — the SSO session survived and customers were silently signed
  back in. The policy is now built **per request in the middleware** (`src/lib/csp.ts`). Verified by
  building with no `KEYCLOAK_URL` and starting with the staging value: the header carries the
  staging origin. This supersedes the "set `KEYCLOAK_URL` as a build argument" advice given in
  0.10.0 — a build argument cannot carry per-environment values into one image.
- **`robots.txt` told crawlers to index every image, staging included.** It was a static route,
  baked by `next build` — which always runs with `NODE_ENV=production`, so the "refuse outside
  production" check could never fire. It is now rendered per request, and indexing is an explicit
  opt-in: `Disallow: /` unless `ROBOTS_ALLOW_INDEXING=1`, to be set on the production deployment only.

**2.3 — performance budget:**

- **`pnpm --filter @platform/storefront-starter perf`** — one command, one exit code: production
  build against the mock, bundle budget, `next start`, Lighthouse CI (median of 3), server stopped
  whatever happened; both gates always run. Proven to fail when either budget is lowered, and to pass
  when restored. Next's CLI is resolved from the package, not `PATH`, so plain `node scripts/perf.mjs`
  works too — before, it failed to start the server and reported that as a Lighthouse failure.
- **Bundle budget** (`bundle-budget.json`, `scripts/bundle-budget.mjs`, no dependency): first-load JS
  per route, gzipped, measured + ~5 kB. It deliberately counts the layouts' entry chunks that
  `next build`'s column omits (~1.6 kB per `[locale]` route), since the browser downloads them.
- **`ProductImage`** — the image-CDN seam. Cloudinary delivery URLs are resized by Cloudinary;
  everything else stays on Next's optimiser. A client component rather than `images.loaderFile`,
  because a custom loader file disables `/_next/image` entirely (verified) and every non-Cloudinary
  image would 404. Uses `@platform/ui/image-loader`, which costs 0.2 kB where the kit's barrel cost
  1.5 kB.
- Web fonts and third-party scripts: none, documented as a zero budget that the CSP enforces.
- Lighthouse is fetched as an exact pin (`npx -y @lhci/cli@0.14.0`) rather than a devDependency: the
  package brings ~950 lockfile lines, and a devDependency would put them in every window's install.
- README records the SEO ≥ 95 deviation as accepted by the manager (2026-09-21).

## 0.10.0 — 2026-09-20

Task [storefront] 2.2 (issue #110), contracts `contracts-v0.4.4` (Store API 0.3.1). Folds in REQUEST #199 (CSP
`frame-src` for campaign embeds).

- **Brand identity moves to build config** (`src/brand/config.ts`, a fourth brand-override layer —
  **window 10, this is a new file in the override surface**). The root layout's metadata no longer
  awaits `GET /store`: metadata that is not ready when the shell is flushed is appended to `<body>`
  and only hoisted at hydration, so a crawler reading raw HTML sees no description. That was the
  Phase 1 finding behind SEO 91.
- **Canonical and `hreflang` on every catalogue route**, including `x-default`. `canonicalFor`
  localises a relative `seo.canonical` from the API — used verbatim it pointed at
  `/products/<handle>` with no locale, a URL that only redirects, which Lighthouse reports as
  "points to another `hreflang` location". Listing pages canonicalise without their query string.
- **`Product` and `BreadcrumbList` JSON-LD on the PDP**, `Organization` on the home page. One
  `Offer` per variant, with that variant's own price and availability; availability follows the same
  rule as the buy button, so backorderable stock is `BackOrder` rather than `OutOfStock`. `gtin` is
  read from the free-form `attributes` bag when a brand sets it — it is not in the Store API's
  `Product` schema, so no contract change was needed. The payload's `<` is escaped, so a product
  title can never close the script tag.
- **`/sitemap.xml` (index) plus `/sitemap/<n>.xml`**, paged at 5 000 **URLs** — every path appears
  once per locale. Next publishes no index for `generateSitemaps`, so `robots.txt` would otherwise
  advertise a 404; both read the same `sitemapPaths()`. The catalogue walk is capped and returns
  what it has if a page fails.
- **`/robots.txt`** — refuses everything outside production, and disallows the funnel and account
  area, which are per-customer and would burn crawl budget creating carts.
- **Open Graph image for the PDP** via `next/og`, rendered from text rather than the product photo
  so a share card cannot time out on a CDN miss. No price: cards are cached by every platform that
  sees them.
- **REQUEST #199 — Content Security Policy** with `frame-src` for campaign embeds, plus
  `frame-ancestors 'none'`, `object-src 'none'`, `base-uri` and `form-action`, and the usual
  companion headers. The embed host list is **imported from `@platform/cms`**, not copied, so the
  CSP and window 6's Studio validation cannot disagree. `script-src` still needs `'unsafe-inline'`
  for Next's inline bootstrap: this policy is not XSS protection and the README says so.
  `form-action` lists the identity provider as well as `'self'` — Chrome evaluates it against the
  URL **after** redirects, and sign-out answers `303` to Keycloak's `end_session` endpoint, so
  `'self'` alone blocked the submission and the SSO session was never ended (caught by the account
  e2e on CI, reproduced in the browser). That origin is baked at **build** time while the OIDC
  config reads `KEYCLOAK_URL` at runtime, so the variable must be set when the image is built.
- PDP metadata no longer depends on the currency cookie — nothing in it is priced, and asking for a
  currency fragmented the fetch cache for no gain.
- Lighthouse config targets `127.0.0.1` (Windows resolves `localhost` to `::1` first, where nothing
  listens). SEO measures 92–100 on the same build depending on cache warmth; the README explains
  why, and why the budget stays at 90 rather than becoming a flaky 95 gate.

## 0.9.0 — 2026-09-09

Task [storefront] 2.1 (issue #109), contracts `contracts-v0.3`. Closes #102. Folds in REQUEST #178
and the REQUEST #167 documentation lines; REQUEST #169 ships in `@platform/ui` 0.3.0.

**The core is the default backend.** `STORE_API_URL` still wins, `MOCK_API_URL` selects Prism, and
the unconfigured default moved from the mock to `http://localhost:9000` — the core has answered the
whole journey since core 2.2. Playwright and the offline `next build` keep using the mock, which
they select explicitly.

- **`currency` (Store API 0.3.0) on the catalogue reads.** The customer's chosen currency,
  reconciled against `store.currencies`, is sent on `listProducts` and `getProduct`, so PLP and PDP
  prices follow the switcher instead of silently rendering the store default. It is part of the URL,
  so each currency caches separately at the fetch layer. `getProduct` takes the query as its second
  argument and request options as its third.
- **Real error bodies mapped.** 401 `unauthorized` (and `invalid_publishable_key`), `forbidden` and
  409 `conflict` join the existing 402/409/404 mapping. The core answers `unauthorized` for a
  missing, unknown or revoked publishable key — issue #109 predicted `invalid_publishable_key`,
  which is not one of the contract's `ERROR_CODES`; both are mapped, and neither sends the customer
  to a form they cannot fix.
- **Prism-only assumptions removed from the e2e suite**, which is why it could not run against the
  core at all. It encoded the fixture's product name, handle, price and SKU, and the mock's
  stateless cart that always opened checkout at the payment step. The journey now takes whatever the
  first product is, reads its name off the page, and drives whichever step it lands on — so one spec
  covers Prism and the core. `E2E_STORE_API_URL=http://localhost:9000 pnpm e2e` runs it against the
  core; see the README.
- **`picsum.photos` allowed in `next.config.mjs` `images.remotePatterns`, scoped to `/seed/**`.**
  The seeded catalogue's thumbnails live there and `next/image` refuses an unlisted hostname, so the
  PLP could not render against the core.
- **#102, both halves.** `mergeAttribution` now caps the cookie: values are truncated on both
  touches first and only then is `last` reduced, because the first touch is what actually acquired
  the customer. A browser drops an oversized cookie silently, so the worst case is proven by test
  rather than assumed. And `cartMetadata()` reads the cookie **inside** the guard — a malformed
  cookie, or a cookie store that throws, now degrades to "no attribution" exactly like a missing one
  instead of throwing out of the path that must never cost an order.
- **REQUEST #178:** `src/lib/cms/messages/<locale>.json` is merged as the `content` namespace in
  `src/i18n/request.ts`, so window 6 owns its own catalogue. The namespace is optional: until that
  window ships the files the merge contributes nothing rather than failing the request.
- **REQUEST #167:** the README's `(content)` row is window 6's without "placeholder", with a pointer
  to `src/lib/cms/README.md` and `cms/README.md` and a note that window 6 records its storefront
  changes there rather than in this file.

## 0.8.1 — 2026-09-08

CONTRACT CHANGE #100 accepted (Store API 0.2.0): `metadata` is now specified on `Cart`, `Order`,
`createCart` and `updateCart`, so the local type extension in `src/lib/cart.ts` is deleted and the
bodies use `Body<'createCart'>` / `Body<'updateCart'>` straight from the contract. No behaviour
change — the same JSON is sent.

`CartMetadata` becomes a type alias rather than an interface: the contract declares `metadata` with
an index signature, and only a type alias gets the implicit index signature that satisfies it.

## 0.8.0 — 2026-09-07

Task [storefront] 1.8 (issue #62), contracts `0.2.0`. Closes Phase 1 for this window.

- Marketing attribution captured first-party in the middleware into an httpOnly cookie
  (`sf_attribution`, 30 days, SameSite=Lax): UTM parameters, `?ref=`, the referrer's **origin** and
  the landing path. First touch is never overwritten, last touch updates on a new campaign, and a
  visit with no marketing signal writes no cookie at all.
- Sent to our own Store API only, as `cart.metadata.attribution`, at `POST /store/carts` and again
  with `PATCH /store/carts/{id}` immediately before completing — `POST …/complete` has no request
  body, so the cart is the only place it can go. No third-party pixels.
- **`metadata` does not exist in contracts-v0.1** (the issue assumed it was free-form). The field is
  sent anyway, which the mock accepts, behind a one-line local type extension;
  **CONTRACT CHANGE #100** asks for it to be specified on `Cart`, `createCart`, `updateCart` and
  `Order`.
- Documented in the README under "Attribution" for window 17.
- Review nits from #97: `CLAUDE.md` had two `e2e` bullets, the older one describing the pre-#84
  browser behaviour; and the client-namespace test only recognised `'use client'` when it was the
  literal first characters of a file, so a directive after a comment was silently exempt.
- 20 new unit tests (157 in total).

## 0.7.0 — 2026-09-07

Task [storefront] 1.7 (issue #23) and REQUEST #84, contracts `0.2.0`. Config and docs only — infra
already landed the CI job that runs these journeys (#80/#87), so no workflow change is needed.

- `lighthouserc.json`: performance and accessibility ≥ 90, LCP ≤ 2.5 s, CLS ≤ 0.1, mobile emulation
  over PLP and PDP, median of three runs. `pnpm --filter @platform/storefront-starter lighthouse`.
- **Performance fix found by that budget.** PLP scored 89 and PDP 85, entirely on blocking time: the
  root layout handed `NextIntlClientProvider` the whole message catalogue, so every page serialised
  and hydrated strings it never used. It now passes only the namespaces the `'use client'` components
  need. PLP 89 → **96**, PDP 85 → **99**; PDP total blocking time 530 ms → 30 ms. A test keeps the
  namespace list in step with the components.
- **REQUEST #84:** the Playwright Chrome channel is conditional — the installed Chrome locally,
  Playwright's bundled chromium on CI (version-matched to the lockfile, lighter to install).
  `E2E_CHANNEL` overrides either way.
- The account journeys are now **required** when `$CI` is set instead of skipping: CI boots Keycloak,
  so an unreachable one is a real failure, and a silent skip would quietly stop covering sign-in.
- `CLAUDE.md` documents the e2e and Lighthouse commands; the README records the measured run and
  drops the stale pre-i18n numbers from task 1.3.

## 0.6.0 — 2026-09-07

Task [storefront] 1.6 (issue #22), contracts `0.2.0`.

Review fixes from PR #96: the currency switcher and the footer read the chosen currency from the
cookie rather than `store.default_currency` (they snapped back to the default on every render while
the cookie and cart stayed correct), and the cart is created in the **request** locale, so a
`/de-DE` shopper no longer gets an `en-GB` cart. `test/currency-roundtrip.test.ts` walks the whole
path — switcher → cookie → `POST /store/carts` — and was verified by reintroducing both bugs.

- Locale routing with **next-intl 4**: every page moves under `src/app/[locale]/`, `/` redirects to
  the default locale, and the choice is remembered in a cookie. Message catalogues for `en-GB` and
  `de-DE`; supported locales are build config (`SUPPORTED_LOCALES`) validated at render against
  `store.locales` — a locale the store does not offer is a 404, not a half-translated page.
- `hreflang` alternates and a per-locale canonical.
- Money and dates format in the **request** locale, not the store default: `/de-DE` prices read
  `19,99 €` where `/en-GB` reads `€19.99`.
- Currency selection limited to `store.currencies`, kept in a cookie and validated before use;
  `POST /store/carts` is created in the chosen currency. Language and currency switchers in the
  shop header, both server-rendered and JavaScript-free.
- The route handlers (`/health`, `/auth/{sign-in,callback,sign-out}`) deliberately stay outside the
  locale tree: the probe must not redirect and the OIDC callback URL is registered with Keycloak.
  In-app redirects go through `redirectLocalized` so they keep the prefix.
- Tests: catalogue parity, placeholder parity, an untranslated-copy check, currency resolution,
  a **key-existence check** (next-intl only logs `MISSING_MESSAGE`, so a typo would otherwise ship
  as visible rubbish), and the no-hard-coded-strings check the acceptance criteria ask for.
  35 new unit tests (124 in total) plus two Playwright specs for the German page and the alternates.

## 0.5.0 — 2026-09-06

Task [storefront] 1.5 (issue #21) and REQUEST #68, contracts `0.2.0`.

- Sign-in against the Keycloak **customers** realm: OIDC authorization code + PKCE (S256) with the
  public client `storefront-brand-a`. Route handlers `/account/sign-in`, `/account/callback` and
  `/account/sign-out`; tokens live in an httpOnly cookie and never reach the page.
- `/account`: profile (`GET`/`PATCH /store/customers/me`) and addresses
  (`GET`/`POST …/me/addresses`). `/account/orders`: order history from `GET …/me/orders` with
  `Price` and an empty state. Unauthenticated access redirects to sign-in and back to the page that
  was asked for; `returnTo` is restricted to same-site paths.
- The customer token is attached only to `/store/customers/*` and `/store/orders/{id}` — enforced by
  the API client, which throws rather than sending it anywhere else.
- Playwright: sign-in as the seeded Jane, order history renders order `#1000`, sign-out ends the
  Keycloak SSO session. The account specs run serially because they share one Keycloak user.
- **REQUEST #68 (window 5):** `next.config.ts` → `next.config.mjs`, so the production image (built
  with `--prod`, without `typescript`) can load it; `start` honours `$PORT` (defaulting to 3100, not
  Next's 3000, which collides with the admin app) through `scripts/start.mjs` — a wrapper because
  `--port ${PORT:-3100}` does not expand on Windows; new `GET /health` route, required by the image
  contract in `infra/README.md` now that this package has a `start` script.
- 16 new unit tests (89 in total).

## 0.4.0 — 2026-09-05

Task [storefront] 1.4 (issue #20), contracts `0.2.0`.

- Cart at `/cart`: line items, quantity update and remove. The cart lives in the API; the browser
  only carries its id in an httpOnly cookie.
- Checkout steps `/checkout/{address,shipping,payment,review}`, with `/checkout` routing to whatever
  the cart still needs, and an order confirmation at `/orders/[orderId]`.
- Every mutation is a server action using the typed client (`src/lib/actions.ts`): add to cart,
  update/remove line item, save address, choose delivery, create the payment session, place the
  order. The browser never calls the Store API.
- `Idempotency-Key` generated once per cart and reused on every retry, stored as `<cartId>:<key>` so
  a stale cookie can never attach an old key to a new order.
- Error mapping (`mapCheckoutError`): `409 out_of_stock` offers the quantity actually left (read
  from the contract's `details.available`),
  `402 payment_failed` returns to the payment step, `409 cart_completed` forwards to the order that
  already exists.
- Payment is the `manual` provider placeholder; no card data touches the app. Hosted fields arrive
  with window 7.
- Playwright: PLP → PDP → cart → checkout → confirmation against `pnpm mock`, plus step-skipping and
  URL-filter checks. `pnpm --filter @platform/storefront-starter e2e`.
- 23 new unit tests (72 in total).

## 0.3.0 — 2026-09-05

Task [storefront] 1.3 (issue #19), contracts `0.2.0`.

- PLP at `/products` (search, category filter, sort, pagination) and `/categories/[handle]`, sharing
  one `ProductListView`. Filters, sort and paging are links and a GET form — no client component,
  every view has a shareable URL, and the first render needs no JavaScript.
- PDP at `/products/[handle]`: gallery via `next/image`, breadcrumb, description, tags, and a
  `VariantPicker` (the page's only client component) that resolves `product.options` against
  `variants[].options`, disables unreachable combinations, and shows price with `compare_at_price`
  struck through plus in-stock / low-stock / backorder / out-of-stock state.
- `src/lib/catalog.ts` — tagged, deduped catalog reads (`products`, `categories`,
  `product:<handle>`, 60 s revalidate), query-string parsing narrowed to the contract's values, and
  canonical link building. `src/lib/variant.ts` — the pure option → variant resolver.
- Caching: `force-dynamic` moved off the root layout onto the pages that have no cacheable data of
  their own, so PLP and PDP now use the fetch cache while `next build` still needs no API.
- `metadataBase` so the API's relative `seo.canonical` resolves to an absolute URL; descriptions on
  the listing pages.
- Lighthouse (mobile, production build, against `pnpm mock`): **PLP performance 99–100, PDP 100**;
  LCP 1.5–2.0 s, CLS 0, accessibility 100.
- 34 new tests (50 in total).

## 0.2.0 — 2026-09-04

Task [storefront] 1.2 (issue #18), contracts `contracts-v0.1`. Replaces the Phase 0 scaffold with the
real Next.js App Router app.

- Next 15 App Router on port 3100, React 19, Tailwind 3 driven by the `@platform/ui` preset.
- Route groups `(shop)` (`/`, `/products`), `(checkout)` (`/cart`, `/checkout`, own funnel chrome),
  `(account)` (`/account`), `(content)` (`/pages/[slug]`, placeholder for window 6), plus `not-found`.
- Root layout resolves the theme — `store.theme` from the API layered under `src/brand/tokens.ts` —
  and renders `<body>` through `ThemeProvider`.
- Typed Store API client in `src/lib/store-api/`: every operation of the Store API, `X-Publishable-Key`
  on every request, `Idempotency-Key` support, cache tags, `StoreApiError` with the contract's error
  codes, and a path allowlist so a customer token can only reach `/store/customers/*` and
  `/store/orders/{id}`. Server-only.
- Brand override pattern: `src/brand/{tokens.ts,components/,layouts/}` plus slot registries in
  `src/lib/slots.ts`, documented in the README.
- 16 Vitest tests (client URL/header/error/token behaviour, slot resolution).
- Phase 1 renders every route per request; task 1.3 introduces per-route caching.

## 0.1.0 — 2026-09-04

- Scaffold created by the main window (Phase 0).
