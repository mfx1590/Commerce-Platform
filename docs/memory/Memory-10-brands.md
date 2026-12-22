# Memory 10 — Brand storefronts (A, B, C…)
Window: 10 · Key: `brands` · Branch prefix: `brands/` · Model: Sonnet
Last updated: 2026-11-10 · Contracts: contracts-v0.4.12 · Branch: `brands/phase3` (at main 2e35674) · Status: **ALL MERGED, nothing open (2026-10-08).** #374 (#377), #372 (#379), #382 (#391), #348's change (#388), #386 (#408 = `dea7575`), #330's rendering (#411 = `f83073e`). **#348 remains reopened: its 30-leg count restarts at `f83073e`**, recorded on the issue, counted by the manager — `numberOfRuns: 5` and `maxNumericValue: 2500` must not move until it completes. REQUESTs **#389 and #390 are FIXED** (window 3). **Budget from 2026-10-08: manager + TWO build windows at a time** (was one).

## Identity

Window **10 (brands)**. I write only `apps/storefronts/<brand>/**` and `cms/brand-*/**`
(docs/ownership.md row `brands/`). My memory file is this one. The starter is window 3's — read it,
never edit it; file a REQUEST. `**/Dockerfile` is window 5's.

**Phase 6.** Branch **`brands/phase6-728-resync`**, cut `--no-track` from `origin/main`. Plan:
`docs/plan/phase6-plan.md`, tracking **#731**. The manager is **Manager session eleven** (repo root);
the chain since my last task is the first bullet of `docs/memory/Memory-main.md`.

Brands A, B and C are all on main. Current task: **#728**.

## Mission — Phase 2 (Commerce complete, brand 1 live)
Brand A real storefront from the starter: theme/layout from Figma, real CMS content, checkout polish, SEO, i18n, full Playwright e2e browse → buy → account. Wave C — starts when cms 2.2 and core 2.2 have merged.

## Done

- **#731's brands half — PR #769 MERGED as `53ac2c93`** (code `bc1784b1` + `db006668`). All three
  brands on **next 15.5.29 / sharp 0.35.5**; with #771 the production audit allow-list on main is
  **EMPTY**. The timeout fix in it unblocked #771 and the Dependabot PRs. Bundle tables came from
  this PR's own perf legs (no machine): PDP **A 140.8 / B 140.6 / C 140.6** of 144, cart **141.3 /
  141.1 / 141.1** of 145.

- **#739 · brand A's font bytes and its thin LCP margin — PR #765 MERGED as `1668c90f`** (code
  `7adab23b`; the manager's message said `5951a451`, which is a merge commit *inside* the branch, not
  main's merge). **"Refs #739", not Closes:** 90.6 → 40.8 kB took 135–170 ms off the worst run and
  brand A is still over 2500 on the worst run. The remainder is starter-side — the shared `h1` render
  delay, ~1.4 s in CI for *every* brand — and the manager filed it with my numbers. The visual-suite
  tolerance I flagged (`maxDiffPixelRatio: 0.002` absorbing a 700→500 heading change) is now
  **#766, window 3's**.
- **#728 · re-sync A/B/C for the #609 recommendation rails — MERGED as `7304bf03`** (PR **#738**,
  code `4efd941`). #728 closed. One preserved-file port per brand (`analyticsConsentMode` in
  `next.config.mjs`); no brand places the rail itself; brand C's own `en-US.json` brought 139 → 189
  keys verbatim with 13 US-English candidates listed in LAUNCH 12.2; both new envs left **unset**
  with the CDP coupling recorded in all three LAUNCH files; 8.3 in all three, window 3's text.
  Budgets measured on the machine: cart **140.2-140.4 kB** / PDP **139.7-139.9 kB** against 145 and
  144 — near-identical across brands.

### The LCP flag was right to raise and pointed at the WRONG BRAND

I measured brand **C** locally, got a PDP LCP best of 2202 ms against the 2500 ms budget, and flagged
brand C as thin. **CI run 42248423247 says brand C is fine and brand A is the problem:**

| brand | LCP best / 2nd | state |
| --- | --- | --- |
| C | 1820 / 1858 ms | ~650 ms margin; my 2202 ms was laptop noise after three builds |
| B | 1713 / 1943 ms | fine |
| **A** | **2267 / 2262 ms** | **3 of 5 runs are 2711-2719 ms, over budget. It passes only because the gate takes the best of 5.** |

**Why I looked at the wrong one: I measured where I had a baseline, not where the risk was.** Brand C
was the only brand I had a prior number for (1716 ms, #438), so I ran C — sampling where comparison
was easy. Brand A is the oldest, heaviest brand (two locales, its own hero rendering from #330) and
was always the likelier suspect; I never measured it because I had nothing to compare it to.
**Next time: measure the brand most likely to be slow, or all of them, and treat "where I have a
baseline" as a convenience rather than a reason.**

What *was* right: refusing to touch the budget, and flagging the number instead of letting the PASS
swallow it. #348's "the assertion takes the best of N" is exactly the hole brand A is sitting in —
3 of 5 runs over budget and a green gate. The manager confirmed the refusal to widen was correct.

**#739 is filed for me in wave 2:** find what brand A loads that B and C do not, and fix the cause,
with **the worst run under budget**. Not started — the manager hands it out with wave 2. Brand A's
own `src/brand/**` and its preserved `lighthouserc.json` are the places to look first, plus whatever
#330's hero rendering costs that the other brands do not pay.

- **#438 · 3.2 brand C by script — ON MAIN.** PR **#444** landed through the manager's **PR #452 =
  `2a8cb16`** (`integration/brand-c-images` = my `d38c176` plus one manager image commit: the nine
  `COPY` lines, brand C's Dockerfile on 3103, the bake target and the compose service — REQUEST
  **#439 items 6-8**). GitHub marked **#444 merged and #438 closed**. **All 18 checks green on that
  head**, including `app images` (brand C's image builds), both brand e2e legs and brand C's perf
  leg. `brands/phase3` fast-forwarded to `2a8cb16`; the manifest check now reports
  *"every app Dockerfile copies all 16 workspace manifests"* over **10** Dockerfiles.
  Gate after the merge, run **sequentially**: lint, format:check, typecheck 23/23, brand A **791**
  / 3 skipped, brand B **690**, brand C **612**.

  **What the task was actually worth.** Brand C exists, but the value was everything generating it
  **found** — defects that cloning brand B could not have surfaced, because brand B's locale is one
  of the starter's two and so every literal it inherited happened to be right. In order of severity:
  the generated app **could not render a single page** (`messages/<locale>.json` imported unguarded;
  `next build` fails with `Cannot find module './en-US.json'`), **and the one test for it passed
  anyway** because it asserted a hard-coded catalogue pair. Then: the perf gate measuring two 404s
  and calling it a score; blind substitution writing **false statements about the starter**; a pure
  module's tests not covering the CLI adapter where the bug actually was; the generator's own
  location reddening the perf job; a brand already in the seed being sent to the onboarding wizard;
  and the content set being **half** of what two documents claimed it was.
  It produced **four REQUESTs that all landed** — #441 (five parts), #446, #447, #449 — and
  `ONBOARDING-GAPS.md` now runs to **24 traps**, with § 1's "a script can do all of this" annotated
  twice: once for the locale assumptions, once because it called the content set fixed.

  **Five of my own claims were corrected by measurement rather than left standing**, each in the
  commit history and the PR body rather than quietly edited: the warm-up mechanism (307 + chunk
  discovery, not a 404); "trap 20 does not affect CI" (it reds the **perf** job — I checked the live
  job and generalised from one job); "brand C has no e2e coverage" (45/6 in CI once #445 landed); a
  preservation a multi-path `git checkout` had silently restored after I said it was dropped; and the
  content set. **Two habits changed as a result:** run the three suites **sequentially** for a gate
  signal worth trusting, and verify generator output by **running the validator on it**, never by
  reading it — both came from being wrong in a way reading could not catch.
- **#437 · 3.1 brand B, and #442 its review fixes — ON MAIN.** PR #442's commits landed through the
  manager's **PR #443 = `933d484`** (`integration/brand-b-images` = my `9ae927a` plus one manager
  commit `0ca819c`: the eight Dockerfile `COPY` lines, brand B's own Dockerfile on port 3102, the
  bake target and the compose build service — REQUEST **#439 items 1 and 2**). GitHub marked **#442
  merged and #437 closed**. Main's record is `088d997`.
  - **The proof is in CI, which is the whole point of #442's review fix.** The brand-b leg printed
    the funnel **RAN** line: order placed, **GBP 8719 minor**, → processing → completed, address
    country GB. That line exists because the review caught me reporting "the lifecycle spec RAN"
    from a local log, where Playwright's github reporter names no skipped test and a `test.skip()`
    reason never reaches the output. A proof has to be legible to the person reading the leg.
  - **`app images` went red on #442 exactly as predicted** (ONBOARDING-GAPS trap 10): a new
    workspace package must be `COPY`ed in every existing Dockerfile's deps stage, all eight of which
    are window 5's. A brands window cannot fix it; it is a manager integration landing. **Expect the
    same on #438's PR for brand C**, and say so in the PR body.
  - **`brands/phase3` was held from 2026-10-09 until that sha arrived** and is now unblocked:
    `git merge origin/main` **fast-forwarded** it to `088d997` (phase3 was already an ancestor of
    main), `pnpm install --frozen-lockfile` → "Already up to date", `packages/*` rebuilt **6/6**.
    Then `brands/438` merged in as **`35844e2`**, no conflicts, lockfile clean.
    Gate on the merged branch: lint, `format:check`, typecheck **23/23**, brand B **659 passed / 3
    skipped**, brand C **583 passed / 3 skipped**. #438 continues here.
- **#330 · brand A took the hero rendering** — **PR #411 MERGED as `f83073e`** (head `28d83a1` after
  a memory-only fix; reviewed MERGE on the code — 18 blobs equal, 10 preserved untouched, counts add
  up). Verified on main: `hero-loop.tsx` and `hero-video.ts` are there.
  Re-sync at main `2e35674`, 209 copied / 1 merged / 10 preserved / 4 excluded, **zero
  preserved-file drift**. Brings #403: `hero.tsx` wrapping the poster
  in `HeroMedia`, the `hero-loop` island, `hero-video.ts`'s reader policy, `media-src` in the CSP, and
  the loop's messages in both locales. **#386's placed loops now have a renderer.**
  - **Both of my REQUESTs landed in the same sync:** **#389** (`@lhci/cli` 0.14.0 → **0.15.1**, the
    six erroring audits) and **#390** (`perf.mjs` warms every measured URL via `warm-urls.mjs`).
  - **A mock run cannot show the loop, and the first reason is by design:** the island **refuses to
    mount under `E2E_LOCAL_IMAGES`**, which `scripts/e2e-env.mjs` sets on every e2e run so no request
    leaves the machine — there is a test for it. Then: no Sanity project locally (the run logs
    `SANITY_PROJECT_ID is not set`), and no Cloudinary cloud name (the video is dropped at seed time).
    **Do not go looking for the loop in an e2e or mock run — it is not supposed to be there.**
    What *is* proved is the island's behaviour by unit test: poster-first, mount after `load`, the
    pause control, removal when reduced motion turns on later, poster-alone under `reduce`, and the
    `E2E_LOCAL_IMAGES` refusal.
  - Gates: lint, `format:check`, typecheck clean; unit **764 passed / 2 skipped** (739 before);
    mock e2e **83 passed / 35 skipped**, exit 0. **Machine free.**
  - **#348's count RESTARTS at #411's merge — manager's ruling 2026-10-08, accepting the point I
    raised.** The #389 LHCI bump (0.14.0 → 0.15.1) changes the measuring tool, and legs either side
    of it are not measuring the same thing, so the same logic that freezes `numberOfRuns` and
    `maxNumericValue` mid-count applies to the Lighthouse version. The commit that carries 0.15.1
    into brand A is **#411's merge**; the manager records the restart on the issue at merge and
    counts from there. **`numberOfRuns: 5` and `maxNumericValue: 2500` still do not move** until that
    count completes; re-measuring N is a later PR with its own data. *Generalise it: any change to
    the measuring tool, the budget, or the run count invalidates an in-flight count — check for one
    before touching the perf gate.*
- **#386 · brand A's two hero loops placed.** Content (both locales), the `heroVideo` branch in
  `cms/brand-a/scripts/resolve-media.mjs`, 9 tests, DESIGN.md §7, both READMEs.
  **PR #408**: head `916ff01` → `BLOCK` on static review (the missing test, see the gotcha) → fixed
  and re-pushed as head `c69d6b4` (verified green myself: 14 pass / 0 fail / 0 pending, the live job
  and brand A's perf leg included). **MERGED as `dea7575`; issue #386 CLOSED.** Verified on main.
  Built on `brands/phase3`, merged with main `b5473ac`; cms is 0.5.0.
  - **The swap:** a loop is only valid over the still the manifest names as its `poster`.
    `home-hero-shirt-loop-8s`'s poster is `home-hero-02`, the hero showed `home-hero-01`, and
    `home-hero-02` was already on an `imageBlock` below — so the two stills were **swapped**, not one
    moved onto the other, and no still appears twice — **pinned by
    `shows no still twice on the home page`**, added after the review caught that it did not exist
    (see the gotcha below). The campaign hero already
    showed its poster. **Never "fix" a poster in `media/manifest.json`** to match content: that file
    mirrors media generated outside the repo, so the poster is the video's real first frame.
  - **Resolver:** `resolveVideo` runs **before** the image branch, because a `heroVideo` also carries
    a `mediaSlot` and would otherwise be refused as "is a video, not an image". `walk` now threads the
    parent object down — that is what makes the pairing checkable at all. The pairing is checked
    **even with no cloud name**, so a mis-paired loop is an authoring error rather than something that
    only appears where Cloudinary is configured.
  - **A loop has no alt text, deliberately** (`aria-hidden`; the poster's alt speaks). The content
    test exempts videos from the alt rule *and asserts they carry none*, so nobody writes alt text a
    screen reader never reaches. That pre-existing test went red on the first run — expected, and the
    right fix was the test, not the manifest.
  - Counts: resolver now places **22** (18 stills + 4 loops) and drops all 22 without a cloud name,
    both still passing `validateDocument`. Unit **738 passed / 2 skipped** (730 before).
  - **Not rendered yet** — window 3's #330. A placed loop is simply not rendered; the poster is the
    hero. `src/lib/cms`'s `hero-video.ts` and the reader change arrive by **re-sync**, not by hand.
- **#382 · took the hardened order-lifecycle spec** — one-file re-sync of
  `e2e/order-lifecycle.spec.ts` from #383, on `brands/phase3` after #379 merged (`7f4f8fe`) and #383
  merged (`e667d4e`). Only that spec and `starter-manifest.json` moved. **Keep brand A's
  `STORE_PUBLISHABLE_KEY ??=` line**: the hardened spec now *skips* with a reason when the key is
  absent, so without brand A's line #372 would silently stop being proven instead of failing loudly.
  The pair is the point — my line supplies the value, #383 makes its absence legible.
- **#372 · brand A's half — the re-sync at main `e7f2f3e`.** 202 copied, 1 merged, 10 preserved, 4
  excluded. Brings the starter's #372/#375 half **and** the card-payment work from #365/#367:
  `order-confirmation-header.tsx` + `data-order-status` + `confirmation.bodyByStatus`/`status`
  messages in both locales (the de-DE translations came through the sync in real German — the risk I
  had flagged did not materialise); `e2e/order-lifecycle.spec.ts` (place → ship → deliver, asserts
  `processing` then `completed` by hook *and* by rendered text — this IS #372's brand A assertion, so
  no hand-written spec was needed); the whole Stripe Payment Element set; CSP for Stripe;
  `e2e/card-payment.spec.ts`; and **`STOREFRONT_ALLOW_INVOICE` removed** — methods now come from
  `Store.payment.methods` (Store API 0.5.4). `pnpm install` was needed for the three merged deps
  (`@stripe/react-stripe-js`, `@stripe/stripe-js`, `jsdom`), so **pnpm-lock.yaml is in the PR**.
  - **Preserved drift ported by hand: `playwright.config.ts`.** Took `workersFromEnv()`. **Refused**
    the starter's new `import { RUNTIME_SITE_URL }` — see the Gotcha below; documented in the file,
    the README row and the README's e2e section. `sync --check` now says "manifest is current".
  - Gates: lint, `format:check`, typecheck clean; unit **730 passed / 2 skipped** (687 before — all
    43 synced tests pass); mock e2e **83 passed / 35 skipped**, exit 0. `order-lifecycle.spec.ts` and
    `card-payment.spec.ts` skip without the core by design — **the core leg on the PR is the proof**.
  - **Machine free** (no core, no Keycloak, no docker touched).
- **#348 · the perf gate measures five runs, not three.** `lighthouserc.json`: `numberOfRuns` 3→5,
  **LCP budget unchanged at 2500**. Branch `brands/348` off main (the stated exception while #379 sat
  in the queue).
  - **The issue's hypothesis was wrong.** The PLP's LCP element is the **`<h1>` text** "All products",
    not a product image — TTFB 471 ms, Load Delay 0, Load Time 0, **Render Delay 2060 ms (81%)**. So
    `fetchpriority`/preload/sizing cannot help this page. The PLP's one `<img>` is a Cloudinary
    **demo** URL that returns 506 bytes with `naturalWidth: 0` — it does not load, so there is no
    image to optimise, and **LCP will get WORSE when real imagery lands (#330)**; re-measure then.
  - **Why the budget could never hold.** From the uploaded `.lighthouseci` artifacts of **16 CI legs
    (48 runs/page)**: PLP asserted 1977–2452 (median 2168), individual runs 1977–**2970**; PDP
    asserted 2115–2443, runs 2115–2621. A single PLP run exceeds 2500 **29%** of the time; LHCI
    asserts **best of N**, so N=3 fails 2.5% per leg — **53% over 30 legs**. The acceptance bar was
    unreachable because the estimator was noisy, not because the page is slow. **N=5 → 0.21%/leg,
    6.1% over 30.** (2600 with N=3 gives 3.3% and would have cleared the worst asserted value ever
    seen, 2570.6, below the worst run 2970 — rejected because N=5 reaches the same place without
    weakening the budget. Owner chose N=5.)
  - **Rejected on measurement:** `experimental.inlineCss` does not take effect in Next 15.5 +
    webpack — served HTML still has `<link rel="stylesheet">`, zero inline `<style>`. The apparent
    LCP gain was noise. **Check the artefact, not the metric, before believing a fix.**
  - **Two REQUESTs filed to window 3** (both `scripts/perf.mjs`, the starter's): the pinned
    `@lhci/cli` 0.14.0 **errors six audits on every run**, including every audit that names the LCP
    element (`RootCauses`/`frame_sequence`, reproduced locally) — so nobody can diagnose LCP from the
    gate's own output; and `perf.mjs` **never warms the measured URLs** (CI run 1: TBT 1125 ms vs
    77/72, benchmarkIndex 1483 vs ~2400) while `e2e-server.mjs` warms twice — the likely root fix for
    the variance.
  - **Acceptance still open:** 30 consecutive green brand A perf legs, counted from CI after this
    lands. Cannot be shown in the PR that makes the change; no laptop Lighthouse substitutes.
  - **To diagnose LCP in future:** `npx -y lighthouse@12 <url> --only-categories=performance
    --chrome-flags="--headless=new" --output=json` and read
    `audits["largest-contentful-paint-element"]`. The gate's own reports cannot tell you.
- **#374 · the buy test's order total** — `apps/storefronts/brand-a/e2e/journey.spec.ts`. It asserted
  `order total == cart total + delivery row`, which silently claimed delivery is untaxed; #352 (PR
  #373) taxes delivery at the goods' rate, so the core answered 2661 where the spec demanded
  2057 + 499 and #373's live job went red on a correct app. **Now the confirmation is compared with
  the REVIEW STEP** — `completeCheckout()` captures the review step's totals with the existing
  `captureOrder()` before clicking *Place order* and returns them (its old `string[]` return was
  unused at both call sites); total, lines and currency are asserted equal. Both sides are read off
  the page in minor units, so it passes on today's main and after #373 with no edit either way. The
  cart stays only as a lower bound; the delivery row is still asserted present;
  `completeCheckout()` now throws if the review step never rendered, which would otherwise have left
  the comparison vacuous and green. CHANGELOG + README updated. Gates: lint clean, typecheck clean,
  unit **687 passed / 2 skipped**, mock e2e **83 passed / 30 skipped** (exit 0) — `journey.spec.ts`
  skips on the mock by design, so **the live job on the PR is the proof**; the pattern it adopts is
  the one `checkout.spec.ts:52` already runs green against the mock. **Machine free** (no core, no
  Keycloak, no docker — Playwright started and stopped the Prism mock and the app itself).
  - **Reported, not edited (window 3's file):** `apps/storefront-starter/e2e/checkout.spec.ts` does
    **not** share the assumption — it already does `expect(placed.totalMinor).toBe(reviewed.totalMinor)`
    at :159. A case-insensitive sweep for arithmetic on money (`grep -i minor` filtered to lines with
    `+`/`-`) found **no** other site in the starter's suite or brand A's: `journey.spec.ts:405-411`
    was the only one in the repo. Nothing is owed to window 3.
- **#144 · 2.6 launch checklist** — `apps/storefronts/brand-a/LAUNCH.md`, PR #340 MERGED as 976fe99;
  #144 CLOSED by the manager with a recorded waiver (the staging dry run becomes an Integration 2 /
  Phase 3 gate). 11
  areas, each item with owner window + verification command/URL + state on 2026-10-05; the two
  gates waived from #142 (content routes on staging, Google Rich Results); owner actions
  (Cloudinary upload, 48 legal placeholders + lawyer review, consent decision). Staging dry run
  NOT possible (no deployed environment; brand A not in the deploy matrix). Laptop dry run: 10
  checks, all passing, recorded in the file.
- **Re-sync with #312/#326/#327 + three clean passes** — PR #337, merged as 8690267. **#142 and #143
  CLOSED.** 91 passed / 0 failed / 22 skipped ×3 against the core; order #1123 linked at placement
  (read-only query). Unit tests at the merge: **687 passed, 2 skipped**.
- **Imagery** — PR #335, merged as 013da4a; the review carry-overs (cloud-name validation, upload
  hashes the bytes it sends) rode in #337.
- **#143 order history against the core** — PR #333, merged as 96aeb19.
- **Re-sync PR #328** (MERGED as 444ee6b, Refs #142) — commits **466213e** (re-sync from the starter at main
  4c4aa80; the four preserved files rebuilt from the starter; `SITE_URL` no longer defaulted;
  #274 placement pin and `STATIC_PATHS` pin replaced by real assertions), **697af36** (preserved-file
  drift report: `scripts/preserved-drift.mjs`, `scripts/starter-preserved.json`, 5 tests; REQUEST
  #326), **a67972f** (SEO measured; placement check case-insensitive; content routes gated on
  `CMS_DATASET`). Measured on main d335979: **SEO 1.00 worst-of-three** on home/PLP/PDP/de-DE PLP
  (12/12 runs 1.00), hreflang in `<head>` 280/280 raw-byte checks, sitemap 422 URLs with alternates.
  **Flake check FAILED: 84/3, 87/0, 82/5** (22 skipped each) — picsum through the optimiser +
  `networkidle`, REQUEST #327 (decided: window 3 serves a local placeholder and drops networkidle).
  gitleaks flagged a blob id in starter-preserved.json — false positive, allow-listed on main 2a0f828.
- **#143 · 2.5 e2e browse → buy** — PR #301 (de3e9ef), MERGED (f999f78).
  `journey.spec.ts`: PLP sort (asserts real ordering), category filter (page handles ⊆ API's
  category handles), PDP variants, and a placed order tied to the cart — quantity from the cart's
  `<input name="quantity">`, and `order total == cart total + the Delivery row` in **minor units**.
  Proven by mutation: doubled quantity RED, dropped Delivery row RED (`order 2556 != cart 2057 +
  delivery 499`), loose "any price" RED; float-vs-minor-units GREEN and reported as defensive
  rather than proven. Three bounded full passes on a quiet machine (34/34, 34/34, 33+1 — the 1 in
  the **starter's** `checkout.spec.ts:182`, routed as #304).
- **#142 · 2.4 SEO + i18n (partial)** — **MERGED** as PR #294, merge commit db8aa80. #142 was
  auto-closed by a commit keyword and the manager reopened it — never put close/fix/resolve next to
  an issue number unless that commit finishes it. 49 tests: routes x both locales (canonical,
  alternates, x-default), BOTH message catalogues (cms one was unchecked), JSON-LD in EUR,
  sitemap paging. 5 mutations red. Manifest tripwire replaced with self-consistency +
  `sync-from-starter.mjs --check`. Measured perf 0.97 / a11y 1.00 / SEO 0.92 / CLS ~0.
  REQUEST #293 filed.
- **Merge-mode deletion fix** — PR #291 (2032082). `scripts/starter-manifest.json` records the
  starter's package.json per sync, so a key deleted upstream is dropped instead of surviving
  forever. No manifest = nothing dropped (conservative). 8 paired tests + end-to-end proof.
- **#141 · 2.3 CMS content** — **MERGED** as PR #289, merge commit 1a44b04. — 20 documents in `cms/brand-a/content/` (home, about, cloth, 4 EU
  legal, nav, footer, campaign), **all in en-GB + de-DE**. Seed runner reuses @platform/cms's pure
  helpers; validates before sending. `test/cms-brand-content.test.ts` (43 tests) renders them
  through the real routes with no Sanity credentials. Legal copy uses `[[PLACEHOLDER]]` for every
  statutory value and is **not lawyer-reviewed** (flagged in cms/brand-a/README.md). Stale
  Dockerfile claim corrected (carried nit #3 — done).
- **2.3 part 1 (MERGED as #288, 44c57cf) — re-sync + package.json MERGE mode** — commits f682dde (re-sync: #273's
  open-redirect fixes, referral, reviews, CMS home slots) and the merge-mode commit. `package.json`
  is no longer PRESERVEd but merged: identity survives, scripts/deps track the starter.
  13 tests assert both halves + byte-level idempotency. Root gate green (397 tests).
- **#140 · 2.2 Brand A theme** — **MERGED** as PR #280, merge commit 8c49bd4. — DESIGN.md authored first (no Figma), then implemented to it.
  Five measured colours, Newsreader + Hanken Grotesk self-hosted via `next/font/local` from
  `src/brand/fonts/`, radius 2px, shadows none, `brandConfig` = Fieldnote. 21 new tests in
  `test/brand-theme.test.ts` recompute every published contrast ratio. Measured on a production
  build: perf 0.96/0.96, **a11y 1.00**, SEO 0.92, CLS 0.0000/0.0001; bundle budget green ×7.
  REQUEST #278 + #283 filed. Root gate green (lint, format, typecheck 21/21, 332 tests, ownership
  OK). PR #280, 13/13 CI green — but the perf check among them is vacuous (#283).
- **Re-sync brand-a from the starter** — commit e44d87d (prerequisite for 2.2). 148 copied,
  10 preserved, 4 excluded; brought in storefront 2.2-2.4 (SEO/JSON-LD/sitemap/robots, CSP, perf +
  bundle budgets, (content) campaign/legal, Cloudinary) and **#254's `src/brand/config.ts`**.
  Verified: typecheck clean, 312/312 unit tests green.
- **#139 · 2.1 Clone the starter into apps/storefronts/brand-a** — commit 59d4830. Clone via `apps/storefronts/brand-a/scripts/sync-from-starter.mjs` (110 starter files; excludes Dockerfile/README/CHANGELOG/CLAUDE.md; preserves identity files + `src/brand/**` on re-sync, `pnpm --filter @platform/storefront-brand-a sync`). Identity: port 3101, `SITE_URL`/`STORE_PUBLISHABLE_KEY` (`pk_brand-a_dev_00000000000000000000`) as `??=` runtime defaults in next.config.mjs, path-depth fixes in tsconfig/tailwind/playwright. Verified: build green, `/health` 200, PLP/PDP/de-DE 200 against the mock, 184 unit tests, root lint+typecheck+format green, `diff -rq` vs starter = exactly the README's documented list. REQUEST #197 filed to window 5 (Dockerfile + image manifest; the `check-image-manifests.sh` CI failure on this PR is the intended prompt).

## MANAGER (changed 2026-10-09)

The manager session is now **"Manager session five"** (repo root). The old **"Project manager
handoff" is RETIRED** — do not report there. Report to Manager session five when a PR is up and again
when every check has finished.

**New standing rules from it, beyond CLAUDE.md:**
- **ONE WINDOW MEASURES AT A TIME.** Ask the manager for the machine **before any build, e2e or
  Lighthouse run**, and say **"machine free"** after. This is new — I used to just run them.
- **No closing keyword near any issue number** in a commit message or PR-body sentence unless it
  really finishes that issue. GitHub parses "closes #N" anywhere in a body (window 4 hit this).
- **Record the PR in memory AFTER the push**, as `PR #N (code commit <sha>; head = this memory
  commit)`. This is exactly the lesson two reviews caught me on — the number and sha do not exist
  until after the push, so the record is a post-push step.
- Local gate **includes `pnpm format:check`**.
- Budget: **manager + two build slots**, one of which is mine. (CLAUDE.md still says one window;
  the owner's instruction is the current one.)

## Done — #1017 review round 2 (2026-12-22, after the 16-day pause)

BLOCK on a0d3cf93, and the finding was real: **a figure labelled "All N payouts" could count one row
twice or miss one.** The service orders payouts by `arrival_date, provider_payout_id` and a
re-import can move a row between two of the reads the total is built from; offset paging then
repeats or skips it.

Fixed in `lib/finance/payout-totals.ts`: rows kept in a Map **keyed by `id`**, every page's `total`
compared with the first, a page bound so a repeating service cannot spin, and a figure returned
**only** when the unique count equals an unmoved `total`. Otherwise `kind: 'changed'` and the panel
says "the payouts changed while they were being totalled — reload". Both directions tested
(duplicate and missing). Also: the parked-events page-size control plus `...view.parked` in its
pager (`?limit=50` then Next used to drop to 20 — the CHANGELOG had claimed it), a zero-call test
for `readPayoutTotals` that mocks the **transport** so "zero calls" means zero HTTP, an unknown
status counted as `other` so the per-status counts add up, and a hidden `limit` in the filter forms.

Mutation-checked: first-page-only reddens **5**, no de-dup reddens 1, no total check reddens 2, a
parked pager without `...view.parked` reddens 1.

**#1030 filed**: `exportHqList` / `exportStoreList` share the page-shift risk for rows. Scoped out
of this PR by the reviewer and the manager because every export uses the helper; the issue carries
the fix shape and the tests to mirror.

### The #1017 e2e failure is NOT a warm-up failure — evidence

The manager reported "the web server never warmed up, before any spec ran". The log says otherwise:
the suite ran and **`e2e/copy-draft.spec.ts` failed**, with the web server logging twice
`Could not find the module ".../catalog/[productId]/copy-draft-panel.tsx#CopyDraftPanel" in the
React Client Manifest`. That file is not touched by this branch — the only client-boundary change
here is the finance export button. The other 12-06 failure (`integration/core-preconditions`) is a
different thing (apps/core's build), and the `integration/admin-hq-tables` run has **zero**
occurrences of that error. Locally `next build`, 127 unit files and test:contract are green. So: not
reproducible here and not plausibly caused by this diff, but I cannot call it infrastructure either
— the honest next step is the re-run that this push triggers.

## Done — #870 item 2 PR 2c, HQ Finance in place (2026-12-06)

Branch `integration/admin-hq-finance`, main merged (#1015 in). Built a, b, c as planned and **d
with the manager's condition**: a total must say exactly what it covers.

- **d, as built**: `readPayoutTotals` (server, `lib/finance/payout-totals.ts`) reads the WHOLE
  matched set in pages of 100 up to `EXPORT_CAP`; over the cap it returns `over-cap` after **one**
  read and the panel shows no figure and says to narrow the period; `summarisePayouts` (pure) is
  one row per currency with counts by status and Σ `amount_minor` **within** the currency. The line
  names its scope ("All 37 payouts matching these filters") and the field, `amount_minor` = "what
  reached the bank" per accounting.yaml — **net of provider fees, not gross**. A failed totals read
  says so instead of totalling what arrived.
- **b**: `exportHqList` + `refuseUnlessHqSection('finance')` (from #1015), actions in
  `app/actions/export-finance.ts`, client wrappers in `(hq)/finance/export-finance.tsx` (the `run`
  closure cannot cross the boundary). Entity must be a uuid; only each operation's declared keys
  go back; no totals row in either file; integers as the service reports them.
- **a**: `limit` parsed and clamped to `FINANCE_PAGE_SIZES` (25/50/100), carried to journal,
  payouts and parked; anything else lands in `ignored`, which the page already prints.
- **c**: `source_event_id` on the journal filters.

Gates: lint, typecheck, format:check, admin suite **127 files**, `test:contract` 13/13, `next
build`. Mutation-checked, each separately: grouping payouts into one bucket (summing across
currencies) reddens 3; totalling only the first page reddens 2; removing the cap reddens 1;
dropping a filter key reddens 2.

### Two things worth remembering

- **`test/marketing/template-form.test.tsx` failed once in a full run and passed alone and on a
  full rerun** — a flake in #1010's marketing work, not mine, reported to the manager. Classified
  before believing it, per the package CLAUDE.md rule.
- Rendering a panel that contains a CSV button now pulls the export action (and through it
  `server-only`) into the test module graph: the two finance screen suites needed
  `vi.mock('server-only', () => ({}))`, like every other screen suite in the repo.

## In progress — #870 item 2 PR 2c, HQ Finance in place (planned 2026-12-06, NOT started)

Branch `integration/admin-hq-finance` from main `7ed198f7`. **This commit is the plan only.**
Manager's decision: in place, by the same reasoning as Warehouse — do not test the descriptor
against the shared table. Journal lines and Payouts get filters / page size / CSV; **money per
currency, never summed**; **no bulk anywhere** — `accounting.yaml` has zero write operations
(verified by counting post/patch/put/delete).

### What is already there (read the code first, 12-06)

More than the brief assumed. `(hq)/finance/page.tsx` already has the entity picker, the four tabs,
`PeriodForm` (from / to / currency), `JournalFilters` and `PayoutFilters`, per-panel state panels,
and `readFinanceView`'s **`ignored` report** — a malformed parameter is named on the page instead of
being dropped silently. Journal already exposes every filter the operation takes **except
`source_event_id`**: from, to, currency, `journal`, `account_code`, `reference_type`,
`reference_id`, `erp`. Payouts exposes `status` and `provider` plus the period. Both panels page
with Previous / Next.

So the gaps are narrow, which is why this is in place and not a rewrite:

1. **No page size anywhere.** `readFinanceView` does not parse `limit` at all; the API's default is
   20 and its cap is 100 (`accounting.yaml` `Limit`: min 1, max 100).
2. **No CSV** for journal lines or payouts.
3. **`source_event_id` is not offered** on the journal, though the operation takes it — the one
   filter that answers "which event produced this line?", which is the question the ops tab exists
   for.

### The plan

**a. `limit` in the descriptor.** `readFinanceView` parses `limit` and clamps it to 25 / 50 / 100,
reporting anything else through the existing `ignored` list rather than forwarding it (the API
answers 400 on a value it does not declare, and `ignored` is the page's own honest channel).
`financeHref` carries it like every other descriptor key. Rows 25 / 50 / 100 as **links** on the
journal, payouts and parked-events panels — the Warehouse idiom: one click, back to page 1, no JS.

**b. CSV for journal lines and payouts.** `refuseUnlessHqSection('finance')` + `exportHqList` from
`lib/table/export-server.ts` — **the HQ pair that lands with #1015**, so this branch merges main
once #1015 is in rather than duplicating it. New `src/app/actions/export-finance.ts` with
`exportJournalLinesCsvAction` and `exportPayoutsCsvAction`, each taking the descriptor's own keys
and sending back only those. The lists come from `@/lib/api/accounting`, whose page shape
(`{ page, limit, total, items }`) already fits `exportHqList`.

Columns — **every row carries its own `currency` and there is no totals row at all**, which is how
a CSV respects "never summed":

- journal: id, entry_date, journal, account_code, account_name, debit_minor, credit_minor,
  currency, reference_type, reference_id, source_event_id, source_topic, posted_to_erp_at,
  erp_reference, store_id;
- payouts: id, provider, provider_payout_id, currency, amount_minor, arrival_date, status,
  line_count, matched_count, discrepancy_count, posted_at, imported_at, reconciled_at.

No PII in either: store and reference ids, account codes, dates, integers in minor units.

**c. `source_event_id` on the journal filters** — a uuid field beside `reference_id`, parsed the
same way (a malformed one goes to `ignored`).

**d. A per-currency summary on the payouts panel — recommended, and the manager's call.**
"Imported 4 · reconciled 3 · discrepant 1 — EUR 2,766.05, JPY 41,200", one line per currency, never
a cross-currency figure. Two reasons: the owner's standing note that every dashboard section must be
a specialist's working tool, and the mutation check the plan promised ("summing payout amounts
across currencies must redden") needs something that sums **within** a currency to be a real test.
Without (d) that check can only assert the absence of a total, which proves much less. Say no and I
drop it; it is the only part of this that adds a number to the screen.

### Tests (per list, mutation-checked)

- the filters in the URL reach the operation as those parameters and **nothing else does** —
  the `ignored` path asserted, not just the happy one;
- page size: only 25 / 50 / 100 reach the API; `limit=5000` and `limit=abc` are reported in
  `ignored` and the API gets the default;
- CSV: refused for a principal without the finance section with **zero** accounting calls
  (`storeAdmin`, `operations`, `analyst`, an ended session), and only the descriptor's own keys
  sent back;
- the empty and failure states of both panels survive (`AccountingStatePanel`);
- **mutation checks**: dropping a `filterKeys` entry reddens; summing payout amounts across
  currencies reddens (needs (d)); removing the finance gate reddens the zero-call tests.
- `test:contract` as well as `pnpm test` before the push — the #1009 lesson.

### Size and sequencing

Well past the ~20-call rule: (a) + (c) are small, (b) is the bulk, (d) is optional. Order: merge
main once #1015 lands → (a) → (c) → (b) → (d) if approved → gates → one PR. Finance is **read-only
for ever**, so there is no permission-escalation surface here beyond the export gate.
## In progress — axe for brands B, C, D (2026-12-22) — B verified, C and D NOT

Branch `integration/brands-axe` from main. Brand A's spec, made **locale-generic** (`LOCALES` /
`localePath()`; A hard-codes `/en-GB` and `/de-DE`, and B is en-GB, C en-US, D ja-JP) with the
product page **discovered from the listing** instead of a hard-coded handle, and every page
asserting its own status < 400.

### Brand B: 5 tests, all green locally. Brands C and D: could not run at all.

Their e2e harness never warms up: `scripts/e2e-server.mjs` wants the app to answer the locale home
**and** a static chunk in under 1000 ms, **twice in a row**, inside 120 s; on this machine it sits
at `warm-up N: page failed` past 100 attempts and exits 1 before any spec runs.

**Not my spec**: brand C's untouched `e2e/seo-head.spec.ts` fails identically — "the app on
http://127.0.0.1:3103 did not answer /en-US and a static chunk under 1000 ms 2 times in a row within
120 s". Pre-existing and environmental: 15 containers plus window 1's DB suites are on this machine,
and brand B only cleared the bar because it got 46 ms once warm (its attempt 2 was 1475 ms, over the
threshold). `e2e-server.mjs` is a **starter** file (window 3's), so loosening that threshold to make
my own run pass would be both outside my paths and the wrong fix.

### The finding worth more than the specs

**Brand A's suppression is dead weight.** Its spec suppresses `dlitem` + `definition-list` for the
starter's `dl > div > div > dt` markup (REQUEST #286) and its pinning test asserts exactly those two,
which keeps them alive. I emptied the list and ran it: **brand A's home passes in both locales, and
brand B's passes too.** The defect is gone from the starter. So the new specs suppress **nothing**,
and brand A's two can be deleted — reported to the manager rather than done here, because it changes
brand A's pinning test and #286 is window 3's issue to close.

### Process note

The commit went out **without** this section: the memory insert in the same command failed on an
anchor that only exists on the admin branches, and the `&&` chain still ran the commit and push. A
failed edit must stop the commit — check the write landed before staging.

## Done — #1046: the four a11y PRs as ONE branch (2026-12-22)

`integration/a11y-gates` from main `9fd96575` (after #1039 landed), with #1034, #1038, #1041 and
#1045 merged into it and the four originals closed as superseded. The manager's call, and the right
one: all four edited Memory-10 and the admin CHANGELOG, so every merge broke the other three and I
was re-resolving the same conflict four times over.

All three merges came in **clean** — no conflicts at all — because #1034 and #1038 already carried
main, and Memory-10 auto-merged.

Two review fixes landed with it:

- brand B's theme test read **hard-coded hexes** for its surfaces. They now come from the tokens,
  resolved the way the app resolves them: the brand's override **or** `defaultTokens`. That matters
  more than it sounds — brand B does not override `card` at all, so a test reading only
  `brandTokens.color` would have skipped every inherited surface, and `card` is where a field inside
  a card actually sits.
- `packages/ui/test/palette-contrast.test.ts`'s four dated `hero-loop` exceptions are **deleted**,
  and its suite passes with the list empty — which is the proof the brand copies no longer carry an
  `/opacity` modifier.

### The process lesson, from the manager and worth keeping

**Update Memory-10 on the branch that merges first, or in one memory commit at the end of a batch.**
Four parallel PRs each appending to the same memory file guarantees four conflicts. The same goes
for a shared CHANGELOG.

## Done — #1035, window 3's contrast REQUEST, plus brand A's dead suppressions (2026-12-22)

Branch `brands/contrast-1035` from main.

- **All four brands**: `hero-loop.tsx` `bg-background/80` → `bg-background`. The kit's colours are
  bare `var(--ui-color-*)` values and Tailwind 3.4 emits no CSS for an `/opacity` modifier on one,
  so the button had **no background at all** and its label sat on the moving video. Window 3 proved
  it by compiling a sample.
- **Brand B's `input`**: mist `#dfe3df` (1.21:1 on chalk, 1.11:1 on muted) → **`#838887`**, mist
  carried ~halfway to slate so it stays in Stonecrop's family: 3.35:1 and 3.08:1, matching brand A's
  own margins. `border` keeps mist — a decorative rule is exempt from 1.4.11, a field edge is not.
- **`apps/storefronts/brand-b/test/brand-theme.test.ts` is new** — brand A has had one for ages and
  **brand B had none, which is how a 1.21:1 border shipped**. Ratios recomputed from the shipping
  tokens.
- **Brand A's two suppressions deleted** and its pinning test switched to an empty list; its axe
  spec is **7 passed** with nothing suppressed. The manager closes #286 when this merges.

### A judgement call worth recording

`hero-loop.tsx` is **byte-identical to the starter** — a synced file, not brand-owned, and my first
instinct was to refuse the brand-side patch and wait for the starter fix + a re-sync. I checked
instead of arguing: all four brand suites pass with the edit (the sync drift check is a manual
script, not a test), and window 3 — who owns the sync contract — asked for it in the REQUEST
itself. So the brands carry the fix one line ahead of the starter until #1039 lands. Said in each
CHANGELOG, so the next re-sync is not a surprise.

### Still owed on this

`packages/ui/test/palette-contrast.test.ts` lists the four hero-loop lines as dated exceptions and
window 3 asked me to delete them in this PR. **That file does not exist on main yet** (#1039 has not
merged), so it is not in this push; it goes in as a follow-up commit to the same PR once #1039 is
in, and the PR says so.

## In progress — #1009 re-review round 2 (2026-12-06 evening)

Head pushed: see the commit this section ships with. `origin/main` merged clean earlier
(012076bd). Round 2 was a BLOCK for **one missing test** — every fix from round 1 traced correct.

1. **The guard was only ever tested through a mock of the action.** `test/roles-screens.test.tsx`
   mocks `searchStaffUsersAction`, so deleting `refuseUnlessPermitted('listUsers', '')` left every
   test green while a crafted POST would hand out staff names and emails. Now
   `test/term-search.test.tsx` calls the **real** action: five non-owner principals refused with
   `listUsers` never called, an owner's request pinned to the sort allow-list with the term in the
   body and a smuggled `filters.q` dropped. Mutation-checked by deleting the guard line.
2. **A well-formed `?user=` that is nobody** now says "No such staff user" and offers no Assign
   form. Signal: a **404 from `listUserRoles`** — and the contract documents none for that
   operation (200/401/403 only), so this reads a status the core sends and the yaml does not
   promise. An unknown id answering 200 with no relations stays indistinguishable from a real
   person with none; #1013 (`getUser`) is the only real fix. Said in the code, the CHANGELOG and to
   the manager — not papered over.

### Gotcha: `pnpm test` does not cover `test:contract`

The first push went green on lint / typecheck / format:check / `pnpm test` / `next build` and then
**CI failed**: `apps/admin/test-contract/{catalog,orders}.test.tsx` render a table and mock
`next/navigation` without `useSearchParams`, which `DataTable` now calls. `test:contract` is a
separate run, kept out of the unit suite on purpose so that stays hermetic. **Any change to a
shared component needs `pnpm --filter @platform/admin test:contract` before the push** — it boots
its own Prism on its own ports, so it is safe to run any time.

## In progress — #1009 BLOCK fix, the Roles page (2026-12-06)

Branch `integration/admin-hq-tables` at `9399621f` (PR #1009, `keepParams` + HQ Roles). Opus
reviewed and **BLOCKed**: `keepParams` itself is sound, the Roles page breaks once the list is
paged. Warehouse (2b) is paused at a clean point on
`integration/admin-hq-tables-warehouse` (`5c331754`, pushed, no PR) until this lands.

The four items, one push:

1. **The selected person must not come from the list page.** `page.tsx:82-85` finds them in
   `users.data.items`, which is now ONE page: `?user=` + page 2 showed an empty panel. Resolve
   everything from the **id** (`listUserRoles`, `listAuditLog`, `isServiceAccount`); the name only
   when a lookup finds it, else `selected: <short id>` — never an empty panel. **No `getUser`
   operation exists** (checked the yaml) → file the CONTRACT CHANGE. The Manage link keeps the
   current table query.
2. **Check first.** The page runs `loadPrincipal` / `listUsers` / `listStores` in one
   `Promise.all` before `HqSectionGuard` decides. Return the guard with no children before any
   list call, as `(hq)/audit/page.tsx` does (`mayReadAudit`). Test: a principal without the
   section makes **zero** API calls.
3. **The staff term must not enter the URL** — same class as #946. `searchKey="q"` without
   `termSearch` puts a typed name or email in the address. Swap to `useTermSearch` + a guarded
   HQ search action (`refuseUnlessPermitted('listUsers', '')`, `listUsers`' own
   `owner on organization:hq`), and drop `q` from the page's URL filter keys.
4. Cheap: the `keepParams` collision check uses the **configured** filter keys, not
   `Object.keys(query.filters)` (`data-table.tsx:147`); a multi-valued `?user=a&user=b` is refused
   deliberately, with a test; the no-export test also catches "Download"; README notes on the
   silent sort fallback and on URL canonicalisation at the next navigation.

Also asked: run `next build` and report whether `useSearchParams` in `DataTable` needs a Suspense
boundary on any prerendered page.

### What landed (this commit)

All four items, `pnpm lint`, `format:check`, typecheck and the full admin suite green (122 files,
0 red). Mutation-checked, each separately: resolving the person from `items` again, dropping the
check-first return, dropping `termSearch`, and a Manage link that forgets the query each redden
exactly the test written for it.

- `src/lib/roles/gate.ts` (`mayManageRoles`), `src/lib/roles/user-row.ts` (the row projection both
  the page and the action answer; **not** `ClientSafe` and the file says why — `StaffUser` is
  exactly these five fields, so `markClientSafe` refuses it by design).
- `searchStaffUsersAction` in `src/app/actions/search-lists.ts`, `listUsers` added to
  `LIST_SEARCH_PERMISSIONS` (pinned against the yaml), `toQuery` now takes the sortable columns.
- `USER_URL_FILTER_KEYS` (empty) beside `USER_FILTER_KEYS`; `DataTable` takes `filterKeys`.
- **CONTRACT CHANGE #1013** — `getUser`, with the exact yaml diff. Until it lands the panel shows
  `Selected: <short id>` for a person who is not on the page in view.

### Still open on this task

- The `next build` run and the Suspense answer for `useSearchParams` in `DataTable` — **not done**.
- A `keep-params` test case for the *configured*-filter-keys collision (the code is in, the
  dedicated test is not; the roles suite covers the path end to end).
- Warehouse (2b) still paused on `integration/admin-hq-tables-warehouse` (`5c331754`) awaiting the
  workflow decision; the `refuseUnlessHqSection` it defines in `export-server.ts` should move to a
  shared home when it merges, now that Roles gates with `mayManageRoles`.
## Done — #870 item 2 PR 2b, HQ Warehouse improved in place (2026-12-06)

Branch `integration/admin-hq-warehouse` **from main** (7ed198f7), not stacked on #1009: the page
keeps `item`/`view`/`dpage`/`status` in its own hand-rolled links, so there is no shared-table
navigation to carry them and no `keepParams` dependency. The manager's call was **(c)**: improve in
place, and file the per-row-forms question as its own issue — **#1014**, with the UX trade-off
stated (a click per adjustment for the people who adjust all day vs. a scannable list) and what
would settle it (how many adjustments per visit — nobody here has that number).

What landed: rows per page 25/50/100 as links (one click, always page 1, an out-of-range `?limit=`
falls back instead of being forwarded as a 400), Export CSV through the HQ pair
`refuseUnlessHqSection` + `exportHqList` in `lib/table/export-server.ts`, the action in
`app/actions/export-warehouse.ts`, a thin client wrapper for the button (the `run` closure cannot
cross the server/client boundary), the three filters built once and shared by the list and the
export, `store_id`'s uuid check kept, and Apply deliberately closing an open panel. No sort:
`listStockItems` takes none.

Gates: lint, typecheck, format:check, `next build` and the full admin suite (126 files) green;
warehouse-screens 53 -> 57, plus 7 new in `test/warehouse-export.test.ts`. Mutation-checked:
removing the HQ gate reddens the four zero-call tests, and a limit that is not clamped reddens the
page-size test.

**Not** on this branch and still on `integration/admin-hq-tables-warehouse` (5c331754): the
`url-filters.tsx` `keepParams` support and `stock-items-table.tsx`. The first depends on
`withKeptParams`, which is #1009's, so it cannot ride a main-based branch; the second is the
flattened table the manager rejected — dropped rather than merged as dead code. That old branch can
go once #1009 merges, unless the url-filters change is wanted then (nothing uses it yet).

### Gotcha worth keeping

The stock-item detail panel has the **same defect class #1009 was BLOCKed for**: `StockItemDetail`
is handed `items.find((i) => i.id === detailItem)`, so a bookmarked `?item=` whose row is not on the
page in view renders the panel without its item. It degrades rather than crashing, and it is
pre-existing — not touched here; worth a look when somebody owns the panel work (#1014).

### #1009 (the other branch, in re-review)

Head **60868b3b** on `integration/admin-hq-tables`: the four BLOCK items plus `origin/main` merged
clean. `useSearchParams` in `DataTable` needs **no Suspense boundary**: every admin route builds as
`f (Dynamic)` because the screens carry `force-dynamic`, and the bailout only applies to prerendered
pages. Do not push to it again until the verdict.


## Done — axe follow-up: ScrollRegion for the other thirteen wrappers (2026-12-22)

Stacked on `integration/admin-e2e-axe` (#1034 approved, waiting on its first CI run) because the
component touches the same files.

`src/components/ui/scroll-region.tsx` is now the only place `overflow-x-auto` is written; eleven
wrappers converted; `test/scroll-regions.test.ts` fails on a raw one anywhere in `src/**`.

### The question the manager asked, answered with evidence rather than agreement

They asked to keep the extra tab stop out of regions whose content is already keyboard-reachable.
**No call site can promise that**, and I said so instead of guessing:

- the order lines table **does** hold buttons and inputs — and axe flagged it anyway, because the
  scanned order was not editable so none of them rendered. Conditional focusables are the norm here:
  row links need rows, sortable headers need sortable columns, row actions need a permitted
  principal;
- a focusable child does not make the **scroll** operable (WCAG 2.1.1). axe exempts that case to
  avoid false positives, not because it serves anybody.

So: every region gets the stop, one per table, which is what GOV.UK and most systems do. Offered to
add the carve-out if they still want it after that.

### Ownership, respected rather than assumed

`(hq)/bi/_v2`'s three tables have the same gap and are **window 12's** — filed as **#1036** rather
than edited, with the exemption listed in the source test by exact path and the issue named in it,
so a NEW raw wrapper under `_v2` fails today. **#1037** is the REQUEST for window 3: the palette
matrix (text tones on their own tint) for `packages/ui` and the starter, with the admin's test as a
worked example.

### Gotcha that cost me a conversion

`git checkout -- <file>` to undo a mutation check **reverted the uncommitted conversion too** — the
file went back to its committed state, which still had the raw wrapper, and the full suite then
failed the test I had just written. Use a backup copy for mutation checks on files with uncommitted
work; `git checkout` is only safe when the work is already committed.

## Done — axe PR 1, and it found two real AA failures (2026-12-22)

Docker came up (the owner started it; the manager said so), so the six-state walk **ran here** —
and failed on its first run, which is the whole argument for the gate.

**Found, both on the order detail, both serious, both ours:**

1. `--color-danger` **failed AA**. `globals.css` said "critical on surface 4.8:1" — true of plain
   text on `surface` and of nothing else. A `Badge` paints `bg-danger/10` behind its own text, so
   the real background is that wash over the surface: 10% critical over surface is **#282029**,
   where #e0566b comes to **4.29:1**. axe reported exactly that pair. Measuring the whole matrix by
   hand then found a case the gate never reached: **4.37:1 as plain text on `surface-2`**, under the
   threshold with nothing blended. Now **#e56f81** — worst case 4.65:1 (its own wash over
   surface-2), 5.3:1 plain there, 5.78:1 on surface.
2. `scrollable-region-focusable` on the order lines' `overflow-x-auto` wrapper: a sideways-scrolling
   region nobody could reach without a pointer. `tabIndex={0}` + `role="region"` + a name.

States 1, 2, 5 and 6 (list at rest, list with rows ticked, refusal panel, form with errors) were
**clean** — so this was two defects, not a pile, and the fix-now policy applied rather than the
suppression list. The list is still empty.

**Also added `test/palette-contrast.test.ts`**: every text tone × every surface, plain and under a
10% wash of itself, tokens parsed out of `globals.css` so the test cannot drift from the stylesheet.
19 cases, milliseconds, no browser. Reverting the token reddens two of them. Brand A makes the same
pair (unit palette test + e2e scan) for the same reason.

### Lessons worth keeping

- **A measured-contrast comment is not a measurement.** One number against one of six backgrounds
  stood in for a matrix for months. Where a design system writes ratios down, check the matrix.
- **A tone's own tint is part of its background.** `bg-X/10 text-X` is the standard badge recipe
  here, so every tone needs checking against a wash of itself — that is the case nobody measures.
- The spec collects violations across **all** states and asserts once at the end: a scan that threw
  where it stood reported one bad state and hid the other five.

### Local cost, measured

Whole file (both tests) **1m32s**; the no-browser test alone **~1m18s**, which is `next build` plus
Prism. So the six-state walk itself is **≈14 s** — one Keycloak sign-in and six `analyze()` calls.
Approximate (two runs, different caches), and stated as such; the CI job delta goes in the PR body
once the branch run lands.

## In progress — axe PR 1, the admin's six states (2026-12-22)

Branch `integration/admin-e2e-axe`, main merged. Plan approved exactly as written; built as
planned. `apps/admin/e2e/a11y.spec.ts` + `@axe-core/playwright` in apps/admin's devDeps.

### What I could and could not verify locally

- `pnpm lint`, `pnpm --filter @platform/admin typecheck`, `format:check`: green.
- `npx playwright test --list` loads the file and lists both tests, so the imports, the config
  wiring and the syntax are real.
- **The pinned-suppression test passes under the real runner** (1.3 min: the config builds the app
  and boots Prism; that test needs no browser steps). No client-manifest error locally, for what
  that is worth against #1017's CI failure.
- **The six-state walk could NOT be run here: Docker is not running**, so Keycloak is down, and the
  admin journeys sign in against the real realm. Starting the shared stack unasked is the
  intervention my own rule says to get an OK for first, and a 16-day pause is not the moment to
  assume. So CI is the first run of the scan itself — **pushed to the branch with no PR open**,
  which costs a CI run and blocks nobody. The PR goes up once that run is green, with the measured
  job delta in its body.

### Selectors, all taken from journeys that already pass on Prism

Catalog table "Products" (`store-admin.spec.ts:68`); `Select row …` checkbox + the bar's own
`Clear` button; order `#1000` detail (`:189`); the refund confirm, opened and deliberately left
unanswered (`:242` — that test is skipped only in core mode, so it is Prism-reachable); `/roles`
refusal (`hq-roles.spec.ts:15`); the promotion form's "Enter a percentage" (`:322`). On Prism
`/admin/me` is always the store-admin example, so every state is one a store admin can reach.

## In progress — axe in the e2e journeys (#995 item), PLANNED 2026-12-06, no code yet

Branch `integration/admin-e2e-axe` from main. **Plan commit only**; the manager OKs before code.

### First, a correction to my own #995 audit line

I wrote that axe-core is "used in two unit tests and **zero** e2e specs". The unit half is right;
the e2e half is wrong. **`apps/storefronts/brand-a/e2e/a11y.spec.ts` already exists** (#140) and it
is the best version of this in the repo: nine public pages × WCAG 2.1 A/AA tags, per-page
`disableRules`, a failure message that names the selector and the colour pair, a dedicated
`color-contrast` regression test, and — the part worth copying most — **a test that pins the
suppression list itself**, so a red build cannot be made green by quietly adding a rule id.
`.github/workflows/ci.yml` says the same thing in a comment at the perf job. So this task is
**extend a working pattern**, not introduce one.

### What is and is not covered today

| surface | axe in e2e | owner |
| --- | --- | --- |
| brand A storefront, 9 public pages | **yes** | me (window 10) |
| brand A signed-in pages (account, checkout) | no — the file itself defers them to #143 | me |
| brands B, C, D | **no** (no `a11y.spec.ts` at all) | me |
| storefront-starter | no (ci.yml says so) | window 3 → REQUEST |
| apps/admin, 11 specs / ~1,470 lines | **no, nothing** | admin work, integration branch |

`@axe-core/playwright` is a devDependency of **brand-a only**; apps/admin has plain `axe-core` for
unit tests.

### The proposal

**Rule set**: `['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']` — brand A's exact tags, which is
WCAG 2.1 AA including 2.0 AA. Not `best-practice` (noisy, not a standard).

**Reporting**: brand A's shape verbatim — build one string of `id (impact): help` plus each node's
target selector and `failureSummary`, and assert it is `''`. The reason is the one brand A's comment
gives: "2 violations" sends the reader to the trace, a selector and a colour pair send them to the
token.

**Admin states to scan (6).** Chosen as six distinct DOM shapes, not six pages of one shape, and
each attached to an **existing** journey step so it costs a page load and not a sign-in:

1. a list screen with the shared table at rest (`/{store}/catalog`);
2. the same with the **bulk bar open** (rows ticked) — a region that only exists after interaction,
   with a live count and typed confirmation;
3. a **confirm dialog** open — "publishing asks first", or the refund confirm that states its
   ceiling. Focus, labelling and the accessible name of a destructive button;
4. a **refusal panel** — the 403 a store admin gets on an HQ section. Every state panel is supposed
   to carry a heading and a next action, so this is a check that the pattern holds;
5. a **form showing validation errors** — the promotion form, which validates per type before
   anything is sent, or the price-list CSV preview that rejects a row;
6. a **detail screen with panels** — an order detail, or the stock-item ledger opened under the
   warehouse list.

**Storefronts: yes, and they are the cheapest win.** Brands B, C, D get brand A's file adapted to
their own locales and routes (no sign-in, no new fixtures). Brand A's deferred signed-in states
(account, checkout) come after, since they need the customer-realm session its journey already
builds. The starter is window 3's file: **REQUEST**, so it re-syncs into every brand.

**Existing violations.** I do not know the count yet, and the first PR's first job is to find out —
so the policy has to say what happens either way:

- **Fix now** anything in code the PR's own window owns. Brand A's precedent is exactly this: the
  only suppression in that file is a defect **inherited from the starter**, filed as REQUEST #286
  with "delete this constant and re-sync when it lands" written next to it.
- **A shrink-only list** for everything else, with brand A's four properties kept: per **page/state**
  and never global; every entry naming its issue; the list **pinned by a test** that fails if it
  grows; and `color-contrast` never suppressible anywhere. I would add a fifth — each entry carries
  a date and an owning window — and a sixth: the pinning test asserts the file still names each
  issue, so an entry cannot outlive its ticket silently.
- If a state turns out to have many real violations, that is a finding to report, not something to
  bury in a list: it would get its own issue and the state would be scanned in a later PR rather
  than added with ten suppressions.

**CI cost.** Nothing new is scheduled: `infra/ci/run-e2e.sh` already globs every
`apps/*/playwright.config.*` **and** `apps/storefronts/*/...` (brands included by default since
#295), so these run inside the existing e2e job. An `analyze()` is ~1–2s; the real cost is page
loads, and a **sign-in through the real Keycloak** is the expensive one — hence attaching the admin
scans to existing journey steps. Brands add ~9 page loads each with no sign-in. I will measure the
actual delta in the first PR and report it rather than estimate it here.

**First PR scope (recommended): apps/admin only.** `@axe-core/playwright` as a devDependency, one
`e2e/a11y.spec.ts` modelled on brand A's (including the pinned-suppression test), the six states,
real fixes for what the admin owns, and the measured CI delta in the PR body. Then PR 2: brands B,
C, D. Then the starter REQUEST, and brand A's signed-in pages.

### Note for the manager

`test/marketing/template-form.test.tsx` (window 3/17's, from #1010): the flake, with the failing
assertion, is in the message I sent — "a new updated_at under the open form > after its own save it
says 'Saved', not that anything was dropped". Failed once in a full run, passed alone and on a full
rerun.

## STOPPED on the owner's order (2026-12-04, 12:54Z) — PR 2 is NOT started

Tree clean, everything pushed, nothing in flight. **#999 is MERGED** (10:57Z), so #870 item 2's two
bulk actions are on main.

### What the next session picks up first: PR 2, planned and approved, not begun

`#870 item 2, PR 2` — the three hand-rolled HQ lists onto the shared table. Branch to use:
**`integration/admin-hq-tables` from main**. The plan was approved as written by the manager on
12-04, with these decisions:

- **HQ › Roles.** The staff-user list onto the shared table with `q`, sort and page size (`listUsers`
  carries all three; today the list has no paging at all). **No CSV** — the columns include staff
  **emails**, and a CSV of those is a bulk PII extraction, the same reason the customers list
  refuses one; pin it with a test like the customers one. **No bulk role changes** — filed as
  **#1000** instead, with the refusals it would need and an open question about whether a filter
  ("everyone with `support` on brand-c") is the valuable half.
- **HQ › Warehouse.** The stock-item list with its three real filters (`sku`, `store_id`, `shared`),
  page size, sort, and CSV (no PII). The list is **master-detail** and the shared table is flat, so
  the manager's decision is a **"Variants" count column linking to the item detail** — and **no
  change to the shared `DataTable`**. Split Warehouse out into its own PR if it grows.
- **HQ › Finance.** **Journal lines and Payouts only** (their filters are real: `account_code`,
  `reference_type`, `reference_id`, `source_event_id`, `erp`; `status`, `provider`). Legal entities,
  Accounts and Payout lines stay as fixed panels. **Money per currency, never summed.**
  **No bulk anywhere in Finance: `accounting.yaml` has ZERO write operations** — verified by
  counting `post`/`patch`/`put`/`delete` in the file. Payout lines carry no PII.
- Tests per list: the shared table renders with the server total; a filter in the URL reaches the
  API as that parameter and **nothing else does** (the `filterKeys` allow-list); page size and sort
  only on what the operation accepts; the empty and failure states survive. Mutation checks:
  dropping a `filterKeys` entry, adding a CSV control to Roles, and summing payout amounts across
  currencies must each redden.

### Open with other people

- **#994** — CONTRACT CHANGE: customer address CRUD + an append-only `recordCustomerConsent`, with
  the exact yaml diff. My comment on it asks whether the core should distinguish a **group change**
  from other customer edits (three options; I prefer splitting `customer_group_id` into its own
  `store_admin` operation, which also makes the audit legible).
- **#995** — the cross-cutting tracker (palette, saved views, CSV everywhere, notifications,
  shortcuts, i18n, axe in e2e), each marked admin-only / core / contract. Suggested first step: axe
  in the e2e journeys, since `axe-core` is installed and used in two unit tests and **zero** e2e
  specs.
- **#1000** — bulk role changes, as above.
- Still with the core: #975 (`expected_updated_at`, `updated_at` on `ShippingOption`), #967, #969,
  #972, #922. The storefront still does not read merchandising rules, so item 5's pin/boost/bury has
  no visible effect in a shop.

### The one audit worth re-reading before planning anything

My wave 1 audit comment on #870 (12-04) has the per-item state, the gaps grouped by section with
admin-only / core / contract marks, and the next three admin PRs in order. Item 2 is now done; items
1, 3, 4, 5, 7, 8 were already delivered; item 6 is in flight on #974 / #976.

## In progress — #870 item 2, the last two bulk actions (2026-12-04)

Branch `integration/admin-bulk-group-promotions` from main `28acebe3`. PR 1 of two (PR 2 is the Roles / Warehouse / Finance table migration;
Marketing is window 3's until D3, BI and the variants panel later).

Came out of my own wave 1 audit (#870 comment 12-04): items 1, 3, 4, 5, 7, 8 are delivered, item 6
is in flight, and **item 2 was the half-done one** — bulk/filters/page-size/CSV landed on Orders and
Catalog, but the two the issue also named, customer-group assignment and promotion enable/disable,
were never built. Both approved by the manager with two decisions of their own.

### The decision worth remembering: stricter than the contract, said out loud

`updateCustomer` is **`support`** in the yaml. Bulk group assignment is gated at **`store_admin`**
anyway (the manager's call): a customer group selects price lists and promotions, so moving up to
500 customers is a pricing decision, not a support edit. One customer's group stays `support` on the
detail page.

That is only honest if it is **visible and pinned**, so:

- the list says it instead of hiding the control ("Bulk assignment needs store admin, because a
  group decides which price lists and promotions apply. You can still change one customer's group on
  their own page.") — hiding it leaves a support reader wondering why the detail page can do more;
- the rule lives in `src/lib/table/bulk-permissions.ts` with its reason, and is **not** an
  `operationId` — the test asserts the key is absent from `admin-api.yaml`, so nobody "fixes" the
  yaml pin by adding it, and asserts the bulk relation **implies** the operation's own relation.
  **Stricter is allowed; looser would be a promise the server will not keep.**

### What the research changed before any code

- **Promotions have no boolean.** `PromotionPatch.status` is `active | draft | disabled`, so Enable
  sends `active`, Disable `disabled`, and a draft becoming active is reported as "Draft → active."
- **`Promotion.status` has no `expired`**, so a promotion whose window has passed reads "active" and
  discounts nothing. The per-row result names the date it ended (or starts).
- **An erased customer is marked in the schema** (`Customer.status` includes `erased`), so the skip
  is read from the list row — nothing opens a record belonging to someone who asked to be forgotten.
- **A price list points at a group, not the other way round** (`PriceList.customer_group_id`), so
  "this group has a price list" means asking `listPriceLists` — which is `viewer`, so any reader of
  the page may.

### Three things that bit, all of them recorded lessons

1. The table is a **client component**, so importing the new server action broke two existing test
   files ("This module cannot be imported from a Client Component module") until they mocked
   `@/app/actions/bulk-customers` — the same boundary as #968's `cardValues` and #977's
   `carrierCanMatch`, third time in three PRs.

   And then a FOURTH shape of the same rule, caught only by `next build`: **every export of a
   `'use server'` module must be an async function.** My synchronous `windowNote` helper sat in
   `app/actions/bulk-promotions.ts`, type-checked, passed all 1932 unit tests, and failed the build
   with "Server Actions must be async functions". Moved to `src/lib/promotions/window.ts`.
   **The rule to carry: a pure helper never lives in a file with a boundary directive — not
   `'use client'`, not `'use server'` — and `pnpm --filter @platform/admin build` is the only gate
   that sees either mistake.**
2. The customers page now reads `listPriceLists`, which **every test file mocking that page's api
   needs** — my own recorded lesson, and it still cost a red run.
3. My hand-written row fixtures did not typecheck against `CustomerRow` / `PromotionRow` (they are
   branded `ClientSafe` types). Rebuilt with the **real projections** — which is the #977 lesson
   about fixtures that cannot drift, arriving from the other direction.

### The #999 review, and the pattern in all four findings (2026-12-04)

BLOCK, fixed in one push. Not one of them was a type error or a crash — **every one was something a
merchant would have discovered and a test would not**:

- the draft count read the current page while ticks survive paging, so a draft ticked on page 1 went
  live from page 2 silently;
- the group picker **defaulted to the removal**, so a mis-click was 500 customers losing their group;
- a wrong group id was 500 refused core calls instead of one refusal before any row;
- the erased skip existed on the "all matching" path and not on the ticked one — and my comment
  claimed no record is ever opened, which was true of one path only.

**The lesson: for a bulk action, enumerate the paths (ticked vs all-matching, on-page vs
off-page) and ask of each one separately what it writes and what it says.** My tests covered each
rule once, on whichever path was convenient, and that is how three of these four survived 30 green
tests. The fourth, the picker default, is the same shape in the UI: the dangerous value was the one
you got by doing nothing.

And the merge of main added a fifth: while #946's term search is active the rows come from a
different action, so the bulk bar had to send `search.query.filters` (which carries the in-memory
`q`) rather than the page's. The manager caught that the fix had **no test** — nothing stopped
someone putting the line back — so there are now two UI tests driving the real table, mutation-
checked by reverting that one line. **A one-line fix found by a merge still needs the test that
pins it; "it is obviously right" is how it gets undone.**

Also recorded: a test that asserts inside `if (result.status === 'success')` is green when the
action FAILED. Use a helper that narrows and throws.

Mutation-checked (each reddens): the already-in-group skip, the erased skip, loosening the bulk rule
to `support`, the already-in-status skip, the window note, and "Draft → active." flattened.
## In progress — #977 (item 7 B2), second review round (2026-12-04)

#968 and #971 are **merged**: main carries both settings PRs, and this branch has merged main
(README and the settings page conflicted; both sides were separate additions and both were kept).

### The bug worth remembering: a fixture that did not have to match

The re-review found that **every Save on the options card silently did nothing**. When the
(de)activate button got its own action I removed `is_active` from the form's values — and left
`is_active: z.boolean()` required in `shippingOptionUpdateSchema`. So the action's parse failed on a
field no input renders, returned `fieldErrors.is_active`, and the screen showed nothing at all.

**Why 1900 tests stayed green:** the action fixture carried `is_active: true` — a field the real
form does not send — and the screen tests mock the action. Neither side ever exercised the payload
the form actually produces.

Fixed, and the fix is the lesson: the fixture is now `satisfies OptionFormValues`, so it **cannot**
carry a field the form does not have, and a test builds the baseline with `optionFormValues(row)`,
changes one box and asserts the call that reaches the core — nothing hand-written in the payload.
Mutation-checked: putting `is_active` back reddens 23 tests.

**A fixture that is merely COMPATIBLE with the real payload hides this entire class of bug; one
that must match it cannot.** Whenever a form's value type changes, the fixture has to be pinned to
that type, not edited to suit.

Second lesson, smaller: a server action is a public endpoint. `baseline` / `typed` / `confirmed` are
zod-validated at the boundary now, because a crafted payload reached the money parser as
`undefined` and answered 500 rather than refusing.

### The live hints, now three statements instead of one guess

Each is said only when it is true: which integration is actually asked (and for `manual` its real
services `manual_standard` / `manual_express` / `manual_international`, which quote only in EUR,
GBP and USD); that the provider is **unknown** when the store read failed, instead of asserting the
core's `manual` default as a fact about this store; and what happens when no usable rate comes back
(no matching service, carrier outage, unregistered provider name, no warehouse with an address, no
destination yet → the flat price, with a free-over threshold still applied on top).

The manager **accepted my live + manual pushback**, so there is no refusal — the card informs
instead. That is the second time reading the reader rather than the doc changed what the UI claims.

### Decisions landing later that touch this work (no action yet)

- **#972** → `shipping.services` will be **deleted** in the core with a migration. My read-only
  "stored, but has no effect today" line and the drift pin come out when that lands.
- **#969** → the refund limit becomes a **per-currency map**, so PR A's refunds card and its
  currency note will need rewriting.
- **#975** → optional `expected_updated_at`, and **`ShippingOption` gains `updated_at`** — which
  replaces B2's field-wise baseline comparison with a real version token. Worth doing promptly: the
  baseline check costs a full re-read per save.

All three are on a core integration branch that has not been started.

## STOPPED for the day (2026-11-29) — what the next session picks up

The owner closed the laptop; the manager asked me to finish the #977 push, record this, and start
nothing new. **Nothing is in flight: the tree is clean and everything is pushed.**

| PR                           | Head       | State                                                      |
| ---------------------------- | ---------- | ---------------------------------------------------------- |
| #968 (item 7 PR A, settings) | `d58c3668` | MERGE posted, in the manager's queue                       |
| #971 (item 7 PR B, shipping) | `476d1a82` | MERGE posted; base is A's branch, retarget to main when #968 lands |
| #977 (item 7 B2, options)    | `50ed923d` | review fixes + the hint commit pushed, awaiting the manager's re-review of the delta |

**Next, in order:**

1. the manager re-reviews #977's delta (the four BLOCK items + the held hint commit);
2. #968 → #971 → #977 through the queue, retargeting #971 when A merges;
3. then item 7 is done. Nothing of mine is blocked on another window.

**Open with other people:**

- **#972** (window 8): `shipping.services` is parsed and read by nobody — make it narrow, delete it
  so a write 422s, or document it as reserved. The admin shows a stored value read-only meanwhile
  and the drift guard fails the day the core starts reading it.
- **#969** (window 7): `support_refund_limit_minor` is compared with no currency at all.
- **#967**: the settings paths belong in the yaml; the drift guard reads the core's file until then.
- **#870 comments**: two specialist gaps for the settings cards (ISO country validation / the
  `UK` vs `GB` trap, warehouse codes validated nowhere) and three for the options
  (no version token on `ShippingOption`, carrier/service free text with nothing to pick from, and
  the live/flat price invisible until a cart prices).

**One thing I did not do and would not without the owner in session:** the manager mentioned
`fga:seed` after the Docker restart. Nothing in these PRs needs a live run, and a reseed rewrites
the store every window's live runs resolve against, so it waits for the owner. The rule held.

## In progress — #870 item 7 B2, the shipping-option fields (2026-11-29)

Branch `integration/admin-shipping-option-rules` from **main** `a67574be` (the manager's call: B2
is its own PR so the Fable reviews stay small and the `live` guard gets its own look). PR B (#971)
has a MERGE on head `476d1a82`, retargeted to main and queued after #968.

### Research done before touching code (reader-first, after the `shipping.services` lesson)

- **The four `rules` keys are real and read** — `parseRules` in
  `apps/core/src/modules/shipping/rate-shopping.ts`: `min_subtotal_minor`, `max_weight_g`,
  `free_over_subtotal_minor`, `live`. Window 8's README documents them; the reader confirms them.
- **`live` is `r.live === true`, strictly.** `"true"` or `1` is false.
- **`live: true` without a `service` does nothing at all.** Both `priceOf`
  (`rules.live && row.service && rates`) and `wantsLive` (`live && row.service`) require the
  service, so the option silently prices flat and no carrier is even called. **This is the guard.**
- **Every number goes through `nonNegativeInt`**, which returns null for a non-integer, a negative
  or a numeric string — so a bad value is **silently ignored**, not refused. The admin must
  validate, or a merchant sets a threshold that does nothing.
- **`free_over_subtotal_minor` is applied AFTER live pricing**, so it overrides a carrier rate too:
  at or above that subtotal the option costs 0.
- **The thresholds are unambiguously in the OPTION's own currency** — unlike the refund limit
  (#969). `loadOptions` filters `AND currency = $2`, so a cart only ever sees options in its own
  currency, and the row carries that currency. So the card formats them with the option's currency,
  not the store default.
- **`rules` is REPLACED wholesale**: `rules = CASE WHEN $15::boolean THEN $16::jsonb ELSE rules END`
  in `registry/shipping-options.ts`, and the column is `additionalProperties: true` in the contract.
  So a patch that sends `rules` must be a **read-modify-write** of the option's current rules —
  exactly PR A's settings problem, second surface in the same item.
- The admin already has the pieces: `src/lib/shipping-options/index.ts` (schemas, permissions,
  `toShippingOptionPatch`, which already sends only what changed) and
  `src/components/shipping-options/shipping-option-forms.tsx`, both from #809 / #815.

### The #977 BLOCK, fixed (2026-11-29)

All of it in one push with the held hint commit. **The lesson I want to keep: I fixed a wipe into a
lost update.** My first deactivate payload left the rules out, so switching an option off erased its
free-shipping threshold. The fix sent the rules back — read when the page RENDERED — so switching an
option off then overwrote whatever another admin had changed since. Both bugs have the same root:
**a payload that means "leave this alone" must not CONTAIN the thing it is leaving alone.** The
answer is a request that carries only what the click is about (`is_active` has its own action now),
and for the form, the baseline-versus-re-read refusal instead of a snapshot write.

Also worth keeping: `ShippingOption` has **no version token in the contract at all**, so the
field-wise baseline comparison is the only concurrency check available to a client. Raised on #870
as a CONTRACT CHANGE worth making (`updated_at` on the registry entities).

Second time in two PRs that a **pure helper in a client module** bit me: the drift test could not
import `carrierCanMatch` from the `'use client'` forms file at all ("This module cannot be imported
from a Client Component module"), which is #968's `cardValues` crash from the other direction. Pure
helpers go in the pure module, always.

Head 605690ca + the held hint commit 8e2d67d6 (unpushed). One push when all of this is in.

**(1) The lost update, and it is mine.** My fix for "Deactivate must not wipe the rules" created a
different bug: `unchanged` spreads `...storedRules`, a snapshot taken when the page RENDERED, so
Deactivate writes those rules back — overwriting anything another admin changed since. Not wiping,
but still losing. Correct shape, per the manager:

- **Deactivate sends `is_active` only.** Every other field becomes optional in
  `toShippingOptionPatch`, so the rules are never in that payload. It also unblocks a legacy row
  whose stored values would not pass today's schema — today such a row cannot even be deactivated.
- **Save submits the baseline it was shown**, writes only what was typed ≠ that baseline, and the
  action refuses with "changed since you opened it" when its re-read ≠ the submitted baseline.
  That is #968's `updated_at` check, done field-wise, because `ShippingOption` carries no version
  token in the contract at all.
- README line ~734 and the CHANGELOG currently SAY the deactivate payload carries the rules. Both
  have to become true again.

**(2) Bound confirmation** (the manager's decision), recomputed in the action exactly like #968:
`free_over_subtotal` when it is set or lowered (always for 0), and `live` toggled either way.
Nothing for `min_subtotal` or the weight.

**Cheap nits:** strict weight parse (`Number()` takes `1e3`, ` 12 `, `0x10`); the new fields added
to the error-field list; the live checkbox flagged in the form when there is no service.

**The one nit I did NOT implement as asked, and the manager has the reasoning: "refuse live +
manual".** Traced it, and it would
block a configuration that works. `shop()` resolves the provider from the STORE's
`settings.shipping.provider` — not the option's `carrier` — and the manual provider DOES return
rates, from its own `ManualCarrierConfig` price table (a base plus a charge per started kilogram),
with `carrier: config.carrier`, which defaults to `manual`. `sameCarrier` is a prefix match, so a
manual rate matches an option whose carrier is `manual`. On the default provider, `live` + `manual`
therefore gives weight-based pricing instead of the flat price — genuinely different, and the kind
of thing a merchant would want.

What IS true and worth saying: live pricing only ever asks the **store's** provider, so an option
whose `carrier` cannot match a rate from that provider silently falls back to its flat price. So
instead of a refusal, the card names the provider that will actually be asked and warns when the
option's carrier does not look like it could match. The settings page has both values already.

### Done (2026-11-29)

Built to the plan. Two things worth carrying forward:

- **The Deactivate button was the trap.** It sends the option "exactly as it is, apart from
  `is_active`" — and once `rules` was part of the payload, that payload had to carry the rules too,
  or deactivating an option would wipe its free-shipping threshold in the same click. The patch
  builder therefore takes `rules` as **optional**: a caller that does not edit rules passes none and
  the jsonb is untouched (the readiness quick create does the same). **When a column is replaced
  wholesale, every caller that sends it inherits the read-modify-write — including the ones that
  think they are only flipping a flag.**
- **The create payload now omits what only repeats a default** (`service: null`,
  `sales_channel_id: null`, `rules: {}`), because every property sent is one the audit records as
  set — while an UPDATE keeps an explicit `null`, since that is how a service or channel is cleared.
  Two existing tests failed when I first sent the nulls, and they were right: they encoded the lean
  payload on purpose.

The new guard (`test/shipping-option-rules-drift.test.ts`, 7) pins the READER of every claim the
form makes, including that **no fifth key** exists in `parseRules` — written that way because of the
`shipping.services` lesson: a pin on a consumer proves nothing about the path from the field to it.

### The plan

1. `lib/shipping-options`: add `carrier`, `service`, `sales_channel_id` and the four rules keys to
   the schemas and `SHIPPING_OPTION_FIELDS`; extend `ShippingOptionCurrent` / `ShippingOptionPatch`;
   `toShippingOptionPatch` **merges** rules over the option's current object and sends `rules` only
   when one of the four changed; a pure `live ⇒ service` check both the form and the action use.
2. The action validates server-side and refuses `live` without a `service` — the form is the
   convenience, the action is the check.
3. The form: the new inputs, the three numbers with "not set = no threshold" (never `0`, which IS a
   threshold), `live` as a checkbox whose hint says it needs a service and what happens without one.
4. Tests: the patch builder preserving unknown `rules` keys, only-changed, the live refusal in the
   action, thresholds read and shown in the option's currency.
5. A guard test pinning what the card claims: `parseRules`' four keys, `live === true`,
   `nonNegativeInt`, and the `rules = CASE WHEN ... jsonb` replace.
6. README + CHANGELOG + this file; gates **including `pnpm --filter @platform/admin build`**; PR
   from main.

Research ran past the ~20-call budget before any code was written (reading, not building — the
recorded exception), and the plan above is what it bought.

## In progress — #758 · a dependency path for the 19 starter-synced packages (2026-11-10)

**APPROVED as written, BUILT, BLOCKED on one item, FIXED.** **PR #789**, branch
`brands/phase6-758` (from `origin/main` `3950dbbf`). "**Refs #758**" — the closing keyword is window
5's, in the PR that removes the 19 ignores, which goes **after** mine. Code-only, no machine.

### #789's BLOCK: my mask was too broad, and the reviewer's probe proved it

I masked a shared dependency's value **whatever it was**, so `"@platform/cms": "workspace:*"` could
be swapped for `git+https://…`, an `npm:` alias or a tarball URL and the assertion no longer
noticed — where the byte-exact comparison it replaced did, and **nothing else in CI** would. Fixed
by masking only when **both** sides are plain semver ranges (no `:`, no `/`), so every protocol value
stays byte-exact. Four new mutation rows, including the reverse direction (`workspace:` repointed at
a range). Reproduced the probe against the fix: with the git URL committed, "agrees with the merge
rules" now fails, where it passed before.

**The lesson to carry:** "ignore the version" is not the same predicate as "ignore the value of a
version key". I wrote the second and described the first. When a test deliberately stops looking at
something, write down the **shape** of what it may stop looking at.

**Two more review items, same push:** the PR body said the closing keyword "belongs to window 5's
PR" — and GitHub parsed the keyword out of that sentence (`closingIssuesReferences = [758]`), so
merging would have closed a live issue. Reworded, and never write that keyword next to an issue
number again, not even to say where it belongs. And the READMEs' step 3 still claimed the test fails
on a hand-edited version, which my own change had just made false.

Counts after the fix: A **865** / B **750** / C **672**. Acceptance (postcss `^8.5.6` → `^8.5.32` in
all three brands, manifests untouched, reverted after) green in both regimes — with **one
unreproducible brand A failure on one of three runs**, name never seen, matching #438's flake
pattern; recorded in the PR body rather than reported as two green runs.

**The diagnosis, verified in memory rather than argued.** A Dependabot PR is not red because the
manifest is stale. It is red because brand A's `test/sync-merge.test.ts:234` calls
`mergePackageJson(manifest, brand, manifest)` — manifest as **both** starter and previous-starter —
and the merge rule "the starter wins for a shared key" then reads the version out of the manifest
and demands the brand match it. Brand A and its manifest both say postcss `^8.5.6`; set the brand to
`^8.5.99` as Dependabot would and the merge returns `^8.5.6`.

**The fact the fix rests on:** `previousStarter` is used ONLY for key membership (`key in
previousStarter`). The merge never reads a manifest VALUE. The manifest's versions are authoritative
nowhere except in that one comparison.

**Proposed (all in my paths):** ignore the version string for a dependency key both the manifest and
the brand declare, keep everything else byte-exact; give **brands B and C the same test**, which
they have never had (only brand A has `test/sync-merge.test.ts` — #758's acceptance assumes an
invariant two brands lack); document the manual starter-bump procedure in each README. Version
authority stays with the live starter via `sync --check` (keys AND values, on demand, deliberately
not in CI — it reddened window 3's PRs twice).

**Checked, not asserted:** five mutations against the narrowed check and today's byte-exact one give
**identical** results — dropped synced dependency, changed synced script body and a reordered
dependency block all CAUGHT; a hand-added brand dependency and an edited `dev` port caught by
neither, because the merge keeps brand-only keys and `dev` is identity (the port is covered by the
next test asserting `dev` contains 3101). The narrowing opens no new hole.

### The simulation found a bug in my own test — run it, do not reason about it

My first version asserted **unconditionally** that the narrowed and byte-exact comparisons agree.
They only agree while the app's synced versions still match the manifest: with a Dependabot-shaped
bump in the tree the byte-exact comparison differs for **every** mutation, because the reverted
version alone is enough. Two cases per brand failed under the live simulation. The test now states
both regimes, and the second branch is exercised by the simulation. Had I shipped the fixture and
reasoned about the rest, that would have gone out.

**Acceptance, done live rather than as a fixture:** postcss `^8.5.6` → `^8.5.32` in all three
brands' `package.json`, manifests untouched, in the working tree and reverted after. **A 861 / B 746
/ C 668 both with the bump and committed.** I did not bump the starter's package.json — window 3's
file, and the three suites read only their own app, so its only role in a real Dependabot PR is the
lockfile, which these tests do not read.

Counts: A 854 → **861** (its committed-files block went from 3 tests to 10), B 736 → **746**,
C 658 → **668**.

**Needs from others:** window 5 removes the 19 starter-package `ignore` entries from
`.github/dependabot.yml` — *after* my change is on main, or the PRs stay red; nothing from window 3.
Rejected: a CI job pushing fix-up commits onto Dependabot branches (write creds on an unreviewed bot
branch), dropping versions from the manifest (`--check`'s drift report needs them), and a
`bump-starter-dep.mjs` as the primary path — **a script of mine cannot make a starter edit legal**;
bumping the starter on a `brands/` branch fails `check-ownership`, correctly.

## Done — #870 item 4 PR A, customers list (2026-11-19); **PR B is next and NOT started**

**PR #945 MERGED** (`11b1f196`), branch `integration/admin-customers-list` from main `38bfa8c3`,
code commit `62f9e6cc`. #933 (order history) merged before it, so the #921 entry is in this file
too. Admin suite at the merged head **1605 / 87 files**; lint, format:check, typecheck 30/30 and
ownership green.

### State at the stop (owner finished for the day, 2026-11-19)

**Next: #870 item 4 PR B, not started** — addresses (`listCustomerAddresses`), consents
(`listCustomerConsents`, already rendered on the detail page), group **assignment** through
`updateCustomer` (it accepts `customer_group_id`; the manager asked that its own permission check
be verified and that the core's audit row then show up in the customer Activity panel), and the
**HQ-only identity panel** (`getCustomerIdentity` from `Customer.identity_id` — `support` on
`organization:hq`, **ids only**, and a store admin gets 403, so the panel must read "HQ only"
rather than render an error). Then **PR C**: the GDPR export trail (`exportCustomer` 202 +
`listCustomerExports` + `getCustomerExport`, who requested and when, never the bundle) beside
erase, which stays `store_admin` behind its typed confirmation.

Standing constraints for both, from the manager: **no customer-list CSV** in this wave (a bulk PII
export needs its own decision — store_admin, audited, with a reason; if one is ever added: ids,
group, order counts and dates only), mask by relation, nothing cached client-side beyond
`ClientSafe`, no PII in logs, URLs or error messages, a Fable review per PR, and root
`pnpm format:check` before every push.

Also still parked, deliberately off every branch: the #896 follow-up on the local branch
**`wip/admin-history-entity-links`** (`22b769ef`) — `entityHref` plus the HQ › Audit page-size
picker and row→entity link. `git cherry-pick 22b769ef` resumes it.

**The privacy defect was already in the code, and reading the yaml is what found it.** "Orders by
this customer" linked `/orders?q=<email>`: a customer's email address in a URL, so in browser
history, in the referrer of whatever the orders page loads next, and in any log that records paths.
`listOrders` has taken an exact `customer_id` since 0.4.24 and nobody had switched to it.

**And the obvious fix was a trap.** `ORDER_FILTER_KEYS` did not include `customer_id`, and
`parseTableQuery` drops a key the page does not list — so the new link would have shown **every
order while looking filtered**, which is worse than the email it replaced. I caught it by checking
the filter keys before trusting my own link. **A URL parameter is only real if the page parses it.**
The orders list now also says when it is showing one customer, because a filtered list that looks
unfiltered is the same trap wearing a different hat.

**Said no to the CSV.** The manager's note and my own reading agree: a customer-list export is a
bulk extraction of emails, phones and addresses. PR A ships none, a test asserts none, and the
docstring says why — cheaper than arguing about it after somebody adds a button.

**CI caught what I should have: the e2e asserted the old href.** `store-admin.spec.ts:268` pinned
`?q=jane%40example.com`, so both e2e jobs failed on that single line (I read both logs: identical
spec, identical assertion, every unit suite green, and the kafkajs errors in the live-auth log are
an intentional consumer test). The spec now derives the customer id from the address it is on and
asserts the email appears in no encoding.

**This is the second time an e2e locator broke on my change** — #896 was a strict-mode text
collision from the Activity panel, this one an href assertion. The rule is therefore wider than I
first wrote it: **when a change alters anything a spec can assert — rendered text, an href, a role
name, a testid — grep `apps/*/e2e` before pushing.** Unit tests cannot see any of it. I grepped the
other specs this time: the only `q=` hits left are a product handle and a staff email rendered on
HQ › Roles, neither affected.

**A flake to pass on, not to fix:** `test/bi-v2-views.test.tsx` → "Copy link to this view" timed
out at 5 s in the full parallel run and passes 19/19 alone. Window 12's file, and nothing in my diff
touches BI. Re-ran the suite green and reported it rather than touching another window's test.

## In progress — #870 item 7 PR B, shipping and fulfilment settings (2026-11-25)

Branch `integration/admin-store-settings-shipping`, **stacked on PR A (#968)** — not from main as
the manager said, because PR B must move `shipping.*` and `fulfillment.*` out of
`NOT_EDITED_PATHS` into new cards, i.e. edit the file PR A creates. From main that file does not
exist, so "from main" would have meant re-creating A's work inside B. Flagged to the manager with
the reason; retarget when A merges.

**Scope settled (manager, 2026-11-26): the shipping-option fields are B2**, a separate PR after B,
so the Fable reviews stay small and the `live` ⇒ `service` guard gets its own look. B is the two
settings cards only.

### Done (2026-11-26): the two cards are built on A's rules

Admin suite **1794 / 98**; lint, typecheck 30/30, format:check, ownership green. The merge of A's
`2c68171f` and the rebuild are one commit, because the resolution WAS the rebuild: B's own
"empty integer means not set" branch became dead code under A's generic clear, and its tests still
passed a boolean confirmation.

### The plan that produced it, after merging A's review fixes in (2026-11-26)

A's head `2c68171f` is merged into this branch (README and the card form conflicted; A's rules won
and B's two kinds were re-applied on top, and B's integer-specific "empty means not set" branch
became dead code because A's clear is now generic). What remains:

1. a `defaultLabel` for all eleven new fields — **required** since A's review, and traced from
   `apps/core/src/modules/shipping/config.ts` / the fulfilment router, never guessed;
2. the three findings below, which change what the cards offer;
3. tests for `textList` / `countryMap` under the three-state rule, the drift guard extension, then
   CHANGELOG / README / this file, and one push.

### The #971 Fable BLOCK, and the one finding I should have made myself (2026-11-29)

Five items, all folded into one push. The one that matters:

**`shipping.services` is parsed by the core and read by nobody.** `carrierConfigFor` puts it in
`StoreCarrierConfig.services` and no consumer touches that field: `rate-shopping.ts` builds the
service list it shops from the store's `shipping_option` **ROWS**
(`rows.map((row) => row.service)`), and the `config.services` in `manual-provider.ts` is its own
`ManualCarrierConfig` — a different type with `zone` / `baseMinor` fields. I had traced the easypost
provider's `wanted.length > 0 && !wanted.includes(rate.service)` line, seen `services` narrowing
live rates, and concluded the setting did it. **The narrowing was real; the source was not the
setting.** My drift pin then "proved" the claim by pinning that same provider line, which says
nothing about where `request.services` comes from.

Lesson, and it is the second time this item has taught me a version of it: **trace a value from its
READER backwards to the field, not from the field forwards to something that looks like it.** A pin
on the consumer is worthless unless it also pins the path from the setting to that consumer — which
is exactly what the new pin does (`rate-shopping.ts`'s `rows.map` line, plus an assertion that the
file does NOT contain `config.services`).

Done: the path is in `NOT_EDITED_PATHS`, a stored value shows read-only on the card as "stored, but
has no effect today" with a pointer to the issue (rather than vanishing from the screen), issue
**#972** filed for window 8 with three options (make it narrow, delete it so a write 422s, or
document it as reserved), and the drift guard fails if the core starts reading it.

The other four: `fulfillment.routing.default` / `.countries` / `shipping.provider` /
`fulfillment.provider` joined CONFIRM_PATHS (a provider name nothing is registered under **falls
back** instead of failing, so a typo silently changes how every order ships); duplicate countries
refused in the form by name and in the action by upper-casing + collision check (the core's
`countryCodeMap` accepts either case, so `nl` beside `NL` would have stored one at random); and the
parcel wording corrected — a quote is `{ ...config.defaultParcel, weightG }`, so the cart's real
weight **overrides** the stored one and only the three dimensions are quoted for.

**Specialist gaps added to #870** rather than hidden: country codes are checked for shape, not
existence (`UK = wh-gb` stores and never fires, because the core keys on `GB`), and warehouse codes
are typed, unvalidated anywhere. Both need data or a contract this screen does not have.

### Three findings from the core, before writing the cards

- **`shipping.label_format` is an enum, not free text.** `labelFormatOf` accepts only `pdf`, `png`,
  `zpl` and **silently falls back to `pdf`** for anything else, so a free-text box would let someone
  type `PDF417` and see it accepted while the core ignores it. It becomes an enum.
- **`shipping.default_parcel` is all-or-nothing.** `parcelOf` returns `null` unless **all four** of
  length / width / height / weight are present and positive, and then the whole parcel falls back
  to 30×20×10 cm / 1000 g. So filling three boxes changes **nothing** — the worst kind of silent
  no-op. The card says so, and the action refuses a partial parcel rather than writing one.
- **Empty `services` / `carrier_account_ids` are not "none".** `services` is a **narrowing filter**:
  empty means every service the carrier returns is offered, and listing some keeps only those
  (`easypost-provider.ts` line ~272, and the manual provider the same way). Empty
  `carrier_account_ids` means no `carrier_accounts` key is sent, so EasyPost uses the account's own
  default. Both default labels say that, because "empty" reading as "nothing offered" is exactly
  backwards.

### What the research gave

`ShippingOptionPatch.rules` is `additionalProperties: true` — free-form again — and the keys are
documented in **window 8's README**, not the contract: `min_subtotal_minor`, `max_weight_g`,
`free_over_subtotal_minor`, `live`. And `live: true` **requires a `service`**, otherwise the option
opts into carrier pricing with nothing to match. That interaction is the guard worth building when
the option fields land. Third surface in a row where the shape lives in code rather than the
contract (settings, order audit payloads, these rules).

### A bug my own test found

An unset integer rendered as an empty box, my parser read `''` as `0`, and `0` failed the minimum —
so a card with **any** unset number could not be saved at all. Empty now means "not set", which the
core already treats as "keep my default", and for `support_refund_limit_minor` that is the only way
to express "no ceiling". Because that path is confirmed, the diff spells it out as
"€50.00 → not set" first. **The test I wrote to check a list round-trip is what caught it**, two
fields away from what it was testing — an argument for testing the card as a whole rather than each
parser in isolation.

### Two escaping traps, same family as before

`
` inside a Python heredoc collapsed into real newlines in the generated TS, giving unterminated
string literals; repaired by building the escape as `chr(92) + 'n'`. And a prettier reflow had
already broken a multi-line anchor, so I replaced that block **by line range** instead. Both are
the recorded rule again: for generated code, prefer line-range edits and build escapes explicitly.

## In progress — #870 item 7 PR A, store settings (2026-11-25)

**PR #968**, branch `integration/admin-store-settings`. Tax, Fraud, Refunds, Brand voice — eleven
settings paths. Fable's **BLOCK review fixed in one push** (see below), with `origin/main` merged in
the same push because #962 and #965 had landed and made the PR conflicting; the merge was clean and
`pnpm install` ran after it (merged lockfile). CONTRACT CHANGE **#967** filed for the settings
paths, issue **#969** for the refund limit's missing currency.
**PR B (shipping defaults, fulfilment routing, shipping-option carrier/service/channel/rules) is
next; WIP commit `c050bd2c` on `integration/admin-store-settings-shipping`, not pushed — and it
must be rebuilt on the "send only changed paths" rule from the start, because its `textList` /
`countryMap` fields have exactly the same absent-vs-empty trap.**

### The review's finding, which was a real defect: an absent setting is not an empty one

The first cut submitted **every field on the card**. An untouched, **absent** `fraud.providers`
therefore went out as `[]` — and the core reads an absent `providers` as **both checks run**
(`DEFAULT_FRAUD_SETTINGS`). So opening the Fraud card and pressing Save would have switched fraud
checking **off** on any store nobody had configured. The fix is three rules, and they generalise to
every settings form:

1. **send only the paths that differ** from what the page rendered (the footer says how many);
2. **show an absent path as "not set (default: …)"**, naming what the core does without it — traced
   from each owning module's reader, never guessed (absent `radar_highest` **refuses** the payment;
   absent `support_refund_limit_minor` is **no ceiling**);
3. **clearing a field deletes the path**, never `''` / `0` / `[]`.

A test then found a second bug behind the same confusion: an unset integer rendered as `''`, parsed
back as `0`, failed its own minimum — a card with any unset number could not be saved at all.
**Lesson: a form over optional server-side settings has three states, not two, and "the default" is
a value only the owning module can tell you.**

### The confirmation had to name what it confirmed

It was a bare `boolean`, so a confirmation for €500 could save €5,000. It is now the
`[{path, to}]` list the dialog showed, and the action refuses unless it matches the changes it
recomputes from the store it just re-read; an edit after the dialog opens withdraws it.
**Lesson: a confirmation flag proves someone clicked, not what they agreed to.**

### The one CI caught that no local gate would have (2026-11-26)

#968's first review-fix head went red on the live e2e, and the cause was mine and bad: the settings
page **500s in a production build**. `cardValues`, the pure helper the **server** component calls to
build each card's props, was exported from the `'use client'` form module. tsc was happy, all 1778
unit tests passed (they import the function directly), `next dev` ran it — and `next build` threw
"Attempted to call cardValues() from the server", taking the whole page down including the
General settings and API-key cards that had worked for weeks. The e2e caught it because the e2e is
the only gate that **builds for real** (which is exactly why the admin README insists on a
production build there).

**Lessons, both recorded as rules for me:**

- a function a server component CALLS must not live in a `'use client'` file — exporting a pure
  helper from a client module next to the component that uses it is the trap, and the fix is a pure
  module both sides import;
- **run `pnpm --filter @platform/admin build` before pushing anything that adds a page or moves a
  helper across the client boundary.** lint + typecheck + test cannot see this class of bug; a
  30-second build can. A guard test now pins the page's import list, but the build is the real gate.

### What the manager asked me to trace, and the answer

`support_refund_limit_minor` is compared in **no currency at all**: `refunds.ts` does
`input.amountMinor > input.limitMinor`, and its own error message prints the limit bare. So on an
order in another currency the ceiling is that many minor units of **that** currency. The card now
says this to every reader, since it changes what the number means; issue **#969** carries the four
options for fixing it in the core. **Lesson: when a number crosses a module boundary, find the
comparison, not the field.**

### The finding that shaped the PR

The manager's precondition was "tell me if the core merges settings shallowly". It is **worse**:
`updateStoreInTx` does `settings = $n` from `JSON.stringify(patch.settings)` — a **wholesale
replace**. A card sending only its own group would delete every other module's keys. The answer was
already in the repo, though: `store-payment.ts` (#825) had solved it for one key — re-read, merge,
send everything, plus an `updated_at` compare-and-refuse. **Looking for the pattern before asking
the question turned a blocker into a generalisation.**

### Where the path list lives, and the guard

`Store.settings` is `additionalProperties: true` in the contract: the real list is the core's
`STORE_SETTINGS_SHAPES`. So `fields.ts` mirrors it and `store-settings-drift.test.ts` reads the
core's file **as text** (no cross-app import) and fails **both** ways — a path we edit that the core
does not read, and a path the core reads that nobody here has decided about, which is the failure
mode a mirror actually has. It also pins the core's enums and bounds instead of a guess.

### Two of my own slips, both caught before the PR landed

- **I wrote a "History" link to an Activity panel the settings page did not have** — the exact
  mistake I had written a lesson about in `entity-links`. tsc caught it (a missing `Link` import),
  not my thinking. Added the `entity_type: 'store'` panel the link points at. **A link is a promise:
  check the target exists in the same breath as writing the href.**
- **An unescaped backtick in a `gh pr create --body` heredoc executed as a command**, so #968 went
  up with a mangled heading. Repaired with `gh pr edit --body-file`. **Long PR bodies go in a file
  written with the Write tool** — a rule I already had and skipped. Also learnt: Windows Python
  cannot open a `/c/...` git-bash path, so the repair script failed until I used `sed`.

## In progress — #921, the order's own history (2026-11-19)

**PR #933**, branch `integration/admin-order-history` from main `74d8c474` (code commit
`db236ec7`; head = this memory commit). #896 merged 11-17 and **#920** (order audit rows, the
REQUEST this screen filed as #887) merged 11-19.
Admin suite **1409 / 80 files**; lint, format:check, typecheck 30/30, ownership all green.

**Read the four writers, not the issue — and this time it mattered twice.** The issue and its
comment listed the fields; grepping `entityType: 'order'` gave the truth: `checkout/service.ts`
(`order.place`), `orders/service.ts` (`transition` for status_change / update / cancel, plus
`auditOrder` for ship / return), `orders/edits.ts` (the two line edits) and `returns/service.ts`
(`order.exchange_link`). Nine actions. Two things the field list could not have told me:

- **`lines` and `refund_ids` are ARRAYS.** `formatValue` refuses every object and array by design,
  so allow-listing them as asked would have printed nothing — the same dead-entry failure as
  `stock_movement.quantity` in #896, which is exactly the mistake I had already recorded. New
  `SHAPES` table: a reviewed `(entity_type, field)` may declare a summary written against the
  shape the core writes (`lines` → "2 lines, 3 units", `refund_ids` → "2 refunds"). Each renderer
  fails closed itself, prints no free text, and cannot put a field past the allow-list — a test
  walks `SHAPES` and asserts every field in it is also allow-listed.
- **`order.ship` writes `before: {}`.** The old code read that as "the value was none" and printed
  "lines: none → 2 lines", asserting the order had no lines before — which the row never said.
  "Absent from the body" and "recorded as null" are different facts and now render differently.
  This was only visible because a test asserted the exact `FieldChange`; a looser assertion would
  have shipped it.

**`reason` is withheld deliberately.** It is `order.cancel_reason`, free text somebody typed, and
the one field on an order where a customer's name or a complaint lands. Name-only until #922
decides; the manager set that and I pinned it with a test that plants a name in the reason and
asserts it reaches neither the change nor the row.

**The stale-dist trap cost me a detour.** `pnpm --filter @platform/admin typecheck` reported three
errors in `test/bi/**` about a `country` dimension, which looked like main being red. It is the
trap `apps/admin/CLAUDE.md` documents: running a package script directly needs the workspace
packages built first. The root `pnpm typecheck` goes through turbo, builds `@platform/contracts`
and passes 30/30. **Use the root gate; a filtered typecheck can report another window's code as
broken when it is only stale.** I nearly reported main as red on someone else's work.

**CHANGELOG appended at the END of `## Unreleased`,** not inserted at the top — the rule recorded
11-19 after #926 was skipped by the merge queue. The file has no release headings, so the end of
the file is the end of Unreleased.

### #933 Fable review: MERGE on the code, one prototype guard and four stale numbers (2026-11-19)

**The real finding: `Object.hasOwn`.** Both keys into my lookup tables come from the API. A row
with `entity_type: '__proto__'` made `SAFE_VALUE_FIELDS['__proto__']` return `Object.prototype`,
which has no `.includes` — so the panel would have **thrown** instead of redacting. And
`SHAPES['order']['toString']` is a function, so a field name borrowed from the prototype chain
would have been **called as a renderer**. Both lookups are now `Object.hasOwn`-guarded, and the
shape path requires `isSafeField` first so the allow-list stays the single gate. The lesson:
**a plain object literal used as a lookup is attacker-reachable the moment its key comes from
data** — every one of these tables takes `entity_type` and a field name straight off an audit row.

**And four statements that were false again** — the same failure mode as the #896 review, which I
had already written a lesson about: a CHANGELOG suite total (1407 vs 1409), the README's entity-type
counts (still 23/25 after #920 made them 24/26), `load.ts`'s docstring still saying nothing writes
an `entity_type: 'order'` row, and the panel's empty state telling an ORDER reader about "a
product's variants or its media". Three of the four were prose I wrote while describing work that
was itself correct.

So the numbers are no longer written by hand: the README now says how to check the filter against
the writers (grep both writer trees, compare the sets — 26 each way, verified), and the CHANGELOG
quotes the counts the test run printed rather than arithmetic. **If a number in prose cannot be
re-derived by a command, it will be wrong within two PRs.**

Suite after the fixes: **1495 / 82 files**.

**The append rule paid off within the hour.** #926 merged into main while this PR was open and
touched the same `apps/admin/CHANGELOG.md`; the merge came through **clean**, because my entry is
at the end of `## Unreleased` and theirs is not. Merged `origin/main` (`490b48aa`) in, no rebase,
no force-push; prettier wanted one blank line in the merged CHANGELOG, which is exactly what the
root `format:check`-before-push rule is for. Suite after the merge: **1491 / 82 files**.

Worth noting: #926 is window 4's permission-gap work, and it adds `(hq)/bi/_lib/gate.ts` and
`test/bi-route-gate.test.ts` — the BI route handlers I flagged to the manager after the #896
review, when the same screen-versus-handler hole turned up in my own export route. The report
travelled.

E2e: checked the order detail specs again for strict-mode collisions, since the page gained a
table. All of them are role-scoped (`getByRole('list', { name: 'Payments' })`,
`getByRole('table', { name: 'Order lines' })`, `getByTestId('order-status-meaning')`), and
"Order lines" is not a substring of "Activity on this order" — `getByRole`'s `name` matches a
substring by default, which is the trap #896 hit.

## In progress — #870 item 4, the bundle download (2026-11-25)

### #965 Fable review: BLOCK on two, then MERGE (2026-11-25)

**The finding I should have seen: the route echoed the upstream failure body.** Every non-410
failure forwarded `bundle.body` with the Admin API's own `content-type`. On a route whose success
case is one person's entire record, that hands the browser bytes the handler never looked at — an
upstream proxy's HTML error page under `text/html`, for instance. Now every failure becomes one of
our messages: 404 `not_found`, 401/403 `forbidden` with the status kept, everything else 502
`unavailable`. The test feeds it an HTML 404 and asserts neither the text nor the content type
crosses.

**The rule worth keeping: a proxy must decide what it says.** I had been thinking of the handler as
a conduit, and for the 200 that is right — stream it, never parse it. For a FAILURE it is the
opposite: the handler owns the message, because an error body is attacker-influenced in a way the
success body is not.

**And `bundle.ts` had no test at all,** which is how the dead `status === 0` branch survived: the
module answers 503 on a throw and never 0, so the route's check could never fire. Nine tests now
pin the request itself — URL from the three encoded ids, token in an **Authorization header and
never in the URL**, `cache: 'no-store'`, body read as text and unparsed, throw → 503. **The module
that holds the credential was the one without a test**, which is the wrong way round.

Folded in: `redirect: 'error'` (a 3xx would otherwise be followed **with the Authorization header
attached**), `nosniff` everywhere, `getCustomerExport` in `CUSTOMER_PERMISSIONS` — the only entry
guarding a route rather than a server action, so the exhaustiveness test names it in `ROUTE_ONLY`
instead of being loosened — and a `support` reader asserted to have no path to a bundle by href,
not merely by the panel being absent.


**PR #965**, branch `integration/admin-customers-download` (code commit `e7e9e177`; head = this
memory commit). **Stacked on #962**, which is itself Fable-approved and retargeted to main —
retarget this one when #962 merges. Admin suite **1750 / 95**; lint, format:check, typecheck 30/30,
ownership green.

The manager's decision after #962: a subject-access request cannot be answered without the bundle,
so `store_admin` may download one. `GET /{storeId}/customers/{customerId}/exports/{exportId}`
resolves the principal and requires `store_admin` **before any fetch**; the bundle is read as text
by `src/lib/customers/bundle.ts` and streamed as an attachment, never parsed, rendered or logged;
410 becomes `export_expired`. `mayAdministerCustomer` now lives in `customers/permissions.ts` so
the page and the route share one predicate.

### Three things worth keeping

**A test I inverted on purpose.** #962 asserted "no download link or button anywhere". That was
true of #962 and false here. I replaced it with assertions about **where** a bundle may be reached
from (ready rows only, never pending or purged) rather than deleting it — a test that contradicts a
new decision should be rewritten to pin the new rule, and the PR body says which assertion changed
and why.

**The stale docstring I wrote myself.** `admin.ts` said nothing in this app could pull the bundle
"until someone decides it should". Someone did, a day later. Any sentence of the form "nothing does
X yet" is a dated claim, and the third review-caught false statement in this stretch was exactly
this shape. Corrected in the same commit — and the lesson generalises: **do not write "not yet" in
a docstring; describe what the code does.**

**The manager's nit was a real defect, not polish.** `ExportControl`'s `scheduled` was client state
only, so a reload re-armed "Request export" while the core was still building a bundle — a store
admin could queue several copies of one person's data by accident. The flag now comes from the
trail's status. Worth remembering: **any "already done" state held only in a component dies at the
next reload**; if it guards something that costs money or copies data, it has to come from the
server's own record.

### A process slip of mine, recorded so it does not repeat

One edit script asserted five anchors and wrote the file only at the end; the fifth assertion
failed, so **the first four edits silently did not land** — and two tests then failed for what
looked like a logic reason. I debugged the symptom before checking whether the write had happened.
**When a test fails right after a scripted multi-edit, verify the file changed before reading the
failure.** Write per-edit or check the diff.

## In progress — #870 item 4 PR C, the GDPR export trail (2026-11-25)

**PR #962**, branch `integration/admin-customers-export` (code commit `4890c7da`; head = this
memory commit). **Stacked on PR B (#958)**, base `integration/admin-customers-detail` — not main:
the panel goes on the page B rewrites, so building it on main would have guaranteed a `page.tsx`
conflict. Retarget to main once B merges. Admin suite **1732 / 94** at `--maxWorkers=2`; lint,
format:check, typecheck 30/30, ownership green. Item 4 is now complete pending review.

**The contract contradicted the plan, and reading it was the whole job.** The plan (and the
manager's note) said the trail shows who asked and when, "never the bundle" — and listed
`getCustomerExport` among the operations to use. But that operation's 200 **is** the bundle:
"Downloads one ready export bundle … as an attachment", 410 when expired. So "use
getCustomerExport" and "never the bundle" cannot both hold. I shipped the trail, did **not wrap**
`getCustomerExport` at all, asserted in a test that no download link or button exists, and put the
choice in the PR body with the 60-line route-handler shape if they want it. **A plan that names an
operation is not a decision about what that operation does.**

**Found my own inconsistency mid-build.** I had the export panel call `listUsers` (owner on
organization:hq) whenever the trail loaded — a certain 403 for the store admin who is the panel's
main reader, which is exactly the "don't ask what will be refused" rule I had just applied to the
identity panel one PR earlier. Gated it on `owner`.

**A test that told me something true instead of what I expected.** My first assertion was
"`listUsers` is never called for a store admin". It failed: `loadActivity` (#896) calls it
unconditionally and survives the refusal by design. So every non-owner pays one refused request per
detail page view. Gating that needs the principal threaded into `loadActivity` and four pages — out
of this PR's scope — so the test now asserts the exact count (1, from the activity loader, none
from the trail) and names the cause. **When a count assertion fails, read it before weakening it:
it was describing the page, not my code.**

Stacking also meant two mock gaps of my own making: `customers-detail` and `customers-list` mock
`@/lib/api/admin` wholesale, so each new operation the page reads must be added there or every test
rendering that page throws. Second time this bit me; it is the cost of whole-module API mocks.

## In progress — #870 item 4 PR B, customer detail (2026-11-25)

**PR #958**, branch `integration/admin-customers-detail` from main `f47683d7` (code commit
`f1ce54e2`; head = this memory commit). PR A merged as #945; **PR C (GDPR export beside erase) is
next and not started**. Admin suite **1716 / 93 files**, lint, format:check, typecheck 30/30,
ownership green.

Built: addresses (server-rendered, no projection of an `Address` exists at all), the consent
**ledger** beside the current-state table, cross-brand identity (HQ-only, ids-only, never called
for a reader the contract would refuse), and a group **select** in place of a uuid text box.

**Verified instead of adding:** `updateCustomerAction` already re-checks
`refuseUnlessPermitted('updateCustomer', storeId)`, so group assignment inherits a real
server-side check. The manager asked me to confirm it; confirming beat writing a second one.

**The privacy property I could actually test.** The identity answer is ids, and naming a sibling
would cost one `getCustomer` per store behind that store's own `support`. So the test asserts the
page makes **exactly one** `getCustomer` call — a count assertion is a better guard here than any
string assertion, because it fails the moment someone "improves" the panel by resolving names.

### A red suite that was the laptop, not the code — and how I established that

Two full runs on this commit failed, 53 tests then 22, and **every failure was
`Test timed out in 5000ms`** (90 then 36 timeout lines) across files this branch does not touch: BI,
bulk capture, catalog attributes, copy drafts, registry, onboarding, tax rates. No customers file
ever failed. Docker's 15 containers came up during the first run. Re-running the identical commit
with `npx vitest run --maxWorkers=2` gave **1716/1716**.

**The method, which is the keeper:** classify the failures before believing them. All-timeouts,
spread across unrelated files, with my own files green, is a load signature, not a breakage. Same
commit + fewer workers = green proves it in one command. I did **not** raise the vitest timeout to
make my run look green — that is a repo-wide decision, and patching it for my own convenience
would have hidden the real finding: the admin suite's default 5 s does not survive a stack boot on
this machine. Reported to the manager as a decision for them (raise the default, or do not start
suites during a boot).

Earlier in the day I also declined to run `fga:seed` when the manager said Docker was back: PR B is
hermetic, so seeding would have been a write to the shared OpenFGA store for no reason.

## In progress — #870 wave 1 item 3, admin history (2026-11-13)

### The e2e my own panel broke, and why unit gates could not see it (2026-11-17)

The manager read the fix at `3404cdc7` and merged on the code; one thing remained: **"admin e2e
against the core (advisory)" failed on every #896 head and passed on main.** Not a flake and not
the core — `catalog-core.spec.ts` line 50 did `page.getByText('draft', { exact: true })`, and my
Activity panel renders audit VALUES, so the `product.create` row prints `status: none → draft`
right under the badge. Two matches, Playwright strict mode, fail. Line 65 (`'published'`) would
have failed next for the same reason: the `product.publish` row prints it in its before → after.

**Fix:** `data-testid="product-status"` on the badge in `publish-controls.tsx`, and the two spec
lines scoped to it with `toHaveText`. `data-testid` is already this repo's convention for exactly
this (BI, onboarding, the order panels).

**Checked every other admin e2e spec for the same collision** — the manager asked, and it was the
right question. Only those two lines. Everything else that reads a product / customer / promotion /
order detail page is role-scoped (`getByRole('cell' | 'heading' | 'link' | 'button')`) or scoped to
a table named exactly, and no unnamed `getByRole('table')` or page-wide `getByRole('row')` count
runs on a page that now carries a panel. `getByRole`'s `name` is a case-insensitive SUBSTRING by
default, so I checked that too: "Payments" does not occur in "Payment activity on this order".

**The lesson, which is bigger than the locator.** A panel that renders another entity's field
values makes every page-wide text locator on that page ambiguous. Unit tests cannot see it — mine
were green on all three heads — because the collision only exists in the assembled page under
strict-mode matching. **Adding a panel to an existing page means re-reading that page's e2e
locators.** `test/catalog-refusals.test.tsx` now encodes it: it renders the badge and the panel
together, asserts a page-wide exact locator WOULD match more than one element, and asserts the
handle resolves to exactly one.

**One design fix fell out of it.** The guard test could not even import the panel: `activity-panel`
took `ACTIVITY_PAGE_SIZE` and `ActivityData` from `load.ts`, which imports the `server-only` API
client — so a presentational component dragged the whole server module into any test or client
bundle that touched it. Both now live in the pure `projection.ts` and `load.ts` re-exports them.
Mocking `server-only` in the test would have hidden that.

**I did not run the e2e, and that was the instruction's own branch.** `E2E_API=core` on
`catalog-core.spec.ts` **creates real products** in the shared database, and `fga:seed` writes the
shared OpenFGA store — both are shared-data writes, which need the owner in session, not a manager
OK. The hermetic Prism run would prove nothing here: `catalog-core.spec.ts` only runs with
`E2E_API=core`. So: unit gates, and said so.

Gates: lint ✅, format:check ✅, typecheck 30/30 ✅, ownership ✅, admin suite **1269 / 73 files**.


### Fable review on #896: BLOCK — one real security hole and four false statements (2026-11-16)

Head after the fix: see the push below. Branch `integration/admin-history`, one push, gates green.

**The hole, and it was mine to see.** `/audit/export` called the Admin API with **no gate of its
own**. The page is owner-only through `HqSectionGuard`, but a **route handler is not a screen**: the
guard component never runs for a URL typed into the address bar, and `listAuditLog` is only `viewer`
on a store — so a store-scoped staff user could have downloaded their stores' whole audit log as a
CSV. Worse, my own PR body argued the gate "only decides who is offered the screen", which is true
of a page and false of a handler that returns data. The handler now runs `loadPrincipal()` plus the
same `visibleHqSections` predicate from the same catalogue entry: 401 with no session, a failed
`/admin/me` forwarded as it is (a fail-closed 503 stays 503), 403 without the relation, and the API
is not reached in any of those cases. 13 tests, including a 403 for all six non-owner roles.

**The rule: whenever a screen's data is also reachable as a route handler, the handler needs the
screen's gate written out again.** A guard component cannot reach it. Worth checking the BI export
routes against this too — not mine, but the same shape.

**I had also missed an entire audit writer.** `packages/auth-sdk/src/audit/write.ts` (`audit`)
writes next to the core's `writeAudit`, and it is where **`role_assignment`** and **`staff_user`**
come from — the role grants and revokes, the rows an owner is most likely to open this screen for.
Plus `customer_address` missed inside the core. So the filter offered **22** of **25** types and
silently hid who-granted-whom. The reviewer's count (25) was right and mine (23) was the core's
share. **One grep of one module is not "every writer"** — grep the repo for the INSERT, not for the
helper I happened to find first.

**A dead allow-list entry.** `stock_movement` allow-listed `quantity`; `inventory/service.ts`
writes **`delta`**. So the fail-closed rule worked exactly as designed and withheld the one number
a reader wants. An allow-list entry nobody checked against the writer is not a safe default, it is
a silent blank.

**Four statements that read as facts and were not:** the audit table claimed its columns were
"exactly" the CSV's (the file also carries ids, the actor type and the request id); an empty panel
promised "every admin change to this X is recorded here" (a product's variants and media are
recorded under their own ids, and an order has no rows at all); the entity-type list and its
counts; and the `quantity` comment. All four now say what is true. The lesson is narrower than
"be careful": **a sentence on a screen is an assertion, and nothing tests it.** Three of these four
were in text I wrote while describing work I had just done correctly.

Suite after the fix: **1268 passed / 73 files**.


### Merged main into the branch for the Fable review (2026-11-16, manager session fourteen)

Session thirteen's stop order is superseded; **manager session fourteen** replaced it. One task:
#896 conflicted with main since **#879** (window 3's #870 wave 1 item 1, stock movements in HQ ›
Warehouse). Merged `origin/main` (`c2af9b9f`) in — no rebase, no force-push — merge commit
`dc00eec6`, parents `51fb6ad7` + `c2af9b9f`.

**The only conflict was `apps/admin/CHANGELOG.md`**, and it was additive: two `### Added` sections
under the same `## Unreleased`. Kept both, main's landed item-1 entry first so the diff against main
stays an append. `apps/admin/README.md` auto-merged. Nothing collided semantically: #879 touched the
warehouse and inventory screens, `src/lib/api/admin.ts` and its own tests, while `sections.ts`,
`navigation.test.ts` and `role-access.test.ts` — the files my work touches — were untouched by it.

Gates after the merge: lint ✅, format:check ✅, typecheck 30/30 ✅, ownership ✅, admin suite
**1251 passed / 72 files** (1189 mine + #879's).

**I did not run `fga:seed`,** which the manager's message asked for. The admin unit suite is
hermetic (Vitest with the API module mocked) and needs no OpenFGA, and seeding writes to the stack
**every window shares** — the recorded rule is that a shared-stack write needs the owner in session,
not a manager OK. Nothing in this task needed it, so the right move was to skip it rather than ask.

### The follow-up is parked on a side branch, NOT in the PR

Manager thirteen's decision (5) asked for two more things on HQ › Audit — a **page-size picker**
and **a link from each row to the entity it concerns** — plus two named tests (an unlisted field in
`before`/`after` renders as a NAME; `store.update` never prints `psp_account_id` or `settings`).

`src/lib/audit/entity-links.ts`, the pure `entityHref` map, written but unwired and untested, lives
on the local branch **`wip/admin-history-entity-links`** (commit `22b769ef`). It is deliberately
**not** on `integration/admin-history`: #896 goes to a Fable review, and handing a reviewer an
unused module is worse than handing them nothing. Nothing was lost and no history was rewritten —
the commit was never pushed, so pointing a branch at it and resetting the reviewed branch back to
`51fb6ad7` was not a force-push.

To resume: `git cherry-pick 22b769ef`, then wire `entityHref` into `ActivityRows` behind a
`showEntity` prop — HQ view only, linked when non-null, the short id as plain text otherwise,
because a link to a route that does not exist is worse than no link — add the `limit` select
(25 / 50 / 100; `parseAuditQuery` already reads and caps it at 100), write the two tests, then the
gates, CHANGELOG/README lines under the existing #870 heading, and push.


**PR #896**, branch `integration/admin-history` from main `62c13ee7` (code commit `0221813e`;
head = this memory commit). **This is an ADMIN task, not a brands one**: the owner's new standard
for the dashboard (#870) found window 4 to be the bottleneck, so the manager handed me an item on
an **integration branch** — `integration/*` may write anywhere, a `brands/` prefix would fail the
ownership job. The #846 + #806 re-sync before it: PR #849 MERGED.

Built: an "Activity" panel on the product, customer and promotion detail pages, "Payment activity"
on an order, an owner-only HQ › Audit view with filters / paging / CSV. Admin suite **1189** (was
1155). Issues filed: **#887**, **#889**, **#891**.

### Read the data before designing the screen — it changed the task

The manager's brief named four detail pages. Grepping all **54 `writeAudit` call sites** in the core
first showed **23 entity types and no `order`** (23 is the core's share; the real total is 25 — see
the review entry above, which is where that mistake is recorded): nothing writes `entity_type: 'order'` — not
placement, not the status machine, not cancel, not the line-item edits. A "History" panel on the
order page keyed the way the API allows would have been **permanently empty**, and an owner reads an
empty history as "nobody changed it". So the order page shows its PAYMENTS' rows under the honest
heading "Payment activity" (REQUEST #887 for the real rows).

Two more facts only the grep gave: a product's variants and media are their own entity types under
their own ids while `listAuditLog` takes ONE `entity_id` (CONTRACT CHANGE #889), and actor names
come from `listUsers`, which is **`owner` on `organization:hq`** — so for a store admin the lookup
403s and the panel degrades to "Unknown staff (ab12cd34)" rather than vanishing (REQUEST #891).

**The rule: for a screen over someone else's data, read every writer before designing the reader.**

### The redaction rule is the reviewable part

`listAuditLog` returns `before`/`after` as RAW JSON (`additionalProperties: true`). The core is
disciplined today — `customers/admin.ts` "never a name, a phone or an email", `payments/capture.ts`
"ids and amounts only", the API key row "never the plain key or its hash" — but the admin must not
DEPEND on that: one new `writeAudit` call changes what the screen renders without touching the
admin, and `store.update` already writes the whole `Store` with `psp_account_id` and `settings`.

So: allow-list per `(entity_type, field)`, a deny pattern that wins even over the allow-list, a
nested object never rendered, unknown entity type = names only. `AuditRow` has no `before`/`after`
**by construction**, so nothing unreviewed can reach a client component or the CSV. The test plants
a marker inside a body and asserts it reaches neither.

### Two engineering notes to keep

- **An async child component breaks the admin's screen tests.** The first version had
  `<ActivityPanel>` fetch its own data; four existing page tests then rendered an empty `<div/>`,
  because `render(await Page(...))` cannot resolve an async child. The panels are now synchronous
  and the page awaits `loadActivity` — which is the better shape anyway (the data belongs to the
  page). Worth remembering before adding any self-fetching component to this app.
- **The CSV neutralises a leading `=`, `+`, `-` or `@`.** An audit log carries text somebody typed;
  a CSV export is how that becomes a formula in someone else's spreadsheet.

## In progress — the batched A–D re-sync for #846 + #806 (2026-11-13)

**PR #849**, branch `brands/phase6-resync-846-806` from main `78c69dd9` (code commit `aae544a0`;
head = this memory commit). The batch the manager queued behind #847: window 3's **#846** (blank
Store API strings, starter 0.16.5) and **#806** (`@types/node ^22`). #847 MERGED (`4676ea8e`),
#806 MERGED (`9aaab6bc`), #846 MERGED (`18f7ff41`).

- Four brands, identical counts: **254 copied, 1 merged, 10 preserved, 4 excluded**; starter 0.16.4
  → 0.16.5; `sync --check` current ×4; **no preserved file drifted**.
- Suites: A **1006**, B **906**, C **815**, D **803** — each **+23**, all from the two synced test
  files (`display-text` 10, `blank-strings-render` 13).
- **#806 was already in the brands' `package.json`**, so the merged `package.json` came out
  byte-unchanged in all four and the only thing this re-sync moved for it is
  `scripts/starter-manifest.json`, which still recorded `^20.19.0`. I checked that rather than
  writing "took the bump".

### I ran the manager's blob compare myself this time

Last time the manager's verification (A/B/C 13 of 15 byte-identical, D 10 of 12) was a better check
than anything I ran. So this PR states it from my side and says how it was measured: per brand
**19 of 20 changed files are byte-identical to a starter file** — the 18 synced ones against their
`apps/storefront-starter` counterparts, plus `scripts/starter-manifest.json` against the starter's
own `package.json`, which is what the manifest is. The 20th is the brand's own `CHANGELOG.md`.
`git hash-object` on both sides, not a diff read by eye. Same four numbers in every brand, which is
itself the signal: a brand that drifted would not land on 19.

### The brand D fixture the manager asked for already existed

Asked: *if a brand D unit fixture can cheaply assert blank subtitle → no empty paragraph, add it.*
It is already there and **synced**, not brand-owned: window 3 wrote
`test/blank-strings-render.test.ts` **as the brand D sweep** — locale mocked to `ja-JP`, money in
`JPY`, the product titled `リネンのタオル`, first assertion a wizard-shaped product rendering with no
empty `<p>` and no `id="description"`. Adding a brand D copy would have duplicated it, so I added
nothing and said so rather than producing a test to look busy.

The one real gap, left for the manager: nothing binds brand D's own `perf/store.example.json`
(`default_country: 'JP'`) to the new checkout pre-fill — the four `checkoutCountry` cases use
literals. Cheap to add, but it guards a fixture rather than the app, so it is not mine to decide.

### Process

**The PR number cannot exist before the PR does.** The manager asked for Memory-10 with the number
in the same push; what is actually possible is one *reported* head that already contains it — push
the branch, open the PR, commit the memory, push, and only then report. The manager never sees a
head without the memory in it, which is the point of the rule. I also did not guess the number:
the last one was 847 and this PR came out **849**, not 848.

## In progress — the A–D re-sync for #838 + #840 (2026-11-13)

**PR #847** (code commit `adae3ad0`; head = this memory commit), branch
`brands/phase6-resync-838-840` from main `79914780`. Verified by the manager with a blob compare against the starter: A/B/C 13 of 15 changed files byte-identical, D 10 of 12, the rest being each brand's CHANGELOG and `starter-manifest.json`. **Node 22 (v22.23.5) is on the laptop
now**; `pnpm install --frozen-lockfile` was clean, no native rebuild drama. #843 MERGED
(`112758c1`, #829 closed), #840 MERGED (`79914780`), #838 before it.

- Four brands, identical counts: **251 copied, 1 merged, 10 preserved, 4 excluded**; starter 0.16.1
  → 0.16.4; `sync --check` current ×4; **no preserved file drifted** and **no dependency moved**.
- **`@types/node` deliberately NOT taken** — still `^20.19.0`. The Node-types move is #806's and
  gets its own small re-sync; the starter has not moved it yet either, so there was nothing to hold
  back, which I checked rather than assumed.
- Suites: A **983**, B **883**, C **792**, D **780** (each ~+30, all from the synced tests).
**Next re-syncs, to be batched by the manager:** window 3's **#846** (blank Store API
strings, in review) and **#806** (`@types/node ^22`). No action until he says.

- The two changes are both brand D's findings coming home: **#838** is the meta-description chain
  that stopped at an empty `subtitle` (`??` falls past `null`, not past `''`, and
  `product.description` was never read) — my REQUEST #837; **#840** is the fail-fast precondition
  half of **#830**, which is what turns a 180-second `locator.check` timeout into a named cause.

## In progress — #829, the generator writes a brand's three documents (2026-11-13)

**PR #843**, branch `brands/phase6-829-generated-docs` from main `ec55cb3e`. Code commit
`f2851827` plus the review fix on top. Around it: #841 MERGED (`2f530d59`), #834 closed, #838
MERGED (`0fc7476c`); #840 still pending, and the A–D re-sync waits for it.

### The review caught a claim I made without testing it

I wrote that a generated README "carries the markers, and a test asserts it". Markers alone are
**not enough**: `bundle-budget.mjs` in check mode compares the ROWS between them with the real
build's table (`checkReadme` — route + budget per row, never the size), so an **empty** block fails
with _"lists different routes or budgets"_ and the new brand's first perf leg is red anyway. I had
half-fixed the thing I was fixing, and the PR body said otherwise.

**The fix, and why copying is right rather than a shortcut:** the generator copies the TEMPLATE
brand's block verbatim. A new brand's routes are the starter's, which it has just synced, and its
budgets are `bundle-budget.json`, copied byte for byte — so the template's route+budget pairs
already _are_ the new brand's. Only the sizes are stale, and the check never looks at those.
Verified on a generated throwaway: 19 rows, route+budget pairs identical to the template's. The
fallback is named rather than hidden — with no block to copy, the run says so and `manualSteps`
carries the build + `--sync-readme` step.

**Same shape, second lesson:** "prettier-clean" had been proved once, by hand, on a throwaway
brand. That proves nothing about the next change to these templates, so all three documents are now
formatted with the repo's own prettier config inside a test and compared.

### A process note worth keeping

Patching this file through heredoc Python cost three failed attempts to escaping — backticks and em
dashes crossing bash → Python → JS template literals — and one blind fix-up replaced **41**
pre-existing escape sequences across the file and broke the module outright. Nothing reached a
commit: the module stopped parsing, I restored from HEAD and rebuilt by **splicing JS snippets
written with the Write tool and using Edit on text read from the file**. For a file this size,
Edit-on-read-text is the only sane route; a blind `replace` over escapes is not.
## In progress — #834, brand D's JPY money test (2026-11-13)

**PR #841** (code commit `49f67c63`; head = this memory commit), branch `brands/phase6-834-jpy-money`
from main `ec55cb3e`. **MERGED as `2f530d59`.** Brand D only, nine tests, no production code.

**Mutation-proved, not asserted** — the three regressions applied to the built formatter, suite
re-run each time: digits hard-coded to **2** CAUGHT, `amount_minor / 100` CAUGHT,
`amount_minor * 100` CAUGHT. `packages/ui/dist/components/price.js` is generated output and was
restored **byte-for-byte**, the harness comparing and reporting it; nothing outside
`apps/storefronts/brand-d` was ever dirty. **The technique is reusable: mutate `dist`, never another
window's source, and make the harness prove the restore.**

The assertion that does the real work is the cheap one: for JPY the rendering must have **no
fractional part at all**. The `19.80` / `198,000` string checks catch the two obvious directions; a
stray `toFixed(2)` leaves the magnitude right and only the no-fraction assertion sees it.

It also carries the D8 order's own figures — 1980 + 990 + 198 = 3168, tax **added** not included,
shipping untaxed — so breaking that arithmetic breaks a test that names order `848ec7e3`.

### Brand D run — closed

#821 merged as **`ec55cb3e`**; brand D is on main. #826, #827 and #828 closed on my generator
fixes. The manager read order `848ec7e3` in the dev database himself: JPY 1980 / 990 / 198 / 3168,
confirmed — and its **outbox events are unpublished with no accounting row**, so the ledger hop is
**#835** and not mine. Filed from the run's tail: **#837** (REQUEST to window 3 — the PDP meta
description falls past `null` but not past an empty subtitle, and never uses `product.description`;
6 seo-head failures on brand D, hidden in A/B/C by seeded subtitles) and **#830**'s sixth
precondition (product images).

**Queued, in order:** #829 (the generator emits README with the bundle-budget block, CHANGELOG and
CLAUDE.md) on its own branch from main, started now — **not** waiting for #841 to merge. Then the
A–D re-sync, which waits for BOTH #838 (PDP meta description) and #840 (fail-fast specs) so it
happens once; the manager says when.

## In progress — brand D, the D8 onboarding proving run (2026-11-12)

**No PR of my own.** My branch `brands/phase6-brand-d` (code commit `036dd733`, from `origin/main`
46439328) **lands in PR #821 via `integration/brand-d`** — the manager merges it there himself and
window 5 adds the Docker/bake/helm entries. The timing table goes in #821's body and on #731.

Clock: **13:45:39Z**, when window 4 opened the wizard. I lead and hold it.

- 13:51:03 — `new-brand.mjs`: **1 s**, 260 files. Typecheck clean; **749 passed / 3 skipped first
  try, no edits**.
- 14:05:53 — **the storefront serves brand D's store: `￥1,980` for `{amount_minor: 1980,
  currency: "JPY"}`**, no decimal yen anywhere. Nothing in the storefront needed changing for a
  zero-decimal currency: `minorUnitDigits` asks CLDR.
- Issues filed with their cost: **#826** (the generator keeps the template's locale AND rewrites the
  comment to claim otherwise — 12 min, the largest single item), **#827** (the seeded publishable
  key cannot work for a wizard-created brand), **#828** (four undocumented env values, each failing
  separately). **I wrote "all three fixed in the generator" and that was wrong for #827** — at that
  point it was only documented, and the generator still wrote the dead key. #821's delta review
  caught it. The real fix is in now: `runtimeDefaults` emits the seeded key **only for a brand in
  `SEEDED_BRANDS`**, proved by a test that A/B/C keep theirs and a fourth brand gets none, and brand
  D's own two files no longer carry it. #826 and #828 were fixed as claimed.
- `localeMismatch` no longer claims a new brand's e2e "does not run against this brand": #783/#793/
  #797 fixed it and brand D proved it the day it was generated (10 passed against a real core). Two
  tests that pinned the stale claim now pin the current one.
- Brand D's README/CHANGELOG/CLAUDE.md are **hand-written — the generator makes none of them**; the
  manager asked for that as its own issue.

### The thing this run is really for

**Four store-shaped preconditions, each visible only after the previous was satisfied**: purchasable
stock (#823), a payment method (#825, still open — `payment: {"methods": []}`), at least two listed
products, at least one product in a category. None is written down and nothing checks them. A store
can be ACTIVE and pass the admin's readiness panel while a brand's e2e suite cannot run against it.
Same shape as #809. One issue for the list is proposed; it spans window 4's panel and window 3's
specs, so not filed unilaterally.

**The key never touched git.** Brand D's real publishable key lived only in my scratchpad; I grepped
the staged diff for it before committing.

## In progress — brand C's catalogue currency (2026-11-11, machine used)

Branch `brands/phase6-brand-c-currency` from `origin/main` `ecce0702`. Brand C's
`scripts/e2e-store-mock.mjs` prices the catalogue in the store's own currency (read from
`perf/store.example.json`, never hard-coded), so the mocked world stops saying `Prices in USD` over
`€19.99`. Three baselines re-taken (`plp`, `pdp`, `plp-card`), reviewed; the other five hold no
price and are byte-identical.

### THE FINDING, and it undercuts the reason the task was asked for

**The visual suite cannot catch a currency change even with the catalogue in the right currency.**
Measured at zero tolerance against the committed baseline: `€` → `$` on the PLP card is **37
pixels**, and the element tolerance `maxDiffPixelRatio: 0.002` allows about **111** on that image.
A full-page shot dilutes it further. #781 chose those numbers against a heading weight and a
typeface swap, both far larger; one glyph sits below them by design. So `--update-snapshots`
**did not rewrite the files** — it saw a match — and they had to be deleted and re-taken.

So the overlay is still worth having (the pages agree with themselves and nobody is misled by the
images), but it does NOT make the baselines guard currency. `test/brand-money.test.ts` does, in
three cheap unit assertions, and that is where this brand's currency is now pinned (#810 is the
platform's EUR-fallback removal).

### Two traps hit on the way, both the same shape

1. **A stale Prism held the port.** My new mock exited with `EADDRINUSE` in the background while the
   OLD one kept answering — so a baseline re-take ran against the previous currency, passed, and
   proved nothing. The script now checks the port first and refuses with an explanation. **If a
   re-take produces no diff, suspect the backend before believing the pixels.**
2. **Next's `fetch-cache` survives between e2e runs** (`.next/cache/fetch-cache`), so a changed mock
   payload can still be served from disk. Clearing it is part of changing what the mock serves.

## In progress — the #793 re-sync + brand C's first baselines (2026-11-11)

**PR #807**, head/code **`ef4b18ec`**, branch `brands/phase6-resync-793` from `origin/main`
`39ef9399`. Verdict **MERGE once green**. Machine used and freed. Owed: the README bundle tables
from this PR's own legs, **in the same commit as this Memory-10 entry** (the manager's requirement:
the memory record must not trail the PR).

- `route-handlers.ts` + tests, the `KEYCLOAK_URL` boot check, `ZoneBoundary` without
  `stopPropagation`, the zone-aware cart link. 249/1/10/4 per brand, `sync --check` clean, no
  dependency moved.
- **CSP e2e 6 passed per brand**, up from 3 passed / 1 skipped: the account/Keycloak test runs now
  the stack's host ports are back after the owner's Docker restart, plus #790's two cases.
- **Brand C has all eight baselines at last** — #797 is fixed in the starter and #793 makes the spec
  assert each page is the right page before shooting, so the "404 screenshots pass because a 404 is
  stable" failure is closed, not merely avoided. A and B unchanged; nothing re-baselined.
- **Brand C's baselines show `€` prices under a USD footer.** The mock serves this brand's STORE over
  the CONTRACT's catalogue (EUR-priced). It is the mock, not the brand — but it means those
  baselines **cannot guard currency formatting**. Recorded in brand C's README and CHANGELOG. The
  manager has offered a machine slot to overlay the catalogue currency and re-take; I asked first,
  because `overlayStoreExample` only replaces the single `getStore` example and a catalogue-wide
  substitution is a different, blunter change.
- `fga:seed` after the Docker restart reported **"0 written, 14 already present"** — not empty from
  this worktree, whatever it looked like elsewhere. It did write a new model and update this
  worktree's `.env` ids.

### Brand D (D8) — proposed by me, DECIDED by the manager 2026-11-11, not started

**Japan: JPY, ja-JP, ship JP**, with the font decision taken up front — **system font stack for the
proving run**, CJK subsetting becomes its own issue. The reason for Japan is the one path no seeded
brand touches: **JPY is zero-decimal**, so ¥1,980 is **1980** minor units where every brand so far
has two decimals. Acceptance item named by the manager: *¥1,980 = 1980 minor units end to end —
price, cart, order, the Stripe amount in test mode, the ledger.*

- **The clock starts when window 4 opens the wizard**, not at my generator run.
- **No customers-realm reimport**: a reimport DELETES the realm first (shared state, the owner's
  call). Window 5 adds brand D's client **additively** through the Keycloak admin API, scripted and
  idempotent, and also writes it into the realm file so a later reimport keeps it. **My proposal was
  wrong on this point** — I treated the reimport as the normal path because that is what
  ONBOARDING-GAPS §6 says; it is the destructive one.
- Owner items: the brand **name** and the **legal set**. The dev-stack run uses a clearly marked
  placeholder name and the generator's lawyer-required stubs; LAUNCH.md row 0.1 stays open.
- Order: window 4 (wizard: legal entity, store, key, activation) → window 5 (Keycloak client) → me
  (`new-brand.mjs` against the store's REAL code/currency/locales) → identity, content, gate → window
  5 (Dockerfile, bake target, helm values; `check-image-manifests.sh` stays quiet until the
  Dockerfile exists and then requires the bake target).
- Already checked and NOT a blocker: `cms/test/datasets.test.ts` has been a **superset** check since
  #521, so a wizard-created brand that is not in the seed does not break it.
- **Do not start.** The manager sequences it after #807 merges and after window 4's pre-flight list
  exists (referenced in Memory-4, present in no pushed ref), and will send one start message to 4, 5
  and me together.

## In progress — the #781 + #783 re-sync (machine used 2026-11-10)

**PR #800** — code `13ea828c`, then the owed commit below. Branch `brands/phase6-resync-781-783`
from `origin/main` `ac6d173e`. Verdict **MERGE once green** (Opus); the three red perf legs were the
README route table only, which the second commit fixes.

### What came out of it that the brief did not predict

1. **Brand C has NO visual baselines, and it is a starter bug: REQUEST #797.** The synced
   `visual.spec.ts` hard-codes `/en-GB`; brand C serves `en-US` only, so every path 404s. The suite
   does **not** error — it screenshots the "Page not found" page, the two element shots fail (no
   card, no button on a 404) and the full-page `home` shot **PASSES**, because a 404 is perfectly
   stable. I took three, looked at them, and deleted them. `e2e/support/locale.ts` already exists
   and `csp.spec.ts` uses it; the fix is `localePath('')` in the starter. **Lesson: a green visual
   baseline proves stability, not correctness — look at the PNG.**
2. **Brand A's three full pages passed at 0.0001 unchanged.** The tolerance went 20x tighter and
   #765's committed baselines still match; nothing was re-taken to make it green. Only the five
   element shots are new.
3. **Brand C's e2e could not run at all against `pnpm mock`** (the contract's store is brand A's,
   `en-GB`/`de-DE`): the server just repeats `warm-up N: page failed`. Fixed with a brand-owned
   `scripts/e2e-store-mock.mjs` that overlays `perf/store.example.json` using the same two functions
   `perf.mjs` has used since #447 — no new mechanism. Documented in brand C's README.
4. **The shared docker stack's port forwarding is dead** (mock-store on 4010 and Keycloak on 8180
   both time out from the host while the containers say `Up`; mock-store last served at 08:59). I
   did **not** restart anything — shared stack, needs an OK — and worked around it by running my own
   Prism on 4015/4018. **Those are still listening**: stopping a process was denied by the
   permission classifier, so whoever takes the machine next should know.
5. Two of brand A's own tests broke on the sync, both real: the layout now mounts `ZoneBoundary`
   (a client component — stubbed like `HydrationMarker`), and the route inventory demanded a slug
   for the new `[...rest]` catch-all, which by construction has none. The exclusion is a named
   `NOT_ADDRESSABLE` set **plus** a test that every entry really is a `notFound()` route, so it
   cannot swallow a real page later.

**The owed commit (done):** README bundle tables from this PR's own legs, now **19 routes** each
with `/[locale]/[...rest]/page` (125.3 / 125.1 / 125.1 kB). **The CSP middleware and `ZoneBoundary`
cost ~0.8 kB on every route** — PDP A 140.8 → **141.6** of 144, B and C 140.6 → **141.4**; every
route still inside its budget, no budget touched. Fetching a leg's log while the run is still in
progress: `gh run view --log` refuses ("logs will be available when it is complete"), but
`gh api repos/<owner>/<repo>/actions/jobs/<job_id>/logs` returns a finished job's log anyway.

Plus three review items: the `NOT_ADDRESSABLE` guard now rejects `return <Page/>` as well as
`return (`; brand B's example-store caveat is in its **README**, not only the CHANGELOG; and
`e2e-store-mock.mjs` removes its temp directory on exit, Ctrl-C included (verified: a SIGTERM stop
leaves no new `/tmp/brand-c-store-*`).

**Original brief, for the trail — was BLOCKED until #789 showed MERGED**: my sync-merge tests change in it, so the branch
`brands/phase6-resync-781-783` is cut from `origin/main` only after that. The manager merged
`origin/main` into `brands/phase6-758` itself (head **`e31539cc`**, #783 included) and queued it —
**do not push to that branch again.** #789's CI is re-running on that head; watch it for the
unidentified brand A failure I saw locally once.

**THE MACHINE IS MINE for this task.** Report PR + head + "machine free", then checks.

Per brand A, B, C:

1. `sync-from-starter` (starter 0.16.0 + 0.15.3): `csp.ts`, `middleware.ts`,
   `components/zone-boundary.tsx`, the localised `[locale]/[...rest]` 404 route, `SCRIPTS.md`,
   `e2e/visual.spec.ts`, `test/middleware-matcher.test.ts` all arrive; `next.config.mjs`,
   `playwright.config.ts`, `src/brand/**` and `e2e/__screenshots__/**` are preserved. `sync --check`
   clean ×3.
2. **Brand-owned scripts/embeds: none — audited before starting.** `next/script`, `<script`,
   `dangerouslySetInnerHTML`, `srcdoc`, inline handlers, `eval`, `new Function`: **zero hits** across
   `src/brand/**` and `cms/brand-*/**` in all three brands, so no brand needs rows of its own in
   `SCRIPTS.md`. (Committed content only; editor-side embeds are window 6's, REQUEST #784.) Brand
   A's #765 theme and fonts stay untouched.
3. CSP e2e on each brand's **production** build: zero violations on the starter spec's pages, the
   zone crossing both ways (cart → checkout gets the Stripe-only policy; "continue shopping" back
   gets the embed policy), and the `[...rest]` 404 answering **404**. The Stripe step skips without
   a TEST key — #783's own stated blind spot, not mine to close.
4. Visual baselines, per #781's hand-off: **brand A** takes the five element shots (`home-h1`,
   `plp-h1`, `plp-card`, `pdp-h1`, `pdp-button`) and its three full pages must pass at **0.0001**
   (#781 measured jitter at **0 px** over 15 runs, so a failure is real: investigate before
   re-baselining — the rail is unmasked with a 300 ms deadline, #790 territory). **B and C** take
   every baseline for the first time (`E2E_VISUAL=1 … --update-snapshots`). Review every PNG before
   committing.
5. README bundle tables from this PR's own perf legs, **including the new `[...rest]` row**;
   CHANGELOG lines per brand.
6. **`KEYCLOAK_URL` — already checked, and the answer has a wrinkle.** `form-action` now fails the
   request in production without it. Every storefront values file that exists sets it:
   `storefront-brand-{a,b,c}/values-{dev,staging}.yaml` → `https://auth.dev.example.com` /
   `https://auth.staging.example.com`. **There is no `values-prod.yaml` for any app in the repo** —
   dev and staging are all that exist, for all nine value sets — so there is nothing in-tree to
   confirm for production, and that file is `infra/helm/**`, window 5's. Say exactly this rather
   than "confirmed".

## Queue after #758 (manager, 2026-11-10)

- **#762 is DEAD, do not wait for it.** Window 3 measured `experimental.inlineCss` and it moved
  nothing beyond noise; closed as a known limit. **There is no next.config change for the brands.**
  (My earlier note that it would be a hand-applied per-brand change is moot.)
- **#739 stays OPEN** until two more normal-runner CI runs show brand A's **PLP** worst run inside
  2500. My PDP figures (2015/2012/2008/2006/2011) are recorded on it; the 3194 ms PLP outlier is the
  run whose CPU benchmark index came back 432 against ~2650.
- **#781 is MERGED:** the visual suite now lives in the **starter** (`e2e/visual.spec.ts`, full page
  at **0.0001** + element shots at **0.002**, no starter baselines committed). After the next sync
  brand A needs the **5 new element baselines** and its full pages re-checked at 0.0001; **B and C
  take every baseline for the first time**. Hand-off is in #781's body. **Needs the machine.**
- **#783** (window 3, in Fable review): storefront moves to a **nonce + 'strict-dynamic' CSP** —
  `csp.ts`, `middleware.ts`, a `[locale]/[...rest]` 404 route, `SCRIPTS.md` and tests, all **SYNCED**
  files. When it merges the manager gives me the machine for **ONE** re-sync covering #781 + #783
  with the brand e2e (csp spec + visual baselines). **Do not sync before that.**

## (kept for the trail) #728 is MERGED; idle until wave 2 (2026-11-06)

**Next, when the manager hands out wave 2: #739** — brand A's PDP LCP. See the Done entry above for
the CI numbers and for why I measured the wrong brand. Acceptance is **the worst run under budget**,
not the best, so #348's best-of-N is not available as a way out.

**This memory commit sits on `brands/phase6-728-resync`, whose PR is already merged** — carry it onto
wave 2's branch (`git cherry-pick`) as the #438 record had to be carried onto this one, or it never
reaches main.

## (the plan, kept for the trail) #728 · re-sync A/B/C for the #609 recommendation rails

Re-sync of all three brands onto `origin/main` to pick up #727 (`0391a388`). Window 3's pick-up list
is in the issue; what it actually cost:

- **The only preserved-file port was `next.config.mjs`**: `analyticsConsentMode(process.env)` plus
  its import, in all three. `sync --check` reported exactly that one file drifted in each brand, and
  is clean now. Everything else in the list arrived by sync.
- **No brand places the rail itself.** The criterion says a brand overriding the PDP or cart must —
  none of the three preserves a route file (checked `starter-preserved.json`, not assumed), so all
  three take the starter's pages with both placements. Verified: `RecommendationRail` x2 in each
  brand's PDP and cart, plus `recommendation-{rail,tracker}.tsx` and
  `src/lib/{recommendations.ts,analytics/consent-mode.mjs}`.
- **Brand C's own `en-US.json` was 50 keys behind** — 139 → 189. It is brand C's file, not the
  starter's, so no sync ever brings it keys: a month of starter growth (the `account` route group,
  48 keys) plus this task's `recommendations` (2). **Caught by my own
  `test/brand-locale.test.ts`** and by the starter's `i18n.test.ts`. That is the standing cost of a
  brand owning a catalogue, and the test is what makes it visible rather than silent fallback.
  Copied **verbatim on purpose**: brand C already said "delivery" (×9), "Postal code" and "Region",
  all inherited, so Americanising only the new keys would have the account form say "ZIP code" while
  checkout said "Postal code". LAUNCH 12.2 now carries the **13 concrete candidates** instead of a
  word count, for the owner's one review pass.
- **Neither new env is set, deliberately.** Nothing in the repo sets `ENGAGEMENT_CDP_CONSENT_MODE`
  or a per-store override, so the engagement side is on its `analytics` default and the storefront's
  default matches — **they already agree**. Setting it would invent a region policy that LAUNCH 8.1
  (still ⛔ for A and C) has not decided. **The coupling is recorded in all three LAUNCH files:**
  the day anyone sets `ENGAGEMENT_CDP_CONSENT_MODE_<STORE_CODE>=strict`,
  `STOREFRONT_ANALYTICS_CONSENT_MODE` must follow, or the browser keeps emitting events the CDP has
  been told to refuse and nothing says so.
- **LAUNCH 8.3** in all three, window 3's text verbatim. A had the row; B and C gained one so "8.3"
  means the same thing in all three — B's numbering jumps 8.1 → 8.3 and the note says why.

**Gate (sequential, per the flake rule): lint, format:check, typecheck 29/29, brand A 835 passed /
3 skipped, brand B 734, brand C 656, `sync --check` clean in all three.**

**PR #738** (code commit `4efd941`; head = this memory commit), `brands/phase6-728-resync` —>
`main`, "Closes #728". Pushed with `-u` (first push of the branch).

**The machine ran and is free.** Three production builds; every budgeted route within budget in all
three brands. The two routes the rails touch: cart **A 140.4 / B 140.2 / C 140.2 kB** (budget 145),
PDP **A 139.9 / B 139.7 / C 139.7 kB** (budget 144) — near-identical across brands, which is the
tell that no brand is placing anything of its own. Brand C still bakes **11 `/en-US`** routes and
zero `/en-GB`/`/de-DE`. Each README's budget block regenerated from these builds (the route list
gained `(account)/account/deleted`), and **`--verify` re-run AFTER prettier**, because prettier
reflows that table and `--verify` reads the route list and budget column out of it.

**ONE NUMBER TO WATCH.** Brand C's perf leg is green (`bundle budget PASS, Lighthouse PASS`) but its
**PDP LCP best run is 2202 ms against the 2500 ms budget**, worst 2370 ms — where brand C measured
**1716 ms** in #438. ~300 ms of headroom with a ~170 ms spread on this machine. Deliberately
unchanged: one laptop run cannot split the rails from a month of starter growth, and **#348's rule is
that the assertion takes the best of N**, so CI's numbers on CI hardware are the ones that count —
this PR produces them for all three brands. **Raising the budget to make room is the move #348
forbids.** If CI agrees it is thin, it wants its own issue, not a line in #728.

**Still to do:** The rails add JS to
the PDP and cart, so the budget is the one criterion here with real uncertainty. Then one push
(`-u`, first push of this branch), PR "Closes #728", two messages (PR up, checks finished), hold
pushes after.

### The setup trap that cost the first hour

`pnpm build --filter './packages/*'` is **not** "rebuild everything". `@platform/cms` lives in
**`cms/`**, not under `packages/`, so its `dist/` stayed a month stale and
`(0, resolveDataset) is not a function` failed **35 tests in the starter and 36-38 in every brand**.
It reads exactly like window 3 having shipped a broken starter. `pnpm --filter @platform/cms build`
fixed all of it at once. Sibling of [[pnpm install after lockfile merge]]: after switching branches,
a stale workspace `dist` looks like another window's broken code. **Diagnose by running the
STARTER's own suite first** — it failed identically, which located the cause outside the brands in
one step.



**NEXT, when this window is activated** (the manager's list, not started):

1. **Re-sync A/B/C for #451** (= `0ed6b7d`, window 3's #446): `route-origin`, `seo` and
   `cms-content` now take the locale from routing. **That unblocks the thing I could not do** — B
   and C can finally set `SUPPORTED_LOCALES` for vitest, so their unit suites test their own locale
   instead of the starter's. Brand C's own `test/brand-locale.test.ts` can then shrink to what the
   starter does not cover, and the four tests #446 named stop being a reason to leave the env alone.
2. **#412 — the LAUNCH.md gate rows.**

Order matters (trap 21): merge main, re-sync, **then** `pnpm install` without `--frozen-lockfile`.
And take the gate **sequentially**, one brand at a time (the flake pattern below).

## (the plan, kept for the trail) #438 · 3.2 Brand C by script

### STATE: steps 1, 2 and the generator are DONE and green. Nothing pushed.

**Now on `brands/phase3`** (merged `origin/main` `088d997`, then `brands/438` as `35844e2`), not on
the side branch. Commits: `1da91b6` generator, `07c78bc` memory, `1de15cb` content + the generator
move, `66e83c8` C's docs + gaps 13-19. **Still unpushed** — one push when the machine work is done.
Gate at `66e83c8`: lint, format:check, typecheck **23/23**, brand B **660 passed / 3 skipped**,
brand C **583 passed / 3 skipped**.

Gate on `brands/438`, all green together: `pnpm lint`, `pnpm format:check`, `pnpm typecheck`
(**23/23**), brand B **659 passed / 3 skipped**, brand C **583 passed / 3 skipped**,
`sync-from-starter --check` → "manifest is current".

`new-brand.mjs` works and all three refusals are verified (no args; missing `--jurisdiction`, naming
ONBOARDING-GAPS § 2; refusing to overwrite an existing brand). Brand C is generated and reviewed by
hand.

### THE FINDING — the one thing #438 was for

**Brand B proved nothing about cloning, because brand B's locale is one of the starter's.** The
starter serves `en-GB` and `de-DE`. Brand B sells `en-GB`, so every `en-GB` literal B inherited
happened to be right. **Brand C sells `en-US` and nothing inherited is right.** Measured by grep,
not guessed: **8 synced spec files, 43 `en-GB` occurrences**, plus
`scripts/e2e-server.mjs`'s warm-up and `lighthouserc.json`'s two collect URLs.

Three distinct consequences, and they need different answers:

1. **`lighthouserc.json`** (PRESERVED → the brand's) measured `/en-GB/products` — a URL brand C does
   not serve. A perf score computed over two 404s. **Fixed**: the file moved from
   `TEMPLATE_FILES.verbatim` to `substituted`, with a locale pair. `numberOfRuns: 5` and the 2500 ms
   LCP budget (#348) survive — tested. The port stays **3100 for every brand** because
   `scripts/perf.mjs` starts its own `next start --port ${PERF_PORT ?? 3100}`; that is not a bug.
2. **`scripts/e2e-server.mjs`** (SYNCED → window 3's) warms `/en-GB` before declaring the app ready,
   and its `timed()` returns null for any status >= 400. So the warm-up never succeeds and
   `warmUp()` **throws after 120 s — e2e fails before the first test, rather than failing a test**.
   Read from the code, **NOT yet run**: confirming it needs the machine. Do not claim it as measured.
3. **The 8 specs** (SYNCED) navigate to `/en-GB/…` and assert that URL back. Excluding them would
   **delete the suite rather than port it**, so they are left in place and reported. `localeMismatch`
   in the plan module names both files, both effects and the remedy.

**A REQUEST to window 3 is the real fix** (not filed yet — step 4): take the locale PREFIX from
`src/i18n/routing.ts`, which already reads `SUPPORTED_LOCALES`, in the synced specs and in the
warm-up path. #441 parts 1 and 3 are the same shape for the locale LIST and the address.

### THE FINDING THAT ACTUALLY STOPS THE APP — no message catalogue

The worst consequence of the locale gap is not a test, it is that **brand C could not render a single
page**. `src/i18n/request.ts` does

    messages: { ...(await import(`../../messages/${locale}.json`)).default, ... }

**unguarded** — the try/catch beside it covers only window 6's optional `content` catalogue. The
locale it resolves comes from `routing.locales`, i.e. `SUPPORTED_LOCALES`. So a brand that correctly
declares its own locale and ships no catalogue for it throws on **every page**, in dev, in
`next build` and in production. `messages/` holds only the starter's `en-GB.json` and `de-DE.json`.
Brand B sells `en-GB`, so it never met this.

**And the one test that should have caught it was vacuous.** `test/i18n.test.ts` has
`it('ships one per configured locale')` — which asserts the hard-coded set
`['de-DE.json', 'en-GB.json']` and never looks at the configured locales at all. In a brand app
vitest sets no `SUPPORTED_LOCALES`, so `routing.locales` falls back to the starter's default and the
brand's own locale is never mentioned. It passed on a brand C that could not render.

**Fixed, and the fix is proved:**

- `messageCatalogues(target)` in the plan module names the file to write and the starter catalogue to
  base it on — same language where there is one (`en-US` from `en-GB`), otherwise the starter's first
  locale with **`needsTranslation: true`**, because copying English into an `fr-FR` catalogue
  produces an app that renders and therefore reports nothing.
- The CLI writes it. **Verified on the real CLI path, not on fixtures** — a throwaway `brand-d`
  (`fr-FR`) really got `messages/fr-FR.json` and the UNTRANSLATED marker; a `--dry-run` `brand-e`
  wrote nothing. Both throwaways deleted. This mattered because the previous bug in this area
  (`readTemplateMeta` with no `locales`) passed every unit test and threw on the real path.
- Brand C's `messages/en-US.json`: 139 keys, same key set as `en-GB.json`, two strings Americanised
  ("was not authorised" → "authorized"). Those were the only two GB-flavoured strings in 139.
- `test/i18n.test.ts` is now **PRESERVED** for brand C (added to `PRESERVE` in its own
  `sync-from-starter.mjs` — note the three sync scripts are **not** starter-tracked, so that set is
  the brand's to edit; `vitest.config.ts` IS starter-tracked). Its hard-coded assertion now expects
  three catalogues, and a **new** test reads `SUPPORTED_LOCALES` out of `next.config.mjs` — where
  the brand really declares it — and fails if a catalogue is missing.
  **Proved by half-revert**: with `en-US.json` moved away the new test fails with
  "messages/en-US.json is missing — every page would throw". Not a claim.
- The sync's preserved-drift report flagged the new preservation on the next run, which is the
  mechanism working; `starter-preserved.json` now records it and `--check` is clean again.

The REQUEST to window 3 should cover this too: make that test derive its expected set from the
configured locales, after which brand C's preservation of the file can be dropped.

### THE SECOND FINDING — a substitution table cannot read prose

Rewriting `en-GB` → `en-US` everywhere produced **two false statements about the starter** in brand
C's generated files: that the starter defaults `SUPPORTED_LOCALES` to `'en-US,de-DE'`, and that
`seo-head.spec.ts` declares `['en-US', 'de-DE']`. Both false; both next to a file where the identical
rewrite was correct. A locale literal is **data** in `lighthouserc.json` and **prose** everywhere
else, and prose distinguishes "the locale this brand sells" (rewrite) from "the locale the starter
serves" (must not) — which a table cannot.

**Fixed**: `substitutions(template, target, file)` takes the file, and locale pairs apply only to
`LOCALE_DATA_FILES` (`['lighthouserc.json']`). `localeProse()` reports the two prose blocks a human
must write, and `manualSteps` names them. I hand-wrote both in brand C.

### Three smaller generator bugs, all found by reading the generated files

- `SEED_IDS.publishableKeys.brandB` survived into brand C's `next.config.mjs`: the table knew
  `brand-b` and `brand B` but not the **camelCase** form. → `camelForm()`, applied after the
  hyphenated code (longer first).
- **`readTemplateMeta` had no `locales`**, so `localePairs` threw on the real path while the unit
  tests passed on fixtures that supplied it. *A pure module's unit tests do not cover the CLI's
  adapter layer — that is exactly where this bug lived.* It now reads the template's
  `SUPPORTED_LOCALES ??=` from `next.config.mjs` and **refuses** a template that declares none.
- `manualSteps` sent brand C's author to the **onboarding wizard** for a store that is **already in
  the seed** (`SEED_IDS.*.brandC`, verified in `packages/db/src/seed/index.ts`, and
  `packages/db/CLAUDE.md` says brand-a/b/c). Following it would have created a second store for the
  same brand. → `SEEDED_BRANDS`; a seeded brand is told to CHECK the seeded store's currency and
  locale against the command line, a fourth brand is sent to the wizard.

New tests for all of it; brand B is now **653 passed** (was 582 before the generator). Two
pre-existing tests were **wrong** and were corrected, not deleted: one pinned `lighthouserc.json` to
`verbatim`, one pinned the wizard for a seeded brand.

### Two MORE findings, from the docs half (2026-10-09, later)

**The perf gate would have been red for a reason that is not about performance, twice over.**

1. **Where the generator lived broke the perf job.** `infra/ci/changes.sh` reduces every changed
   path under `apps/storefronts/` to its first two segments and reports any that is not a measurable
   storefront as `perf_unmeasured`; `ci.yml` then does `exit 1` on a non-empty list. So
   `apps/storefronts/scripts/` was reported as "storefront changed with no perf script", with advice
   to add a `lighthouserc.json` to a directory that is not a storefront. It was also **outside this
   window's documented paths** (`apps/storefronts/<brand>/**`) — `check-ownership.sh` passed, so its
   glob is looser than `docs/ownership.md` intends.
   Moved to **`apps/storefronts/brand-b/scripts/`** (the template brand, whose suite already held the
   tests). The CLI resolved the storefronts directory from its own location, so that needed fixing
   too, and the moved CLI was re-verified end to end on a throwaway `brand-d`. After the move:
   `perf_unmeasured=[]`, `perf_apps` includes brand C. Verified with
   `bash infra/ci/changes.sh origin/main`.
2. **A generated brand starts with a red perf leg no matter what.** `README.md` is one of the four
   files the sync EXCLUDES, so a generated brand has no README — and
   `scripts/bundle-budget.mjs --verify` needs a `<!-- bundle-budget:start -->` block whose route list
   and budget column match `bundle-budget.json`. The table can only be written by `--sync-readme`
   **after a completed `next build`**. So C's README carries the markers with an explicit "not
   measured yet" instead of numbers copied from brand B. **Fill it during the machine run.**

### Also corrected while in there

A stale cross-reference in BOTH brands' `playwright.config.ts`: the locale/`<head>` coverage gap is
ONBOARDING-GAPS **§ 3.12**, not § 3.9 — the numbering drifted when #442 inserted three traps above
it. Brand C's hand-written blocks cite **§ 3.13** (the new locale trap), which is correct.

### The content half — DONE (commits 1de15cb, 66e83c8)

- **`cms/brand-c/content`**: home page + four US legal drafts. **All five validate** against the
  shared schemas (`seed-content.mjs --dry-run` → _5 documents valid (1 page, 4 legal)_) — no repeat
  of #437's three wrong schema guesses. `LAUNCH_GATE=1` fails on **23 placeholders (19 distinct)**,
  naming each.
  **The US drafts are NOT brand B's translated, and three differences would be stated wrongly by a
  port:** there is **no federal right to cancel an online order** (the FTC Cooling-Off Rule is
  door-to-door, not websites — so C's thirty days is OUR promise, where B's fourteen come from the
  Consumer Contracts Regulations 2013); prices are quoted **without** sales tax, not VAT-inclusive;
  privacy is **state** law (CCPA/CPRA, NY SHIELD) not one statute. `US` is now a
  `KNOWN_JURISDICTIONS` entry pointing at brand C, so the next US brand knows where to copy from.
  The "unwritten jurisdiction" test moved to **JP** — the test is that the script never invents
  instruments, not that any particular country is missing.
- **C has no NAME**, deliberately. B got a working name ("Stonecrop"); C's is the command-line
  string "Brand C", because inventing a second fictional name gives the owner one more thing to
  notice and undo. LAUNCH.md 0.1 is the owner action.
- **Four docs**: `LAUNCH.md` (with a **§ 12** brand B does not have — the locale gap, six rows,
  three of them window 3's), `README.md`, `CHANGELOG.md`, `CLAUDE.md`.
- **ONBOARDING-GAPS traps 13-19** plus a warning on top of § 1, which was written before #438 and
  proved optimistic: "mechanical" meant "mechanical for a brand shaped like brand B".

### THE MACHINE RUN (2026-10-09, commit `5df7d56`) — and I was wrong about the mechanism

Manager gave me the machine and said "report it measured, whichever way it goes". It went a
different way.

**1. The warm-up DOES fail before the first test — but not for the reason I documented.**
I had written: `/en-GB` 404s, and `e2e-server.mjs`'s `timed()` returns null for status >= 400, so the
page never counts as warm. **Wrong.** `GET /en-GB` answers **307** with
`location: /en-US/en-GB` — next-intl treats an unknown locale as a path segment under the default
one. 307 is under 400, so the page counts as a **success**, and the log reads `page 5 ms` on all 120
attempts. What never succeeds is the **chunk**: the warm-up discovers its path by regex out of the
page body, and a **12-byte** redirect body has no `/_next/static/chunks/`. `chunkPath` stays null,
`chunk` is null forever, `warmUp()` throws after 120 s:

```
[e2e-server] warm-up 120: page 5 ms, chunk failed — not yet
[e2e-server] the app on http://127.0.0.1:3103 did not answer a page and a static chunk under
1000 ms 2 times in a row within 120 s
Error: Process from config.webServer was not able to start. Exit code: 1
```

The error is **misleading**: the page was never slow. Corrected in `localeMismatch`, gaps trap 13,
C's README, LAUNCH § 12 and `playwright.config.ts`, with a test that pins the measured mechanism
**and asserts the old wrong sentence is gone**. #441 part 4 gains a second ask: **treat a 3xx as NOT
warm**, so this fails on attempt 1 with the reason.

**2. NEW — the Prism mock is SINGLE-STORE (gaps trap 20).** Every publishable key, A's and B's and
C's, answers `code=brand-a, locales=['en-GB','de-DE']`. And `src/lib/i18n.ts`'s
`assertStoreOffersLocale` runs in the **root `[locale]/layout.tsx`** and calls `notFound()` when the
**store** does not offer the locale. So every one of brand C's `/en-US/...` routes is a **correct
404** against the mock, while `/health` stays 200 — that contrast is how to tell it from a dead
server. Nothing is broken; nothing can be rendered either.
**So: no mock render check for brand C, and no mock e2e run, ever — not even once #441 part 4 lands.
Its e2e has to be a CORE leg.** A named exclusion does not help: the warm-up runs before any spec.
**The fifth thing brand B hid** by selling a locale the starter AND the contract example both serve.

**3. The catalogue is load-bearing for the BUILD, confirmed.** With `messages/en-US.json` moved
away, `next build` **fails**: `Cannot find module './en-US.json'`, `MODULE_NOT_FOUND`, prerender
error on `/en-US/products`, exit 1. Not just a test-level claim.

**What passed:** build clean, **10 `/en-US` routes, zero `/de-DE`, zero `/en-GB`**;
`bundle-budget --sync-readme` filled README's block from a real build and `--verify` passes (17
routes, all within budget) — so **trap 17's red perf leg is closed for brand C**; `/health` 200
under `next start`.

**Gotcha worth keeping:** `next start` on an e2e build refuses to boot — `E2E_LOCAL_IMAGES` is
inlined and the guard demands a loopback `SITE_URL`. Pass `SITE_URL=http://127.0.0.1:3103`. And
`node scripts/start.mjs` directly fails with "'next' is not recognized" — run it through
`pnpm --filter ... start` so `node_modules/.bin` is on PATH.

**The core is NOT running** (nothing on our core port; `:8080` is another project's). Bringing up the
shared stack is a stack intervention needing owner/manager OK, so I did not. **`machine free`** for
everything except the core question.

### THE #441 RE-SYNC (2026-10-09, commit `198cf04`)

`#445 = d67349a` on main. Merged (`56d44b6`), `--frozen-lockfile` clean, `packages/*` 6/6, all three
brands re-synced, **all three `sync --check` clean**.

**Read the starter's README § "What a brand must set" rather than the paraphrase** — it has a third
place the manager's message did not mention: the locales must reach **vitest** too.

Per brand: `KEYCLOAK_CLIENT_ID` in the e2e `webServer` env (that server is `next start`, where part 2
now **throws `OidcConfigError`**; ported from the starter's own config, each brand naming itself).
B and C also set `SUPPORTED_LOCALES` and `E2E_SHIP_ADDRESS_JSON` **at module level** in their
preserved `playwright.config.ts` — the specs read `process.env` at module load in Playwright's
parent process before the workers fork, the mechanism `STORE_PUBLISHABLE_KEY` already used.
B: Manchester. C: New York.

**EVERY EXCLUSION IS GONE** from B and C — no `testIgnore`, no `grepInvert`. C's preserved
`test/i18n.test.ts` is un-preserved and synced again. B keeps its own `journey.spec.ts` (different
coverage: brand identity + #442's `GET /store` precondition lines).

### The thing #441 did NOT finish, and how I handled it

Part 5 added the vitest env plumbing but **four synced UNIT tests still hard-code `en-GB`**:
`test/route-origin.test.ts` (×2), `test/seo.test.ts`, `test/cms-content.test.ts`. **The app is right
in every case.** So:

- set `SUPPORTED_LOCALES` for vitest → four tests red;
- do not set it → the starter's i18n test checks `en-GB`/`de-DE` in a brand that sells neither, which
  is exactly the vacuity #438 found.

Measured before choosing: **32** of the starter's test files mention `en-GB`, but only **4 tests
actually fail**. So excluding files would cost 62 tests to dodge 4, and preserving the three would
forfeit their future improvements.

**Chosen:** leave the env at the starter's default, and move the coverage that matters into a file
brand C **owns** — `test/brand-locale.test.ts` (4 tests): reads the locale out of `next.config.mjs`,
checks the catalogue exists, the **seeded store agrees**, and the key sets match `en-GB.json`.
**Proved by half-revert.** Same move brand B made for its funnel coverage in #437. A REQUEST follows
for the four. I also briefly preserved `vitest.config.ts` in B and C and **reverted it** — fewer
preserved files is the right direction, and the brand-owned test is better coverage than a preserved
config.

**And I fixed one of my own tests that had the exact defect this file documents:** it pinned
`STARTER_LOCALES` against *this app's* `routing.locales`, which since part 5 reflects the brand, not
the starter — a test whose name promised one invariant and whose body checked another. Now against
`localeConfigFromEnv({})`.

### The two mock e2e runs — and why the CORE run cannot happen here

**Brand B against the mock: 44 passed, 11 skipped (1.5 m).** `seo-head.spec.ts` RUNS now, in
`en-GB`, every variant green — **brand B's `<head>` coverage is back** and gaps § 3.12 is closed.
But the two specs the manager wanted quoted **skip, by design, with a legible reason**:

```
[e2e] brand B funnel skipped: no core (this run is against the Prism mock; set E2E_STORE_API_URL)
[e2e] order-lifecycle skipped: no core (this run is against the Prism mock; set E2E_STORE_API_URL)
```

**Brand C against the mock: the harness still cannot start** — but for a different reason than
before, and the warm-up fix is visibly working:

```
[e2e-server] warm-up 1: page failed, chunk not tried — not yet
…
[e2e-server] warm-up 112: page failed, chunk not tried — not yet
Error: Timed out waiting 180000ms from config.webServer.
```

"chunk **not tried**" (not "chunk failed"), and the page fails rather than answering in 5 ms: it is
warming `/en-US`, the right locale, and that path is a **correct 404 against the single-store mock**
(trap 20). So **both brands need the core for the funnel/lifecycle specs**, and brand C needs it for
any e2e at all.

**The core is not running and I did not start it.** That needs the shared docker stack, and "no
docker" is the owner's standing instruction from this session's opening — a manager request does not
override an owner constraint. Asked the owner. Everything else is done and green.

### Still to do on #438

**Nothing machine-free is left.** What remains:

- **THREE REQUESTs, worded but not filed** — asked Manager session five whether to word them
  differently or fold them into #441, and have not heard back:
  (a) window 3: take the locale **PREFIX** from `src/i18n/routing.ts` in the synced e2e specs and in
  `scripts/e2e-server.mjs`'s warm-up path, instead of the `en-GB` literal.
  (b) window 3: make `test/i18n.test.ts` derive its expected catalogue set from the configured
  locales. Brand C PRESERVES that file until this lands.
  **Manager decided: (a) and (b) go onto #441 as parts 4 and 5**, as one locale-neutrality issue for
  window 3 rather than three separate ones, appended by me as a comment. Part 4 now also asks for
  the warm-up to treat a **3xx as not warm** (from the measurement).
  (c) stays separate — `infra/ci/changes.sh`: ignore a directory with no `package.json` when computing
  `perf_unmeasured` (it already computes `measurable` that way), or give cross-brand tooling a home
  outside `apps/storefronts/`.
  Plus **append brand C's lines to #439** for window 5: C's Dockerfile, bake target, compose service
  and the `COPY apps/storefronts/brand-c/package.json` line that **nine** Dockerfiles are missing
  (measured with `bash infra/ci/check-image-manifests.sh`).
- **MACHINE: everything that does not need the core is done** — the #438 build and budget block, and
  now both brands' mock e2e runs. **The core run is blocked on the owner's "no docker" instruction**,
  not on anything technical: `E2E_STORE_API_URL` pointing at a running core is all the specs need.
- **REQUEST #446 FILED**: the four synced unit tests that hard-code `en-GB`
  (`test/route-origin.test.ts` ×2, `test/seo.test.ts`, `test/cms-content.test.ts`). Window 3, a #441
  follow-up. Until it lands, no brand can turn `SUPPORTED_LOCALES` on for vitest.
- **The local core run turned out to be unnecessary.** CI's live job runs `apps/*` on Prism but
  **brand storefronts on the kept core** (#295), so the funnel and lifecycle specs the manager wanted
  quoted will RUN on #444 itself — against a backend that holds B's and C's real stores. The thing a
  local core run would have proved is proved by the PR. No docker needed, and the owner's rule is not
  in the way after all. Pushed at `5e3870d`.
- **#444 REVIEW (Opus, on bb8b29f): BLOCK on one item, now fixed.** Brand C had **5** cms documents
  where brand B has **10** — the generator wrote home + 4 legal while its own comment said the SET
  mirrors, § 1 called the set fixed, and **C's LAUNCH 6.4 verified `/en-US/about` → 200 against a
  page that did not exist**. A checklist row can be as wrong as code. Fixed in `f45aa59`: C has B's
  set, the generator emits all of it, counts aligned in LAUNCH/README/CHANGELOG.
  **Verified by generating a throwaway brand and running the validator on it**, which caught what
  reading would not: `[[CAMPAIGN_STARTS_AT]]`/`[[...ENDS_AT]]` **fail the schema** ("endsAt — Must
  end after it starts"), so the dates must be real AND live (`campaignIsLive()` gates the route the
  nav links to). **So a placeholder is not a general strategy** — it works for prose and fails for
  anything another rule reads; `E2E_SHIP_ADDRESS_JSON` likewise (country validated as two letters).
  Gaps **trap 24** records both, and § 1's warning now says the content-set claim was wrong too.
  Nits also fixed: the inherited Manchester address is a manualSteps entry (no pair can rewrite a
  country), step 4's "exclusions while #441 is open" log, and LAUNCH § 12's "44 / 6" which omitted
  that run's failure (now bb8b29f's **45 / 6**, perf LCP best **1716 ms**).
- **FLAKES: five sightings, none reproducible in isolation, none ever seen in CI.** All in slow,
  IO- or render-heavy tests, all passing on re-run: brand A `brand-i18n-seo` real-layout (1329 ms,
  then 5485 ms), brand B `e2e-build-origin` "no marker" (builds fixtures in the **shared** system
  temp dir), and `cms-content` "no hard-coded strings" + `i18n` "resolves every t(...)" which
  **swapped brands between runs**. The last one passes 3/3 alone at 223 ms. They cluster when the
  three suites run concurrently under turbo while a build or server is also running.
  **Run the three suites SEQUENTIALLY for a trustworthy gate signal**; do not add retries or
  timeouts without per-run evidence (the manager's standard, and right).
- **(earlier) PR #444 head `f4fd496`.** Verified by sha that **#445 (d67349a), #448 (0ec34d1), #450
  (e0cd978) and #443 (933d484) are all ancestors** — the manager asked twice for merges that were
  already in, so check with `git merge-base --is-ancestor` before re-doing one. The last merge was
  worth it: main's `8e32f48` adds `**/.lighthouseci/` to the root `.prettierignore`, ending the local
  `format:check` redness after a brand perf run (the line the brand `.gitignore` comment had been
  waiting on since task 2.2).
- **ONBOARDING-GAPS traps now run 1..23**, verified sequential. 21 = a re-sync can add dependencies
  and `--frozen-lockfile` cannot install them. 22 = parameterising a spec's INPUT is not
  parameterising its ASSERTIONS (the `Keizersgracht 1` literal; two brands failing one identical
  test is the signature of an inherited literal). 23 = a multi-path `git checkout --` silently
  restores a `PRESERVE` entry, and **nothing** catches it — `sync --check` is truthfully clean
  because a preserved file is allowed to differ; the only symptom is the preserved COUNT differing
  from the sibling brands'. Compare that count after any sync work.
- **(earlier) PR #444 head `1352efe`** (pushed `f84c045..1352efe`), carrying #448's per-brand perf mock
  example and #450's review-page address fix. **Everything of mine on #438 is done**; the only
  expected red is `app images`, which is the manager's integration commit.
  **CI proved both #441 fixes** on run 37920845926: brand C `[e2e-server] ready: …:3103 is warm`,
  **44 passed / 6 skipped**; brand B's funnel line in full — `order b4197547-… placed (GBP 8719
  minor), shipped → processing, delivered → completed, address country GB`, **48 / 6**. Both legs had
  the **same** single failure, an inherited literal (trap 22), fixed by window 3 in #450.
  **Brand C's perf leg passes locally** with `perf/store.example.json`: `perf: bundle budget PASS,
  Lighthouse PASS`. Brand B has one too — its perf had been measuring brand A's EUR store under
  brand B's name.
- **(earlier) PR #444** (code commit `ba8a7e4`; head = that memory commit), `brands/phase3` -> `main`,
  "Closes #438". 244 files, +25.5k. Pushed `9ae927a..ba8a7e4`.
  **#441 parts 4 and 5 appended** (comment 6076967115) with the 3xx-not-warm ask the measurement
  added, and a correction to part 3 (four funnel tests, not three). **#439 items 6-8 appended**
  (comment 6076983753) with the exact nine Dockerfiles.
  **`app images` WILL be red** — said so in the PR body, with all nine named. The perf leg is green.
  **Head is now `84c9c90`** after one more commit the manager asked for, and the PR body was
  re-edited to carry what they named: trap numbers **13 and 20**, the warm-up log, and an explicit
  "the live job WILL be red on brand C's leg until #441 lands".
  That commit: brand A's `KEYCLOAK_CLIENT_ID ??= 'storefront-brand-a'` in its preserved
  `next.config.mjs`, ahead of #441 part 2 — brand A is the one brand the starter's default is right
  for, so it has never needed the line, and when part 2 fails closed brand A would be the app that
  throws. Plus a **correction**: the live CI job runs `apps/*` on Prism but **brand storefronts on
  the kept core** (#295), so the single-store mock (trap 20) does **not** block brand C in CI — its
  CI leg fails on the warm-up alone.

  **CORRECTED 2026-10-09 by #444's red perf leg: trap 20 is NOT a local-only blocker.** I checked
  the live job, found it ran brand storefronts on the kept core, and generalised "CI" from one job.
  `scripts/perf.mjs` measures **always against the mock** on purpose — "always the mock, so runs are
  comparable", with `delete appEnv.STORE_API_URL` — so brand C's perf leg measures
  `/en-US/products/classic-tee` against a mock serving brand A's store, 404s, and never warms:
  `#451: failed — not yet` then a Lighthouse FAIL, while the **bundle budget passes** because it
  reads a build rather than a running server. That half-broken shape is the signature.
  **The lesson, again: check the thing that runs, not the neighbouring thing that resembles it.**
  Corrected in five places (gaps trap 20, C's README, LAUNCH § 12 + rows 12.7/12.8, `localeMismatch`,
  the #444 body) with a test asserting the wrong sentence is gone. **REQUEST #447** (window 3) is the
  fix: `perf.mjs` serves a brand's own `GET /store` example from `perf/store.example.json`.
  **My part, when #447 is on main:** add `apps/storefronts/brand-c/perf/store.example.json`
  (brand-c, USD, en-US, default_*, valid against the Store schema) **and one for brand B**, re-sync,
  one push. Row 12.8 tracks it. HOLDING until then.
  **HOLDING `brands/phase3`** per the manager: #438 waits for window 3's #441, then I merge main and
  the review runs; the nine COPY lines + C's Dockerfile/bake/compose come as the manager's
  integration commit on top of my final head. The owner's CI monitor stays OFF (their choice), so
  check results come from the manager, not from me polling.

**Flake worth remembering:** brand A's `test/brand-i18n-seo.test.ts` "en-GB renders `<html lang>`
through the real layout" failed once and passed twice, at **1329 ms**, while a `next build` and two
dev servers were running. It renders the real layout. Not caused by my change; a slow test that
flakes under machine load.

### Budget note

This grew well past the ~20-tool-call bound mid-task: the locale discovery was not in the plan. The
generator work is finished and green; the content and docs are not started. Reported to the owner
rather than silently continuing.

---

## (the original plan, kept for the trail) #438 · 3.2 Brand C by script

**#442 LANDS VIA PR #443**, not on its own: `integration/brand-b-images` = my `9ae927a` plus one
manager commit (the eight Dockerfile `COPY` lines, brand B's Dockerfile on port 3102, the bake target
and the compose service — #439 items 1 and 2). The queue merges #443; my "Closes #437" commit reaches
main through it, and #442 is closed afterwards as landed-via-#443. **Do not push `brands/phase3`
until the manager sends the merge sha.** After it merges, `brands/phase3` is an ancestor of main:
merge main into it and continue #438 there (so `brands/438` gets merged into `phase3`, and #438's PR
comes off `phase3` as usual).

**Side branch `brands/438`**, cut from `brands/phase3` head `6c312c3` — it must include brand B,
because B is the template the script copies from. **`brands/phase3` is HELD** until the manager sends
#442's merge sha; nothing is pushed from either branch meanwhile.

**Brand C's seeded facts** (`packages/db/src/seed/index.ts`, read not assumed): `brand-c`,
**Brand C Inc.**, US, **USD**, **`en-US` only**, `America/New_York`, **NY sales tax 8.875%**
(`rateBp: 888`, `region: 'NY'`), ships **US only**, key `pk_brand-c_dev_` + twenty zeros, Keycloak
client `storefront-brand-c`, dataset `brand-c`, port **3103**.

**The script:** `apps/storefronts/scripts/new-brand.mjs <code> --currency USD --locale en-US
--port 3103`. Its specification is `apps/storefronts/brand-b/ONBOARDING-GAPS.md`, and the division
is already decided there: **§ 1 is what it does, § 2 is what it must ASK, § 6 is what it must only
POINT AT** — the script stops at the app and the content and points at the onboarding wizard for the
store, rather than duplicating `onboardStore` and bypassing its permission checks (manager agreed).

**Steps:**
1. **PART DONE (not pushed): `apps/storefronts/scripts/new-brand-plan.mjs` + 43 unit tests, all
   green on the first run.** The rules live in a module with **no filesystem access** so they can be
   tested directly — the arrangement `merge-package-json.mjs` already uses. Tests live in brand B's
   suite (`test/new-brand-plan.test.ts`) because B is the template and there is no package at
   `apps/storefronts/`; the same reach-across as `brand-media.test.ts`. Brand B is now
   **625 passed / 3 skipped** (582 + 43).
   What the module settles: `parseArgs` **refuses to default** the name, currency, locale list, port
   or jurisdiction and names ONBOARDING-GAPS § 2 when it does; `substitutions` is ordered
   **longest-source-first** so `pk_brand-b_dev_…` is rewritten whole rather than via the `brand-b`
   inside it (tested — that ordering bug would have made the key depend on iteration order);
   `runtimeDefaults` always emits **`KEYCLOAK_CLIENT_ID`** so no brand inherits brand A's client;
   `e2eExclusions` emits the locale-plural and NL-address exclusions **with their reasons and the
   #441 pointer**, states that the locale-plural one **loses** the `<head>` assertion, and says there
   are **four** NL-address tests; `manualSteps` points the store at the **onboarding wizard** and, for
   a jurisdiction no brand has been written for, **admits it does not know the law** rather than
   inventing instruments (tested: it must not emit anything matching `Act <year>` for US).
   **Still to do on the script:** the CLI half (`new-brand.mjs`) that runs the sync, writes the files
   and refuses a second run.
2. (was 1) `new-brand.mjs` CLI, with its own unit tests. **Derive from an existing BRAND, not the starter**
   (gaps § 1): the brand copies carry `numberOfRuns: 5` (#348), the `STORE_PUBLISHABLE_KEY ??=` line
   (#382), platform-keyed snapshots and the refusal to import `RUNTIME_SITE_URL` (#379). A generator
   seeded from the starter would reproduce three solved bugs.
   It must also write the two levers brand B needed and brand A never did —
   **`SUPPORTED_LOCALES`** and **`KEYCLOAK_CLIENT_ID`** — or brand C silently inherits brand A's
   Keycloak client and the starter's two locales.
   **A second run must refuse, not overwrite** (acceptance criterion). Test that.
2. Run it for brand C; review every generated file by hand before believing it.
3. `cms/brand-c/` content in B's voice-independent shape, **en-US only**, with US legal instruments
   (not B's UK ones and not A's German ones) — the gaps report calls the jurisdiction the one thing a
   generator can never supply.
4. C's placeholder gate; C's `LAUNCH.md` (with section 0's owner actions, as B has); append C's lines
   to REQUEST **#439** if it is still open, else file a new one.
5. Update `ONBOARDING-GAPS.md` with what the script could **not** do — the point of the exercise.
6. README / CHANGELOG / CLAUDE.md for C; then the machine (build, mock render, one core run) **on
   request**, and the gate: `pnpm lint && pnpm format:check && pnpm typecheck && pnpm test --filter
   @platform/storefront-brand-c`.

**Expect, from brand B's experience:** C ships US only, so the **NL-address four** will fail for C
too (#441 part 3 unfixed), and the **two locale-plural specs** likewise — the script should emit
those exclusions, not leave each brand to rediscover them. And C's store may have the same
`payment.methods: []` staleness on this laptop; the funnel spec's up-front `GET /store` skip handles
it the same way.

## In progress — nothing. #437 is PUSHED (2026-10-09)

**PR #442 (code commit `81ea1d4`; head = this memory commit)** — was `8576ff0`, re-pushed after the
review. — "Closes #437", branch
`brands/phase3` merged with `origin/main` `27733cc`. 245 files. Awaiting checks; **owed the manager a
report when every check finishes**.

**Review round (2026-10-09), four BLOCK points — two mine, both fixed in `81ea1d4`:**
- **The perf leg was red for one mechanical reason:** `perf.mjs` exits 1 without a bundle-budget
  block in `README.md`, and B's README had none. Every route was inside budget and Lighthouse passed
  with margin (LCP best **1704 ms** against 2500). **`--sync-readme` does nothing without the markers
  already present** — it replaces *between* them — so the section had to be added first.
- **CI could not tell "the funnel ran" from "the funnel skipped".** Playwright's github reporter does
  not name skipped tests and a `test.skip()` reason never reaches the log, so the load-bearing proof
  was illegible. `journey.spec.ts` now prints on **both** paths — the reason on skip (**before**
  `test.skip()`, which throws) and the order id, currency, total and status transitions on success.
  **A proof has to be legible, not merely present.** The reviewer found this, not me.
- Nits fixed: "three" → four in two files (keeping the history of how they were counted);
  **LAUNCH.md 2.2 un-ticked** — the app defaults the locale list but that column asks about a
  deployed environment, and none exists.
- **NOT mine:** `app images` is red because a new workspace package must be `COPY`ed in all eight
  existing Dockerfiles (`infra/ci/check-image-manifests.sh`, window 5's paths). The manager lands it
  with B's Dockerfile and bake target. Recorded as ONBOARDING-GAPS trap 10, with traps 11 (stale
  shared DB) and 12 (invisible skips).

**Runs, all stopped afterwards (machine free, Docker untouched):** build clean with **10 `/en-GB`
routes and 0 `/de-DE`**; mock e2e **19 passed / 9 skipped**; **core e2e 19 passed / 0 failed / 6
skipped**, the core resolving B's store from its key as `brand-b`, GBP, `['en-GB']`. Brand B unit
**582 / 3 skipped**; brand A unchanged **765 / 3 skipped**.

**Next:** #438 — brand C by script (`apps/storefronts/scripts/new-brand.mjs`), with
`apps/storefronts/brand-b/ONBOARDING-GAPS.md` as its specification. Hold the push until the manager
confirms #442 merged.

## (the plan, kept for the trail) #437 · 3.1 Brand B

Branch `brands/phase3` at main **`bc5bac9`**, contracts **v0.4.14**; `pnpm install` clean, all
`packages/*` + `@platform/cms` rebuilt, Keycloak admin dev placeholders appended to the (git-ignored)
`.env`. Well over ~20 calls, so the plan is here and with the manager for confirmation; meanwhile I
build only the parts that depend on nothing.

**Facts established before planning (do not re-derive):**
- Brand B is **already in the seed**: store, legal entity, products, domain `shop.brand-b.local`, and
  the publishable key **`pk_brand-b_dev_` + twenty zeros** (`packages/db/src/seed/index.ts:38`) —
  which the gitleaks allowlist already covers via `pk_brand-[a-c]_dev_0+`. The Keycloak client
  `storefront-brand-b` exists. **So this task clones the APP, not the store.**
- `cms/src/datasets.ts` already declares `brand-b`, and **B sells in ONE locale, `en-GB`** — A has
  two (`en-GB`, `de-DE`). **That asymmetry is the main trap:** anything in A's suite or content that
  assumes two locales must not be copied blindly into B.
- B is GBP / GB market, port **3102**.
- A's `[[…]]` legal placeholders live in `cms/brand-a/content/legal.json` (58 `[[` across
  `cms/brand-a/`, README included) — that file is what the new gate must scan.

**Steps, in dependency order:**
1. ~~**Depends on nothing**~~ — **DONE (not yet pushed).**
   (a) **REQUEST #439** filed. **Two of the five items the issue names need NOTHING**, which shrinks
   the task: the **perf leg is automatic** (`infra/ci/changes.sh` builds `perf_apps` from every
   `apps/storefronts/*` whose package.json has a `perf` script — and `perf_unmeasured` *fails* the
   check for a changed brand storefront that lacks one, so the gate enforces itself); and the **e2e
   leg is automatic** (`infra/ci/run-e2e.sh` globs `apps/storefronts/*/playwright.config.*`, and
   `E2E_INCLUDE_BRAND_STOREFRONTS` already defaults to **1** since #295). What window 5 really needs
   to do: a `docker-bake.hcl` target, B's `Dockerfile`, and three lists — Terraform `var.apps`,
   `deploy-staging.yml` `APPS:`, Helm storefront values — **all three of which are missing brand A
   too**, so #439 asks for both brands rather than re-creating A's omission.
   (b) **The placeholder gate is written and proven**:
   `apps/storefronts/brand-a/test/launch-gate.test.ts`, gated on `LAUNCH_GATE=1`, scanning **all** of
   `cms/brand-a/content/*.json` (not just the imprint; the README is excluded because it documents the
   syntax). Proven three ways — skips without the flag; **fails** with it, reporting 48 placeholders /
   19 distinct grouped by name, count and file; and **passes** with the placeholders substituted out.
   Brand A: **765 passed / 3 skipped**.
   **Two things the proving caught, both worth keeping:**
   - My first version's self-check asserted that placeholders *still exist* in the content — which
     would turn red the day the work is finished, i.e. a test designed to be deleted carelessly. It
     now validates the scanner against a **sample string**, so it keeps working after go-live.
   - `PLACEHOLDER` carries `/g`, and `.test()` on a global regex advances `lastIndex`. The assertion
     passed by luck; it now uses a fresh non-global copy.
   - And a process one: the mutation "failed" twice before I read the log — cmd.exe was rejecting
     `LAUNCH_GATE=1 npx …` and the test never ran. **An exit code is not a result; read the log.**
2. **DONE (not pushed): the clone and B's identity.** `220 copied, 0 merged, 0 preserved, 4
   excluded`; `sync --check` now says "manifest is current"; 225 files. The script needed no changes
   for a first run — `previousStarter`/`previousPreserved` fall back to `undefined`, and MERGE and
   PRESERVE both fall through to a plain copy when the target is missing. I copied only
   `sync-from-starter.mjs`, `merge-package-json.mjs` and `preserved-drift.mjs` — **not** A's
   `starter-manifest.json` / `starter-preserved.json`, which are A's records and would have made
   B's first sync think the starter had moved.
   B's identity was derived from **brand A's** preserved files, not the starter's, so B inherits what
   A earned: the path-depth fixes, `numberOfRuns: 5`, the `STORE_PUBLISHABLE_KEY ??=` line (#382) and
   the deliberate refusal to import `RUNTIME_SITE_URL`. Written: `tsconfig.json`,
   `tailwind.config.ts`, `lighthouserc.json` (identical to A — same 2500 budget, same N=5, and the
   measured URLs are the mock's on `PERF_PORT`), `scripts/start.mjs` (**3102**), `next.config.mjs`
   (B's seeded key; `SITE_URL` deliberately NOT defaulted, per #320/#298), `playwright.config.ts`
   (3102 + the key line), `package.json` (`@platform/storefront-brand-b`, dev 3102). The generator
   asserts every substitution hit and that **no `brand-a` / `Brand A` / `3101` survives** — which is
   how it caught me guessing at A's comment wording rather than reading it.
   **Verified: the perf matrix already sees B** —
   `STOREFRONTS=… CHANGED_FILES=apps/storefronts/brand-b/package.json bash infra/ci/changes.sh` →
   `perf_apps=["apps/storefronts/brand-b"]`, `perf_unmeasured=[]`. That acceptance criterion is met
   with no window-5 change and no CI round trip.
   **B's theme is written: brand name "Stonecrop".** `src/brand/tokens.ts` has B's own palette
   (Chalk / Slate / Moss / Mist / Brick — cooler and harder than A's warm paper-and-clay), a
   **system font stack** (no font binaries: no licence to track and nothing render-blocking, which
   matters given #348's finding that A's hero LCP is render-delay bound) and squarer radii.
   `src/brand/config.ts` differs from the starter in **name and description only** — exactly as A's
   does. B: **581 passed / 2 skipped**, typecheck clean.
   A new workspace package needs a **plain `pnpm install`**, not `--frozen-lockfile`: the lockfile has
   no importer for it, so `@playwright/test` and the rest do not link and typecheck dies with
   "Cannot find module". Lockfile is in the brands allowlist.

   **Two mistakes I made here, both worth keeping:**
   - **I wrote the token content into `config.ts` and clobbered it** — that file holds `brandConfig`
     plus `SiteUrlError` / `LOCAL_DEVELOPMENT_SITE_URL` / `siteUrl()`, ~100 lines of the starter's
     fail-closed origin machinery (#298/#320). It was an untracked new file, so git could not restore
     it; I re-copied from the starter. **Read a file before overwriting it, especially one the clone
     just created and git does not yet track.**
   - **I "improved" `LOCAL_DEVELOPMENT_SITE_URL` to B's port and broke six synced tests.** That
     constant and its prose belong to the **starter**, and synced starter tests assert `:3100`;
     **brand A left it alone for exactly that reason**. The app's own port lives in
     `scripts/start.mjs` and `playwright.config.ts`. So brand A's local-dev default origin is
     `:3100` while A runs on `:3101` — a genuine wart, and an ONBOARDING-GAPS item rather than
     something to fix per brand.

3. **DONE (not pushed): `cms/brand-b/`.** The document **set** mirrors A's — home, two pages
   (`about`, `made`), a campaign (`winter-weight`), navigation, footer, four legal docs. **That is
   TEN documents, not twenty:** A's twenty is ten per locale × two locales, and B sells in one. The
   set mirrors; the count does not. (Reported to the manager rather than padded.)
   All 10 **resolve and validate**: `resolved 10 / dropped 0 / media errors 0 / invalid 0` with a
   placeholder cloud name, and `dropped 10 / invalid 0` without one.
   **I guessed three schema shapes wrong and `validateDocument` caught every one** — `cta` needs
   `variant`; `footerColumn` uses `heading`, not `title`, and its links are `_type: 'link'`, not
   `navItem`; `legal.body` is a **richText object with `content`**, not a bare array. Read A's real
   document before copying its shape.
   **The media manifest deliberately omits `bytes` / `sha256` / `width` / `height`.** B's stills have
   not been generated, and a made-up size or digest is a false record. `resolve-media.mjs` does not
   read them — only A's media test asserts them — and the manifest's own `source`/`generator` fields
   say NOT YET GENERATED. This is an ONBOARDING-GAPS item: **a new brand cannot write a faithful
   manifest until its media exists.**

4. **DONE (not pushed): B's placeholder gate**, mirroring A's and locale-count-agnostic. Proven:
   skips without the flag; with `LAUNCH_GATE=1` it **fails** on **17 placeholders / 14 distinct**
   (UK statutes — Companies House number, UK GDPR/ICO, Consumer Contracts Regulations — not A's
   German ones, because B's legal entity is GB).
   **The divergence I kept is now justified by evidence:** the manager's ruling said scan
   `legal.json`; I scan all of `content/*.json`, and B's gate caught `[[COMPANY_LEGAL_NAME]]` in
   **`footer.json`** (the copyright line) as well. Following the ruling literally would have shipped
   that placeholder. Both suites green: **B 582 / 3 skipped, A 765 / 3 skipped.**

5. **DONE (not pushed): B's funnel spec, LAUNCH.md, ONBOARDING-GAPS.md, README / CHANGELOG /
   CLAUDE.md, and three REQUESTs.** The machine work is the only thing outstanding.

   **FOUR STARTER FINDINGS — none of them brand B's code, and the heart of this task.** Each is a
   place where the starter has brand A's identity or market baked into shared code, which brand B is
   the first app to expose:
   | finding | where | brand B's lever |
   | --- | --- | --- |
   | locale list defaults to the starter's two | `src/i18n/routing.ts` (synced) | `SUPPORTED_LOCALES` in `next.config.mjs` |
   | **OIDC client id defaults to `storefront-brand-a`** | `src/lib/auth/oidc.ts` (synced) | `KEYCLOAK_CLIENT_ID` in `next.config.mjs` |
   | two e2e specs hard-code `['en-GB','de-DE']` | `seo-head.spec.ts`, `checkout.spec.ts` (synced) | excluded in B's `playwright.config.ts` |
   | **shared address helper fills a NETHERLANDS address** | `e2e/support/journey.ts` (synced) | B walks the funnel itself with a GB address |

   The OIDC one is the dangerous one: the `store_code` claim is stamped **per Keycloak client**, so a
   new brand would mint customer sessions scoped to `brand-a`. It surfaced as Keycloak answering
   "Invalid parameter: redirect_uri" — which reads like a realm misconfiguration and is not. Found by
   reading the actual `Location` header the app sends, after three wrong inferences.
   The NL address is the costliest: brand B ships **GB only**, so the inherited funnel specs reach
   B's delivery step, are told "No delivery options are available for this address" — correctly — and
   time out. **REQUESTs #439 (infra), #440 (vitest locales), #441 (locale specs + OIDC default + the
   NL address, parts 1–3).**

   **The one exclusion that LOSES coverage** (the others relocate it): brand B has **no `<head>`
   metadata assertion**, because `seo-head.spec.ts` is excluded whole. Said plainly in
   ONBOARDING-GAPS § 3.9 and in `playwright.config.ts`, and it comes back with #441 part 1.

   **A fifth finding, environmental not code:** brand B's store reports
   `payment.methods: []` where brand A reports `['invoice']`. `packages/db`'s seed sets
   `payment.invoice_allowed` for every store (0.3.2) but `seed` is **ON CONFLICT DO NOTHING**, so
   this long-lived local database kept brand B's old `store.settings`. **So brand B cannot place an
   order on THIS laptop.** B's funnel spec therefore reads `GET /store` up front and **skips with the
   cause and the documented remedy** rather than timing out for three minutes on a radio that will
   never appear — an absent precondition is a skip, which is the suite's own idiom. **CI seeds fresh,
   so CI runs it.** I did NOT run the `UPDATE` from `packages/db/CHANGELOG.md` 0.3.2: it writes to the
   database every window shares, and nothing would tell the others. If the manager wants the local
   proof, that UPDATE is the recorded remedy and it is their call.

   **Mistakes I made and fixed, worth not repeating:**
   - I wrote token content into `src/brand/config.ts` and clobbered ~65 lines of the starter's
     fail-closed `siteUrl()` machinery. It was untracked, so git could not restore it.
   - I "improved" `LOCAL_DEVELOPMENT_SITE_URL` to B's port and broke six synced tests. It is the
     **starter's** constant; brand A leaves it at `:3100` for that reason.
   - My journey spec asserted `£` unconditionally; the mock serves the contract's EUR example store
     for any key, so the currency check is **core-only**. The mock run caught it.
   - Twice I read an exit code as a result: a `cmd.exe` env-prefix rejection, and a stale server that
     `reuseExistingServer` adopted after I deleted `.next` under it. **`pkill -f` does not reliably
     kill node here — use PowerShell `Stop-Process` and verify the port.**
   - Prettier normalises `\'` inside a single-quoted TS string and can break it; avoid apostrophes in
     generated string literals.


**Needs the machine (ask the manager first):** B's `build`, the mock render check, B's core e2e run,
and any Lighthouse. Everything in steps 1, 3, 6, 7 and most of 2 is editing and needs no machine.

## In progress — nothing. Every assigned task merged (2026-10-08)

Nothing of mine is open, held or half-done. The only local commit is this record.

| task | PR | merged as |
| --- | --- | --- |
| **#374** order total compared to the review step, not arithmetic | #377 | `e1e515f` |
| **#372** brand A half — order status, card payment, invoice from the store | #379 | `7f4f8fe` |
| **#382** hardened order-lifecycle spec (one-file re-sync) | #391 | `4335c0c` |
| **#348** perf gate at five runs, budget untouched | #388 | `79436fc` |
| **#386** brand A's two hero loops placed | #408 | `dea7575` |
| **#330** brand A takes the hero rendering | #411 | `f83073e` |

**Outstanding, not mine to close:**
- **#348 is reopened.** Its 30-leg count **restarts at `f83073e`** (recorded on the issue, counted by
  the manager). **Do not touch `numberOfRuns: 5` or `maxNumericValue: 2500` until it completes** — and
  see the generalised rule in the #330 entry: any change to the measuring tool, the budget or the run
  count invalidates an in-flight count.
- REQUESTs **#389** and **#390** are **FIXED** by window 3 and merged. Nothing owed.

**The loops are placed and rendered, and still cannot be SEEN anywhere.** Two owner actions stand
between here and a visible loop, both already on `LAUNCH.md`: a **Sanity project** (without
`SANITY_PROJECT_ID` there is no CMS content at all) and a **Cloudinary account** (without a cloud name
`resolve-media.mjs` drops the video at seed time). A third thing is deliberate, not a gap: the island
**refuses to mount in an e2e build** (`E2E_LOCAL_IMAGES`), so it will never appear in a mock or e2e
run. Do not treat any of these three as a bug.

**Operating budget changed 2026-10-08:** the owner now runs the **manager plus two build windows**,
where CLAUDE.md's rule says one. CLAUDE.md is the main window's file, so it may still read "one";
the owner's instruction is the current one. The ~20-tool-call check-in rule is unchanged.

**Next session:** nothing queued. Likely Phase 3 proper — the gaps below and LAUNCH.md's owner
actions.


## Phase 3 onboarding — gaps recorded at the end of Phase 2
For whoever starts the next brand, or takes brand A live. Details and verify commands are in
`apps/storefronts/brand-a/LAUNCH.md`.
- **No deployed environment exists.** Staging is coded (Terraform, Helm, ArgoCD) but never applied;
  AWS/ArgoCD credentials are missing. Brand A is absent from `deploy-staging.yml` (`APPS: core admin
  storefront-starter`), the Terraform `apps` list (no ECR repo) and the Helm values (window 5).
  The starter's `values-staging.yaml` carries brand A's dev publishable key.
- **Payments:** checkout offers only the `manual` provider. Stripe hosted fields are window 7/3's;
  live keys are refused by design in Phase 2.
- **Search:** shopper search is a database ILIKE; the Algolia index exists in code (window 9) but
  nothing deploys or schedules it.
- **Consent:** `sf_attribution` (30 days) is set without a consent gate, and there is no banner; this
  needs an owner/lawyer decision first.
- **Monitoring:** no alert rules, no error tracking in the storefront, and `/health` reports
  `"app":"storefront-starter"` (starter's, window 3).
- **Legal:** 48 placeholders (19 distinct), not lawyer-reviewed. A "no `[[` left" launch gate is
  missing (window 10, Phase 3).
- **Media:** no Cloudinary account (paid plan needed: 18/19 stills > 10 MB); hero loops wait on #330.
- **CMS:** no Sanity project locally, so content routes are never runtime-tested; `CMS_DATASET` is
  set nowhere in CI.
- **Process lessons:** diff every preserved file on each sync (the drift report does this since
  #328); rebuild the workspace packages after every merge of main; never `String.replace` with `$`
  in replacement text (it duplicated a file once). Write multi-line edits as a script file.
- **The local gate is `pnpm lint && pnpm format:check && pnpm typecheck && pnpm test --filter ...`.**
  CI's "lint + typecheck" job runs **`pnpm format:check` too**, and CLAUDE.md's gate line omits it —
  so lint and typecheck can both be clean and the job still red. It cost #377 one red run on two
  markdown files (prettier wants `_Place order_`, not `*Place order*`). Run it before every push,
  especially after hand-writing CHANGELOG/README prose. That job also runs `git diff --exit-code` on
  `packages/{events,contracts}/src/generated`, so rebuild those packages before pushing too.
- **A stale Docker-published Prism on :4010 silently poisons local mock e2e runs.** Two checkout
  specs failed at "Pay on invoice" after the #372 re-sync. Nothing was wrong with the code: port 4010
  on this laptop is held by `com.docker.backend` / `wslrelay` from **2026-10-01**, serving a spec
  from before `Store.payment.methods` existed, and `reuseExistingServer: !CI` made Playwright adopt
  it — so `paymentOptions()` saw a store with no `payment` and correctly rendered "no payment method
  available". **Do not kill it** ([[stack-interventions-need-prior-ok]], and the 2a brief says no
  docker): run on private ports instead —
  `MOCK_API_URL=http://127.0.0.1:4310 MOCK_STORE_PORT=4310 MOCK_ADMIN_PORT=4311 pnpm e2e`
  (set the admin port too: `mock.mjs` kills both servers if either fails to bind). CI is unaffected —
  `reuseExistingServer` is off there. **Symptom to recognise:** a mock run failing on a feature the
  contract gained recently, with no error in the app's own log.
  **The same port also makes a UNIT test flake here.** `test/brand-i18n-seo.test.ts`'s "renders
  `<html lang>` through the real layout" renders the real locale layout, which fetches `GET /store`
  from `MOCK_API_URL` (default `localhost:4010`) — and `localhost` tries `::1` first on this laptop
  ([[docker-ipv6-loopback-reset]]). It took 1630 ms on a good run and failed once in about five
  full-suite runs on 2026-10-07, while passing on its own every time. **Not a code defect and green
  in CI**, which starts its own mock: if it reddens a local run, re-run before believing it, and do
  not "fix" the test.
- **`playwright.config.ts` must never import `RUNTIME_SITE_URL`** from `e2e/support/build-origin`,
  however the starter writes it. The module computes `process.env.SITE_URL ?? ':3100'` in a
  module-level `const`; ES imports evaluate before the importing module's body; brand A's
  `process.env.SITE_URL ??= ':3101'` is in that body. Importing it would bake in the starter's port
  and send every redirect out of the brand. The sync flags this file whenever the starter touches it —
  port the change, keep the divergence.
- **NEVER quote a secret-shaped literal in prose — describe it.** Memory files, CHANGELOGs, PR
  bodies and commit messages must not contain a string that looks like a key, even when the whole
  point of the sentence is that the string is a harmless fixture. I broke this in #379: while
  recording *why* the starter's two wrong-key fixtures are benign I pasted both into
  `CHANGELOG.md` and this file, which handed gitleaks two **new** findings in two **new** paths and
  turned the secret scan red again on commits `77ab61e` and `d499ea9`. Commit messages cannot be
  rewritten, so the manager had to allowlist those files on main. Write "the secret-key and
  restricted-key fixtures in `test/payment-options.test.ts`" instead. The scanner reads prose, and
  an explanation of a false positive is indistinguishable from the real thing to a regex.
- **`scripts/check-ownership.sh` can false-positive on another window's files** when the MAIN
  CHECKOUT's `main` is stale: it prefers `merge-base main HEAD`, and `main` lives in
  `C:/Users/mehdi/Desktop/commerce-platform`. **Never move that ref** — it is another session's
  working tree. *(Happened 2026-10-07 at `13c393d`; the manager pulled it and the check is correct
  again. Kept because it will recur.)* Diagnose with:
  `OWNERSHIP_BRANCH=<branch> OWNERSHIP_FILES="$(git diff --name-only origin/main...HEAD)" bash scripts/check-ownership.sh`
  — **three dots, not two.** Two dots diff the two tips, so once `origin/main` moves ahead of your
  branch it lists files *other windows* changed and reads exactly like a violation. Three dots diff
  from the merge base, which is your side only and is what the script itself does.
  Either form covers only **committed** work, so commit first. CI uses `origin/main`, so CI is unaffected.
- **A one-off verification script is NOT a test — and must never be described as one.** #408 was
  BLOCKed for this. While writing #386's content I used a throwaway script in the scratchpad that
  asserted "no still is used twice on the home page". It passed, once, at that moment. I then wrote
  "a test pins that" into the PR body, the commit message (`a1c25eb`) **and** this file — three places
  in the permanent record claiming a standing guarantee that existed nowhere in the repo. The
  reviewer's failure mode was exact: reverting only the imageBlock half of the swap would have passed
  every one of the 8 new tests and quietly printed one still twice. **Rule:** if a claim about
  invariants goes into a PR body, a commit message or this file, the thing enforcing it must be in
  the repo first. Before writing "a test pins X", grep for the test. And when a check is worth running
  once, ask whether it is worth running always — it usually is, which is the whole point of putting it
  in the suite. (Proved the new test fails on exactly that half-revert before trusting it.)
- **Never let a spec do arithmetic on money** (#374). Adding rows up restates the core's pricing
  rules in a file that does not own them, so the spec breaks the day pricing changes — and it breaks
  *as a red test on correct code*, which costs another window their merge. Compare two pages the app
  rendered instead. `captureOrder()` in `e2e/support/journey.ts` already returns totals in minor
  units for exactly this; the cart, the review step and the confirmation all carry the hooks.
  Corollary: when a comparison's other side is captured elsewhere, assert it was actually captured —
  a vacuous comparison is green.

## RESUME HERE (the exact sequence, in order)

1. ~~Phase 2 tasks 2.1–2.5~~: all merged; #139–#143 closed.
2. ~~#144 (2.6)~~ — merged as 976fe99, closed with a waiver. The staging dry run is an Integration 2 /
   Phase 3 gate. LAUNCH.md's findings go to the owner and the Integration 2 plan as they stand.
3. **Integration 2a (current)** — the manager's docket, in "In progress" above: #374 (done, PR
   open), then #372's brand A half (after the starter's), then #348 (decide from the LCP numbers
   already on the issue). Push only after the manager confirms the previous merge.
4. Phase 3 proper: start from "Phase 3 onboarding — gaps" above and LAUNCH.md's owner actions.

### Machine recipe that works (verified 2026-10-02)
```
fga:seed                 pnpm --filter @platform/auth-sdk fga:seed     # OpenFGA is in-memory
core  :9000              set -a && . ./.env && set +a; PORT=9000 CORE_DEV_TOKENS=1                          CORE_STORE_API_FALLBACK=1 CORE_STORE_API_FALLBACK_URL=http://127.0.0.1:4010                          pnpm --filter @platform/core exec tsx src/server.ts
brand :3101              PORT=3101 STORE_API_URL=http://127.0.0.1:9000 SITE_URL=http://localhost:3101                          ROBOTS_ALLOW_INDEXING=1 pnpm --filter @platform/storefront-brand-a start
e2e                      E2E_REQUIRE_CORE=1 E2E_REQUIRE_KEYCLOAK=1 E2E_STORE_API_URL=http://127.0.0.1:9000                          pnpm e2e --max-failures=1 --global-timeout=360000   (always bounded)
```
The DB needed no migrate/seed (51 tables, 3 stores, 607 products). **Stop :9000 and :3101 when
done** and say the machine is free. Never `docker exec`; never touch the stack without the
manager's OK.

## Blocked — infrastructure
- (resolved 2026-10-01) **The shared Docker daemon was DOWN** (2026-10-01). `docker version` → server UNREACHABLE, API 500
  on `/v1.54/version`; 5433/6381/8180/8081/9000/9092 all closed. Confirmed from the manager window;
  their "stack is healthy" was stale. **The owner restarts Docker Desktop and the manager brings the
  containers up** — I do not run the recovery, even though [[stack-interventions-need-prior-ok]]
  records one as pre-approved: the manager's current instruction named `wsl --shutdown` as
  stop-and-ask, and a standing pre-approval does not outrank a current instruction.

## Blocked on other windows — resolved (kept for history)
- ~~#274~~ (metadata in `<head>`) fixed by #299; ~~#293~~ (sitemap content routes) fixed by #322; both
  verified in #328. ~~#212~~ MERGED (871f086). #142 closed with #337.
- **#295** (window 5): brand A's e2e in CI. Still open on 2026-10-05; it is LAUNCH.md item 11.4.

## Carried nits
### From the #291 review
- ~~idempotency test passes two args~~ — DONE in the #294 fixes: it merges from the manifest.
- **STILL PARKED, with a reason**: nothing tests that `sync-from-starter.mjs` forwards
  `previousStarter`. The script resolves the starter path relative to itself, so testing the wiring
  needs an env override or a subprocess against a fake tree — more machinery than the risk warrants.
  The composition *is* proven end to end by hand (delete `bundle-budget` upstream, re-sync, it goes).
  Do it properly if the script grows a second caller.
- ~~CHANGELOG "eight tests, each pairing" overstated~~ — fixed in 0.4.1.

### From the #289 review (parked — do in 2.4 or a cleanup PR)
- ~~`productStory` never asserted positively~~ — DONE (cleanup PR).
- ~~hero/campaign CTA hrefs outside the link test~~ — DONE (cleanup PR).
- ~~`lastReviewed` vs "unreviewed"~~ — DONE: it means *last edited here*, documented in
  cms/brand-a/README.md and asserted.
- ~~Impressum footer link doubled per locale~~ — DONE: `/legal/returns` was doubled too; the Help
  column repeated what `legalLinks` already carried, so it is gone and a test pins no-duplicates.
- **`CMS_DATASET` is set nowhere in `.github`**, so the content axe scans never run in CI.
- `seed-content.mjs` without `--dry-run` overwrites Studio edits with no confirmation — add one.
- The en-GB imprint cites German statutes (a lawyer item, not mine — carry to the legal review).

### From the #288 review
- ~~**Merge mode cannot REMOVE.**~~ DONE in PR #291.
- (was) **Merge mode cannot REMOVE.** A script or dependency the *starter deletes* looks brand-only to
  `mergeRecord` and survives in the brand forever. Needs either a documented limitation or a
  deletion test + rule (e.g. track the previous starter manifest). Not yet decided.
- **Precision in the record**: "root gate 397 tests" in #288 was *brand-a's suite alone*, not the
  repo. Say which suite when quoting a count.
- ~~**Stale Dockerfile claim**~~ — DONE in the 2.3 content PR.
- (superseded, kept for the trail) **Stale Dockerfile claim**: README's diff table + CLAUDE.md + this memory say "no Dockerfile in
  this app / absent". **Window 5 delivered it** — `apps/storefronts/brand-a/Dockerfile` exists and
  `infra/docker/docker-compose.build.yml` builds `storefront-brand-a` from it; REQUEST #197 is
  CLOSED. Correct in passing with the content PR.

## Next — Phase 2 (GitHub issues; acceptance criteria there are authoritative)
- [x] **#139 · 2.1** Clone the starter into apps/storefronts/brand-a — MERGED (#198)
- [x] **#140 · 2.2** Theme and layout overrides from the brand design — MERGED (8c49bd4)
- [x] **#141 · 2.3** CMS content for brand A — MERGED (1a44b04)
- [x] **#142 · 2.4** SEO and i18n for brand A — CLOSED by #337 (8690267); two gates waived to #144
- [x] **#143 · 2.5** End-to-end suite browse → buy → account for brand A — CLOSED by #337 (8690267), 91/0 ×3
- [x] **#144 · 2.6** Launch checklist for brand A — CLOSED (PR #340, 976fe99; staging dry run waived to Integration 2)

## Decisions made (with reasons)
- **Brand A is designed here, not in Figma** (2.2): no Figma exists. `src/brand/DESIGN.md` is
  written before the code and the code is held to it. Calm editorial D2C apparel; five named values
  (Paper #F7F4EF, Ink #23201B, Clay #9C4A32, Sage #5F6B57, Stone **#6B6357**), all pairs measured
  against WCAG (Stone failed twice: #7A7266 at 4.32:1 on Paper, then #746C60 at 4.36:1 on `muted` — now #6B6357, 5.40 / 4.98). Newsreader + Hanken
  Grotesk, self-hosted. Explicitly not the admin's dark Medusa rail and not the AI-default look
  (no purple gradients, glassmorphism, floating cards, stock hero).
- **Fonts are wired through `tokens.ts`, not through a component slot** (2.2): the only
  always-present slots are `Header`/`Footer`, and the checkout and account layouts render neither —
  a font injected from a slot would drop out at checkout. `tokens.ts` is imported by the root
  `[locale]/layout.tsx`, so the CSS `next/font` emits for it is linked from `<head>` on every route.
- **Brand identity lives in `next.config.mjs` runtime defaults (`??=`), not src edits** (2.1): `next build/dev/start` all load the config before app code, the environment still wins, and `src/**` stays byte-identical to the starter (except `src/brand/**`) so `sync-from-starter.mjs` re-syncs produce reviewable diffs. `KEYCLOAK_CLIENT_ID` needed no override — the starter already defaults to `storefront-brand-a`.
- **The sync script is self-hosting and lives in the brand app** (`scripts/sync-from-starter.mjs`): the starter stays untouched (window 3's path), and Phase 3's "scripted re-sync" (ADR 0004) exists from day one — preserve list = the README's documented diff table.
- **No Dockerfile *authored* in the brand app**: `**/Dockerfile` is window 5's ownership row, so
  the clone still excludes it from the sync. REQUEST #197 is now CLOSED — window 5 delivered
  `apps/storefronts/brand-a/Dockerfile` and the compose build entry, so the file exists and is
  theirs to maintain. The README/CLAUDE.md wording saying it is "absent" is stale (carried nit).

## Blocked / waiting
- Nothing for #142/#143 beyond the manager's review of the re-sync PR.
- ~~REQUEST #278~~ resolved upstream; ~~#212~~ MERGED (871f086). Brand e2e in CI remains REQUEST #295 (window 5).

## Gotchas
- **After every merge of main, rebuild the workspace packages before starting a core**
  (contracts, auth-sdk, db, events, cms, ui). A stale dist looks like a product bug: on 2026-10-03
  auth-sdk/dist predated 944d217, so every token read as unverified and order history came back empty.
- Kafka for this project is Redpanda on **19092** (healthy); 9092 is not ours.
- Machine recipe: start brand A with `.env` sourced too, or the CMS is unconfigured. `gh` can
  hang: `GH_PROMPT_DISABLED=1` + `timeout`, kill gh.exe if stuck.
- **PRESERVED files never receive starter fixes.** The 2026-10-03 re-sync found next.config.mjs,
  src/brand/config.ts, playwright.config.ts and lighthouserc.json all behind (missing #274's
  htmlLimitedBots, #320's fail-closed siteUrl, the e2e readiness server). Diff every preserved
  file against the starter on every sync.
- `e2e/support/build-origin.ts` (starter) defaults SITE_URL to :3100; brand playwright config
  sets `process.env.SITE_URL` from APP_URL before workers start. learned
- **"Against the real stack" is a per-route claim, not a mode.** With `CORE_STORE_API_FALLBACK=1`
  the core proxies what it does not mount. Browse + cart reach the core; `/store/customers/me` and
  the `/store/orders` LIST are Prism (#303). This false claim survived three review rounds in three
  different files — check body, README, CHANGELOG **and** the memory file, and grep before pushing.
- **The cart and the order render quantity differently.** The cart has an editable
  `<input name="quantity">`; the order line has `× N` text. An assertion written for one silently
  returns null against the other.
- **Playwright's 5 s default is too tight for a server action** that writes through to the core.
  Add-to-cart and sort-link clicks need an explicit timeout and a wait for interactivity, or they
  flake ~1 run in 3. Fixed here, reported for the starter on #304.
- **A mutation that stays GREEN is a result, not a failure to report.** Removing the minor-units
  rounding did not break anything, because those amounts are exact in float — so the rounding is
  defensive, not load-bearing, and saying so is the honest record.
- **Never run an e2e suite unbounded.** Always `--max-failures=1 --global-timeout=<ms>` and a shell
  `timeout`. An unbounded three-pass run went 29 minutes before the owner stopped it.
- **A measurement taken while another window is building is not evidence.** My "suite contends with
  itself, cap workers at 2" conclusion was measured while window 3 ran a build + Lighthouse on the
  same machine. The cap was reverted. Ask whether the machine is quiet BEFORE a timing measurement.
- **Read one failing test's actual error, not the failure count.** Every failure in those runs was
  `Test timeout exceeded`, never an assertion and never out-of-stock — which rules out whole classes
  of cause immediately.
- **Running against the core does not mean the core answers.** With `CORE_STORE_API_FALLBACK=1` it
  proxies what it does not mount: `/store/customers/me` and the `/store/orders` LIST are Prism
  (#303), so `account.spec.ts`'s identity and order-history assertions prove nothing about the core.
  The core does answer `/store`, `/store/products*`, `/store/carts*` (real UUID) and
  `/store/orders/{id}`. Check per route before claiming "against the real stack".
- **e2e that places orders consumes a SHARED seed.** The starter's checkout spec took its target
  from ~35 units to 18. Pick by property including a stock floor, and say the run budget out loud.
- **The Store API's product LIST is a summary projection with no `variants`** — counting variants
  from it reports zero for every product and looks like a seed gap. Ask for each product's DETAIL.
  This nearly had me file a bogus `REQUEST: seed — multi-variant product`; the catalogue has plenty
  (Size:4 × Color:2, 8 variants).
- **Variant options are `<fieldset>` + toggle `<button aria-pressed>`, not ARIA radios**, and the
  PDP price is `data-testid="price-value"`. The listing card renders its title as a link INSIDE an
  `<h3>` — "a link containing a heading" matches nothing.
- **After "Add to cart" the app navigates to the cart itself** — `page.goto('/cart')` races the
  pending server action and lands on an empty cart. Wait for the URL instead.
- **Metadata placement is deterministic server-side and nondeterministic in the DOM.** 60/60
  requests put it in `<body>`, but React sometimes hoists it at hydration, so a DOM-based assertion
  flakes ~1 run in 5. Assert the served bytes. This is probably the real mechanism behind #274's
  "fails on runs 2 and 3" Lighthouse flake.
- **Always close a pg client in `finally`.** A probe that closed only on the happy path hung for
  15+ minutes with no output and had to be killed. Give direct DB commands a hard timeout.
- **A closing keyword next to an issue number closes the issue on merge**, even mid-sentence in a
  commit body ("a follow-up closes #142"). It cost the manager a manual reopen. Write "#N stays
  open; a follow-up PR finishes it".
- **`/tmp` differs between the Bash tool and Python on Windows** — a bash redirect to `/tmp/x` is
  invisible to `open('/tmp/x')`. Nearly made me write an unedited PR body back over itself. Use the
  scratchpad path for anything both touch.
- **An e2e suite that skips without its backend must be proven to FAIL when the backend is
  required**, or "skips cleanly" is indistinguishable from "never runs". `E2E_REQUIRE_CORE=1` +
  core down → exit 1 is that proof.
- **`bundle-budget --sync-readme` fills an EXISTING `<!-- bundle-budget:start/end -->` block; it
  does not create one.** After a re-sync adds that requirement, add the markers to the README by
  hand once, then run it.
- **Check a starter helper's real signature before writing a fixture for it.** `breadcrumbJsonLd`
  takes `(crumbs, env)` and already-localised paths; `productJsonLd` reads `attributes`,
  `brand_name`, `category` and guards with `=== null`, so an absent field throws.
- **Never probe one-line HTML with `sed -n '1,/<\/head>/p'`** — the whole document is line 1, so the
  range prints everything and any `grep -c` after it is a false pass. Compare byte offsets. This
  produced a wrong "server is fine" conclusion in the #274 diagnosis before I caught it.
- **hreflang outside `<head>` is ignored by Google.** Metadata landing in `<body>` is not only a
  Lighthouse point; it silently voids a multi-locale setup.
- **A test in a brand app runs in the ROOT `pnpm test` on every PR in the repo.** An assertion that
  compares against another window's file (the starter's `version`) turns *their* PRs red. Assert
  only the properties your code actually depends on.
- **A rename upstream is indistinguishable from a deletion** when you only record names. Identity
  keys must win over the deletion record, or a starter rename silently drops brand identity.
- **Write the falsifying mutation BEFORE claiming a guard works** (manager will hold future PRs to
  this). Three of mine were vacuous: a hardcoded hex Set, a 1% visual tolerance, a placeholder regex
  that matched then re-asserted the same pattern. The shape is always *asserting a property of
  things already selected for having it*. Pair every "X is removed" test with "Y survives".
- **An apostrophe inside a single-quoted JS string written via a bash heredoc breaks the parse** —
  `'` arrives literal. Reword instead.
- **Python `` in a non-raw string is a backspace, not a word boundary.** Three landed inside
  regex literals and ESLint's `no-control-regex` caught them. Use raw strings for regex text.
- **Do not invent the strings a test asserts absence of.** The 2.3 empty-state check guessed
  fallback text and collided with real copy ("Nothing here is designed to be replaced…"). Read the
  route's own message catalogue, and guard that the list is non-empty or every `not.toContain`
  passes vacuously.
- **Author the nav last, or test that links resolve.** The first 2.3 draft linked to four pages that
  did not exist. The link-resolution test is cheap and catches it.
- **`cms/<brand>/` is inside window 6's package dir but is my path.** It is outside `cms/tsconfig`'s
  include and outside the package `exports`, so content is JSON read from disk, not an import.
- **`toEqual` on parsed JSON ignores key order.** The merge-mode idempotency test passed while the
  real sync reordered a script. If the artefact is a file a reviewer diffs, assert the bytes.
- **vitest does not typecheck.** `pnpm --filter … test` was green while the root `pnpm typecheck`
  failed on an unused `@ts-expect-error`. Always run the root gate before committing.
- **Test every text token against every SURFACE, not just the page.** 2.2 shipped Stone at 4.36:1 on
  `muted` (Badge, CMS hero eyebrow) while passing on Paper. Lighthouse audits only PLP/PDP and
  scored a11y 1.00 straight through it. A per-page score is not palette coverage.
- **`border` and `input` are not the same job.** A field edge identifies a UI component (WCAG
  1.4.11, 3:1); a divider does not. The kit shares one light value for both — brand A does not.
- **A doc that praises what the code no longer does is a defect.** Three of 2.2's review findings
  were DESIGN.md claims the tokens contradicted (no-sixth-colour, the Stone rule, the avatar
  exemption). When changing a token, re-read the paragraph that justified it.
- **Setting a font token does not render the font.** Nothing in the kit/starter uses `font-serif`,
  so Newsreader loaded and styled nothing. `src/brand/theme.css` (imported from tokens.ts) is the
  brand-owned hook for element-level rules; global CSS imports DO work from any App Router module,
  but a separate file gets no `@tailwind` directives, so no `@layer`.
- **A visual-regression tolerance of 1% sleeps through a whole typeface change.** Use 0.002.
- **Read the issue's own acceptance criteria before writing the PR description.** 2.2 substituted a
  self-authored list and missed four required items.
- **The CI perf gate never runs for brand storefronts — it reports a vacuous pass in ~4 s.**
  `infra/ci/changes.sh:98` matches `apps/storefront-starter/`, not `apps/storefronts/`; and even
  when it fires, `ci.yml:229` runs `--filter @platform/storefront-starter perf`, so a brand's own
  `bundle-budget.json` / `lighthouserc.json` (:3101) are never read. REQUEST #283. **Until it
  lands, measure by hand at every brands task and quote the numbers in the PR** — do not read that
  green check as evidence. Verify a classifier claim by running it:
  `CHANGED_FILES="<paths>" bash infra/ci/changes.sh`.
- **`next/font/local` is a build-time transform with no runtime implementation.** Any vitest test
  that reaches `tokens.ts` must `vi.mock('next/font/local')`, and the import of the module under
  test has to be a dynamic `await import` so the mock is in place first.
- **`next/font` emits `<link rel="preload">` only when a `className`/`variable` is rendered.**
  Reading `.style.fontFamily` gets the @font-face CSS (in the root layout's chunk, so on every
  route) but no preload. Measured cost: CLS 0.0000 — the size-adjusted fallback absorbs the swap.
- **SEO scores ~0.58 locally until `ROBOTS_ALLOW_INDEXING=1`** — `/robots.txt` fails closed and
  returns `Disallow: /`. With it set: 0.92. Not a defect; do not chase it as one.
- **The PRESERVE list silently withholds new starter scripts**: `package.json` never takes them, so
  brand-a had missed `perf` and `bundle-budget` entirely. Diff the two package.json files after
  every sync.
- Newsreader's optical-size axis doubles the file (132 kB vs 58 kB weight-only). Check a variable
  font's axes before vendoring it.
- The clone drifts behind the starter fast (53 commits by 2.2). **Re-sync before any brand work**,
  commit the re-sync on its own, then build the brand change on top — a mixed commit is unreviewable.
- `Announcement` renders *inside* the default `Header` (`src/layouts/defaults.tsx`), not at the root,
  so it is not a document-wide injection point.
- The clone sits one directory deeper than the starter: `tsconfig.json` `extends`, `tailwind.config.ts` ui-dist glob and `playwright.config.ts` webServer `cwd` each need one more `../` — a byte-identical copy fails `next build` with TS5083 on `tsconfig.base.json`.
- Backgrounded `&` children of a Bash call can outlive the call (a stray Prism held :4010 and made the next `pnpm mock` die with EADDRINUSE while probes returned 401 = actually up). Check the port before assuming the mock is down.
- Integration 1 (2026-09-08): real Keycloak staff tokens are the default on the core's Admin API; `CORE_DEV_TOKENS=1` keeps `Bearer dev:<subject>` working locally. The storefront can run against the core with `STORE_API_URL=http://localhost:9000` (+ `CORE_STORE_API_FALLBACK=1` + `CORE_STORE_API_FALLBACK_URL=http://localhost:4010` on the core so unimplemented Store routes still answer from Prism). The admin uses `ADMIN_API_URL`.

## How to run & test this package
- `pnpm --filter "@platform/storefront-brand-a^..." build` once per fresh worktree (ui/cms/contracts dists), then `pnpm --filter @platform/storefront-brand-a build|start|dev|test|typecheck|e2e`. Mock: `pnpm mock` (:4010). App on :3101; `/health`. Against the core: `STORE_API_URL=http://localhost:9000` (core with `CORE_STORE_API_FALLBACK=1` + `CORE_STORE_API_FALLBACK_URL=http://localhost:4010`).
- Re-sync after merging main: `pnpm --filter @platform/storefront-brand-a sync`, review the git diff.

## Later phases (do not start until Memory-main says so)
### Phase 3 — Multi-store & HQ
Brands B and C the same way, using the onboarding flow; document what still needed a developer.
- [ ] Brand B
- [ ] Brand C
- [ ] Onboarding gaps report
