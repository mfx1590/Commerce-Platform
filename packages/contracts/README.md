# @platform/contracts

OpenAPI contracts for the Store API, Admin API and Accounting API, generated types, and Prism mocks. Owner: main window.
See [CLAUDE.md](./CLAUDE.md) for the public API and frozen conventions.

| Spec                      | `info.version` | Operations | Areas                                                                                                                             |
| ------------------------- | -------------- | ---------- | --------------------------------------------------------------------------------------------------------------------------------- |
| `openapi/store-api.yaml`  | 0.5.10         | 31         | store, catalog, cart, checkout, orders, customers                                                                                 |
| `openapi/admin-api.yaml`  | 0.4.32         | 147        | registry, catalog, pricing, orders, inventory, fulfillment, customers, roles, audit, marketing, search, reports                   |
| `openapi/accounting.yaml` | 0.1.0          | 7          | Finance-only reads of the accounting service (#572): books, trial balance, journal lines, parked events, payouts, ERP sync status |

`CONTRACTS_VERSION` is `0.4.39`. 0.4.39 (Admin API 0.4.32; #975, #967, #969, #972, #922) adds the update
precondition — `expected_updated_at` on the six wholesale PATCHes (`updateStore`, `updateCampaign`, `updateSegment`,
`updateFeed`, `updateSegmentTemplate` through `<X>Update = allOf[<X>Input, UpdatePrecondition]`, and
`updateShippingOption` on its patch), 409 with the new error code `stale`, `ShippingOption.updated_at` — the shared
`StoreSettings` schema that lists every `settings` path the core reads (the per-currency
`support_refund_limit_minor`, `shipping.services` removed), and `cancelOrder`'s closed body `reason_code` + optional
`note` with `Order.cancel_reason_code`. No operation added (147). Before it: `0.4.38`, which shipped with events
0.3.6 and db 0.3.21. 0.4.38 (Admin API 0.4.31, #935, BI v2 Phase A wave 2) adds metrics catalogue v3 (32 new metric ids, 74 in all: customers, marketing and operations; unit `hours`, kind `distribution`), the dimensions `customer_group`, `utm_source`, `utm_medium`, `utm_campaign`, `campaign`, `promotion`, `carrier` and `failure_reason` with their filters (17 filter arrays) and the attribution `touch`, `suppressed` on `MetricRow` and `currency_totals` (fewer than 5 customers), `number` instead of `integer` for `MetricRow.values`, `currency_totals.values` and `compare.changes` (hours with one decimal), CSV up to 10 000 rows on `queryMetrics` and `getInventoryHealth`, and `getCustomerCohorts` (`POST /admin/metrics/cohorts`), `getOperationsBacklog` (`POST /admin/metrics/operations/backlog`) and `listMetricDimensionValues` (`GET /admin/metrics/dimension-values`), all `viewer` on `store:*`. 0.4.37 (Admin API 0.4.30, #871, BI v2 Phase A wave 1) adds metrics catalogue v2 (27 new metric ids, 42 in all; unit `milli`; `kind` series | snapshot, `additive`, `formula`; the catalogue's `dimensions` and `inventory_defaults`), the dimensions `country`, `sales_channel`, `category`, `customer_type` and `warehouse` with their filters, `compare` (previous period / previous year, matched by offset) and `labels` on `queryMetrics` (CSV label columns opt-in with `labels=true`), `listMetricMovers` (`POST /admin/metrics/movers`) and `getInventoryHealth` (`POST /admin/metrics/inventory`), both `viewer` on `store:*`, and `MetricAnswer.inventory` / `labels` for Ask. 0.4.36 (Admin API 0.4.29, #839) adds the activation prerequisite `payment_method` (at least one method the checkout can offer: `card` with the store's Stripe key, `invoice` with `settings.payment.invoice_allowed`) and `getStoreReadiness` (`GET …/readiness`, `viewer` on the store; `StoreReadiness`: what activation would refuse now, the payment methods, the purchasable-product count and the `no_purchasable_product` warning). 0.4.35 (Admin API 0.4.28, #811) adds the activation prerequisite `shipping_options` (an active shipping option in the store's `default_currency` for each market country; `details.missing_shipping_countries` on the 409), 400 / 404 on `createShippingOption`, and `updateShippingOption` (`PATCH …/shipping-options/{optionId}`, `store_admin` on the store; change or deactivate, `code` and `currency` immutable). 0.4.34 (Store API 0.5.10, #744) adds the shared `TooManyRequests` 429 (`Retry-After` in seconds, `details.retry_after_seconds`) on the 9 cart, checkout and auth writes, and `rate_limited` in `ERROR_CODES`. 0.4.33 (#690) adds `method_not_allowed` (405) and `payload_too_large` (413) to `ERROR_CODES`. 0.4.32 (Admin API 0.4.27, #668) adds BI Q&A: `askMetrics` (`POST /admin/metrics/ask`, `viewer` on `store:*`; AI tool use over `queryMetrics`, no SQL, the caller's scope only; returns `MetricAnswer` with every query it ran) and `askMetricsFeedback` (`POST /admin/metrics/ask/{conversationId}/feedback`, thumbs up/down from the asker only, no free text), and the error code `ai_tool_limit` (422); db 0.3.21 (migration 0206) stores the organization-scope audit rows and `ai_qa_feedback`. 0.4.31 (Admin API 0.4.26, #664) adds `draftProductCopy` (`POST …/products/{productId}/copy-drafts`, `store_staff` on the store; an AI DRAFT that is never written to the product), the six `ai_*` error codes, and `minItems: 1` on the `MetricQuery.filters` arrays. 0.4.30 (Admin API 0.4.25, #603) adds `listMetrics` / `queryMetrics` (`viewer` on `store:*`, scoped on the server; `text/csv` on `Accept: text/csv`), the shared `ServiceUnavailable` 503 and `unavailable` in `ERROR_CODES`. 0.4.29 (Store API 0.5.9, #607) adds `GET /store/recommendations` (`listProductRecommendations`) and db migration 0204 `product_recommendation`. 0.4.28 (accounting 0.1.0, #572) adds `openapi/accounting.yaml`, the Finance read API of apps/accounting (`finance` on `organization:hq`, mock on :4013). 0.4.27 (Admin API 0.4.24, #569) adds the optional `customer_id` filter to `listOrders`. 0.4.4 froze the `SegmentRules` grammar (#239); 0.4.5 added
abandoned-cart recovery (#244/#245); 0.4.6 the pick/pack examples (#261); 0.4.7 the typed review shape (#270),
the customers additions (#264) and the registry settings operations (#279); 0.4.8 makes `Store.currencies` / `Store.locales`
required (#279), documents the customer self-service statuses (#303) and lets `createCart` / `completeCart` take an optional
customer token (#310); 0.4.9 adds the address default flags to `addMyAddress` and documents the `400` that
`updateMe` and `listMyOrders` already answer (#303 PR B); 0.4.10 documents the `409` `createCart` answers when a
customer token's email belongs to another account, and drops the misleading `default: false` on the two
`addMyAddress` flags; 0.4.11 (Admin API 0.4.9, #354) adds `capturePayment` and `buyShipmentLabel` with the shared 422
`Unprocessable` response and documents the order status lifecycle decided on #350 on the `Order` schema, and Store
API 0.5.4 adds the optional `Store.payment.methods` (`card` | `invoice`); 0.4.12 (Admin API 0.4.10) adds
`provider_unsupported` to `ERROR_CODES` (the core maps it to 422) and documents that a carrier outage on `buyShipmentLabel` is a
retryable 502, not a 422; 0.4.13 (Admin API 0.4.11, #417) adds `onboardStore` (one-transaction brand onboarding, idempotent by
`code`, the publishable key shown once) and `activateStore` (409 `details.missing[]`), and the 422 `validation_error` on a wrong-shaped
`store.settings` value (`onboardStore`, `updateStore`); 0.4.14 (Admin API 0.4.12, #423 + events 0.3.2 #425) adds `inviteUser`'s
documented 400, `createStore`'s 422 `InvalidSettings` (the settings shape check fires there too) and the
`customer.export_requested` topic that `exportCustomer` promises; 0.4.15 (Admin API 0.4.13, #453 + events 0.3.3 + db 0.3.5,
stock pool step 2) adds `listStockItems` and `mapVariantToStockItem` (organization scope; the mapping writes
`stock_item.mapped`), the `StockItem` / `StockLevel` schemas and a required `InventoryLevel.stock_item_id` — the row
carries the pool's numbers, keyed by (`variant_id`, `warehouse_id`) — with `stock.moved` v2; 0.4.16 (Admin API 0.4.14,
#458 + db 0.3.6, cycle counts) adds `listCycleCounts`, `createCycleCount` and `reconcileCycleCount` (`operations` on
`organization:hq`) with the `CycleCount` schema — a count changes no stock until it is reconciled, a discrepancy above
the tolerance is a 200 with status `flagged`, and a superseded count is a 409 `conflict` with `details.reason` (no new
error code); 0.4.17 (Admin API 0.4.15 + Store API 0.5.5, #466 + events 0.3.4 + db 0.3.7) adds
`voided` to the order's `payment_status` (authorized → voided on cancel; terminal; additive); 0.4.18 (Admin API
0.4.16, #469) adds three HQ reads — `listStockItemMovements` and `listStockItemReservations` (`viewer` on
`organization:hq`) with `StockMovement` / `StockReservation`, and `previewCycleCountReconcile` (`operations` on
`organization:hq`), a safe GET that writes nothing and takes no lock, with `CycleCountPreview`; 0.4.19 (Admin API
0.4.17, #475) adds the required, read-only `InventoryLevel.warehouse_code` (the warehouse row's `code`), so a
store-scoped caller names the warehouse without `listWarehouses`; no permission changes; 0.4.20 (Store API 0.5.6,
#482 + events 0.3.5) adds customer self-service — `updateMyAddress` (partial PATCH), `deleteMyAddress` (200 with
the remaining `{ items }`), `requestMyExport` (202, `customer.export_requested` v2) and `deleteMe` (202, erasure); 0.4.21 (Store API 0.5.7 +
Admin API 0.4.18, #489 + db 0.3.9) adds the consent ledger — `getMyConsents` / `putMyConsents` (`CustomerConsent`,
`granted` `null` = never asked, `false` = refused; `policy_version` required on the answer) and
`listCustomerConsents` (`support` on the store, newest first, 404 for an erased customer); 0.4.22 (Admin API 0.4.19,
#493) adds the reporting v1 reads under `reports` — `getStoreSalesReport` / `getStoreStockReport` (`viewer` on the
store), `getHqSalesReport` (`analyst` on `organization:hq`) and `getHqFinanceReport` (`finance` on `organization:hq`,
fees unreconciled), amounts per currency, never summed across currencies; 0.4.23 (Store API 0.5.8 + Admin API 0.4.20,
#498 + events 0.3.6 + db 0.3.10) adds the GDPR export delivery — the error code `expired` with the shared 410 `Gone`,
`listMyExports` / `getMyExport` (customer token; pending 404, expired 410) and `listCustomerExports` /
`getCustomerExport` (`store_admin` on the store), `CustomerExportSummary` in both specs, and the #496 follow-up 400
on `listCustomerConsents`; 0.4.24 (Admin API 0.4.21, #504 + db 0.3.11) adds
`getCustomerIdentity` (`support` on `organization:hq`; a store-scoped principal gets 403, an unknown identity 404),
the per-brand customer rows one person's identity links, ids only; 0.4.26 (Admin API 0.4.23, #522 + db 0.3.15)
adds the store tax rates — `listTaxRates` (`viewer` on the store), `createTaxRate` / `updateTaxRate` /
`deleteTaxRate` (`store_admin`; a duplicate (country, region, category) is a 409 from the database index), `TaxRate`,
and the `tax_rates` activation prerequisite with `details.missing_tax_countries`. The marketing area (37 operations, 15 components) is specified in
[docs/marketing-scope.md](../../docs/marketing-scope.md); the search area (6 merchandising operations, 5 components) in
CONTRACT CHANGE #162; 0.4.1 adds product media (5 operations, 5 components, #168), `getPromotion` / `updatePromotion`
with `buy_x_get_y` and `stackable` / `exclusive` (#189) and a spelled-out `ProductFeed` (#194); 0.4.2 adds order
line-item edits — `updateOrderLineItem` / `cancelOrderLineItem` before fulfilment (#172); 0.4.3 adds the shipment
pick/pack lifecycle — `pickShipment` / `packShipment` / `listPickLists` with `picking` / `packed` status values
(#225) and the Store API `price_changed` error code on completeCart (#228). Every admin operation documents `401`
and `403` (#180), so `Prefer: code=403` works on the mock.

## Start the mocks

```bash
pnpm mock
```

| Mock           | URL                   | Auth header                  |
| -------------- | --------------------- | ---------------------------- |
| Store API      | http://localhost:4010 | `X-Publishable-Key: pk_test` |
| Admin API      | http://localhost:4011 | `Authorization: Bearer test` |
| Accounting API | http://localhost:4013 | `Authorization: Bearer test` |

The mock returns the documented examples (brand-a store, product `classic-tee`, order `#1000`, customer Jane), and
answers 400 on request bodies that violate the schema.

## Use the types

```ts
import type { StoreComponents, AdminOperations } from '@platform/contracts';
type Cart = StoreComponents['schemas']['Cart'];
type ListOrdersQuery = AdminOperations['listOrders']['parameters']['query'];
```

## Change the contract

Feature windows never edit `openapi/*.yaml`. File `CONTRACT CHANGE: <what>` with the exact diff and keep building
against a local override of the mock (Prism accepts a second spec file if you need a stub). The Integrator applies
changes at the phase boundary, bumps `info.version` and `CONTRACTS_VERSION`, regenerates, and tags `contracts-vX.Y`.
