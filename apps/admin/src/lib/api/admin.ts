/**
 * Server-side entry point to the Admin API: binds the transport to the configured base URL and the
 * signed-in principal's access token.
 *
 * Adding a screen means adding a typed wrapper here, never calling `fetch` from a component. The
 * type parameter is the contract `operationId`, so `AdminResponse<'listProducts'>` is exactly the
 * response body `admin-api.yaml` documents and a contract rename breaks the build.
 *
 * Contract: Admin API 0.4.26.
 */

import 'server-only';

import type { operations } from '@platform/contracts/admin';
import { env } from '../env';
import { getSession } from '../auth/current-session';
import type {
  AdminComponents,
  AdminRequestOptions,
  AdminResponse,
  ApiResult,
} from './admin-client';
import { adminRequest, buildPath } from './admin-client';
import { apiMode } from './api-mode';
import { reclassifyUnmounted } from './not-implemented';
import { parseReadiness, type StoreReadiness } from '../readiness';

type CallOptions = Omit<AdminRequestOptions, 'baseUrl' | 'accessToken'>;
type Query = Record<string, string | number>;

/**
 * Every Admin API call goes through here, so the token is attached in exactly one place — and a
 * route the core has not mounted yet comes back as `not_implemented` rather than as a missing
 * record or an ended session (`./not-implemented.ts`; core only).
 */
export async function adminCall<K extends keyof operations>(
  options: CallOptions,
): Promise<ApiResult<AdminResponse<K>>> {
  const session = await getSession();
  const accessToken = session?.accessToken;
  const result = await adminRequest<K>({ ...options, baseUrl: env.adminApiUrl, accessToken });
  if (result.ok) return result;
  return reclassifyUnmounted(
    result,
    { method: options.method ?? 'GET', path: options.path },
    {
      mode: (await apiMode(env.adminApiUrl)).mode,
      meStatus: async () =>
        (await adminRequest<'getMe'>({ path: '/admin/me', baseUrl: env.adminApiUrl, accessToken }))
          .status,
    },
  );
}

// ---------------------------------------------------------------------------- me

/**
 * The principal behind the current session: user, organization, organization-level relations and
 * the stores it may act on. This drives the whole navigation (issue #25) and the store switcher.
 */
export async function getMe(): Promise<ApiResult<AdminResponse<'getMe'>>> {
  return adminCall<'getMe'>({ path: '/admin/me' });
}

// ---------------------------------------------------------------------------- registry

/**
 * The store registry (HQ). Sortable by `code`, `name`, `status` or `created_at`
 * (Admin API 0.2.0) — the caller passes them through `toContractQuery(query, { sortable: true })`.
 */
export async function listStores(query: Query): Promise<ApiResult<AdminResponse<'listStores'>>> {
  return adminCall<'listStores'>({ path: '/admin/stores', query });
}

export async function createStore(
  body: AdminComponents['StoreInput'],
): Promise<ApiResult<AdminResponse<'createStore'>>> {
  return adminCall<'createStore'>({ path: '/admin/stores', method: 'POST', body });
}

export async function getStore(storeId: string): Promise<ApiResult<AdminResponse<'getStore'>>> {
  return adminCall<'getStore'>({ path: buildPath('/admin/stores/{storeId}', { storeId }) });
}

/**
 * `GET /admin/stores/{storeId}/readiness` (`getStoreReadiness`, viewer on the store; #839, Admin API
 * 0.4.29). The body is parsed into the generated `StoreReadiness`: one that is not one reads as a
 * 502-shaped failure (the retry panel), never as a guess.
 */
export async function getStoreReadiness(storeId: string): Promise<ApiResult<StoreReadiness>> {
  const result = await adminCall<'getStoreReadiness'>({
    path: buildPath('/admin/stores/{storeId}/readiness', { storeId }),
  });
  if (!result.ok) return result;
  const readiness = parseReadiness(result.data);
  return readiness === null
    ? {
        ok: false,
        status: 502,
        error: { code: 'bad_response', message: 'The readiness answer had an unexpected shape.' },
      }
    : { ok: true, status: result.status, data: readiness };
}

export async function updateStore(
  storeId: string,
  /** `expected_updated_at` makes the write conditional: 409 `stale` when the store moved since (#975). */
  body: AdminComponents['StoreUpdate'],
): Promise<ApiResult<AdminResponse<'updateStore'>>> {
  return adminCall<'updateStore'>({
    path: buildPath('/admin/stores/{storeId}', { storeId }),
    method: 'PATCH',
    body,
  });
}

export async function listDomains(
  storeId: string,
): Promise<ApiResult<AdminResponse<'listDomains'>>> {
  return adminCall<'listDomains'>({
    path: buildPath('/admin/stores/{storeId}/domains', { storeId }),
  });
}

export async function addDomain(
  storeId: string,
  body: { hostname: string; is_primary?: boolean },
): Promise<ApiResult<AdminResponse<'addDomain'>>> {
  return adminCall<'addDomain'>({
    path: buildPath('/admin/stores/{storeId}/domains', { storeId }),
    method: 'POST',
    body,
  });
}

/** Moves the primary flag to this domain (owner on hq); the core clears it on the old one. */
export async function updateDomain(
  storeId: string,
  domainId: string,
  body: { is_primary: boolean },
): Promise<ApiResult<AdminResponse<'updateDomain'>>> {
  return adminCall<'updateDomain'>({
    path: buildPath('/admin/stores/{storeId}/domains/{domainId}', { storeId, domainId }),
    method: 'PATCH',
    body,
  });
}

export async function listSalesChannels(
  storeId: string,
): Promise<ApiResult<AdminResponse<'listSalesChannels'>>> {
  return adminCall<'listSalesChannels'>({
    path: buildPath('/admin/stores/{storeId}/sales-channels', { storeId }),
  });
}

export async function createSalesChannel(
  storeId: string,
  body: { code: string; name: string; type: string },
): Promise<ApiResult<AdminResponse<'createSalesChannel'>>> {
  return adminCall<'createSalesChannel'>({
    path: buildPath('/admin/stores/{storeId}/sales-channels', { storeId }),
    method: 'POST',
    body,
  });
}

export async function listApiKeys(
  storeId: string,
): Promise<ApiResult<AdminResponse<'listApiKeys'>>> {
  return adminCall<'listApiKeys'>({
    path: buildPath('/admin/stores/{storeId}/api-keys', { storeId }),
  });
}

/**
 * Returns the plain key **exactly once** — the response carries `key`, and no later read can get it
 * back. Whatever calls this must hand that value to the user immediately and never persist it.
 */
export async function createApiKey(
  storeId: string,
  body: { name: string; type: string; sales_channel_id?: string },
): Promise<ApiResult<AdminResponse<'createApiKey'>>> {
  return adminCall<'createApiKey'>({
    path: buildPath('/admin/stores/{storeId}/api-keys', { storeId }),
    method: 'POST',
    body,
  });
}

/** 409 `last_live_key` when this is the store's only live publishable key. Idempotent. */
export async function revokeApiKey(
  storeId: string,
  keyId: string,
): Promise<ApiResult<AdminResponse<'revokeApiKey'>>> {
  return adminCall<'revokeApiKey'>({
    path: buildPath('/admin/stores/{storeId}/api-keys/{keyId}/revoke', { storeId, keyId }),
    method: 'POST',
  });
}

/**
 * One-transaction brand onboarding (owner on hq): 201 with the publishable key shown ONCE; 200 with
 * `publishable_key: null` on an identical repeat; 409 `details.differs` / `details.field`; 422
 * `details.settings`.
 */
export async function onboardStore(
  body: AdminComponents['StoreOnboardingInput'],
): Promise<ApiResult<AdminResponse<'onboardStore'>>> {
  return adminCall<'onboardStore'>({ path: '/admin/onboarding/stores', method: 'POST', body });
}

/** Draft/paused → active once every prerequisite exists; 409 `details.missing` / `status`. */
export async function activateStore(
  storeId: string,
): Promise<ApiResult<AdminResponse<'activateStore'>>> {
  return adminCall<'activateStore'>({
    path: buildPath('/admin/stores/{storeId}/activate', { storeId }),
    method: 'POST',
  });
}

export async function listLegalEntities(): Promise<ApiResult<AdminResponse<'listLegalEntities'>>> {
  return adminCall<'listLegalEntities'>({ path: '/admin/legal-entities' });
}

export async function listWarehouses(): Promise<ApiResult<AdminResponse<'listWarehouses'>>> {
  return adminCall<'listWarehouses'>({ path: '/admin/warehouses' });
}

// ---------------------------------------------------------------------------- catalog

export async function listCategories(
  storeId: string,
): Promise<ApiResult<AdminResponse<'listCategories'>>> {
  return adminCall<'listCategories'>({
    path: buildPath('/admin/stores/{storeId}/categories', { storeId }),
  });
}

export async function createCategory(
  storeId: string,
  body: AdminComponents['CategoryInput'],
): Promise<ApiResult<AdminResponse<'createCategory'>>> {
  return adminCall<'createCategory'>({
    path: buildPath('/admin/stores/{storeId}/categories', { storeId }),
    method: 'POST',
    body,
  });
}

/** Filterable by `q`, `status` and `category_id`; sortable by title/handle/status/created/updated. */
export async function listProducts(
  storeId: string,
  query: Query,
): Promise<ApiResult<AdminResponse<'listProducts'>>> {
  return adminCall<'listProducts'>({
    path: buildPath('/admin/stores/{storeId}/products', { storeId }),
    query,
  });
}

export async function createProduct(
  storeId: string,
  body: AdminComponents['ProductInput'],
): Promise<ApiResult<AdminResponse<'createProduct'>>> {
  return adminCall<'createProduct'>({
    path: buildPath('/admin/stores/{storeId}/products', { storeId }),
    method: 'POST',
    body,
  });
}

export async function getProduct(
  storeId: string,
  productId: string,
): Promise<ApiResult<AdminResponse<'getProduct'>>> {
  return adminCall<'getProduct'>({
    path: buildPath('/admin/stores/{storeId}/products/{productId}', { storeId, productId }),
  });
}

export async function updateProduct(
  storeId: string,
  productId: string,
  body: AdminComponents['ProductInput'],
): Promise<ApiResult<AdminResponse<'updateProduct'>>> {
  return adminCall<'updateProduct'>({
    path: buildPath('/admin/stores/{storeId}/products/{productId}', { storeId, productId }),
    method: 'PATCH',
    body,
  });
}

/** Emits `product.published`; the response carries the new `status` and `published_at`. */
export async function publishProduct(
  storeId: string,
  productId: string,
): Promise<ApiResult<AdminResponse<'publishProduct'>>> {
  return adminCall<'publishProduct'>({
    path: buildPath('/admin/stores/{storeId}/products/{productId}/publish', { storeId, productId }),
    method: 'POST',
  });
}

/** Archive, never hard-delete (contract summary). Answers `204`, so there is no body. */
export async function archiveProduct(
  storeId: string,
  productId: string,
): Promise<ApiResult<AdminResponse<'archiveProduct'>>> {
  return adminCall<'archiveProduct'>({
    path: buildPath('/admin/stores/{storeId}/products/{productId}', { storeId, productId }),
    method: 'DELETE',
  });
}

export async function createVariant(
  storeId: string,
  productId: string,
  body: AdminComponents['VariantInput'],
): Promise<ApiResult<AdminResponse<'createVariant'>>> {
  return adminCall<'createVariant'>({
    path: buildPath('/admin/stores/{storeId}/products/{productId}/variants', {
      storeId,
      productId,
    }),
    method: 'POST',
    body,
  });
}

export async function updateVariant(
  storeId: string,
  variantId: string,
  body: AdminComponents['VariantInput'],
): Promise<ApiResult<AdminResponse<'updateVariant'>>> {
  return adminCall<'updateVariant'>({
    path: buildPath('/admin/stores/{storeId}/variants/{variantId}', { storeId, variantId }),
    method: 'PATCH',
    body,
  });
}

// ---------------------------------------------------------------------------- product media (#870 item 5)

/**
 * Signed parameters for ONE upload of a product image to Cloudinary (store_staff). The signature
 * and api_key stay on the server: the upload action posts the file itself and never echoes them.
 */
export async function createMediaUploadParams(
  storeId: string,
  body: AdminComponents['MediaUploadRequest'],
): Promise<ApiResult<AdminResponse<'createMediaUploadParams'>>> {
  return adminCall<'createMediaUploadParams'>({
    path: buildPath('/admin/stores/{storeId}/media/upload-params', { storeId }),
    method: 'POST',
    body,
  });
}

export async function listProductMedia(
  storeId: string,
  productId: string,
): Promise<ApiResult<AdminResponse<'listProductMedia'>>> {
  return adminCall<'listProductMedia'>({
    path: buildPath('/admin/stores/{storeId}/products/{productId}/media', { storeId, productId }),
  });
}

export async function addProductMedia(
  storeId: string,
  productId: string,
  body: AdminComponents['ProductMediaInput'],
): Promise<ApiResult<AdminResponse<'addProductMedia'>>> {
  return adminCall<'addProductMedia'>({
    path: buildPath('/admin/stores/{storeId}/products/{productId}/media', { storeId, productId }),
    method: 'POST',
    body,
  });
}

export async function updateProductMedia(
  storeId: string,
  productId: string,
  mediaId: string,
  body: AdminComponents['ProductMediaPatch'],
): Promise<ApiResult<AdminResponse<'updateProductMedia'>>> {
  return adminCall<'updateProductMedia'>({
    path: buildPath('/admin/stores/{storeId}/products/{productId}/media/{mediaId}', {
      storeId,
      productId,
      mediaId,
    }),
    method: 'PATCH',
    body,
  });
}

export async function deleteProductMedia(
  storeId: string,
  productId: string,
  mediaId: string,
): Promise<ApiResult<AdminResponse<'deleteProductMedia'>>> {
  return adminCall<'deleteProductMedia'>({
    path: buildPath('/admin/stores/{storeId}/products/{productId}/media/{mediaId}', {
      storeId,
      productId,
      mediaId,
    }),
    method: 'DELETE',
  });
}

// ---------------------------------------------------------------------------- merchandising rules (#870 item 5, PR C)

/** Every rule of the store, all scopes. The operation has no filters and no paging. */
export async function listMerchandisingRules(
  storeId: string,
): Promise<ApiResult<AdminResponse<'listMerchandisingRules'>>> {
  return adminCall<'listMerchandisingRules'>({
    path: buildPath('/admin/stores/{storeId}/merchandising/rules', { storeId }),
  });
}

export async function createMerchandisingRule(
  storeId: string,
  body: AdminComponents['MerchandisingRuleInput'],
): Promise<ApiResult<AdminResponse<'createMerchandisingRule'>>> {
  return adminCall<'createMerchandisingRule'>({
    path: buildPath('/admin/stores/{storeId}/merchandising/rules', { storeId }),
    method: 'POST',
    body,
  });
}

export async function getMerchandisingRule(
  storeId: string,
  ruleId: string,
): Promise<ApiResult<AdminResponse<'getMerchandisingRule'>>> {
  return adminCall<'getMerchandisingRule'>({
    path: buildPath('/admin/stores/{storeId}/merchandising/rules/{ruleId}', { storeId, ruleId }),
  });
}

/** Scope is immutable; pins/boosts/buries replace the whole list when given. */
export async function updateMerchandisingRule(
  storeId: string,
  ruleId: string,
  body: AdminComponents['MerchandisingRulePatch'],
): Promise<ApiResult<AdminResponse<'updateMerchandisingRule'>>> {
  return adminCall<'updateMerchandisingRule'>({
    path: buildPath('/admin/stores/{storeId}/merchandising/rules/{ruleId}', { storeId, ruleId }),
    method: 'PATCH',
    body,
  });
}

export async function deleteMerchandisingRule(
  storeId: string,
  ruleId: string,
): Promise<ApiResult<AdminResponse<'deleteMerchandisingRule'>>> {
  return adminCall<'deleteMerchandisingRule'>({
    path: buildPath('/admin/stores/{storeId}/merchandising/rules/{ruleId}', { storeId, ruleId }),
    method: 'DELETE',
  });
}

/** Replaces the index's rules with every enabled, in-window rule; answers with counts only. */
export async function publishMerchandisingRules(
  storeId: string,
): Promise<ApiResult<AdminResponse<'publishMerchandisingRules'>>> {
  return adminCall<'publishMerchandisingRules'>({
    path: buildPath('/admin/stores/{storeId}/merchandising/publish', { storeId }),
    method: 'POST',
  });
}

// ---------------------------------------------------------------------------- orders (task 2.2)

/**
 * Filterable by `status`, `payment_status`, `fulfillment_status`, `q` (display id or email) and
 * `placed_from` / `placed_to`; sortable by placed_at / display_id / total / status.
 */
export async function listOrders(
  storeId: string,
  query: Query,
): Promise<ApiResult<AdminResponse<'listOrders'>>> {
  return adminCall<'listOrders'>({
    path: buildPath('/admin/stores/{storeId}/orders', { storeId }),
    query,
  });
}

export async function getOrder(
  storeId: string,
  orderId: string,
): Promise<ApiResult<AdminResponse<'getOrder'>>> {
  return adminCall<'getOrder'>({
    path: buildPath('/admin/stores/{storeId}/orders/{orderId}', { storeId, orderId }),
  });
}

/** Cancels an unshipped order: releases stock, voids or refunds the payment, emits `order.cancelled`. */
export async function cancelOrder(
  storeId: string,
  orderId: string,
  /** #922: a reason code, and an optional note that stays on the order (never in the audit log). */
  body: { reason_code: AdminComponents['OrderCancelReasonCode']; note?: string },
): Promise<ApiResult<AdminResponse<'cancelOrder'>>> {
  return adminCall<'cancelOrder'>({
    path: buildPath('/admin/stores/{storeId}/orders/{orderId}/cancel', { storeId, orderId }),
    method: 'POST',
    body,
  });
}

/** Lowers a line's quantity before fulfilment; totals are recomputed, no money moves. */
export async function updateOrderLineItem(
  storeId: string,
  orderId: string,
  lineItemId: string,
  body: { quantity: number },
): Promise<ApiResult<AdminResponse<'updateOrderLineItem'>>> {
  return adminCall<'updateOrderLineItem'>({
    path: buildPath('/admin/stores/{storeId}/orders/{orderId}/line-items/{lineItemId}', {
      storeId,
      orderId,
      lineItemId,
    }),
    method: 'PATCH',
    body,
  });
}

/** Cancels one line before fulfilment; the contract refuses the last line (cancel the order). */
export async function cancelOrderLineItem(
  storeId: string,
  orderId: string,
  lineItemId: string,
): Promise<ApiResult<AdminResponse<'cancelOrderLineItem'>>> {
  return adminCall<'cancelOrderLineItem'>({
    path: buildPath('/admin/stores/{storeId}/orders/{orderId}/line-items/{lineItemId}', {
      storeId,
      orderId,
      lineItemId,
    }),
    method: 'DELETE',
  });
}

/**
 * Refunds part or all of a captured payment. The contract requires an `Idempotency-Key` header
 * (min 8 chars): the caller mints it once per attempt and re-sends the same key on a retry, so a
 * request that timed out after the provider acted cannot refund twice.
 */
export async function createRefund(
  storeId: string,
  orderId: string,
  idempotencyKey: string,
  body: {
    payment_id?: string;
    amount_minor: number;
    reason: 'return' | 'cancellation' | 'goodwill' | 'chargeback';
    return_id?: string;
  },
): Promise<ApiResult<AdminResponse<'createRefund'>>> {
  return adminCall<'createRefund'>({
    path: buildPath('/admin/stores/{storeId}/orders/{orderId}/refunds', { storeId, orderId }),
    method: 'POST',
    headers: { 'Idempotency-Key': idempotencyKey },
    body,
  });
}

/**
 * Captures an authorised payment, whole or `amount_minor` of it. 409 when it is not `authorized` or
 * the amount exceeds the authorisation; 422 `provider_unsupported` when the provider cannot capture.
 */
export async function capturePayment(
  storeId: string,
  orderId: string,
  paymentId: string,
  body: { amount_minor?: number },
): Promise<ApiResult<AdminResponse<'capturePayment'>>> {
  return adminCall<'capturePayment'>({
    path: buildPath('/admin/stores/{storeId}/orders/{orderId}/payments/{paymentId}/capture', {
      storeId,
      orderId,
      paymentId,
    }),
    method: 'POST',
    body,
  });
}

export async function createReturn(
  storeId: string,
  orderId: string,
  body: { reason?: string; items: { order_line_item_id: string; quantity: number }[] },
): Promise<ApiResult<AdminResponse<'createReturn'>>> {
  return adminCall<'createReturn'>({
    path: buildPath('/admin/stores/{storeId}/orders/{orderId}/returns', { storeId, orderId }),
    method: 'POST',
    body,
  });
}

/** Warehouse received the goods (emits `return.received`, `stock.moved`); `operations` on HQ. */
export async function receiveReturn(
  storeId: string,
  returnId: string,
  body: {
    warehouse_id: string;
    items: { order_line_item_id: string; quantity: number; condition: 'resellable' | 'damaged' }[];
  },
): Promise<ApiResult<AdminResponse<'receiveReturn'>>> {
  return adminCall<'receiveReturn'>({
    path: buildPath('/admin/stores/{storeId}/returns/{returnId}/receive', { storeId, returnId }),
    method: 'POST',
    body,
  });
}

// ---------------------------------------------------------------------------- fulfillment (task 2.2)

/** Plans a shipment from a warehouse for some or all lines (emits `shipment.created`). */
export async function createShipment(
  storeId: string,
  orderId: string,
  body: {
    warehouse_id: string;
    carrier?: string;
    service?: string;
    items: { order_line_item_id: string; quantity: number }[];
  },
): Promise<ApiResult<AdminResponse<'createShipment'>>> {
  return adminCall<'createShipment'>({
    path: buildPath('/admin/stores/{storeId}/orders/{orderId}/shipments', { storeId, orderId }),
    method: 'POST',
    body,
  });
}

/** Advances a shipment's status and/or attaches tracking and label. Not store-scoped in the contract. */
export async function updateShipment(
  shipmentId: string,
  body: {
    status?: 'label_created' | 'shipped' | 'in_transit' | 'delivered' | 'failed' | 'cancelled';
    tracking_number?: string;
    tracking_url?: string;
    label_url?: string;
    cost_minor?: number;
  },
): Promise<ApiResult<AdminResponse<'updateShipment'>>> {
  return adminCall<'updateShipment'>({
    path: buildPath('/admin/shipments/{shipmentId}', { shipmentId }),
    method: 'PATCH',
    body,
  });
}

/** Starts picking a planned shipment (emits `fulfillment.picking`). */
/** Buys the carrier label for a `packed` shipment; 422 `provider_unsupported` for the manual carrier. */
export async function buyShipmentLabel(
  shipmentId: string,
): Promise<ApiResult<AdminResponse<'buyShipmentLabel'>>> {
  return adminCall<'buyShipmentLabel'>({
    path: buildPath('/admin/shipments/{shipmentId}/label', { shipmentId }),
    method: 'POST',
  });
}

export async function pickShipment(
  shipmentId: string,
): Promise<ApiResult<AdminResponse<'pickShipment'>>> {
  return adminCall<'pickShipment'>({
    path: buildPath('/admin/shipments/{shipmentId}/pick', { shipmentId }),
    method: 'POST',
  });
}

/** Marks a picked shipment packed and ready for the carrier (emits `fulfillment.packed`). */
export async function packShipment(
  shipmentId: string,
  body: { parcel_count?: number } = {},
): Promise<ApiResult<AdminResponse<'packShipment'>>> {
  return adminCall<'packShipment'>({
    path: buildPath('/admin/shipments/{shipmentId}/pack', { shipmentId }),
    method: 'POST',
    body,
  });
}

/** Shipments waiting to be picked or packed, grouped by warehouse; filter by warehouse/status. */
export async function listPickLists(
  storeId: string,
  query: Query,
): Promise<ApiResult<AdminResponse<'listPickLists'>>> {
  return adminCall<'listPickLists'>({
    path: buildPath('/admin/stores/{storeId}/pick-lists', { storeId }),
    query,
  });
}

// ---------------------------------------------------------------------------- customers (task 2.3)

/** `support` on the store (Admin API 0.2.1+): customer records are personal data. Filter `q`, `group_id`; sort created_at/email/last_name. */
export async function listCustomers(
  storeId: string,
  query: Query,
): Promise<ApiResult<AdminResponse<'listCustomers'>>> {
  return adminCall<'listCustomers'>({
    path: buildPath('/admin/stores/{storeId}/customers', { storeId }),
    query,
  });
}

/**
 * The store's customer groups (`viewer` on the store — the lightest gate in the customers area,
 * because a group is a name, not personal data). Admin API 0.4.7; the list has no paging.
 */
export async function listCustomerGroups(
  storeId: string,
): Promise<ApiResult<AdminResponse<'listCustomerGroups'>>> {
  return adminCall<'listCustomerGroups'>({
    path: buildPath('/admin/stores/{storeId}/customer-groups', { storeId }),
  });
}

/**
 * The customer's addresses (`support` on the store — the same gate as the record itself, because an
 * address is personal data). Each item is an `Address` plus its id and the two default flags.
 */
export async function listCustomerAddresses(
  storeId: string,
  customerId: string,
): Promise<ApiResult<AdminResponse<'listCustomerAddresses'>>> {
  return adminCall<'listCustomerAddresses'>({
    path: buildPath('/admin/stores/{storeId}/customers/{customerId}/addresses', {
      storeId,
      customerId,
    }),
  });
}

/**
 * The consent LEDGER — every recorded decision, newest first (`support` on the store). Different
 * from `Customer.consent`, which is only the current state: this answers when a decision was made,
 * where it came from (storefront / admin / import) and under which policy version.
 */
export async function listCustomerConsents(
  storeId: string,
  customerId: string,
): Promise<ApiResult<AdminResponse<'listCustomerConsents'>>> {
  return adminCall<'listCustomerConsents'>({
    path: buildPath('/admin/stores/{storeId}/customers/{customerId}/consents', {
      storeId,
      customerId,
    }),
  });
}

/**
 * Schedules a GDPR export (`store_admin`; 202 with no body). The core builds the bundle and owns
 * its delivery, and emits `customer.export_requested`.
 */
export async function exportCustomer(
  storeId: string,
  customerId: string,
): Promise<ApiResult<AdminResponse<'exportCustomer'>>> {
  return adminCall<'exportCustomer'>({
    path: buildPath('/admin/stores/{storeId}/customers/{customerId}/export', {
      storeId,
      customerId,
    }),
    method: 'POST',
  });
}

/**
 * The customer's export REQUESTS in this store, newest first — ids, status, timestamps, sizes, who
 * asked, and how often each bundle has been downloaded. Never the bundle itself (`store_admin`).
 *
 * **`getCustomerExport` is not wrapped here, on purpose.** That operation's 200 *is* the bundle —
 * the whole of one person's data as an attachment — and `adminCall` parses every payload. It is
 * fetched as raw text by `src/lib/customers/bundle.ts` and streamed straight to the browser by the
 * download route, so the bundle is never an object in this process. Nothing else may read it.
 */
export async function listCustomerExports(
  storeId: string,
  customerId: string,
): Promise<ApiResult<AdminResponse<'listCustomerExports'>>> {
  return adminCall<'listCustomerExports'>({
    path: buildPath('/admin/stores/{storeId}/customers/{customerId}/exports', {
      storeId,
      customerId,
    }),
  });
}

/**
 * One person's rows across the organization's stores — **ids only**, no email, no subject, no hash.
 *
 * `support` on **organization:hq**, not on a store: a store admin with every relation on their own
 * stores is refused (403), which is the contract's intent and not an error to render. Call it only
 * for a principal that holds the organization relation, so a store-scoped reader never generates a
 * refusal the screen then has to explain away.
 */
export async function getCustomerIdentity(
  identityId: string,
): Promise<ApiResult<AdminResponse<'getCustomerIdentity'>>> {
  return adminCall<'getCustomerIdentity'>({
    path: buildPath('/admin/customer-identities/{identityId}', { identityId }),
  });
}

export async function getCustomer(
  storeId: string,
  customerId: string,
): Promise<ApiResult<AdminResponse<'getCustomer'>>> {
  return adminCall<'getCustomer'>({
    path: buildPath('/admin/stores/{storeId}/customers/{customerId}', { storeId, customerId }),
  });
}

export async function updateCustomer(
  storeId: string,
  customerId: string,
  body: {
    first_name?: string;
    last_name?: string;
    phone?: string;
    customer_group_id?: string | null;
    status?: 'registered' | 'disabled';
  },
): Promise<ApiResult<AdminResponse<'updateCustomer'>>> {
  return adminCall<'updateCustomer'>({
    path: buildPath('/admin/stores/{storeId}/customers/{customerId}', { storeId, customerId }),
    method: 'PATCH',
    body,
  });
}

/**
 * GDPR erasure: anonymises the PII, keeps the order financials, emits `customer.erased`. Answers
 * `202` with no body (REQUEST #251 made that type as `null` rather than lie), so the caller
 * re-reads to show the new `status: erased`.
 */
export async function eraseCustomer(
  storeId: string,
  customerId: string,
): Promise<ApiResult<AdminResponse<'eraseCustomer'>>> {
  return adminCall<'eraseCustomer'>({
    path: buildPath('/admin/stores/{storeId}/customers/{customerId}/erase', {
      storeId,
      customerId,
    }),
    method: 'POST',
  });
}

// ---------------------------------------------------------------------------- pricing + promotions (task 2.4)

/** Every price list of the store (no paging in the contract). */
export async function listPriceLists(
  storeId: string,
): Promise<ApiResult<AdminResponse<'listPriceLists'>>> {
  return adminCall<'listPriceLists'>({
    path: buildPath('/admin/stores/{storeId}/price-lists', { storeId }),
  });
}

export async function createPriceList(
  storeId: string,
  body: AdminComponents['PriceListInput'],
): Promise<ApiResult<AdminResponse<'createPriceList'>>> {
  return adminCall<'createPriceList'>({
    path: buildPath('/admin/stores/{storeId}/price-lists', { storeId }),
    method: 'POST',
    body,
  });
}

export interface PriceUpsertRow {
  variant_id: string;
  amount_minor: number;
  compare_at_minor?: number | null;
  min_quantity?: number;
}

/** Bulk upsert of a list's prices, integer minor units only; the action re-validates every row first. */
export async function upsertPrices(
  storeId: string,
  priceListId: string,
  prices: readonly PriceUpsertRow[],
): Promise<ApiResult<AdminResponse<'upsertPrices'>>> {
  return adminCall<'upsertPrices'>({
    path: buildPath('/admin/stores/{storeId}/price-lists/{priceListId}/prices', {
      storeId,
      priceListId,
    }),
    method: 'PUT',
    body: { prices },
  });
}

/** Sortable by name / code / status / starts_at / created_at; no filters in the contract. */
export async function listPromotions(
  storeId: string,
  query: Query,
): Promise<ApiResult<AdminResponse<'listPromotions'>>> {
  return adminCall<'listPromotions'>({
    path: buildPath('/admin/stores/{storeId}/promotions', { storeId }),
    query,
  });
}

export async function createPromotion(
  storeId: string,
  body: AdminComponents['PromotionInput'],
): Promise<ApiResult<AdminResponse<'createPromotion'>>> {
  return adminCall<'createPromotion'>({
    path: buildPath('/admin/stores/{storeId}/promotions', { storeId }),
    method: 'POST',
    body,
  });
}

export async function getPromotion(
  storeId: string,
  promotionId: string,
): Promise<ApiResult<AdminResponse<'getPromotion'>>> {
  return adminCall<'getPromotion'>({
    path: buildPath('/admin/stores/{storeId}/promotions/{promotionId}', { storeId, promotionId }),
  });
}

/** Partial update; `code` and `type` are immutable in the contract (the form never sends them). */
export async function updatePromotion(
  storeId: string,
  promotionId: string,
  body: AdminComponents['PromotionPatch'],
): Promise<ApiResult<AdminResponse<'updatePromotion'>>> {
  return adminCall<'updatePromotion'>({
    path: buildPath('/admin/stores/{storeId}/promotions/{promotionId}', { storeId, promotionId }),
    method: 'PATCH',
    body,
  });
}

/**
 * Per promotion code: uses, discount given, revenue of the orders that used it, over [from, to).
 * Window 17's report path (`viewer` on the store); read here for the usage card on the
 * promotions list.
 */
export async function getPromotionReport(
  storeId: string,
  range: { from: string; to: string },
): Promise<ApiResult<AdminResponse<'getPromotionReport'>>> {
  return adminCall<'getPromotionReport'>({
    path: buildPath('/admin/stores/{storeId}/marketing/reports/promotions', { storeId }),
    query: range,
  });
}

// ---------------------------------------------------------------------------- roles (task 3.1, #428)

/** Staff users (HQ, owner on organization:hq). `q` matches email or display name. */
export async function listUsers(query: Query = {}): Promise<ApiResult<AdminResponse<'listUsers'>>> {
  return adminCall<'listUsers'>({ path: '/admin/users', query });
}

/**
 * Creates the Keycloak user and its staff mirror (owner on hq). 409 when the email is taken. The
 * contract takes no initial role: the form assigns one with `assignRole` after a 201.
 */
export async function inviteUser(body: {
  email: string;
  display_name: string;
}): Promise<ApiResult<AdminResponse<'inviteUser'>>> {
  return adminCall<'inviteUser'>({ path: '/admin/users', method: 'POST', body });
}

export async function listUserRoles(
  userId: string,
): Promise<ApiResult<AdminResponse<'listUserRoles'>>> {
  return adminCall<'listUserRoles'>({
    path: buildPath('/admin/users/{userId}/roles', { userId }),
  });
}

/** `assignRole`'s inline request body, straight from the generated operation. */
export type RoleAssignmentBody =
  operations['assignRole']['requestBody']['content']['application/json'];

/** Grants a relation on a store or on the organization; ends the user's sessions in the core. */
export async function assignRole(
  userId: string,
  body: RoleAssignmentBody,
): Promise<ApiResult<AdminResponse<'assignRole'>>> {
  return adminCall<'assignRole'>({
    path: buildPath('/admin/users/{userId}/roles', { userId }),
    method: 'POST',
    body,
  });
}

/** Revokes one assignment; ends the user's sessions in the core. */
export async function revokeRole(
  userId: string,
  assignmentId: string,
): Promise<ApiResult<AdminResponse<'revokeRole'>>> {
  return adminCall<'revokeRole'>({
    path: buildPath('/admin/users/{userId}/roles/{assignmentId}', { userId, assignmentId }),
    method: 'DELETE',
  });
}

/** Audit entries, filtered by actor and/or store (`viewer` on the store; HQ roles see all). */
export async function listAuditLog(
  query: Query,
): Promise<ApiResult<AdminResponse<'listAuditLog'>>> {
  return adminCall<'listAuditLog'>({ path: '/admin/audit-log', query });
}

// ---------------------------------------------------------------------------- warehouse (#468)

/**
 * Inventory rows of the store's variants (`viewer` on `store:{store_id}`). Each row carries the
 * POOL row's numbers and `stock_item_id`; `id` is the pool row's and repeats when two variants share
 * an item — key rows by (variant_id, warehouse_id), never sum across variants.
 */
export async function listInventoryLevels(
  query: Query,
): Promise<ApiResult<AdminResponse<'listInventoryLevels'>>> {
  return adminCall<'listInventoryLevels'>({ path: '/admin/inventory/levels', query });
}

/** The organization's stock items, their variants per store and the pool level per warehouse (viewer on hq). */
export async function listStockItems(
  query: Query,
): Promise<ApiResult<AdminResponse<'listStockItems'>>> {
  return adminCall<'listStockItems'>({ path: '/admin/stock-items', query });
}

/**
 * Pools a variant onto a stock item (operations on hq). Idempotent; 409 while the variant's
 * current item still holds stock or open reservations (`details.on_hand`, `open_reservations`).
 */
export async function mapVariantToStockItem(
  stockItemId: string,
  variantId: string,
): Promise<ApiResult<AdminResponse<'mapVariantToStockItem'>>> {
  return adminCall<'mapVariantToStockItem'>({
    path: buildPath('/admin/stock-items/{stockItemId}/variants/{variantId}', {
      stockItemId,
      variantId,
    }),
    method: 'PUT',
  });
}

/** Cycle counts, newest first (operations on hq). */
export async function listCycleCounts(
  query: Query,
): Promise<ApiResult<AdminResponse<'listCycleCounts'>>> {
  return adminCall<'listCycleCounts'>({ path: '/admin/cycle-counts', query });
}

/** `createCycleCount`'s request body, straight from the generated operation. */
export type CycleCountBody =
  operations['createCycleCount']['requestBody']['content']['application/json'];

/** Writes a count down (status `recorded`); changes no stock. */
export async function createCycleCount(
  body: CycleCountBody,
): Promise<ApiResult<AdminResponse<'createCycleCount'>>> {
  return adminCall<'createCycleCount'>({ path: '/admin/cycle-counts', method: 'POST', body });
}

/** `createStockMovement`'s request body, straight from the generated operation. */
export type StockMovementBody =
  operations['createStockMovement']['requestBody']['content']['application/json'];

/**
 * A receipt, adjustment or one leg of a transfer on the variant's stock item (operations on hq).
 * 201 with the pool row's numbers AFTER the move. One transaction per call; no idempotency key, so
 * a caller never retries an unknown outcome.
 */
export async function createStockMovement(
  body: StockMovementBody,
): Promise<ApiResult<AdminResponse<'createStockMovement'>>> {
  return adminCall<'createStockMovement'>({
    path: '/admin/inventory/movements',
    method: 'POST',
    body,
  });
}

/**
 * Reconciles a count: `applied` or `flagged`. `approve` applies whatever the delta is now
 * (recomputed under the pool row's lock) and records the approver. No body when not approving.
 */
export async function reconcileCycleCount(
  cycleCountId: string,
  approve = false,
): Promise<ApiResult<AdminResponse<'reconcileCycleCount'>>> {
  return adminCall<'reconcileCycleCount'>({
    path: buildPath('/admin/cycle-counts/{cycleCountId}/reconcile', { cycleCountId }),
    method: 'POST',
    ...(approve ? { body: { approve: true } } : {}),
  });
}

// ---------------------------------------------------------------------------- warehouse reads (#469, Admin API 0.4.16)

/** The pool row's ledger: every movement of this stock item, newest first (viewer on hq). */
export async function listStockItemMovements(
  stockItemId: string,
  query: Query,
): Promise<ApiResult<AdminResponse<'listStockItemMovements'>>> {
  return adminCall<'listStockItemMovements'>({
    path: buildPath('/admin/stock-items/{stockItemId}/movements', { stockItemId }),
    query,
  });
}

/** Every store's reservations on this item's pool rows, with `allocation_rule` (viewer on hq). */
export async function listStockItemReservations(
  stockItemId: string,
  query: Query,
): Promise<ApiResult<AdminResponse<'listStockItemReservations'>>> {
  return adminCall<'listStockItemReservations'>({
    path: buildPath('/admin/stock-items/{stockItemId}/reservations', { stockItemId }),
    query,
  });
}

/**
 * What `reconcileCycleCount` would do now, without writing (operations on hq). Takes no lock: an
 * approval right after may still compute another delta.
 */
export async function previewCycleCountReconcile(
  cycleCountId: string,
): Promise<ApiResult<AdminResponse<'previewCycleCountReconcile'>>> {
  return adminCall<'previewCycleCountReconcile'>({
    path: buildPath('/admin/cycle-counts/{cycleCountId}/reconcile-preview', { cycleCountId }),
  });
}

// ---------------------------------------------------------------------------- tax rates (#520, Admin API 0.4.23)

/** The store's tax rates (`viewer` on the store), optionally one country's. */
export async function listTaxRates(
  storeId: string,
  query: Query = {},
): Promise<ApiResult<AdminResponse<'listTaxRates'>>> {
  return adminCall<'listTaxRates'>({
    path: buildPath('/admin/stores/{storeId}/tax-rates', { storeId }),
    query,
  });
}

export type TaxRateCreateBody =
  operations['createTaxRate']['requestBody']['content']['application/json'];
export type TaxRateUpdateBody =
  operations['updateTaxRate']['requestBody']['content']['application/json'];

/** One row per (country, region, category); 409 when that row exists (`details.tax_rate_id`). */
export async function createTaxRate(
  storeId: string,
  body: TaxRateCreateBody,
): Promise<ApiResult<AdminResponse<'createTaxRate'>>> {
  return adminCall<'createTaxRate'>({
    path: buildPath('/admin/stores/{storeId}/tax-rates', { storeId }),
    method: 'POST',
    body,
  });
}

/** Name and basis points only; country, region and category are the row's identity. */
export async function updateTaxRate(
  storeId: string,
  taxRateId: string,
  body: TaxRateUpdateBody,
): Promise<ApiResult<AdminResponse<'updateTaxRate'>>> {
  return adminCall<'updateTaxRate'>({
    path: buildPath('/admin/stores/{storeId}/tax-rates/{taxRateId}', { storeId, taxRateId }),
    method: 'PATCH',
    body,
  });
}

/** 204; 409 `last_rate_of_market_country` for an active store's last row of a market country. */
export async function deleteTaxRate(
  storeId: string,
  taxRateId: string,
): Promise<ApiResult<AdminResponse<'deleteTaxRate'>>> {
  return adminCall<'deleteTaxRate'>({
    path: buildPath('/admin/stores/{storeId}/tax-rates/{taxRateId}', { storeId, taxRateId }),
    method: 'DELETE',
  });
}

// ---------------------------------------------------------------------------- shipping options (#809)

/** Every option of the store, active or not, by code (viewer). */
export async function listShippingOptions(
  storeId: string,
): Promise<ApiResult<AdminResponse<'listShippingOptions'>>> {
  return adminCall<'listShippingOptions'>({
    path: buildPath('/admin/stores/{storeId}/shipping-options', { storeId }),
  });
}

export type ShippingOptionCreateBody =
  operations['createShippingOption']['requestBody']['content']['application/json'];
export type ShippingOptionUpdateBody =
  operations['updateShippingOption']['requestBody']['content']['application/json'];

/** 201; 409 for a taken code (`details.shipping_option_id`) or, on an active store, `missing_shipping_countries`. */
export async function createShippingOption(
  storeId: string,
  body: ShippingOptionCreateBody,
): Promise<ApiResult<AdminResponse<'createShippingOption'>>> {
  return adminCall<'createShippingOption'>({
    path: buildPath('/admin/stores/{storeId}/shipping-options', { storeId }),
    method: 'POST',
    body,
  });
}

/** Partial; `is_active: false` deactivates. On an active store, 409 `missing_shipping_countries`. */
export async function updateShippingOption(
  storeId: string,
  optionId: string,
  body: ShippingOptionUpdateBody,
): Promise<ApiResult<AdminResponse<'updateShippingOption'>>> {
  return adminCall<'updateShippingOption'>({
    path: buildPath('/admin/stores/{storeId}/shipping-options/{optionId}', { storeId, optionId }),
    method: 'PATCH',
    body,
  });
}

// ---------------------------------------------------------------------------- copy drafts (#608, Admin API 0.4.26)

export type DraftProductCopyBody =
  operations['draftProductCopy']['requestBody']['content']['application/json'];

/**
 * An AI draft of the product's copy in one locale (store_staff). NEVER written to the product; a
 * failed result carries `retryAfterSeconds` for `ai_rate_limited`.
 */
export async function draftProductCopy(
  storeId: string,
  productId: string,
  body: DraftProductCopyBody,
): Promise<ApiResult<AdminResponse<'draftProductCopy'>>> {
  return adminCall<'draftProductCopy'>({
    path: buildPath('/admin/stores/{storeId}/products/{productId}/copy-drafts', {
      storeId,
      productId,
    }),
    method: 'POST',
    body,
  });
}
