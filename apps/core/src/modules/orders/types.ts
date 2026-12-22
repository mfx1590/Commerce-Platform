import type { Queryable } from '@platform/db';
import type { AdminComponents, StoreComponents } from '@platform/contracts';
import type { Actor } from '../../lib/audit';

// ---- contract shapes ----
export type AdminOrderSummary = AdminComponents['schemas']['OrderSummary'];
export type AdminOrder = AdminComponents['schemas']['Order'];
export type AdminLineItem = AdminComponents['schemas']['LineItem'];
export type AdminPayment = AdminComponents['schemas']['Payment'];
export type AdminRefund = AdminComponents['schemas']['Refund'];
export type AdminShipment = AdminComponents['schemas']['Shipment'];
export type AdminReturn = AdminComponents['schemas']['Return'];
export type StoreOrder = StoreComponents['schemas']['Order'];
export type StoreOrderSummary = StoreComponents['schemas']['OrderSummary'];
export type Address = StoreComponents['schemas']['Address'];
export type Money = StoreComponents['schemas']['Money'];

export type OrderStatus = AdminOrderSummary['status'];
export type PaymentStatus = AdminOrderSummary['payment_status'];
export type FulfillmentStatus = AdminOrderSummary['fulfillment_status'];

/** Admin API 0.3.0 `listOrders` `sort` values; `order` is ignored unless `sort` is present. */
export const ORDER_SORT_FIELDS = ['placed_at', 'display_id', 'total', 'status'] as const;
export type OrderSortField = (typeof ORDER_SORT_FIELDS)[number];
export const ORDER_STATUSES: readonly OrderStatus[] = [
  'pending',
  'confirmed',
  'processing',
  'completed',
  'cancelled',
];
export const PAYMENT_STATUSES: readonly PaymentStatus[] = [
  'awaiting',
  'authorized',
  'captured',
  'partially_refunded',
  'refunded',
  'failed',
  'voided',
];
export const FULFILLMENT_STATUSES: readonly FulfillmentStatus[] = [
  'unfulfilled',
  'partially_fulfilled',
  'fulfilled',
  'partially_returned',
  'returned',
];

export interface ListOrdersQuery {
  status?: OrderStatus | undefined;
  payment_status?: PaymentStatus | undefined;
  fulfillment_status?: FulfillmentStatus | undefined;
  /** display_id (exact) or email (substring, case-insensitive). */
  q?: string | undefined;
  /** Only this customer's orders (#569); combined with the other filters. */
  customer_id?: string | undefined;
  placed_from?: Date | undefined;
  placed_to?: Date | undefined;
  sort?: OrderSortField | undefined;
  order?: 'asc' | 'desc' | undefined;
  page?: number | undefined;
  limit?: number | undefined;
}

export interface Page<T> {
  page: number;
  limit: number;
  total: number;
  items: T[];
}

/** Who is asking for an order on the Store API: a verified customer of the store, a guest with the email, or nobody. */
export interface OrderAccess {
  /** `customer.id` of the verified token's customer in this store. */
  customerId?: string | null | undefined;
  /** The guest's `?email=`. */
  email?: string | null | undefined;
  /** The token's email — set ONLY when the token carries `email_verified: true` (#303). */
  verifiedEmail?: string | null | undefined;
}

// ---- cancel reason (#922) ----

/**
 * Why an order was cancelled — the contract's `OrderCancelReasonCode`, the CHECK on `"order".cancel_reason_code`
 * (@platform/db 0212). The code is what the audit log and `order.cancelled` (`reason`) carry.
 */
export const ORDER_CANCEL_REASON_CODES = [
  'customer_request',
  'payment_failed',
  'fraud',
  'out_of_stock',
  'duplicate',
  'other',
] as const;
export type OrderCancelReasonCode = (typeof ORDER_CANCEL_REASON_CODES)[number];

/**
 * The optional free-text note of a cancel: at most this many characters — Unicode code points, counted after
 * trimming, which is how the contract's `maxLength` and Postgres count (an emoji is one, not two). It lives on the
 * order only (`"order".cancel_reason`) — never in the audit log (which records that a note was given), never in an
 * event, never sent to a payment provider — and customer erasure removes it. An order of an ERASED customer never
 * gets one: erasure does not run again for them, so nothing would ever remove it.
 */
export const CANCEL_NOTE_MAX = 500;

/** What `cancelOrder` takes. */
export interface CancelOrderInput {
  reasonCode: OrderCancelReasonCode;
  note?: string | null | undefined;
  /**
   * What happens to a note when the order's customer has been erased (no note can be kept for them):
   * `refuse` (the default) — a 400 naming `note`: a person typed it and must be told it was not kept, never have it
   * dropped silently; `drop` — the cancel goes through with the code only, for a caller whose note is not something
   * a person typed and who cannot be asked again (the payment webhook).
   */
  noteForErasedCustomer?: 'refuse' | 'drop' | undefined;
  actor: Actor;
}

// ---- transition ----

export type StatusField = 'status' | 'payment_status' | 'fulfillment_status';

export interface TransitionHooks {
  /** Test seams: run inside the transaction after the given step; a throw must roll everything back. */
  afterUpdate?: ((tx: Queryable) => Promise<void>) | undefined;
  afterEvents?: ((tx: Queryable) => Promise<void>) | undefined;
}

export interface TransitionChange {
  status?: OrderStatus | undefined;
  payment_status?: PaymentStatus | undefined;
  fulfillment_status?: FulfillmentStatus | undefined;
  /** Required with `status: 'cancelled'` (#922): the reason code, and the optional note (`cancel_reason`). */
  cancel?: { reasonCode: OrderCancelReasonCode; note?: string | null | undefined } | undefined;
  /** Extra `changed_fields` for `order.updated` (order edits: `line_items`, totals…). */
  changed_fields?: readonly string[] | undefined;
  actor: Actor;
  occurredAt?: Date | undefined;
  hooks?: TransitionHooks | undefined;
  /**
   * The audit row this transition writes (#887): the action (default: `order.cancel` for a cancel,
   * `order.status_change` when a status field moves, `order.update` for an edit) and extra `after` fields — ids,
   * statuses and quantities only, never PII.
   */
  audit?: { action?: string; after?: Record<string, unknown> } | undefined;
}

export interface LineQuantity {
  lineItemId: string;
  quantity: number;
}

// ---- rows ----

export interface OrderRow {
  id: string;
  organization_id: string;
  store_id: string;
  display_id: string;
  sales_channel_id: string;
  cart_id: string | null;
  customer_id: string | null;
  email: string;
  currency: string;
  locale: string;
  status: OrderStatus;
  payment_status: PaymentStatus;
  fulfillment_status: FulfillmentStatus;
  shipping_address: Address;
  billing_address: Address;
  shipping_option_id: string | null;
  shipping_method: { code: string; name: string; carrier: string; price_minor: number };
  promotion_codes: string[];
  subtotal_minor: string;
  discount_minor: string;
  shipping_minor: string;
  tax_minor: string;
  total_minor: string;
  placed_at: Date;
  cancelled_at: Date | null;
  completed_at: Date | null;
  /** The optional note given with the cancel (free text, ≤ 500); the reason itself is `cancel_reason_code`. */
  cancel_reason: string | null;
  cancel_reason_code: OrderCancelReasonCode | null;
  metadata: Record<string, unknown>;
}

export interface OrderLineRow {
  id: string;
  variant_id: string | null;
  product_id: string | null;
  category_id: string | null;
  sku: string;
  title: string;
  variant_title: string;
  thumbnail_url: string | null;
  quantity: number;
  unit_price_minor: string;
  discount_minor: string;
  tax_rate_bp: number;
  tax_minor: string;
  total_minor: string;
  fulfilled_quantity: number;
  returned_quantity: number;
  /** Internal (never rendered): `tax = { amount_minor, mode, bp }` frozen at placement (#221). */
  metadata: Record<string, unknown>;
}
