# Marketing section (admin, Store view)

Owner: **window 17 (marketing)** · Issue #149 · Contracts: Admin API 0.4.5.

Four screens over the marketing surface the core exposes: Overview, Campaigns, Segments, Feeds. The HQ
counterpart is `src/app/(hq)/marketing/`.

## Where the boundary with window 4 is

`apps/admin/**` is window 4's; these two folders and their tests are window 17's (docs/ownership.md). So:

- **Typed wrappers live here**, in `_api.ts`, not in `src/lib/api/admin.ts`. They use window 4's `adminCall`
  transport and their convention — the type parameter is the contract `operationId`, so
  `AdminResponse<'listCampaigns'>` is exactly the body the spec documents and a contract rename breaks the
  build rather than the screen.
- **Server actions live here**, in `_actions.ts`, not in `src/app/actions/`.
- **Nothing new is added to window 4's component space.** Every primitive is theirs: `Card`, `Badge`,
  `Button`, `DataTable`, `fields` / `use-contract-form`, `StatePanel` / `ActionRefusal`, the section guards.
- Anything of theirs that needs to change is a REQUEST. One has been through that loop: **#251** — their
  `SuccessBody` mapped 200 and 201 but not 202, so `materializeSegment` (and window 13's `eraseCustomer`) typed
  as `null`. Their fix merged as 1f21588 and the local workaround is gone.

## Conventions that are not optional here

- **Constants live in plain modules** (`_sections.ts`, `*-table.config.ts`, `segments/_rules.ts`) — never in a
  `'use client'` file. A constant exported from a client module becomes a client reference when a server
  component imports it, and an array that is no longer iterable is how that failure shows up.
- **Server actions cross the boundary bound**, `action.bind(null, storeId, id)`, never wrapped in an arrow.
- **No motion.** The design brief puts motion in the rail and nowhere else; nothing in these panels animates.
- **A refusal is data.** Every screen branches on `result.ok` and hands a failure to `ApiStatePanel`; every
  action returns `ActionResult` and a 401/403 renders `ActionRefusal`. No screen throws, and none goes blank.
- **UI permission gating is convenience only.** The server decides. Where a button is hidden (Save on a
  segment for a principal without `store_admin`) the same action still renders the refusal panel if invoked.

## The screens

| Screen                 | Reads                                                                                                                                    | Writes                                                                                                                                                                                 |
| ---------------------- | ---------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Overview `page.tsx`    | `getAttributionReport` (any `from`/`to`, first/last `touch`, in the URL; CSV), `getPromotionReport`, `getAbandonedCartReport` (`viewer`) | —                                                                                                                                                                                      |
| Campaigns `campaigns/` | `listCampaigns` (status / type filters), `getCampaign` (`store_staff`)                                                                   | `createCampaign`, `updateCampaign`, `deleteCampaign` (drafts), `launchCampaign`, `endCampaign`, bulk launch / end / delete (`store_admin`)                                             |
| Segments `segments/`   | `listSegments` (sort only; no filters in the API), `getSegment`, `previewSegment` (`store_staff`)                                        | `createSegment` (`new/`), `updateSegment` (name, description, rules), `materializeSegment` (count before → after), `deleteSegment` (typed name), bulk refresh / delete (`store_admin`) |
| Feeds `feeds/`         | `listFeeds` (channel / status filters), `getFeed`, `listFeedItems` (`store_staff`)                                                       | `updateFeed`, `deleteFeed`, `publishFeed` (`store_admin`)                                                                                                                              |

Every number on Overview comes from `attribution` rows and orders, computed in the core — never from a pixel or
an ad platform's own figure. The page says so, because that is the whole point of the section.

## Editing (#870 wave 1 item 6, D1)

- **Full-object PATCHes.** `updateCampaign` and `updateFeed` take the whole input and the core writes every
  column (metadata and mapping included). The edit forms start from the record's current values
  (`src/lib/marketing/edit.ts`: `campaignInputOf`, `feedInputOf`) and change only what was changed.
- **Lost updates.** The API has no conditional write. The action reads the record again and refuses — "reload,
  nothing was saved" — when its `updated_at` is not the one the form was rendered with. A change landing between
  that read and the PATCH is not caught; only the core could close that window.
- **Dates** are typed in the person's own time and become instants in the browser; an untouched date goes back
  exactly as it was (#963).
- **Delete** needs the record's name typed. Only a draft campaign is deleted; in bulk a launched one is
  "skipped" with the reason, never a failure.
- **Attribution CSV** is aggregates only (no customer or order ids) with the currency in the header.
- **Not possible (#870):** campaign spend actuals (only the planned budget; said on the campaign screen),
  attribution in more than one currency.

## Segments (#870 wave 1 item 6, D2)

- **Only counts leave the server.** There is no members operation; the screens show the rules, the live count
  (`previewSegment`) and the stored count — never who the members are.
- **Edit** saves name, description and rules together; the action re-reads the segment and refuses ("reload,
  nothing was saved") when its `updated_at` changed since the page was rendered, and keeps `template_id` as it
  is. The page used to pass an inline async arrow as `save`, which is not a server action and cannot cross to a
  client component; it binds `updateSegmentAction` now.
- **What a save leaves out is kept.** The core replaces the whole segment and reads absent, null or `{}` rules as
  "every customer"; the action sends the stored rules and description for what the caller omitted.
- **Amounts are typed in the store's default currency** (`toRules` / `toDraft` take it) and sent in minor units; no
  currency, no amount. The core adds orders in other currencies by their number, not converted: the field says so.
- **The editor is keyed by `updated_at`** and a refresh of the members waits for unsaved changes: it runs the saved
  rules.
- **Refresh** (`materializeSegment`, synchronous in the core despite the 202) reports the count before → after;
  who joined or left is not known.
- **Delete** needs the name typed; a 409 (a campaign that has not ended uses it) names those campaigns, read from
  `listCampaigns` (5 pages at most; "possibly others" when not all were read). In bulk it is "skipped", not failed.
- **New segment**: `previewSegment` needs an existing segment, so the count is offered after creating, and said.

## HQ segment templates (#870 wave 1 item 6, D3)

`src/app/(hq)/marketing/templates/`: a paged list, a new page and one page per template. Writing is `owner` on
`organization:hq`; other HQ roles read. The HQ form imports `segments/_rules.ts`, `_template.ts` and
`rule-builder.tsx` from this folder: one rule builder, two screens.

- **Edit** is guarded like a segment's: re-read, compare `updated_at`, keep what the caller leaves out, refuse
  rules that are absent or `{}` (the core reads them as "every customer").
- **"Total spent" and "Customer group" are not offered** in a template, because they mean something else in every
  store: a bare number of minor units, and the ids of one store's groups. A stored row is shown in words (the amount
  in each store's default currency), can be removed, and otherwise goes back exactly (`DraftPredicate.locked`). The
  action refuses a new one (`addsStoreBoundRow`).
- **Delete** needs the name typed. Segments made from the template keep their rules. No bulk delete.
- **No count**: customers belong to a store.
- **Create from a template** (`segments/new?template=`): the rules in words as they apply to THIS store
  (`summariseTemplate`). An amount is confirmed in the store's currency, and the action compares the confirmed text
  with the one it works out itself. A group row with only other stores' groups is called out: "is one of" matches
  nobody, "is not one of" matches everybody and refuses the create.
- **Change the rules first** (`segments/new?from=`) opens the form with the template's rows. That segment has no
  `template_id`, and the page says so. `createSegmentAction` refuses an "everybody" group row as well (and `updateSegmentAction` refuses a NEW one), needs
  explicit rules, and takes no `template_id`.
- **Not possible:** reading templates with a store role only (#993; the page says why none are listed), a currency on
  the amount (#992), and catching a template change between the check and the core's own copy (#975).

## The rule builder

`segments/_rules.ts` is the editing model: a flat list of rows the UI can render, plus the two pure functions
that convert to and from the contract's `SegmentRules` — an **AND of ORs** over a closed seven-field predicate
set, frozen in contracts-v0.4.4.

`toRules` is the only thing that produces contract JSON, so it is the only thing the tests have to pin:

- `test/marketing/rule-builder.test.ts` — which values become numbers, which become arrays, what an incomplete
  row does (returns `null`, so half a rule is never sent), that `all: []` means _every_ customer rather than
  none, and that a saved rule set round-trips back into editable rows unchanged.
- `test-contract/marketing/marketing.test.ts` — posts `toRules(draft)` to Prism as a `SegmentInput` for
  **every field and operator of the closed set**. Prism validates bodies against the spec, so a green run is
  the contract itself accepting the JSON. That is why no copy of the grammar lives in this app.

Country codes are accepted in any case and upper-cased on the way out: refusing `nl` when we are about to
write `NL` anyway is a validation message nobody learns anything from.

## Not here yet

- Referrals, Reviews and Consent — Phase 3 (docs/marketing-scope.md).
- A feed _creation_ form: feeds are created through the API for now and edited here.

## Run / test

```bash
pnpm --filter @platform/admin test                 # unit, includes test/marketing
pnpm --filter @platform/admin test:contract        # Prism, includes test-contract/marketing
pnpm --filter @platform/admin dev                  # needs `pnpm mock` for the Admin API
```
