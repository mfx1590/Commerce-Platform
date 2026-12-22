# @platform/admin

Next.js App Router admin application. One app, two views — **HQ** and **Store** — decided by the
relations the signed-in principal holds. Everything the UI shows is derived from `GET /admin/me`;
the Admin API re-checks each operation's `x-permission` server-side, so UI gating is convenience,
never security.

Contracts: `@platform/contracts/admin`, **Admin API 0.4.0**.

## Run it

```bash
pnpm mock                            # Prism Admin API mock on :4011 (repo root)
pnpm compose:up                      # Postgres, Redis, Keycloak (:8180), OpenFGA, Redpanda
pnpm --filter @platform/admin dev    # http://localhost:3000
```

**`.env.local` is required before the first run.** `ADMIN_SESSION_SECRET` has no default — a
constant committed to the repository would be a key everyone has — so copy
[`.env.example`](./.env.example) to `.env.local` and generate one:

```bash
openssl rand -base64 32
```

Everything else has a working default matching the repo-root `.env.example`; set those only to point
somewhere else.

| Variable               | Default                 | Meaning                                                                      |
| ---------------------- | ----------------------- | ---------------------------------------------------------------------------- |
| `KEYCLOAK_URL`         | `http://localhost:8180` | Keycloak base URL                                                            |
| `KEYCLOAK_REALM_STAFF` | `staff`                 | Staff realm (customers live in another one)                                  |
| `ADMIN_OIDC_CLIENT_ID` | `admin-app`             | Public PKCE client                                                           |
| `ADMIN_APP_URL`        | `http://localhost:3000` | Origin used to build the redirect URI                                        |
| `ADMIN_API_URL`        | _unset_                 | Admin API base URL. Wins over `MOCK_ADMIN_API_URL`; set it to reach the core |
| `MOCK_ADMIN_API_URL`   | `http://localhost:4011` | Admin API base URL when `ADMIN_API_URL` is unset                             |
| `ADMIN_SESSION_SECRET` | **none — required**     | Encrypts the session cookie. Startup fails without it, in every environment  |

The app honours `$PORT` (default 3000, REQUEST #68) and answers `GET /health` with 200 for the
container probe. Keep it on 3000 for sign-in: the Keycloak client registers
`http://localhost:3000/*` as its only redirect URI. To run it elsewhere locally, set
`ADMIN_APP_URL=http://localhost:3000` so the `redirect_uri` still matches.

### Against the real core

`ADMIN_API_URL=http://localhost:9000` with `pnpm --filter @platform/core dev` running points the app
at the core instead of Prism; unset, it falls back to `MOCK_ADMIN_API_URL` and then to the contracts
package's `http://localhost:4011`. Nothing else changes: the same real Keycloak staff token is
forwarded as the bearer, because the core validates staff tokens from the same realm the app signs
into.

### Core mode (task 2.6, issue #118)

**Which API am I on?** Every page carries a line above its content, from a `GET {API}/health` probe
(`src/lib/api/api-mode.ts`, cached for a minute, 1.5 s timeout): the core answers 200, Prism 404.

- `Prism mock · contracts 0.4.6`, or `Core · contracts 0.4.6`: a quiet chip, all is well.
- **Warning line, never a block:** the core reports another contracts version (it sends
  `X-Contracts-Version` on `/health` once REQUEST #284 lands), does not report one yet ("version
  unknown"), or did not answer. The version on the app side is `CONTRACTS_VERSION` from
  `@platform/contracts` — as **built** into `packages/contracts/dist`. A stale `dist` shows up
  here as a mismatch: rebuild it (`pnpm --filter @platform/contracts build`).

**"Not available on this API yet."** A route the core has not mounted renders its own panel, which
names the route (`GET /admin/stores/{id}/customers`) instead of a missing record or an ended
session (`src/lib/api/not-implemented.ts`, core only):

- a **404 without the contract's `not_found` code** is an unmounted route (the core's own
  missing-record 404s always say `not_found`);
- a **401 while `GET /admin/me` with the same token answers 200** is the same thing before #265
  (Medusa's admin auth answers unmatched `/admin/*` with 401). An expired session fails both.

Against Prism nothing is reclassified, so the contract suite's forced `Prefer: code=401` stays a 401.
Screenshot: [`docs/core-mode/`](./docs/core-mode/).

**The whole e2e suite against the core.** `pnpm --filter @platform/admin e2e` is unchanged (Prism,
hermetic). With the stack up (`pnpm compose:up`, `pnpm --filter @platform/auth-sdk fga:seed`,
the core running):

```bash
E2E_API=core CORE_URL=http://localhost:9000 pnpm --filter @platform/admin e2e
```

In core mode the config starts no Prism, starts the app against `CORE_URL` (or reuses one already
answering `/health`), and fails fast with instructions if the core is not up. The journeys share
one body; `e2e/api-mode.ts` holds the few things that differ (display name, domain, key format,
which routes the core does not mount). **Core-mode journeys write into the shared local
database**: everything they create is stamped with the run (product handles, promotion codes, key
names), so reruns never collide, and nothing irreversible is confirmed on seeded data.
Core mode creates what it reads (#285, #430): the customers journey first links the seeded
customers-realm user (`jane@example.com`) to brand-a through the Store API (`e2e/core-customer.ts`,
idempotent) and reads that row back (#431: every core serves the admin customer routes since
#429; the placeholder branch is gone). The orders journeys place their own guest order through
the Store API (`e2e/core-order.ts`) — one order per journey that needs one (the orders list, and
since #357 capture → refund and buy label), each taking **one unit** of the first in-stock variant
among the first 20 brand-a products by ascending price, so every run lowers that variant's
available stock by one (`topUpStock` in packages/db restores the shared seed). In core mode the
mock's refund journey skips with its reason (the seeded manual provider authorises only; capture
is Stripe-only); `e2e/orders-core.spec.ts` captures and refunds the run's own order instead, and
skips with the same reason when the core answers 422 `provider_unsupported`. Run 2026-10-05
(core :9000): 22 passed, 1 skipped.
Recorded run 2026-09-28 (core from this branch on :9100 for that run only — the default and the commands above use :9000): mock 21 passed + 2 core-only skipped;
core 22 passed + 1 skipped (no refundable order). A CI variant is REQUEST #285 (window 5).

`e2e/catalog-core.spec.ts` is the deep catalog journey and runs in core mode only:

```bash
E2E_API=core CORE_URL=http://localhost:9000 pnpm --filter @platform/admin e2e catalog-core
```

It signs in as the seeded `store-admin`, creates a product with a fresh handle on brand-a, creates
its two variants from the matrix, publishes it (confirmation included) and checks the list agrees.
Every step asserts what the core returned — the id in the URL, `draft` then `published`, the
variant rows — and screenshots each state into `test-results/`. The run recorded for task 2.1
(2026-09-08, core 2.2 on :9000, real Keycloak token, OpenFGA permissions) is in
[`docs/real-core-run/`](./docs/real-core-run/): created as draft, variants created, published,
listed as published.

## Checks

```bash
pnpm --filter @platform/admin test           # Vitest — fast, hermetic, no services
pnpm --filter @platform/admin test:contract  # boots Prism itself and drives it with `Prefer: code=…`
pnpm --filter @platform/admin e2e            # Playwright: the store-admin journey (needs Keycloak)
pnpm --filter @platform/admin typecheck      # tsc --noEmit, including the test files
pnpm --filter @platform/admin build          # next build
```

Three layers on purpose. The unit suite stubs the network and runs in seconds. The contract suite
boots Prism, so a change to the contract's documented examples breaks a test rather than a screen.
The Playwright journey is the only one that touches the real realm, the real OIDC routes and the real
session cookie end to end — everything else stubs at least one of those. It needs port 3000, because
that is the only redirect URI the Keycloak client registers.

From the repo root, `pnpm lint && pnpm typecheck && pnpm test --filter @platform/admin` before
finishing a task. (Next's build output no longer trips the root lint and format checks — that was
REQUEST #44, fixed on main.)

## How the auth hook works

Authorization code + PKCE against the Keycloak staff realm. The client is **public** — there is no
client secret anywhere in this app; the code verifier is what binds the callback to the browser
that started sign-in.

1. `src/middleware.ts` gates every page. No session → redirect to `/api/auth/login?returnTo=…`.
2. [`/api/auth/login`](./src/app/api/auth/login/route.ts) generates `state` and a code verifier,
   parks both in short-lived httpOnly cookies and redirects to Keycloak's authorization endpoint
   with `code_challenge_method=S256`.
3. [`/api/auth/callback`](./src/app/api/auth/callback/route.ts) checks `state`, redeems the code
   with the verifier, and seals the token set into the session cookie.
4. [`/api/auth/logout`](./src/app/api/auth/logout/route.ts) signs out in a fixed order (#353):
   it **ends the realm SSO session server-side** first (the refresh token posted to Keycloak's
   end-session endpoint), then drops the local session (both cookie chunks, `Clear-Site-Data:
"cookies"`, `no-store`), and only then sends the browser to Keycloak's end-session with
   `id_token_hint` and the registered `post_logout_redirect_uri` (`<app>/`). Abandoning Keycloak's
   "Do you want to log out?" page no longer matters: the next admin request meets a real sign-in
   form. Before #353 the app already cleared its cookies, but the still-live realm session signed
   the user straight back in on the next request. Keycloak unreachable: the local session is still
   dropped.

**Where the tokens live.** The whole token set is AES-GCM encrypted with `ADMIN_SESSION_SECRET` and
stored in an httpOnly, `SameSite=Lax` cookie (`secure` in production). Keycloak tokens exceed the
4 KB per-cookie limit, so the sealed value is split across `admin_session.0`, `admin_session.1`, …
and rejoined on read; a shrinking session clears its stale tail. A cookie that does not decrypt is
simply treated as signed out.

**Where the tokens do not go.** No client component ever receives one. `src/lib/api/admin.ts` is
`import 'server-only'`, so importing it from a `'use client'` file is a build error rather than a
leak. Client components reach the API through server actions and route handlers.

**Refresh.** Only the middleware can still write cookies for the current request, so it is the one
place that refreshes: within 60 s of expiry it redeems the refresh token, updates both the incoming
request and the response, and a failed refresh starts a clean sign-in rather than rendering with a
token the API would reject.

**Liveness (#353).** A sealed cookie cannot be revoked, so the middleware also asks Keycloak whether
the session behind it still exists (`sessionIsLive`, the userinfo endpoint; `src/lib/auth/liveness.ts`). It fails **closed** — a 401, any other answer, or no answer sends the admin to
sign-in, never a 500 — and a live answer is cached **30 s per Keycloak session id (`sid`), per
process, best effort**; a successful refresh counts as live. This is the admin app checking its own
session only: the core is not involved and keeps verifying access tokens offline against the
realm's keys.

**What a copied cookie can still do.** A copy of the session cookie taken before Sign out is
accepted by this app for at most 30 s after Sign out (an instance that checked it just before), and
then sent to sign-in. Its access token is a JWT the core verifies offline, so anything else that
holds the raw access token can use it against the core until the token expires (`access.token.lifespan` 900 s on the admin-app client). Ending that window would need the core to check the
session, which is the core's design decision, not this app's.

## Two views, one app

Which sections exist is fixed; which of them _you_ see is a pure function of the `Principal` from
`GET /admin/me`. That function lives in [`src/lib/nav/`](./src/lib/nav/) and imports nothing from
`next/*`, so it is unit-tested directly against fixtures for all seven seeded roles.

| View                  | Sections                                                  | Gated on                               |
| --------------------- | --------------------------------------------------------- | -------------------------------------- |
| **HQ** (`(hq)`)       | Stores, Warehouse, Finance, BI, Roles, Onboarding         | relations on `organization:hq`         |
| **Store** (`(store)`) | Catalog, Orders, Customers, Promotions, Content, Settings | relations on the selected `store:{id}` |

`src/lib/nav/sections.ts` is the catalogue, and every entry carries a `why` naming the contract
operation its gate comes from — `Settings` requires `store_admin` because `updateStore` does.
`src/lib/nav/relations.ts` mirrors the OpenFGA model in ADR 0002, so implication works: an
organization `owner` is a store admin everywhere, `store_admin` implies `store_staff`, and any
organization relation makes you a store `viewer`. Finance is organization-only by construction — no
number of stores adds up to it.

**Three gates, not one.** Hiding a nav entry is the weakest of them:

1. the nav does not render the link;
2. the page's `HqSectionGuard` / `StoreSectionGuard` renders a 403 panel if you type the URL anyway (only when
   `/admin/me` answered: a failed principal read is shown as its own failure, never as a missing relation, #860),
   and the store layout re-validates the store id against `stores[]` on _every_ request;
3. the Admin API re-checks the operation's `x-permission`. This is the only one that is security.

**The store switcher** lists exactly `stores[]` — nothing inferred. The choice is remembered in the
`admin_selected_store` cookie, but the cookie is only a hint: it is re-validated on every request,
so revoking someone's access to a store takes effect on their next page load rather than at cookie
expiry. Switching keeps you on the same section (Orders on brand-a → Orders on brand-b).

**Adding a section** means one entry in `src/lib/nav/sections.ts` (with its `why`), a folder under
`src/app/(hq)/` or `src/app/(store)/[storeId]/`, and a row in the test matrix in
`test/navigation.test.ts`. Nothing else knows the list.

## The Medusa rail (task 2.1b, issue #192)

The product is called Medusa, so the navigation **is** Medusa: the head artwork sits top-left and
one procedural SVG serpent grows per section the principal may see, its label at the tip. The brief
is `docs/admin-design.md` and the behaviour reference is `docs/design/medusa-rail-prototype.html`;
pixel parity was never the goal, the sequence and the accessibility rules were.

**Where the sections come from.** Exactly where they came from before: the shell still calls
`hqNavItems` / `storeNavItems` and hands the already permission-filtered lists to
`src/components/rail/MedusaRail`. A section the user lacks never grows a serpent; the Store/HQ scope
switch appears only when both scopes have sections. The rail fetches nothing and decides nothing —
the API re-checks every `x-permission` underneath, as always.

**What moves, and when** (`rail.config.ts` holds every number, `serpent-geometry.ts` every
position — pure arithmetic, no `getTotalLength`, so the same code runs in jsdom):

- _Load sequence_, once per session (`sessionStorage`): the head surfaces (1.6 s), then each
  serpent draws itself out of the crown (1.1 s, staggered 160 ms) and its head and label arrive.
- _At rest_: the head breathes (7 s), each serpent sways on two sine terms (≤ 9 px), teal motes
  drift up on a canvas behind the head.
- _Hover / focus_: the serpent lifts toward the pointer, thickens by 2 px, the gold eye pulses and
  the tongue flicks; the active serpent stays lifted. _Gaze_: head and serpents lean a few pixels
  toward the pointer.
- One `requestAnimationFrame` loop writes attributes directly (React is not re-rendered per frame)
  and pauses while the tab is hidden. Nothing on the content side ever animates.

**Accessibility and fallbacks (non-negotiable).** Every serpent is a real button —
`role="button"`, `tabindex="0"`, `aria-pressed`, a visible focus ring at the label — and Enter or
Space follows it. **List view** (`RailList`: plain links with `aria-current`) replaces the serpents
under `prefers-reduced-motion` (toggle locked on, no animation is set up and the session's intro
flag is not consumed), by default on touch devices (`hover: none`), or whenever the user ticks the
toggle, which persists per browser in `localStorage` (`medusa-list`). Under 860 px the rail becomes
a 520 px band above the content. axe runs on both views in `test/rail.test.tsx`.

**Design tokens.** `src/app/globals.css` is the only file that names a colour or a font family: the
brief's dark set (ground, surface, line, stone, ink, verdigris, gold, critical/warn/ok) mapped onto
the semantic utilities components already used (`bg-surface`, `text-muted`, `text-accent`, …), so
the data-table, forms, state panels and pills restyled without a rewrite. `gold` is for the
serpents' eyes and highlights and is never used for text. Measured contrast sits next to the
tokens. Fonts (Cinzel for the wordmark and page titles, IBM Plex Sans, IBM Plex Mono for numbers)
are committed as latin woff2 under `public/fonts` with their OFL licences and loaded with
`next/font/local`, so no build touches the network and no page loads a third-party script.

**Screenshots** for the PR are taken by `e2e/rail.spec.ts` into `docs/medusa-rail/` (store scope,
list view; the HQ scope needs a principal with HQ relations, which the Prism example never is, so
that test runs with `E2E_API=core` signed in as the seeded `finance` user). For task 2.1b the core
could not boot from `main` (#202: Medusa's job loader rejects `src/jobs/index-products.ts`), so
`hq-scope.png` was rendered by the same test against a Prism started on a scratch copy of the spec
whose `/admin/me` example is the `finance` principal — the real app, a real Keycloak sign-in, a
mocked principal. Re-take it against the core once #202 lands.

## Lists: the data-table primitive

Every list screen uses one component, [`DataTable`](./src/components/table/data-table.tsx). It is a
renderer, not a data engine: `manualPagination`, `manualSorting` and `manualFiltering` are all on,
because the contract returns `{ page, limit, total, items }` and the server decides what is in it.

**State lives in the URL, not in React.** `src/lib/table/query-state.ts` parses `?page=2&q=tee` into
a `TableQuery` on the server and serialises it back on every interaction, omitting anything at its
default so `/stores` stays `/stores`. That makes every list linkable, back-button correct and
reproducible from a bug report. A page reads it once and hands it down already parsed, so the first
paint matches the link that was opened:

```tsx
const query = parseTableQuery(
  params,
  PRODUCT_FILTER_KEYS,
  PRODUCTS_TABLE_DEFAULTS,
  PRODUCTS_SORTABLE_COLUMNS,
  PRODUCT_FILTER_RULES,
);
const result = await readUnlessInvalid(query, () =>
  listProducts(storeId, toContractQuery(query, { sortable: true })),
);
```

`parseTableQuery` only keeps filter keys you declare, so a hand-added `?injected=1` never reaches the
Admin API as an undeclared parameter.

**Sort and filter values are checked against the contract (#870 item 2).** Every list passes its operation's
sortable columns and its filter rules (`src/lib/table/filter-rules.ts`: text, uuid, enum, date-time, date, integer,
boolean, taken from the parameter's type in `admin-api.yaml` or `accounting.yaml`).

- **A sort the operation doesn't take falls back to the default, silently.** A sort can't show more than was
  asked for.
- **A filter value that breaks its rule stops the read and is named** ("These filters can't be used", with Clear
  filters). Dropping it would widen the result. A filter given twice is named the same way.
- **While a filter is refused, the page offers Clear filters and nothing else:** no export, search, bulk, page
  size or paging, since each would act on the list without that filter. `DataTable` refuses to render its
  controls for such a query too (#1040 review).
- **Server paths send the checked values only** (`checkedQuery` in `filter-rules.ts`): a value is trimmed, a list
  of any length is named, and nothing raw reaches the Admin API from bulk or an export.
- **Each path checks for itself, with the same rules:** the page (`readUnlessInvalid`), the POST searches
  (`search-lists.ts`), bulk "all matching" (`runStoreBulkAction`'s `filterRules`) and the CSV exports
  (`exportStoreList` / `exportHqList`, where the rules are required).
- **`test/list-params-drift.test.ts` is the table:** per operation, the sortable columns, the filter keys and
  each filter's rule against the yaml (a `$ref` parameter counts). It also fails when a `parseTableQuery` call
  skips the columns or the rules, or a bulk action on an API list skips its rules.
  - The merchandising rules are filtered in memory (the API has none, #991), with the admin's own rules
    (`RULE_FILTER_RULES`). A bulk action given no rules refuses any filter rather than dropping it.

**Sorting is server-driven, and opt-in per operation.** Admin API 0.2.0 added `sort`/`order` to the
four list operations the admin app renders as tables (CONTRACT CHANGE #56), each with its own enum of
sortable fields. `toContractQuery` therefore still withholds them unless the caller passes
`{ sortable: true }`, so a table built on some other endpoint cannot send a parameter that endpoint
does not define. A screen turns sorting on in two places — `sortableColumns` on the table (the
contract's enum, nothing more) and `{ sortable: true }` on the query — and declares the contract's
own default sort in its `TableQueryDefaults` so the default stays out of the URL. `listStores` sorts
by `code`, `name`, `status`, `created_at`; `listProducts` by `title`, `handle`, `status`,
`created_at`, `updated_at`.

**Selecting a page never selects the rest of the result set.** The header checkbox ticks the rows you
can see. Only once a full page is ticked, and only if more rows match, does the bar offer
"Select all N matching" — a separate, deliberate click that switches the selection into
`all-matching` mode (with an exclusion list, so you can still untick individuals). `describeSelection`
gives a bulk action the exact wording for its confirmation, so "delete selected" is never ambiguous
about whether it means 20 rows or 4 000. The model is pure and lives in
`src/lib/table/selection.ts`.

**Accessibility.** The table carries an `aria-label` and an off-screen `<caption>`; sortable headers
are real `<button>`s inside `<th aria-sort>`, so the sort state is announced rather than only drawn;
the range line is `aria-live="polite"`; the bulk bar is a `role="status"`; and a column that cannot
be sorted never claims it can.

### Bulk actions, page size and filters (#870 wave 1 item 2)

A table offers bulk actions by passing `bulkActions={(selection, { clear }) => …}` to `DataTable` with one `<BulkAction>` per action. The server action calls `runStoreBulkAction` (`src/lib/table/bulk-server.ts`), which:

- refuses up front without the operation's relation, and again per row before each call;
- resolves the selection on the server: ticked ids (≤ 500), or "all matching" by re-running the list with only the table's filter keys. That is refused if the total moved since the user saw it, or if it is over 500;
- runs 4 rows at a time and reports every row as done / skipped (409) / failed / refused / outcome unknown (0 or 5xx, never retried).

There is no bulk endpoint in the Admin API; this is N single calls by design.

The confirmation states the exact count and, for "all matching", the filters in words (`filterNames` on `BulkAction`). A `destructive` action (no undo) needs the count typed. The report downloads as CSV.

**Export CSV** (`ExportCsvButton` plus a server action over `exportStoreList` in `src/lib/table/export-server.ts`) writes the current filtered and sorted list, up to 1,000 rows. The action checks the store section itself with `refuseUnlessSection`, the same predicate as `StoreSectionGuard`, because a server action is reachable without the page. It sends only the table's filter and sort keys, and `csvCell` neutralises formula cells.

**Bulk capture** (`bulk-capture.tsx`, `actions/bulk-capture.ts`, `lib/orders/bulk-capture.ts`) is money:

- ticked orders only, at most 100;
- a read-only preview with the per-currency totals, then the count typed;
- each order captures its current total capped at its authorisation, always sent as `amount_minor`;
- Stripe authorisations only;
- a preview is dropped if the ticked orders change after it;
- each row is re-read, and is not captured if its amount changed since the preview;
- an unknown outcome is never retried.

Live today: Catalog Publish / Archive…, Orders Cancel… (a reason is required; each row says whether the authorisation was voided or a captured payment needs a refund, because cancelling never refunds). A run that throws is shown as "outcome unknown" and is never retried. The rows are checked against the principal loaded once per action (`refusalFor`), not one `GET /admin/me` per row. Every DataTable has a 20 / 50 / 100 page-size picker. `SelectFilter` and `DateRangeFilter` (`src/components/table/url-filters.tsx`) expose list parameters that had no control: Orders placed from / to, and Catalog category.

## Forms: `useContractForm`

Every form in this app is built the same way:

```tsx
const { form, submit, formError, isSubmitting } = useContractForm({
  schema: storeCreateSchema,
  action: createStoreAction,
  defaultValues,
});
```

**One schema, both sides.** `src/lib/forms/schemas.ts` holds Zod schemas mirroring the contract
input types. The client validates with them and the server action re-validates with the same object,
so the two cannot disagree about what is valid. They are hand-written rather than generated on
purpose: `admin-api.yaml` marks almost every input property optional because `POST` and `PATCH`
share one schema — `StoreInput` has no `required` list at all — so a generated schema would accept
an empty create form and let the server say no. Each form gets what it actually needs
(`storeCreateSchema` demands what a store cannot exist without; `storeUpdateSchema` is the same
fields, all optional).

The schemas cannot silently rot: a `MatchesContract` type assertion fails the build if a field name
or a value type drifts from `AdminComponents`.

**Server errors land on the control that caused them.** The contract names the offending field —
`400 { code: validation_error, details: { field: 'handle' } }` and `409 { code: conflict, … }` — so
`mapServerError` attaches the message to that input via `setError`, focusing the first one. A field
the form does not render is raised to `formError` with the field name kept in the text, because a
message pinned to an invisible input is a message nobody reads. A `403` is rewritten in terms of the
missing relation; a transport failure says the API is unreachable rather than showing `ECONNREFUSED`.
Server errors are cleared on the next submit, so a stale "handle already exists" never sits under a
handle the user has since changed.

Actions return an `ActionResult` and never throw at the form — `toActionResult(result, knownFields)`
does the mapping server-side, so the browser never has to know the Admin API's error shape:

```ts
'use server';
export async function createStoreAction(values: StoreCreateValues) {
  const parsed = storeCreateSchema.parse(values); // re-validate; the client is not trusted
  return toActionResult(await createStore(parsed), fieldNames(storeCreateSchema));
}
```

**Money is edited as integer minor units.** `MoneyField` shows major units but reports an integer:
what the user types is parsed by string manipulation (`src/lib/forms/money.ts`), never by
multiplying a float, because `12.10 * 100` is `1209.9999999999998` and a cent lost in a price list
is a cent lost in the ledger. It is currency-aware — JPY takes no decimals, EUR two, KWD three — and
accepts a comma as the decimal point while rejecting group separators rather than guessing at
`1,234`.

**A refused principal is not a form error.** `toActionResult` puts a 401/403 on the result as
`refusal: { status, error }` alongside the (empty) field errors, `useContractForm` exposes it, and
`ActionRefusal` — used in place of `FormError` — renders the same `ApiStatePanel` a screen renders
when it cannot load. "You need `store_staff` on `store:brand-a`" is a different kind of message
from "handle must be kebab-case": one names a control, the other names a person, and nothing about
pressing Save again helps with the second.

**Optimistic UI is opt-in.** `useContractForm` takes an `optimistic` callback and runs it only when
one is passed. An admin form that shows a save as done before the server agreed is a form that lies
about whether a price changed.

## The screens

**HQ · Stores** (`registry`). `/stores` lists the registry; `/stores/new` creates one (brand
onboarding step 1, `owner` on `organization:hq`); `/stores/{id}` is the record plus its domains,
sales channels and API keys. The four sub-resources are fetched in parallel and each may fail on its
own — listing API keys needs `store_admin` while reading the store needs only `viewer`, so a viewer
still sees the store rather than an error page.

**The API key shown once.** `createApiKey` is documented as returning the plain key exactly once. It
lives in one component's state and nowhere else: never in the URL, never in storage, never sent back.
The list only ever holds `key_prefix`, so once the panel is dismissed the value is gone — which is
why the reveal carries a warning and a copy button rather than a "show again" control.

**Store · Catalog** (`catalog`). `/{storeId}/catalog` lists products with the contract's own filters
(`q`, `status`) and sort; `/{storeId}/catalog/new` and `/{storeId}/catalog/{id}` are the same form,
which previews the variant matrix as options are typed — `variantMatrix` is a pure function with its
own tests, because 3 sizes × 2 colours must be 6 variants and quietly producing 3 would corrupt a
catalog. On the create page, media is an ordered list of URLs (row 1 is the thumbnail) with move up /
move down; the server action renumbers `position` from the array order. On the product page the
**Images** card owns the images instead (#870 item 5): upload through a server action that checks the
type from the file's bytes and signs the Cloudinary upload server-side, alt text required, reorder,
variant, delete — and the Details form there never sends `media`, because `updateProduct` replaces
the whole set. Publish and
archive each sit behind an inline confirmation — publish because it emits `product.published` and
makes the product visible to shoppers, archive because `DELETE` is the verb even though the
contract archives rather than hard-deletes — and both render what the server returned (`status`,
`published_at`). Variants are created deliberately from the gap between the option matrix and what
exists (one button per row, or "Create all N"), and edited inline (SKU, title, price per currency).
`/{storeId}/catalog/merchandising` lists the search rules (pin / boost / hide per category or
search query) with filters over the full list the API returns, an editor that picks products
by name, bulk enable / disable / delete, a CSV, and "Publish to search", which reports each rule
from the list read back afterwards (the API answers with counts only) and says when its counts
disagree; see "Merchandising rules: what they do" below. `/{storeId}/catalog/categories` assembles the tree from the flat list, showing an orphan at the root
rather than dropping it, and is the source of the category picker.

Every catalog mutation is a server action that calls the Admin API, which re-checks the operation's
`x-permission`; a 401/403 comes back as `refusal` on the `ActionResult` and `ActionRefusal` renders
the same `ApiStatePanel` a screen would — never a one-line message that reads as "try again", and
never a silent no-op. A 400 or 409 names a field and lands under that input.

## Orders (task 2.2, issue #114)

**Store · Orders** (`orders`). `/{storeId}/orders` lists `listOrders` with the contract's own
filters (three status groups as pressable pills, `q` for order number or email) and sorts, all
held in the URL like every other table. Money arrives as `{ amount_minor, currency }` and is
rendered in the store's `default_locale`; the store is read in parallel and fails alone. Every
status is a pill with its name — the tone is a second cue, never the only one.

`/{storeId}/orders/{orderId}` is the detail: lines, totals, addresses (server-rendered, so the PII
never reaches a client component), shipping method, one timeline from payments, refunds,
shipments and returns, and the actions. Which actions are _offered_ comes from
`src/lib/orders/permissions.ts` (one flag per operation's `x-permission`) and
`src/lib/orders/quantities.ts` (what the order's state still allows); every one asks first, and
the API re-checks the relation — a refusal renders as `ActionRefusal`, never a silent no-op.

**`undefined` never crosses into a server action.** React drops an object property whose value is `undefined` on
the way, so "clear this setting" sent as `{ path: undefined }` arrived as nothing and the card said "Saved" (#1011
review; live since #968). Clear is `null`; `ActionValue` (`lib/forms/action-value.ts`) has no `undefined` in it, so
TypeScript refuses the old shape, and `test/action-encoding.test.ts` runs arguments through React's own encoder and
decoder. The settings action also refuses a path its card does not edit, rather than answering "Saved" for it.

**Why an order was cancelled (#922).** `cancelOrder` takes a reason CODE (`lib/orders/cancel-reasons.ts`: the
contract's six, with the words staff read, pinned by `test/cancel-reasons.test.ts`) and an optional note of at most
500 characters.

- The order page asks for both: a select with nothing chosen, and a note with a live counter and the line "Kept on the
  order, never in the audit log, removed by customer erasure." A guest order says instead that erasure does not reach its
  note (#1012). The note is counted in characters, as the core counts it, and a refusal the core names (`details.note`,
  e.g. an erased customer) is shown on the note.
- Bulk Cancel… asks once for a code and sends it with every order. It has no note: one note copied onto many orders is
  personal text multiplied.
- The timeline's "Order cancelled" entry is driven by the code, so a cancellation without a note still shows; the
  note follows the reason. An order cancelled before codes existed shows its old text under "Other".
- The audit screen and its export show the code and whether a note was given (`reason_code`, `note_present`), never
  the note. Old audit rows keep their free-text `reason` withheld.

| Action                                              | Relation                          | Guard in the UI                                                                          |
| --------------------------------------------------- | --------------------------------- | ---------------------------------------------------------------------------------------- |
| Cancel order                                        | `store_admin` on the store        | nothing shipped, order open, a reason code chosen (#922), an optional note ≤ 500         |
| Lower a line / cancel a line                        | `store_admin`                     | before fulfilment; the last line is never offered (the contract's 409)                   |
| Refund                                              | `support`                         | ≤ captured − refunded-or-pending; the store's support ceiling stated                     |
| Request return                                      | `support`                         | per line ≤ shipped − returned                                                            |
| Fulfil, pick, pack, update shipment, receive return | `operations` on `organization:hq` | warehouse from `listWarehouses`; per line ≤ fulfillable; status-appropriate buttons only |
| Capture a payment (#357)                            | `store_admin`                     | `authorized` payments only; whole or part, ≤ the authorised amount; asks first           |
| Buy a label (#357)                                  | `operations` on `organization:hq` | `packed` shipments only; asks first (the carrier charges)                                |

**Checked on the server too (#357).** Every order server action starts with the same guard as the
registry's (`refuseUnlessPermitted`, `src/lib/permissions/guard.ts`): it refuses with the
contract's 403 body before the Admin API is called unless the principal holds the operation's
`x-permission` from `ORDER_PERMISSIONS` (pinned against `admin-api.yaml`), and path ids must be
uuids. `test/orders-actions.test.ts` has one case per action proving the refusal comes first.

**Capture and Buy label** (Admin API 0.4.9). The **Payments** card lists each payment with Capture
on an `authorized` one: the question names the authorised amount, a part can be captured instead
(minor units, never more than authorised), and only the confirmation sends. The shipment row offers
**Buy label** on a `packed` shipment; afterwards the row shows the **Label** link and the tracking
number. A provider or carrier that cannot do it — the manual ones answer **422
`provider_unsupported`** — is a neutral note ("not available for this payment provider", "…for this
shipment's carrier — attach the tracking number with Update instead"), not an error panel; a 409
(not `authorized` / not `packed`, or more than authorised) is a message. Refund keeps listing
captured payments only. The header shows the status the core reports with its #350 meaning
(`src/lib/orders/lifecycle.ts`) — never one derived from payments or shipments.

Screenshots **against the Prism mock** (a scratchpad stub in front of it gave the order example an
authorised payment and a packed EasyPost shipment, and an owner principal so both actions are
offered): `docs/orders/capture-question.png`, `capture-done.png`, `capture-manual-provider.png`
(the 422 note), `label-question.png`, `label-created.png`, `order-detail.png`.

**Refunds are idempotent by construction.** The contract requires an `Idempotency-Key`; the form
mints one per attempt (`idempotencyKeyHolder`, `src/lib/orders/refunds.ts`) and re-sends the
_same_ key after any failure — network, 5xx, 409 — so a request that timed out after the provider
acted cannot refund twice. A success mints a fresh key for the next refund. The unit test proves
both halves; the server action refuses a key shorter than the contract's minimum before it builds
a request.

**Pick lists** (`/{storeId}/orders/pick-lists`) is the warehouse view: shipments waiting to be
picked or packed, grouped by warehouse, with Pick/Pack from the row. It needs `operations` on HQ
and says so with the relation panel when the principal lacks it.

**Against the real core** (task 2.2, 2026-09-24): with `ADMIN_API_URL` pointed at a core built
from `main` (Phase 2 complete) and a real `store-admin` sign-in, the list showed the four orders
placed by the storefront's live checks and the detail rendered #1003 in full — `docs/orders/
core-list.png` and `core-detail.png`. The run is what found that the core omits optional address
fields rather than sending `null`; `AddressBlock` treats both alike. Five operations have no
example in 0.4.5 and cannot be driven through Prism (CONTRACT CHANGE #261): their contract tests
are skipped with the issue in the reason and un-skip when the examples land.

## Customers and consent (task 2.3, issue #115)

**Store · Customers** (`customers`) needs `support` on the store (Admin API 0.2.1+: customer
records are personal data). The navigation hides the entry from anyone else and a direct URL renders
the 403 panel naming the relation — an analyst sees the aggregate screens in the HQ view, never a
customer. `/{storeId}/customers` lists with the contract's sort and an email-or-name search;
`/{storeId}/customers/{customerId}` is the record.

**The PII rule.** Email, name, phone, identity and consent are rendered in the server component,
behind the gate. A client component receives exactly the fields it shows: the edit form its four
inputs, the erase control only ids. Nothing is logged, on either side.

**Consent** is shown per channel — granted, when, source — read from the contract's free-form
`consent` object by `src/lib/customers/consent.ts`, which accepts the documented
`channel → { granted, at, source }`, a bare boolean, and anything else (rendered verbatim so a
backend's extra shape is visible rather than hidden or fatal). Consent is recorded by the storefront
and the core; there is no operation to edit it here.

**Erase (GDPR)** calls `eraseCustomer` (`store_admin`): a typed `ERASE` confirmation, a `202` with
no body reported as "scheduled", the page re-reads and shows `erased`, after which the record is
read-only. Addresses, a GDPR **export** and a customer-groups picker wait on CONTRACT CHANGE #264
(three additive operations, accepted in principle) — no placeholder UI until they exist.

**Against the real core:** the customers module is Phase 3 (window 13). Today the core answers
**401** for the unmounted route (Medusa's admin auth catches unmatched `/admin/*` paths — #265),
so the screen shows the session-ended panel (`docs/customers/core-unimplemented.png`); once the
core answers the contract's 404, task 2.6 turns that into a "not implemented yet" panel.

### Customers as a specialist's tool (#870 wave 1 item 4)

**The list** has a group picker over `listCustomerGroups` (`viewer`, against the list's `support`,
so it cannot widen anything) and shows each group's name rather than a uuid fragment. There is
**no CSV export**, deliberately: a customer-list export is a bulk extraction of emails, phones and
addresses and needs its own decision (store_admin, audited, with a stated reason). A test asserts
the list offers none.

**The orders link carries `customer_id`, never the email.** A URL reaches browser history, the
referrer of whatever loads next, and any log that records paths. `listOrders` has taken an exact
`customer_id` since Admin API 0.4.24 (#569). `ORDER_FILTER_KEYS` has to list it or
`parseTableQuery` drops it and the link shows every order while looking filtered; the orders list
also states when it is showing one customer.

**The detail page** renders addresses and the consent ledger on the server. `Address` is a record
`src/lib/client-safe.ts` polices, and these panels need no interactivity, so no projection of an
address exists at all. The consent ledger (`listCustomerConsents`) sits beside the current-state
table: the embedded `Customer.consent` is what is true now, the ledger is who decided what, when,
from where, and under which policy version.

**Cross-brand identity is HQ-only and ids-only.** `getCustomerIdentity` needs `support` on
`organization:hq`; a store admin with every relation on their own stores is refused by design, so
the page tells them that in a sentence and never makes the call. The answer carries store and
customer ids, so the panel names the stores, links to each record, and says that the other
records' names are not shown — reading one would be a second `getCustomer` behind a gate the
reader may not hold on that store.

**The GDPR export trail, and handing a bundle over.** `exportCustomer` and `listCustomerExports`
are both `store_admin`, so a `support` reader is told as much and the trail is not fetched for
them. The trail says who asked (a customer's self-service request is labelled, never named), what
became of the bundle, and how often it was downloaded. The staff-name lookup is `owner` on
`organization:hq`, so it is skipped for a store admin instead of fetching a certain 403.

A ready bundle is downloaded through `GET /{storeId}/customers/{customerId}/exports/{exportId}`,
which gates on `store_admin` **in the handler** before fetching anything — a route is reachable by
typing a URL, which a section guard cannot stop. `src/lib/customers/bundle.ts` reads the response
as text and the handler streams it as an attachment: it is never parsed, rendered or logged, and
the session token is attached server-side so nothing authenticating reaches a URL. A 410 becomes
`export_expired` ("request a new export"), because a purged bundle is the normal end of its life.
`mayAdministerCustomer` in `src/lib/customers/permissions.ts` is the single predicate the page and
the route share, so the screen and the handler cannot disagree about who may do this.

**A group is assigned by name**, through the same schema and the same action; the action's own
`refuseUnlessPermitted('updateCustomer', storeId)` is the server-side check, and the core writes
the audit row that then appears in the customer's Activity panel.

## Promotions and price lists (task 2.4, issue #116)

**Currency comes from the store, never a default (#810).** Money inputs parse with the currency's
digits (JPY has none), so the new-promotion form, the promotion edit form and the new-price-list
form render only when the store read succeeded; otherwise the error panel stands in their place.

**Store · Promotions** (`promotions`). `/{storeId}/promotions` lists with the contract's sort and
describes each value per type — basis points for a percentage, minor units for a fixed amount,
the quantities for buy-x-get-y — plus a 30-day usage card from the marketing promotion report
(window 17's route, read here; it fails alone). `/{storeId}/promotions/new` and
`/{storeId}/promotions/{id}` are one form (`src/lib/promotions/form.ts` maps the typed fields onto
`PromotionInput` / `PromotionPatch`, `MatchesContract`-pinned): the value input follows the type,
conditions and limits are plain fields, stackable and exclusive exclude each other, and `code` /
`type` are read-only on edit because the contract's patch has neither. Every mutation needs
`store_admin`, is re-validated in the action and re-checked by the API.

**Price lists** live under Promotions (`/{storeId}/promotions/price-lists`). The contract offers
list, create and a bulk price upsert — no update or delete of a list, no read of a list's prices —
so the editor (`/{storeId}/promotions/price-lists/{id}`) reads current prices from the products'
variants (`variant.prices` by `price_list_id`) and writes with `upsertPrices`, changed rows only.

**CSV import posture.** Paste a CSV, press Preview, read the verdict per row, then Import: only the
rows the preview accepted are sent, and the server action re-validates the whole batch again
(`priceUpsertBatchSchema`) and refuses it entirely — naming the row — if anything slipped in.
Rejections are named: a non-integer minor amount for the currency (`12.345` in EUR, `12.5` in JPY),
words, negatives, an unknown SKU, a compare-at below the amount, a bad minimum quantity. Amounts
are parsed by `parseMoney`, string arithmetic, never a float. The action also refuses a
compare-at below the amount (the preview and the core refuse it too); every refusal class has a
batch test in `test/pricing.test.ts`, which is the standard for any money-adjacent import.

## Store settings (task 2.5 + 2.5b, issue #117; Admin API 0.4.8)

**Payment (#825).** "Pay on invoice" is `settings.payment.invoice_allowed`. Without it, and without the store's
Stripe key, `GET /store` offers no payment method and no order can be placed.

`updateStore` replaces the whole `settings` object, and other modules keep keys there, so
`updatePaymentSettingsAction` (store_admin, checked server-side first) works like this:

- it re-reads the store;
- it refuses if the page's `updated_at` is older than the store's;
- it sends back every key with only `payment.invoice_allowed` changed (`withInvoiceAllowed` in
  `src/lib/settings/payment.ts`);
- it never writes the derived `payment.methods`.

The contract has no If-Match, so a write landing between the re-read and the PATCH is still possible (one
request wide). The core's 422 `details.settings` is said in words.

**Store · Settings** (`settings`, `/{storeId}/settings`) is open to **store_staff and up**, and
read-only below store_admin. One page, four cards, each form offered only to the relation its
operation needs and otherwise replaced by a line naming that relation (`src/lib/settings`):

| Card           | Read (x-permission)             | Write (x-permission)                                                      |
| -------------- | ------------------------------- | ------------------------------------------------------------------------- |
| General        | `getStore` — viewer             | `updateStore` — store_admin (name, status, defaults, enabled sets)        |
| Domains        | `listDomains` — viewer          | `addDomain`, `updateDomain` (make primary) — **owner on organization:hq** |
| Sales channels | `listSalesChannels` — viewer    | `createSalesChannel` — store_admin                                        |
| API keys       | `listApiKeys` — **store_admin** | `createApiKey`, `revokeApiKey` — store_admin, publishable only here       |

**Checked on the server, not only in the page.** Every registry server action
(`src/app/actions/stores.ts`) starts with `refuseUnlessPermitted(operation, storeId)`
(`src/lib/permissions/guard.ts`): it loads the principal from `GET /admin/me` and refuses with the
contract's 403 body unless the principal holds the operation's `x-permission`, before the Admin API
is called — a server action is a public POST, reachable whatever the page offered. The relations
come from one table, `REGISTRY_PERMISSIONS` in `src/lib/settings`, which also drives what the page
offers; a unit test pins every row against `admin-api.yaml` itself. The Admin API checks again.

**Enabled sets.** General edits the enabled currencies and locales as one line each
(`CodeListField`, `EUR, USD`). `updateStore` replaces the whole set; the default is always kept —
the action sends it first (`withDefault`), as the core would keep it anyway.

**Primary domain.** "Make primary" on each non-primary domain (owner on hq) sends
`updateDomain { is_primary: true }`; the core clears the old one. `false` is never sent (the spec
refuses clearing the only primary with 409).

**Revoking a key** asks first ("cannot be undone"), and only the confirmation sends. The store's last
live publishable key has no Revoke — its row says to create another first (`lastLiveKeyId`); if the
core refuses anyway (409 `last_live_key`, e.g. a key revoked in another tab), the action returns
that in plain words inside the question.

Below store_admin the keys list is not even requested; the card is the relation panel. Moving the
status to `paused` or `archived` asks first (it takes the storefront offline). The Store view's
General action parses with `storeSettingsSchema.strict()`, so an edited request cannot reach the
legal entity or the code — those are HQ's (`/stores/{id}`).

**The one-time key.** `createApiKey` returns the plain key once. It lives in `CreateApiKey`'s state
only — never in the URL, storage, a prop, a log, or the server-rendered list (which has
`key_prefix`) — and "Done" removes it from the document for good (tested in unit and e2e).

**Shared with HQ.** `src/components/registry/` holds the lists (server components, the records
stay on the server), the three client forms and the row buttons (ids and names only; shown only
when the Store view passes a `storeId` and the permission). The HQ store
page and the settings page both use them; every registry action revalidates both paths.

**2.5b real core run** (2026-10-05; core from this branch on :9000, contracts 0.4.10; the built app
on :3000 against it; real Keycloak sign-in; OpenFGA re-seeded). As **store-admin** on brand-a:
enabled currencies `EUR` → `EUR, GBP` saved and read back after a reload, then put back to `EUR`;
a key created for the run was revoked after the question and listed as revoked; on brand-b (one
live publishable key) the row shows the last-live note and no Revoke, and a direct
`revokeApiKey` on that key answers 409 `last_live_key`. As **owner** (password + TOTP): a test
domain was added, made primary, and the primary moved back to `shop.brand-a.local`. As
**store-staff**: no forms or row buttons; store-admin's captured Save POST replayed with
store-staff's session was refused by the server action (403 `requires store_admin on store:…`,
the core never called), and the core itself answers 403 to store-staff's `updateStore` and
`revokeApiKey`. Left behind (no operation removes them): the non-primary test domain
`core-run-muuydbgx.brand-a.local` and the revoked run key `core run 2.5b muuydbgx`. No core defects.
Screenshots `apps/admin/docs/settings/2-5b-*.png` (prefixes only, no key value).

**Real core run** (2026-09-26; core from this branch on :9100, the built app on :3000 with
`ADMIN_API_URL` pointing at it, real Keycloak sign-in, OpenFGA re-seeded). As **store-admin**: all
four cards rendered from the core (`shop.brand-a.local` primary/unverified, channel `web`, key
`storefront (dev)` live), the domain form replaced by "needs owner on organization:hq"; General
saved unchanged → "Saved."; a new channel was created and listed; a new publishable key was shown
once, gone from the document after Done and after a reload, never in the URL, and listed by
prefix; choosing `paused` asked first (cancelled — the store stays active). As **store-staff**: no
forms at all, every card read-only with the relation named, keys card the store_admin panel.
No core defects found. Screenshots in [`docs/settings/`](./docs/settings/) — the revealed key is
redacted in the DOM before capture; no key value is committed.

### Shipping options: the fields, and the `rules` jsonb (#870 item 7, B2)

Carrier, carrier service and sales channel are edited per option on Store › Settings (the channel
is a picker over the store's own channels). The four keys in `rules` are the ones the core reads,
and they come from `parseRules` in `apps/core/src/modules/shipping/rate-shopping.ts`, not from the
contract — which says only `{ type: object, additionalProperties: true }`:

| Input                  | Key                        | Absent means            |
| ---------------------- | -------------------------- | ----------------------- |
| Offered from subtotal  | `min_subtotal_minor`       | offered at any subtotal |
| Up to weight (g)       | `max_weight_g`             | no weight limit         |
| Free over subtotal     | `free_over_subtotal_minor` | never free              |
| Price from the carrier | `live`                     | the flat price          |

Three things that are easy to get wrong, so they are enforced rather than documented:

- **`live` needs a `service`.** The core's `wantsLive` is `live && row.service`, so live pricing
  with no service calls no carrier at all and the option quietly charges its flat price. The
  **action** refuses it; the form is the convenience.
- **Empty is not `0`.** Absent is "no rule"; `min_subtotal_minor: 0` is a threshold every cart
  meets, and `free_over_subtotal_minor: 0` makes every cart ship free. Clearing an input deletes
  the key.
- **The numbers are money in the option's own currency** and re-parsed server-side from the
  **stored** currency. A cart only ever sees options in its own currency
  (`loadOptions` filters `AND currency = $2`), so unlike the refund limit (#969) there is no
  ambiguity about which currency a threshold is in.

**`rules` is a read-modify-write.** `updateShippingOption` replaces the whole jsonb
(`rules = CASE WHEN $15::boolean THEN $16::jsonb ELSE rules END`) and the column is free-form, so a
patch sets the four keys over the option's current rules and keeps anything else. A caller that does
not edit rules — the readiness quick create — passes none, and the jsonb is left alone.

**Nothing is written that the reader did not type, and nothing at all by (de)activating.** This went
wrong twice before it was right (#977 review):

1. the deactivate payload left the rules out, so switching an option off **wiped** its
   free-shipping threshold;
2. then it carried the rules — read when the page was rendered — so switching an option off wrote a
   **stale snapshot** back over whatever another admin had changed since. A lost update instead of a
   wipe.

So `is_active` has its own action (`setShippingOptionActiveAction`) that sends `is_active` and
nothing else. It cannot overwrite a field it never read, and it works on a legacy row whose stored
values would not pass the form's schema today — such a row could otherwise never be switched off.

The edit form submits **the baseline it was rendered with** alongside what was typed. The action
re-reads the option, refuses with "this option changed since you opened it" when its own copy no
longer matches that baseline, and then patches only the fields where typed ≠ baseline. That is
#968's `updated_at` check done field-wise, and it is field-wise because `ShippingOption` carries no
version token in the contract at all (noted on #870).

**Two changes are confirmed against a diff first:** a free-shipping threshold that is **set** or
**lowered** (always when it is 0, which is every cart), and `live` toggled either way. The
confirmation is the `{ path, to }` list the dialog showed, and the action recomputes it from the
baseline it just validated, so a dialog that said "free over ¥0" cannot authorise anything else. A
higher threshold, a cleared one, a minimum subtotal and a weight limit need no confirmation: each
can only make the option apply less often or cost more.

**Live pricing is shopped from the STORE's integration**, not from the option's carrier:
`rate-shopping.ts` resolves the provider with `carrierConfigFor(store.settings).provider` and then
matches each rate to an option on **service and carrier**. So the hint names the integration that
will be asked and warns when the option's carrier could not match a rate from it. It is a warning
and not a refusal on purpose: the built-in `manual` provider does quote (its own table, a base plus
a charge per started kilogram) and its rates carry `carrier: 'manual'`, so `live` with carrier
`manual` is a real configuration — weight-based pricing instead of a flat amount.

Three things the live hints say, each **only when it is true** (#977 review):

- **which integration will be asked.** For `manual` the service codes are knowable, so they are
  named — `manual_standard`, `manual_express`, `manual_international` — along with the fact that it
  quotes only in EUR, GBP and USD, so an option in another currency never gets a live rate from it.
  For anything else the admin cannot know the catalogue and asks for the carrier's own code.
- **that the provider is unknown, when the store read failed.** The card then says so instead of
  asserting `manual`: that default is the _core's_, not a fact about this store, and no match
  warning is shown either, because there is nothing to match against.
- **what happens when no usable rate comes back.** No matching service, a carrier outage, a
  provider name nothing is registered under, no warehouse with an address, or a cart with no
  destination yet all leave the option at its **flat price**, and a free-over threshold still
  applies on top (`rate-shopping.ts`: `shop()` returns null in each of those cases, `priceOf` keeps
  the flat amount when nothing matches, and the threshold is applied afterwards either way).

`test/shipping-option-rules-drift.test.ts` pins each of those readers, so the form cannot keep
claiming behaviour the core has stopped having.

### Store settings (#870 wave 1 item 7)

`Store.settings` is `additionalProperties: true` in the contract: the paths the core reads live in
`apps/core/src/modules/registry/settings-schema.ts` (`STORE_SETTINGS_SHAPES`), and its 422 names
each offending path in `details.settings`. `src/lib/settings/fields.ts` mirrors that list per card,
and `test/store-settings-drift.test.ts` reads the core's file as text and fails if either side moves
— including when the core gains a path nobody has decided about. CONTRACT CHANGE #967 asks for the
paths to be described in the yaml; the guard then reads that.

**`updateStore` replaces the whole settings column**, so every save is a read-modify-write:
re-read, deep-set only that card's paths into the settings as the core has them now, send the lot.
A card that sent only its own group would delete every other module's keys. The form submits the
`updated_at` it rendered and the action refuses a stale one, so a tab left open cannot undo another
admin's change; one request's worth of window remains between the re-read and the PATCH, because
the contract has no `If-Match`.

**Only the fields someone changed are sent.** An absent path is not "off" or "empty" — the core
has a default for it, and for `fraud.providers` that default is **both checks run**. A card that
submitted every field would write `[]` for an absent `providers` the moment anyone pressed Save,
switching fraud checking off on a store nobody had configured. So each field carries a
`defaultLabel` (traced from the owning module's reader, not guessed), an absent value is shown as
**"not set (default: …)"** rather than as a value, clearing a field **deletes the path**, and the
request contains only the paths that differ from what the page rendered. The footer says how many.

A **list** field (`shipping.carrier_account_ids`) is one entry per line and a **country map**
(`fulfillment.routing.countries`) is `NL = wh-eu` per line; a line that parses as neither names
itself rather than being dropped, and two lines for the same country are refused by name (the
action upper-cases the keys and refuses an `nl` / `NL` collision too, because the core's own check
accepts either case). An emptied list or map **clears the path** like every other kind: an empty
`carrier_account_ids` would be stored as "no accounts", while absent means the carrier's own
default. `fulfillment.routing.default` is a typed warehouse **code**, not a picker, because listing
warehouses needs `operations` on the organization and a store admin would get a 403.

**`shipping.services` is gone (#972).** The core parsed it and read it nowhere, so it removed it: it
refuses the path when written. No card offers or shows it; the drift guard pins the core's `removed`.

**The loose shapes are not the semantics, so the guard reads the owning module.**
`settings-schema.ts` says `shipping.label_format` is a non-empty string and each parcel dimension a
positive integer. What the core DOES with them is in `shipping/config.ts`: `labelFormatOf` accepts
only `pdf` / `png` / `zpl` and silently falls back to `pdf` (so the field is an enum, not a text
box), and `parcelOf` returns `null` unless **all four** dimensions are set, falling back to
30×20×10 cm / 1000 g (so three of four is a silent no-op, and the action refuses a partial parcel
while still allowing the one field that completes one). Every `defaultLabel` is a claim about
another module, so `test/store-settings-drift.test.ts` pins those readers too —
`shipping/config.ts`, `easypost-provider.ts` and `fulfillment/registry.ts` — and fails when one
moves.

**Consequential changes are confirmed against a diff**: money (`support_refund_limit_minor`,
`tax.prices_include_tax`), `tax.shipping_taxable`, the fraud rules and
`shipping.carrier_account_ids`. The dialog is in the form, but the **action** refuses an
unconfirmed change to those paths — the check is not the UI. The confirmation is the
`[{path, to}]` list the dialog showed, and the action refuses unless it matches the changes it
recomputes from the store it just re-read, so a confirmation cannot be reused for a different
value; editing any field withdraws it.

Money is minor units on the wire and an amount on screen, in the store's currency.

**The support refund limit is one amount per store currency (#969):** `{ EUR: 5000, JPY: 5000 }`, each in that
currency's minor units, compared with the refunded payment's own currency and never converted.

- **Three states, and two of them are opposites.** No setting at all means support may refund any amount in any
  currency. A currency with no amount (an empty box, or `{}` for all of them) means support may NOT refund in it.
- **They are two different controls.** Emptying one box takes that currency away from support. "Remove the limit:
  support may refund any amount" removes the whole setting. Every change, removal included, is confirmed against a
  diff written in those words, and the action refuses a confirmation for the other one.
- **Only the store's currencies:** the action names a currency the store does not sell in (the core refuses it too).
- **The refund form** resolves the limit by the PAYMENT's currency. For a support user it says before they submit
  whether they may refund in it and up to how much, and holds the button otherwise. A store admin or organization
  finance is told and not held (`refund-router.ts` exempts both). When the store could not be read, it claims nothing.
- **The confirmation names each currency support loses** ("support may not refund in JPY"), never "any other currency".
- **The save is conditional:** it sends `expected_updated_at`, so a write landing between the action's read and its
  PATCH is refused (409 `stale`) instead of overwritten.

Below `store_admin` every value is still shown, read-only, with the relation needed to change it.

### Bulk actions: customer groups and promotions (#870 item 2)

Both go through `runStoreBulkAction`, like the catalog and order ones: the selection is resolved on
the server with the table's own filters, the permission is re-checked per row against a principal
loaded once, a 5xx is an **unknown outcome that is never retried**, and every row is reported.

**One rule here is the admin's own, not the contract's.** `updateCustomer` is `support`, but bulk
group assignment is gated at **`store_admin`**, because a customer group selects price lists and
promotions — moving 500 customers is a pricing decision. Single-customer assignment stays `support`
on the detail page, and the list says why the bulk control needs more. The rule and its reason live
in `src/lib/table/bulk-permissions.ts`; it is **not** an `operationId`, so it must never be added to
the yaml-pinned tables. `test/bulk-group-promotions.test.ts` asserts both halves: that the key is
absent from `admin-api.yaml`, and that the bulk relation **implies** the relation the operation
itself requires — stricter is allowed, looser would be a promise the server will not keep.

Two things the screens say because the core cannot:

- a group that a **price list** is scoped to changes what those customers pay, so the confirmation
  says so (read from `listPriceLists`, which is `viewer`);
- a promotion can be `active` and still discount nothing, because `Promotion.status` has no
  `expired`: the per-row result names the date its window ended or begins.

Rows already in the target state are **skipped, not rewritten** — a no-op write is still an audit
row saying somebody changed the record. An **erased** customer is skipped on both paths: from
`Customer.status` on the list row for "all matching" (no record is opened), and from the read the
ticked path does anyway, since there is no row to read from.

The group id is checked against this store's groups **once, before any row** — otherwise a wrong id
is up to 500 refused calls to the core — and that same read names the group in the report. The
picker has **no default**: it used to default to the removal, so a mis-click could take 500
customers out of their group, and now the action does not appear until a group or the removal is
chosen.

**Ticks survive paging**, so the Enable confirmation counts the drafts on screen and then says how
many more are ticked elsewhere rather than under-reporting (`src/lib/promotions/draft-note.ts`).

## HQ › Finance (issue #851; Accounting API 0.1.0)

`/finance` reads the accounting service (apps/accounting, `packages/contracts/openapi/accounting.yaml`). It is
read-only: the ledger is derived from events and nothing here writes.

- **Client.** `src/lib/api/accounting-client.ts` is typed by the generated `@platform/contracts/accounting`
  (`AccountingResponse<K>`, `AccountingQuery<K>`), over the Admin API's transport (`jsonRequest`), so there are no
  hand-typed shapes. The URL comes from `ACCOUNTING_API_URL`, then `MOCK_ACCOUNTING_API_URL`, then (not in
  production) `pnpm mock`'s :4013. In production a missing URL reads as _not configured_.
- **Gate.** Every operation is `finance` on `organization:hq` (owner implies it). `src/lib/api/accounting.ts` checks
  the principal and refuses with the contract's 403 **before** any request; the service checks again with OpenFGA.
  The bearer is the session's staff-realm token: the service verifies it with auth-sdk's default audience
  `core-api`, the same token the core gets.
- **Panels.**
  - Legal entities with books (`listLegalEntityBooks`).
  - For the chosen entity, the **trial balance** (`getTrialBalance`). It shows one table per currency with that
    currency's own total and _Balanced_ / _Unbalanced by …_ state. A period with no lines says so and never
    claims balanced.
  - Or the **journal** (`listJournalLines`): period, currency, journal, account, reference and ERP filters, and
    paging that keeps them. An order reference opens `/{storeId}/orders/{orderId}`.
- **URL state.** The view lives in the URL (`entity`, `tab`, `from`, `to`, `currency` and the journal filters),
  read by `readFinanceView`. Only declared parameters are sent. Anything malformed is dropped and named on the
  page, never a 400 panel.
- **Money.** Integer minor units per currency through `formatMoney`, so JPY is whole yen (JP¥1,980). Nothing is
  ever summed across currencies.
- **Errors.** `AccountingStatePanel` (`src/app/(hq)/finance/accounting-state.tsx`), never `ApiStatePanel`, which speaks
  for the Admin API and drops `hint` outside 403 (#853 review). Each case names the accounting service and its
  next step:
  - down (status 0): check apps/accounting and `ACCOUNTING_API_URL`;
  - `not_configured`: set `ACCOUNTING_API_URL`;
  - 401: sign in again, or the realm differs;
  - 5xx: usually temporary.

  403 and 404 keep the shared panels. A failure is never an empty table.

- **Production URL.** In production only `ACCOUNTING_API_URL` counts; `MOCK_ACCOUNTING_API_URL` is ignored there.
- **Trial balance checks.** A currency is _Balanced_ only when its difference is zero **and** debit = credit. Rows of
  a currency with no total are shown under "No total from the service — not checked", never dropped.
- **Payouts** (`listPayouts`, part 2): arrival, provider, the payout in its own currency, status, matched of all
  lines, lines not matched. The filters are status and provider; no currency, which the operation doesn't declare.
  - **One payout** (`/finance/payouts/{id}?entity=`, `getPayout`) shows its lines with amount, fee, net and the
    verdict in words (_Matched_, _No ledger entry_, _Amount differs_, _Fee differs_, _Not checked yet_), plus the
    difference (PSP − ledger) when not zero.
- **Parked events & ERP** (part 2):
  - `getErpSyncStatus`: Odoo company, accounts mapped (unmapped codes as an alert), posted vs waiting entries.
  - `listParkedEvents`: each event links to its order, since a list that doesn't drain means that order's
    `order.placed` is missing.
- **Only the chosen tab's operations are called.**
- **Payout-level reasons (#865).** Reconciliation also marks a payout _discrepant_ when the payout total differs
  from the sum of its lines, or when a ledger payment or refund in its window isn't carried. The accounting API
  doesn't report those yet, so a discrepant payout's page says the reason may be outside its lines, citing
  CONTRACT CHANGE #865.
- **e2e** (`e2e/finance.spec.ts`) runs against Prism's accounting mock (the contract's examples) in **both** runs:
  - the default run serves it through `pnpm mock`;
  - in core mode (the advisory CI job), `playwright.config.ts` starts Prism for `accounting.yaml` alone on :4013,
    unless `E2E_ACCOUNTING_URL` names a running service.

  What runs:
  - **Store-admin refusal:** both runs.
  - **Finance journey over all seven operations:** core mode (it needs a real finance principal).
  - Every outcome prints a `FINANCE-E2E passed|skipped` line, so a CI log shows whether it ran.
  - The real service is waived until REQUEST #852; the waiver is on #851.
  - The app gets `ACCOUNTING_API_URL` explicitly: `next start` runs as production, where a missing URL is
    "not configured".

## HQ roles (task 3.1 A, issue #428; Admin API 0.4.12)

**HQ · Roles** (`/roles`, owner on `organization:hq`): every staff user with status and last
sign-in; **Manage** opens one person — their relations (on the organization or a store), **Assign**
(only pairs the OpenFGA model can grant: `owner`, `finance`, `operations`, `analyst`, `support` on
the organization; `store_admin`, `store_staff`, `support` on a store — `src/lib/roles`), **Revoke**
(asks first: it ends the person's sessions), and what they changed (`listAuditLog` per store they
hold, `actor_id` = them; time, action and entity only — never the before/after bodies). **Invite**
creates the person (`inviteUser`: email + display name — the contract takes no role) and then grants
the optional initial relation with `assignRole`; a refused grant is said ("Invited, but the initial
relation was not granted") and retried from the person's row. Until the invitation email exists
(SMTP, Integration 2b) the first sign-in is set up by an admin in Keycloak — the screen says so.

**Service accounts** (#860): crm-sync and analytics-sync are staff rows too, but their roles come from
`pnpm --filter @platform/auth-sdk provision:service-accounts`.

- Their rows carry a _service account_ badge and offer **View**, not **Manage**.
- The view is read-only: relations without Revoke, no Assign, and a note naming the provisioning script.
- `assignRoleAction` / `revokeRoleAction` refuse them before the API.
- They are recognised by their fixed ids (`SERVICE_ACCOUNT_IDS` in `src/lib/roles`, the ids provisioning uses)
  until `StaffUser.kind` exists (CONTRACT CHANGE #861).

Every mutation is refused server-side before the API unless the principal is owner on hq
(`ROLES_PERMISSIONS` in the shared guard, pinned against the yaml); a taken email (409) lands
under the email field, a 400 under the field it names, a 403 is the refusal panel. Journey
`e2e/hq-roles.spec.ts` is read-only (inviting creates a real Keycloak user): the store admin's
refusal in both modes; in core mode the owner signs in (password + the dev TOTP read from
`infra/keycloak/README.md` at run time, `e2e/owner.ts`) and reads the users and one person's
relations.

## HQ onboarding (task 3.1 B, issues #428 and #420; Admin API 0.4.12)

**HQ · Onboarding** (`/onboarding`, owner on `organization:hq`) is a four-step wizard — legal entity
(existing, or a new one inline) → store basics (code, name, defaults, timezone, enabled currencies
and locales, optional settings JSON) → primary domain → review — and one `onboardStore` call that
creates it all in one transaction as a **draft**. Each step checks its own fields before Next; the
server re-validates, and its answers go back to the step that owns the field (`src/lib/onboarding`):
a 400's field keys, a 409's `details.differs` (a different definition for the same code) or
`details.field: domain.hostname` (a hostname another store has), a 422's `details.settings`.

**The key is shown once.** The 201 carries the store's first publishable key; it lives in the
wizard's state only — never the URL, storage or a log — and "Done" drops it on the way to the
readiness panel; until the route changes the wizard says "Opening the readiness panel…" with a link,
never the Review step again (#820). A 200 is the identical repeat: "already exists", no key. `/stores/new` (the old
step 1) redirects here.

**Readiness** (`/onboarding/{storeId}`): the store's status and **Activate** (`activateStore`). What
is missing is exactly the 409's `details.missing`, in words (`MISSING_LABELS`); an empty list is an
activation. **Activation from the Store view goes through `updateStore` by design; `activateStore` is the HQ
path.** #420: the same 409 from `updateStore` with `status: active` is said the same way under
the Status field of the Store view's General form (store_admin cannot call `activateStore`, which is
owner on hq; the core runs the same check on `updateStore`), and the HQ store form (owner) saves the
other fields first and then calls `activateStore`.

**Readiness read and "can sell" (#830, CONTRACT CHANGE #839; Admin API 0.4.29).** The
page also reads `getStoreReadiness` (`GET /admin/stores/{id}/readiness`, viewer): the same check
`activateStore` runs, without activating. A draft store's panel therefore lists what is missing
**before** Activate is pressed (and pre-fills the tax/shipping countries); Activate stays the gate and
the core re-checks every time. Missing `payment_method` ("a payment method customers can pay with")
comes with an inline **Turn on pay on invoice** (`updatePaymentSettingsAction`, store_admin, the
rendered `updated_at` as the stale check) and a link to Settings › Payment. Below it, **Can this
store sell?** (`CanSellBox`) shows the payment methods, the purchasable-product count the core
computes, and each warning (`no_purchasable_product` → the catalogue): ACTIVE alone is not "can
sell". The body is parsed (`src/lib/readiness`), never trusted: another shape is a 502 failure, and a
failed read only hides the box and the pre-filled list. The type is the generated
`AdminComponents['StoreReadiness']`, and the parse is pinned to it with `satisfies`. A warning the contract
doesn't declare is a malformed answer. The core refuses activation without a payment method, so the onboarding
e2e turns _Pay on invoice_ on from the panel (its own settings-only PATCH) before the last Activate. A single
PATCH setting `invoice_allowed` and `status: active` together is refused (window 1).

**Integration 3 G1 (#518) — proven from the UI, core mode.** The owner journey in
`e2e/hq-onboarding.spec.ts` goes on after Activate, on the same single owner sign-in (a TOTP code
is refused twice). (a) The key the wizard showed answers `GET /store` on the core as the new store,
checked from the test with the key in a header, never logged. (b) On HQ · Roles the seeded
`store-staff` user (`store_staff` on brand-a only, no OTP, used by no other spec) gets
`store_staff` on the new store, and the Relations list shows it. (c) That user's own token, from
the staff realm's dev/CI `test-cli` password grant (`staffToken` in `e2e/staff.ts`), lists the new
store's products: 200 with an empty list, so the token reads the new store and not brand-a. The same
token is refused on brand-b, where it holds nothing: 403. Each proven step prints one `G1 …` line;
mock mode skips with its reason. A run adds only its own stamped store and one `store_staff`
tuple on it; the seeded stores are untouched.

## HQ warehouse and store inventory (task 3.4, issue #468; Admin API 0.4.15)

**HQ · Warehouse** (`/warehouse`, operations on `organization:hq`) has two tabs. The page loads the
principal first: anyone without `operations` on hq gets the section's refusal and no warehouse
read is made with their token. The section is gated on
`operations` because the pool and count work all need it, although `listStockItems` alone is
viewer on hq — so an analyst sees no warehouse entry (a read-only view is a later follow-up if
asked; manager decision 2026-10-15).

**Stock items** (`listStockItems`, viewer on hq): one entry per item, with the variants that map it
per brand and the **pool** numbers per warehouse (reserved = every brand's reservations). Filters:
sku substring, mapped by a store, shared by more than one store. **Pool a variant** (operations on
hq, `mapVariantToStockItem`) picks a variant of another item on the page or takes a variant id, and
asks first, naming both brands — it changes which shelf that brand sells from. The 409 (the
variant's current item still holds stock or open reservations) is said with `details.on_hand` /
`details.open_reservations`: move the stock first. 404 = unknown item or variant.

**Finding the item to count (#823).** The count form's item list is the first 100 items by SKU unless
searched: "Find the item by SKU" (`?count_sku=`) loads the matching items from the API. Each stock-item row's
"Record a count" opens the form with that item preselected (`?count_item=`). Without this, an item past the
first 100 (any brand onboarded later) could not be stocked from the admin.

**Cycle counts** (`listCycleCounts`, operations on hq): newest first, filters warehouse / stock
item / status; `counted_by` null shows as WMS. **Record a count** (`createCycleCount`) changes no
stock. **Reconcile** (`recorded` counts, no body) answers applied (one movement of the delta, none
for 0) or flagged (above `count_tolerance`). **Approve** (`flagged` counts, `{ approve: true }`)
shows the flag's delta labelled "delta when flagged — recomputed on approval; may differ" (plus
the pool's on-hand now) and says the applied delta afterwards: the core recomputes under the
row's lock, and no read previews it yet (CONTRACT CHANGE #469 asks for one). The screen advises
reconciling the **newest** count of a shelf and tags older open counts. Errors, in words
(`describeCycleCountError` in `src/lib/warehouse`): 409 superseded — a newer applied count
(`details.applied_cycle_count_id`) or a hand correction after the count (`details.stock_movement_id`),
the count stays a record; 409 otherwise — on-hand would go negative, count again; 422
`counted_at` in the future, under the field; 404 — unknown count, warehouse or item, or a
deactivated warehouse; 400 under the field it names.

**Ledger and reservations** (Admin API 0.4.16, #469): each stock item links to its
**Movements** (`listStockItemMovements`, newest first, warehouse filter) — signed delta, reason in
words, who caused it (the brand and its variant, or **pool** when no store did: receipts, transfers,
counts), reference, actor (`system` when none) — and its **Reservations**
(`listStockItemReservations`, `open` by default, or `released` / `all`) — brand, variant sku, order
or "cart hold", quantity, and why that warehouse was chosen: the store's country, the store's
default warehouse, same country / same region as the address, warehouse priority, "split — further
warehouse, by …" for `split:<rule>`, "backorder — reserved beyond stock"; an unknown rule is shown
as it is. Both are `?item=&view=` cards under the list, paged by `dpage`. Both reads are viewer on
hq; the section stays gated on `operations` (manager, 2026-10-15).

**Approve previews first:** opening the dialog calls `previewCycleCountReconcile` (through a server
action guarded on operations on hq) and shows the delta as it would be applied now, the would-be
status against the tolerance, and when it was computed — "recomputed again on approval — may differ
(the preview holds no lock)". A superseded count (`details.reason: superseded`) is said and Approve is
not offered; a 409 with another reason is described as such; only a 409 with no reason at all
(the Prism mock's generated body) is read as superseded, the one 409 the spec documents. Any
other failure falls back to the flag's delta with the same warning.

**Store · Inventory** (`/{storeId}/inventory`, viewer on the store, `listInventoryLevels`): rows
keyed by (variant, warehouse) — `id` is the pool row's and repeats when two variants share an
item — with the pool's numbers, never summed across variants. The "shared with N brands" badge
needs `listStockItems` (viewer on hq), so only HQ principals see it; a store admin sees the
stock item id. Warehouse names come from `listWarehouses`, which is also viewer on hq: a store
principal never calls it and sees the row's `warehouse_code` (Admin API 0.4.17, #475), with the
filter offering the warehouses its rows are in; only a filtered warehouse with no rows on the
page falls back to a short id (`Warehouse 00000000`). No movement form here: stock is corrected through cycle
counts in HQ.

Every mutation is refused server-side before the API unless the principal is operations on hq
(`WAREHOUSE_PERMISSIONS` in the shared guard; reads and mutations pinned against the yaml in
`test/warehouse-actions.test.ts`). Journey `e2e/warehouse.spec.ts`
writes no stock (the dev database is pooled and shared): the store admin's refusal and the
inventory rows in both modes; in core mode the owner reads a shared item, opens the pool action up
to its confirmation and cancels, and reads the counts.

### Stock movements (#870 wave 1 item 1; `createStockMovement`)

"Move stock" on each stock item row: Adjust (±), Receive, or Transfer between warehouses, each with a note that lands on the ledger row.

- **Permission:** `operations` on `organization:hq`, checked in `moveStockAction` before any read or write.
- **Addressed by variant:** the action re-reads the item and moves it through a variant that maps it. An item no variant maps cannot be moved until one is pooled onto it.
- **Floors:** below zero is refused by the core (409) and by the form. Below reserved is refused by the form and the action only: the core accepts it, so a sale between the read and the write can still beat the admin's check. The real guard is a REQUEST to the core (#877).
- **Unknown outcome:** a network failure or 5xx is reported as "outcome unknown — check the ledger before repeating", never "try again". The operation has no idempotency key, so a repeat could receive or move the stock twice.
- **Large moves:** above 100 units the form asks once more, showing the shelf after the move. One movement carries at most 100,000 units.
- **Transfer is not atomic:** `transfer_out` at the source, then `transfer_in` at the destination.
  - A refused second leg is compensated at the source, and the message says so.
  - An unknown outcome (network, 5xx) is never compensated on a guess; the message names the ledger to check.
  - An atomic transfer needs a contract change: a transfer operation, or an idempotency key on `createStockMovement`.
- **Ledger:** success opens the item's ledger (`?item=&view=movements&warehouse_id=`) on the warehouse that received the move. Store › Inventory rows link there for principals who may open the warehouse section.

## Draft copy with AI (#608, CONTRACT CHANGE #664; Admin API 0.4.26)

**Product page → Draft copy with AI.** Pick a locale (the store's enabled locales; the default is
marked) and the fields (title, description, bullets, SEO), then **Draft with AI**
(`draftProductCopy`, store_staff on the store). The draft is shown beside the current copy, field by
field, with the changed lines marked (added / removed, a line diff in `src/lib/copy-drafts`). Every
draft field is editable, and "Use this field" decides what is kept. **Nothing is saved until Save to
product**, which sends a PARTIAL `updateProduct` body with only the accepted fields
(`saveProductCopyAction`; the product form carries no `seo`, so its full-form action cannot). Under
the draft: the model, the template id and version, the locale and the time.

The product holds ONE copy (title, description, seo). A draft in another locale can be read, edited
and copied, but Save is offered for the store's default locale only, so it never overwrites the one
copy with another language. Bullets have no field of their own: they are saved into the description
as a "- " list, which the diff shows exactly. SEO is merged into the product's `seo` object
(`title` ≤ 70, `description` ≤ 160; other keys kept).

When the draft says `brand_voice_source: default`, a note links to Store settings
(`content.brand_voice`). Below store_staff the button is disabled and names the relation; the
server action refuses the same way before the API, and the core decides.

Every refusal is said in words and the editor keeps working (`describeDraftError`):

- `ai_disabled`: AI is off.
- `ai_budget_exceeded`: used/limit tokens, and when the budget resets.
- `ai_rate_limited`: the button counts `Retry-After` down. Failed results carry `retryAfterSeconds`,
  from the API client's `parseRetryAfter`.
- `ai_refused`: reword the product facts.
- `ai_unavailable` / `ai_invalid_draft`: try again.
- `unavailable`: nothing was sent.
- 404 and 400 in their own words.

## Shipping options (#809 / #815; Admin API 0.4.28)

**Store · Settings › Shipping options** (`#shipping-options`).

**The rules.** A cart can only check out to the countries of the store's ACTIVE options in the cart's
currency. `activateStore` needs an active option in the store's `default_currency` for every market
country (409 `details.missing_shipping_countries`).

**What the section does:**

- Lists every option.
- Adds one: store currencies only; countries as ISO-2 codes ("JP, KR").
- Edits name, price and countries. It sends a patch of what changed; `code` and `currency` are immutable.
- Deactivates or reactivates. Rows are never deleted.

**Money.** The price is text in the currency's own units, parsed server-side with the currency's digits
(`parseMoney`, #810) — never a fixed two decimals.

**Permissions.** `listShippingOptions` is viewer; `createShippingOption` / `updateShippingOption` are
store_admin (`SHIPPING_PERMISSIONS`, pinned against the spec). The actions refuse server-side first.

**Live stores.** The core refuses a change that would leave a market country uncovered (409); the section
says which countries.

**Edits re-read the option.** The update action reads the option from the core first: its stored currency
decides the price's digits, and the patch is diffed against the stored row, never against the page's copy.

**Readiness panel.** It turns `shipping_options` into "a shipping option for XX", with one inline create per
country (default currency, `manual` carrier, flat price). Like the tax-rate creates, these are offered only
with store_admin on the store (decided server-side by the page); otherwise the relation needed is named.
The quick create (`createCountryShippingOptionAction`) uses the code `standard-<cc>`. An inactive one in the
same currency is reactivated rather than refused; otherwise it takes the next free code (`-2`, `-3`, …).
The panel says which.

## Tax rates (#520, CONTRACT CHANGE #522; Admin API 0.4.23)

**Store · Settings → Tax rates** lists the store's rates (`listTaxRates`, viewer on the store):
country, region (country-wide when empty), product category (all when empty), name, and the rate in
basis points with its percentage (2100 bp = 21%). A row is one (country, region, category); the most
specific wins and no row means 0%. Store admins edit a rate's name and basis points (`updateTaxRate`
— country, region and category are its identity: delete and add instead), delete one after a
confirmation (`deleteTaxRate`), and add one (`createTaxRate`: country, optional region, optional
category of this store, name, basis points). Refusals in words (`describeTaxRateError` in
`src/lib/tax-rates`): 409 a row with the same three exists; 409 `last_rate_of_market_country` —
the last rate for a market country of an active store, which would tax that country at 0%: add
another first; 404; 400 under its field (a category of another store lands on Category).

**Activation needs a rate per market country.** `activateStore` (and the Store view's status →
active) answers 409 with `tax_rates` in `details.missing` and the uncovered countries in
`details.missing_tax_countries` (the store's default country plus its active shipping options'
countries). The HQ readiness panel says "a tax rate for NL", offers one "Create a rate for NL"
form per country (name, basis points), ticks each off, and Activate is pressed again — the core
re-checks; the panel never guesses the market countries itself. The core-mode onboarding journey
proves it: the first Activate is refused for NL, the rate is created from the panel, the second
Activate succeeds (`G1 tax: …`).

Every mutation is refused server-side before the API below `store_admin` on the store
(`TAX_PERMISSIONS` in the shared guard, pinned against the yaml). The Prism contract suite
walks list, create, update and delete through the actions plus every documented refusal (the
201/200 examples were added to the spec for it, 9d39673).

## History: who changed what (#870 wave 1 item 3)

`listAuditLog` is the only history the platform has, and it was used in exactly one place (HQ ›
Roles, per person). It now backs two screens.

**The panel.** `loadActivity({ storeId, entityType, entityId, page })` reads the entries and
`<ActivityPanel>` renders them; the page awaits the load so the panel stays synchronous (a page
with an async child cannot be rendered by the screen tests, and the data belongs to the page). It
is mounted on the product, customer and promotion detail pages.

**What a row may show.** `src/lib/audit/redaction.ts` decides, and it fails closed:

1. a value is printed only for an `(entity_type, field)` pair in `SAFE_VALUE_FIELDS`;
2. a field name matching `NEVER_SHOW` is withheld even if the pair is allow-listed;
3. a value that is not a string, number, boolean or null is withheld — a nested object is exactly
   where an unreviewed body would hide;
4. an entity type with no entry shows field names only.

The core is disciplined about what it writes today (`customers/admin.ts`: "field names and
non-personal values only — never a name, a phone or an email"; `payments/capture.ts`: "ids and
amounts only"; `registry/service.ts`: "never the plain key or its hash"). This app does not depend
on that: `before`/`after` are typed `additionalProperties: true`, and one new `writeAudit` call in
the core would change what these screens render without touching the admin. A redacted field is
still NAMED, so the history keeps its point.

`AuditRow` (`src/lib/audit/projection.ts`) is what crosses to a client component and to the CSV. It
has no `before`/`after` by construction.

**The order page is different.** Nothing in the core writes an `entity_type: 'order'` audit row, so
the order shows its payments' rows under the heading "Payment activity". `listAuditLog` takes one
`entity_id`, so the payments are fetched in parallel and merged newest-first, bounded at five, one
page — paging a merge of N queries would misstate the ordering. The missing order rows are
REQUEST #887; a list `entity_id`, which would let the product panel include its variants, is
CONTRACT CHANGE #889.

**Actor names are owner-gated.** `listUsers` is `owner on organization:hq`. A store admin reading a
product is refused there, so the lookup is allowed to fail and the row reads "Unknown staff
(ab12cd34)". A `viewer`-level lookup (or `actor_display_name` on the entry) is REQUEST #891.

**HQ › Audit** (`/audit`, owner-only) is the same renderer over the org-wide call: no `store_id`
means the core answers from the caller's own scope — organization scope sees every row, a
store-scoped caller only their stores — so the store filter narrows a decision the server already
made and can never widen it. `/audit/export` parses the same query with the
same helpers, so "export what I am looking at" is true rather than nearly true.

- **Checked first, read after.** The page applies the section's rule (`src/lib/audit/gate.ts`, shared with the
  export) before any Admin API call. The guard component alone hid the result of a read that had already run.
- **A filter that can't be used stops the read** and is named. Leaving it out would show more than was asked for.
- **Days are days of the chosen zone** (`tz` in the address; the browser's own zone is put there on a first
  visit). A day runs to the **first instant of the next one**: the log keeps microseconds and the API compares
  with `<=`, so `23:59:59.999` would lose entries. The price, accepted: an entry at exactly midnight
  shows in both days. An audit view may repeat an entry and may not skip one. The zone name is resolved and must be in the runtime's own list
  (`zone.ts`). Every row also shows the exact UTC instant.
- **Action and actor kind are a bounded search** (`search.ts`): the API has no parameter for either (#1001). It
  reads the newest 1,000 entries that match the other filters, says how far it looked, and continues from the
  oldest instant it read. Pages are read one after the other: a new entry can make a page repeat one, never skip
  one. `test/audit-drift.test.ts` fails when the contract gains the parameters; then `search.ts` goes.
- **Links to the record** (`links.ts`) are built on the server and only from ids that pass the uuid check. A
  `product_media` entry carries the **product's** id.

**The export** (`/audit/export`, `src/lib/audit/export.ts`) is the most sensitive file this app makes, so it is
stricter than the screen.

- **One line per changed field**, in 17 fixed columns (`EXPORT_COLUMNS`). `value_state` is `shown` or `withheld`; an
  empty before / after beside `shown` means the entry did not record it, and the word "none" is a recorded null.
- **Its own list of values** (`EXPORT_VALUE_FIELDS`), pinned exactly by `test/audit-export.test.ts`. Showing one more
  field on the screen never adds it to the file. Left out although the screen shows them: promotion codes, and text
  staff typed (names of campaigns, segments, price lists and feeds; a product's subtitle). Staff names are in it; a
  customer who acted is neither named nor identified.
- **Whole or refused.** It reads every entry the filters cover, at most 5,000. Over that, or when the
  end was not reached, or when a page fails, there is no file. **Only a short page is the end.** A count is not: `created_at`
  can be the start of a slow transaction, so new entries can land in the middle of the read and make up the number. For action and actor kind the 5,000 counts entries read.
- **The route checks for itself, in this order,** before any Admin API call: started here, allowed, understood. A
  route handler is not a screen: the section guard does nothing for a typed address (#896 review), so a handler that
  serves a screen's data needs the screen's gate written out again.
- **"Started here"** (`src/lib/security/same-origin.ts`): `Sec-Fetch-Site` must be `same-origin` or `none`.
  `same-site` is refused, because a shop on the same domain is not the admin. When the header is absent, `Referer` must
  name this app's own origin. The session cookie is `SameSite=Lax`, so without this any site could start the download.
- **Nothing records the download yet** (#1003), and the control says so.

**The order has two panels** (#921). #920 writes nine `order` actions, so the order page shows its
own Activity next to Payment activity rather than one merged list: `listAuditLog` takes a single
entity id, and merging two paged queries would mean inventing an ordering. The `order` allow-list
was read off the four writers (`checkout/service.ts`, `orders/service.ts`, `orders/edits.ts`,
`returns/service.ts`), not off the issue that asked for it.

**`order.cancel_reason` is never shown.** It is free text somebody typed — the one field on an
order where a customer's name or a complaint lands. Since #922 new audit rows carry only the code and
whether a note was given; older rows keep the free text, which stays a field NAME.

**Two array fields are summarised, not printed.** `SHAPES` in `redaction.ts` holds a renderer per
reviewed `(entity_type, field)` whose value is not a scalar: `lines` reads "2 lines, 3 units",
`refund_ids` reads "2 refunds". `formatValue` still refuses every object and array by default; a
renderer fails closed on anything that is not the shape the core writes, and it cannot put a field
past the allow-list.

**"Not recorded" is not "none".** `order.ship` writes `before: {}`. A field the body does not
record shows only the value the row does carry; the word "none" is reserved for a value that is
explicitly null.

**There are two audit writers.** `apps/core/src/lib/audit.ts` (`writeAudit`, 58 call sites, 24
entity types since #920 added `order`) and `packages/auth-sdk/src/audit/write.ts` (`audit`), which
is where `role_assignment` and `staff_user` come from — the role grants and revokes. **26** entity
types in total; the first version of this screen offered 22, having found only the first writer.

`test/audit-drift.test.ts` reads both writers and fails when the entity types or the actions
(`src/lib/audit/actions.ts`) the filters offer differ from what they record.

## Security headers (Phase 6 D4, #731)

- **CSP, per request** — `src/middleware.ts` builds it with `src/lib/security/csp.ts`: a new
  128-bit nonce per response, set on the response and on the forwarded request (`x-nonce` too).
  Next reads it back and stamps its inline scripts, which only works at render time, so the root
  layout calls `connection()`: **no page is prerendered**. A component that needs the nonce for its
  own `<Script>` reads `(await headers()).get('x-nonce')`.
- **What the browser may talk to: this origin only.** The Admin API, BI and the AI drafts are all
  called server-side; adding a browser call to another host means a `connect-src` change and a
  test change, on purpose. Inline `style=""` stays allowed (React writes it); inline script does not.
- **Static headers** — `src/lib/security/static-headers.mjs` (plain ESM so next.config.mjs can
  import it): nosniff, `strict-origin-when-cross-origin`, a Permissions-Policy denying camera,
  microphone and geolocation, and HSTS when built for production. No `X-Powered-By`.
- **`KEYCLOAK_URL` is required in production**: the CSP's `form-action` names its origin, so a
  production server without it (or with a malformed one) answers every page with an error rather
  than silently allowing the localhost default. Development keeps the default. It is read **per
  request**, never at build: the built middleware keeps `process.env.KEYCLOAK_URL`, and `next
start`'s edge sandbox hands the middleware the server's real environment, so the image (built
  without it) takes it from the pod. Pinned in `test/security-headers.test.ts`.
- zod 4 probes `Function("")` when it builds an object schema; `src/instrumentation-client.ts`
  presets its `jitless` config before any app module so the CSP reports no eval violation.
- Pinned in `test/security-headers.test.ts`; `e2e/csp.spec.ts` fails on any CSP violation.

## When a screen cannot show what was asked for

One pattern, in [`src/components/states/`](./src/components/states/). Two rules hold across all of it:

1. **A refusal renders in place.** Never a blank page, never a thrown error — the panel appears where
   the content would have been, with the shell and navigation intact, so the reader can go somewhere
   else instead of hitting a dead end.
2. **Every panel has a heading and a next action.** "Access denied" tells an administrator nothing;
   "you need `finance` on `organization:hq`, ask an owner" tells them who to ask. There is a test
   asserting this for every panel, and asserting that none of them logs to the console.

| State                               | Panel                                        | Next action                                                 |
| ----------------------------------- | -------------------------------------------- | ----------------------------------------------------------- |
| `401`                               | session ended                                | sign in again — _not_ a retry, which would fail identically |
| `403`                               | names `details.relation` on `details.object` | who to ask                                                  |
| `403` on a store outside `stores[]` | store forbidden                              | the switcher, still on screen                               |
| `404`                               | scoped: "searched in store …"                | back to the list                                            |
| empty, unfiltered                   | "no products yet"                            | create the first one                                        |
| empty, filtered                     | "nothing matched"                            | clear the filters                                           |
| no relations at all                 | explains onboarding                          | —                                                           |
| network / `5xx`                     | retry                                        | `router.refresh()`, the only state where retrying can work  |

Screens call **`ApiStatePanel`** with a failed result rather than branching on status themselves —
that is what keeps one pattern one pattern:

```tsx
if (!result.ok) {
  return (
    <ApiStatePanel
      status={result.status}
      error={result.error}
      what="This product"
      storeId={storeId}
    />
  );
}
```

`DataTable` does this for you, and splits the two empty cases. Below the API layer,
`src/app/error.tsx` catches anything a route throws and shows only the `digest` — a server error
message may contain whatever the server was holding, and this app handles tokens and customer data.

`/states` renders every panel on one page for eyeballing them side by side. It is development only
(`notFound()` in production) and uses the same components the real screens do, so it cannot drift.

## How to add a screen

1. **Add a typed call** in [`src/lib/api/admin.ts`](./src/lib/api/admin.ts):

   ```ts
   export async function listStores(page = 1) {
     return adminCall<'listStores'>({ path: '/admin/stores', query: { page, limit: 20 } });
   }
   ```

   The type parameter is the contract `operationId`; `AdminResponse<'listStores'>` is then the exact
   success body from `admin-api.yaml`. For templated paths use
   `buildPath('/admin/stores/{storeId}/products', { storeId })`.

2. **Render it in a server component.** Calls never throw on an HTTP error — they resolve to
   `{ ok: true, data }` or `{ ok: false, status, error }`, so a `403` renders a panel in place
   instead of taking down the route:

   ```tsx
   const result = await listStores();
   if (!result.ok) return <ErrorPanel status={result.status} error={result.error} />;
   ```

   Check the operation's `x-permission` in `admin-api.yaml` to decide which relation should reveal
   the entry point in the navigation.

3. **Keep mutations on the server.** Submit through a server action that calls `adminCall`; never
   `fetch` the Admin API from the browser.

## Layout

| Path                                      | What lives there                                                           |
| ----------------------------------------- | -------------------------------------------------------------------------- |
| `src/app/(hq)/`                           | HQ routes (`/stores`, `/finance`, …)                                       |
| `src/app/(hq)/marketing/`                 | **Reserved for window 17** from Phase 2 (`docs/ownership.md`)              |
| `src/app/(store)/`                        | Store routes (`/{storeId}/catalog`, …)                                     |
| `src/app/(store)/[storeId]/marketing/`    | **Reserved for window 17** from Phase 2                                    |
| `src/app/api/auth/`                       | The OIDC endpoints                                                         |
| `src/app/actions/`                        | Server actions (the store switcher's submit handler)                       |
| `src/middleware.ts`                       | The auth gate and the only place that refreshes tokens                     |
| `src/lib/env.ts`                          | Server-side configuration and defaults                                     |
| `src/lib/auth/`                           | PKCE, discovery, token exchange, session sealing                           |
| `src/lib/api/`                            | Admin API transport (`admin-client.ts`) and typed calls (`admin.ts`)       |
| `src/lib/nav/`                            | Sections, the relation algebra, and the selected-store cookie              |
| `src/lib/table/`                          | URL table state and the row-selection model (both pure)                    |
| `src/lib/forms/`                          | Contract schemas, server-error mapping, money parsing (all pure)           |
| `src/components/form/`                    | `useContractForm`, field chrome, `MoneyField`                              |
| `src/components/table/`                   | The `DataTable` primitive                                                  |
| `src/lib/orders/`                         | Order arithmetic: quantities, refund ceiling + key, timeline, gates        |
| `src/lib/customers/`                      | Consent rows/summary from the free-form contract object (pure)             |
| `src/lib/promotions/`, `src/lib/pricing/` | Promotion form mapping + value description; CSV parser, editor diff (pure) |
| `src/lib/client-safe.ts`                  | The projection brand every `'use client'` prop must carry                  |
| `src/components/rail/`                    | The Medusa rail: serpents, geometry (pure), config, list fallback          |
| `src/components/shell/`                   | The frame: rail + top bar, store switcher, section guards                  |
| `public/`                                 | The head artwork and the committed fonts (OFL)                             |
| `src/components/states/`                  | Every state panel plus the `ApiStatePanel` dispatcher                      |
| `src/components/ui/`                      | Presentational primitives (`cn`, Button, Card, Badge)                      |
| `test/`                                   | Vitest suites; `test/fixtures/principals.ts` holds the role fixtures       |

`src/lib/api/admin-client.ts`, `src/lib/auth/session.ts` and everything in `src/lib/nav/` except
`selected-store.ts` avoid `next/*` imports on purpose, so they run unchanged in the Node runtime,
the Edge middleware, and unit tests.

Owner: window 4 (admin). `src/app/(hq)/bi/**` is window 12 (embed only), and
`src/app/(hq)/marketing/**` plus `src/app/(store)/[storeId]/marketing/**` are window 17 from
Phase 2 — they hold a placeholder each today, deliberately self-contained (one file, no shared
components inside them, no API calls) so window 17 inherits a clean folder. See CLAUDE.md.

## Server-side checks on every action and route (#903, #900)

**Every server action and every `route.ts` refuses before the Admin API.** A server action or route handler is a
public endpoint: a section guard or a hidden button does nothing for a crafted POST or a typed URL.

- **Server actions** start with `refuseUnlessPermitted(operation, storeId)` (`src/lib/permissions/guard.ts`)
  or reach it through `runStoreBulkAction` / `precheck` (orders) / `exportStoreList` (section check). Each
  relation comes from a `*_PERMISSIONS` table pinned to `admin-api.yaml` by a unit test. #903 added
  `CUSTOMER_PERMISSIONS` (`updateCustomer` support, `eraseCustomer` store_admin), `PRICING_PERMISSIONS`
  (`createPriceList`, `upsertPrices`: store_admin) and `PROMOTION_PERMISSIONS` (`createPromotion`,
  `updatePromotion`: store_admin). Erasure is irreversible, so it never leaves the admin for a principal
  without store_admin on that store.
- **BI routes** (`(hq)/bi/*` and `(store)/[storeId]/bi/*`: export, query, ask, ask feedback, live) start with
  `refuseUnlessBi(storeId?)` (`src/app/(hq)/bi/_lib/gate.ts`): the principal, then the **same**
  `visibleHqSections` / `visibleStoreSections` predicate as the pages, from the same `bi` catalogue entry.
  No session → the failed `/admin/me` status (401; a fail-closed 503 stays 503); without the section → 403
  (`analyst` on organization:hq for HQ, `viewer` on the URL's store); a store id that is not a uuid → 404.
  None of them reaches the API, so HQ Ask spends no AI tokens for a non-analyst. The audit export (#896)
  works the same way.
- **Not gated on purpose:** `api/auth/{login,callback,logout}` (the sign-in flow itself) and `health`.
- **Marketing** (`(store)/[storeId]/marketing/_actions.ts`, window 17's files, landed on an integration branch):
  every action refuses first through `MARKETING_PERMISSIONS` (`src/lib/marketing/permissions.ts`, pinned to
  the yaml; `previewSegment` is store_staff, the rest store_admin) since #925. The HQ template actions
  (`(hq)/marketing/_actions.ts`) use the same table: owner on organization:hq.

## Readiness for an ACTIVE store (#910)

ACTIVE is not "fine". A store can go live and later lose a prerequisite: its tax rate, its shipping option or
its payment method. The readiness page (`/onboarding/<storeId>`) reads `getStoreReadiness` for every
status, not only for drafts.

- **`canSell` honours `missing`.** An active store with anything missing is not selling, however many
  products it has.
- **The panel says so.** An active store with something missing reads "Customers cannot currently order:
  … missing", in words and with countries where the core gave them (`missingLabels`), with a link to where
  each gap is fixed. It does not say "the store is live", and it changes nothing: the store stays active.
- **A failed readiness read is said.** "Could not check whether this store can sell (status)": unknown, not
  fine. Before, the box just disappeared.
- **Unknown warnings are tolerated.** A warning the contract does not declare yet goes to `other_warnings`
  and is listed generically. Before, it was a 502 that hid the whole box, including what is missing.
  Everything else in the body is still parsed strictly, and the contract shape stays pinned with
  `satisfies`.
- **Not done here** (the specialist version in #910, for later):
  - a readiness column and filter on the stores list;
  - an alert when an active store loses a prerequisite;
  - card and key status;
  - drill-down from "0 purchasable";
  - readiness history.

## What the session gate covers (#949)

`src/middleware.ts` is the session gate, and it is the CSP. Its `matcher` decides which paths it runs on,
and each exclusion is **anchored**:

- `/api/auth/…` (login, callback, logout);
- `/health` (an optional trailing slash);
- `/_next/static/…` and `/_next/image`;
- `/favicon.ico`.

Every other path goes through the gate, look-alikes included (`/healthx`, `/health/anything`, `/api/auth`,
`/api/authx`). Before #949 the exclusions were prefixes, so those skipped it. `test/middleware.test.ts` pins
the matcher with Next's own compiler (`getMiddlewareMatchers`), not a hand-built regex, and checks that a
look-alike without a session is redirected to sign in, a `Next-Action` POST included.

## Test runs on a loaded machine

- **Per-test timeout:** the unit suite's is 15 s (`vitest.config.ts`), not vitest's 5 s default.
  - With a stack booting or other windows' suites running, user-event screen tests missed 5 s across
    unrelated files.
  - The same runs passed with `--maxWorkers=2`.
- **Before believing a red run:** a run made only of timeouts is a load signature. Rerun the failing files
  alone, or the suite with `--maxWorkers=2`.
- **Contract suites:** each starts its own Prism on its own port. `test/contract-ports.test.ts` fails when two
  suites share one; bi and settings both took :4217 and failed with EADDRINUSE together. It also fails on
  :4011 (`pnpm mock`) or :4013 (the accounting e2e mock).

## Searching customers and orders without the address (#946)

A search term on Customers ("Email or name") or Orders ("Order number or email") is usually personal data.
It is **never written to the URL**, so it doesn't land in browser history or in a same-origin `Referer`.

- **POST-backed:** the search box submits to a server action (`searchCustomersAction` / `searchOrdersAction`,
  `src/app/actions/search-lists.ts`).
  - It refuses first (`refuseUnlessPermitted`: `listCustomers` support, `listOrders` viewer, pinned to the
    yaml in `LIST_SEARCH_PERMISSIONS`).
  - It whitelists the filters, clamps page and limit, and answers the same row projections as the page.
- **Everything else stays in the URL:** group, statuses, dates, page size and sort, as before. Changing one of
  them while a term is active re-runs the search from page 1.
- **Within a search:** paging, page size and sorting re-run the action (`useTermSearch`), never `router.push`.
- **A filter that changes while a search is in flight** is searched for, and only its rows stay. The search box is a
  form action, so React commits the term together with the first answer: `useTermSearch` goes by the search last
  **asked for** (a ref), not by `term`. While a search runs the rows are dimmed and can't be ticked.
  `test/use-term-search.test.tsx` holds every answer and releases it by hand; don't test this with timing.
- **Bulk Cancel and CSV export get the term** in their POST bodies, so "all matching" and the file mean the
  searched set, not the whole list.
- **A reload drops the term.** The page says so: "Search terms aren't kept in the address, so they don't land
  in browser history."
- **Ignored on purpose:** a `q` in an old bookmark (`CUSTOMER_URL_FILTER_KEYS` / `ORDER_URL_FILTER_KEYS`
  exclude it).
- **Out of scope:** Catalog and the price-list editor still keep `q` in the URL. Their terms are product titles
  and SKUs, not personal data.
- **Who logs request paths with query strings (checked for #946): nothing today.**
  - The admin has no Next `logging` option, and the middleware and API clients log no URLs.
  - There's no server telemetry, and the CSP has no `report-uri` / `report-to`.
  - In `infra/`, the admin sits behind an AWS ALB, and no ALB access logs, WAF logging, CloudFront or flow
    logs are configured.
  - If ALB access logs are ever turned on, they record full request lines. That is one more reason to keep
    personal data out of URLs.

## Merchandising rules: what they do (follow-up to #963)

`test/merchandising-drift.test.ts` pins each of these to the core's source. When one of its GAP tests fails,
the core was fixed: change the screen's words too.

- **The storefront's product list does not read the rules yet** (#985). A publish changes the search index only;
  the screen says so and links the issue.
- **Buried means hidden**, not ranked last: the core sends `consequence.hide`. Saving a rule that newly hides a
  product asks first, by name, and the action recomputes that list and refuses any other.
- **A rule with a start ahead does not start by itself** (#987): a publish leaves it out, and nothing publishes
  later. The rule and the editor say to publish again after it starts.
- **"Changed since the last publish" is not shown** (#986): a publish moves `updated_at` past `published_at`,
  so the API cannot tell an edit from a publish.
- **Two people cannot overwrite each other.** An edit sends the six fields it was opened with; the action reads the
  rule again and refuses when any of them moved, then sends the whole fresh rule with only the edited fields
  changed. It compares fields and never `updated_at`, because of #986. The API has no conditional write, so a
  change landing between that read and the PATCH is not caught.
- **The form refuses only what the core refuses:** a product twice in one list, or both pinned and hidden. Pin +
  boost and boost + hide are allowed with a warning.
- **No ranked preview** (#990) and no history (#988): the core has neither. "What this save changes" is a diff of the
  rule.
- **"Query contains" is never in the address** (as #946); a reload clears it.
- **A publish is bound to what was shown.** The dialog names every rule that goes out, the products each one hides,
  and every rule that does NOT go out with the reason. It sends that list (per rule the six fields and the state);
  the action reads the rules again and publishes nothing when the set, a field or a state differs, for example because
  a rule started meanwhile. A change between that read and the publish is not caught: the API takes no list.

## The shared table's `keepParams` (#870 item 2)

A page whose URL carries state of its own — the person `?user=` selects on Roles, the item panel on
Warehouse — passes those names to `DataTable` as `keepParams`, and its configured filter keys as
`filterKeys`. Two things are worth knowing before adding a third list:

- **The names come from the caller, never from the URL,** and their values are carried opaque. A
  name the table writes itself (`sort`, `order`, `page`, `limit`, a filter key, the search key) is
  refused: it throws at render in development and is dropped with a warning in production.
- **An unknown `?sort=` falls back to the list's default silently.** `parseTableQuery` takes the
  operation's sortable columns, so a hand-typed or stale-bookmarked sort cannot reach the API as a
  400 — but nothing on screen says the sort was ignored. Accepted as the lesser surprise.
- **The address is canonicalised at the next navigation, not on arrival.** A URL with a dropped or
  unknown parameter keeps showing it until the operator pages, sorts or filters; the rendered list
  is already correct, because the page parses the URL rather than trusting it.

## HQ › Warehouse's stock-item list

The one list that is **not** the shared table, on purpose (#1014 holds the question). Three things
to know before changing it:

- Each row carries working forms (move stock, pool a variant, record a count). Flattening the list
  deletes them; the first attempt did exactly that and the warehouse tests caught it.
- `listStockItems` takes `sku`, `store_id`, `shared` and a page — **no `sort`**. `store_id` is
  checked as a uuid before it is sent; an out-of-range `limit` falls back to the default.
- The CSV export is a server action, so it checks the warehouse HQ section itself
  (`refuseUnlessHqSection`) before any read — the page's guard does nothing for a crafted POST.

## HQ › Finance

Read-only, and permanently so: `accounting.yaml` has no write operations. Three things to know:

- **Money is never summed across currencies.** `summarisePayouts` returns one row per currency and
  no total of totals; the trial balance was already per currency. A figure that crossed currencies
  would be a number with no unit.
- **A total covers what its label says.** The payout summary is computed over the whole filtered
  set (`readPayoutTotals`, paged to the export cap), not the page on screen, and above the cap it
  shows nothing rather than a total of the first thousand.
- **The URL is parsed, not trusted.** `readFinanceView` keeps only what each operation declares and
  names everything else in `ignored`, which the page prints — including a page size outside the
  offered 25 / 50 / 100.
- **A figure labelled complete is verified before it is shown.** `readPayoutTotals` keys rows by
  `id` and compares every page's `total` with the first; unless the unique count equals a `total`
  that never moved, the panel shows no figure and asks for a reload. Offset paging over a list the
  service can re-order mid-read is otherwise silently wrong (#1030 is the same risk in the CSV
  helper).
- **CSV amounts are integer minor units**, and the exponent is the row's own `currency` — JPY has
  none, EUR has two. Nothing in the file divides or formats, so a reader has to apply the currency's
  exponent itself.

## Accessibility

`e2e/a11y.spec.ts` scans six **states** with axe (WCAG 2.1 AA): a list at rest, the same list with
rows ticked, an order detail, a confirm dialog, a refusal panel, and a form showing validation
errors. It follows `apps/storefronts/brand-a/e2e/a11y.spec.ts`, which exists because Lighthouse
scored 1.00 on two URLs while a real AA failure shipped in components neither of them rendered.

Two rules before changing it: the suppression list is **empty and pinned by a test** (adding an id
means editing that test and naming an issue, a date and the owning window, and `color-contrast` is
never suppressible), and the suite asserts that every state it claims to cover was actually reached,
so a redirect cannot turn it into a green test that scanned nothing.
