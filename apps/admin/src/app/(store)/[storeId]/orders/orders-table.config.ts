import type { TableQueryDefaults } from '@/lib/table/query-state';
import { dateTime, oneOf, text, uuid, type FilterRules } from '@/lib/table/filter-rules';

/**
 * Plain module, not the `'use client'` one — a constant exported from a client module and imported
 * by a server component becomes a client reference (see `stores-table.config.ts`).
 */

/** `listOrders` in Admin API 0.4.5 sorts by exactly these. */
export const ORDERS_SORTABLE_COLUMNS = ['placed_at', 'display_id', 'total', 'status'] as const;

/** The contract's own filter parameters — anything else would be a 400. */
export const ORDER_FILTER_KEYS = [
  'q',
  'status',
  'payment_status',
  'fulfillment_status',
  // `listOrders` has taken an exact `customer_id` since Admin API 0.4.24 (#569). It is here so the
  // customer page can link to one person's orders WITHOUT putting their email in the URL: a key
  // the page does not parse is dropped, and the link would quietly have shown every order.
  'customer_id',
  'placed_from',
  'placed_to',
] as const;

/**
 * What the ADDRESS may carry (#946): every filter except the free-text `q` (an order number or an email).
 * The term goes through `searchOrdersAction` (POST); bulk Cancel and the CSV export still get it, in their
 * POST bodies, through `ORDER_FILTER_KEYS`.
 */
export const ORDER_URL_FILTER_KEYS = ORDER_FILTER_KEYS.filter((key) => key !== 'q');

/**
 * What each filter may hold: `listOrders`' parameter types (`test/list-params-drift.test.ts`). The contract
 * types `payment_status` and `fulfillment_status` as plain strings, so they are text here too.
 */
export const ORDER_FILTER_RULES: FilterRules = {
  q: text(),
  status: oneOf(['pending', 'confirmed', 'processing', 'completed', 'cancelled']),
  payment_status: text(),
  fulfillment_status: text(),
  customer_id: uuid(),
  placed_from: dateTime(),
  placed_to: dateTime(),
};

export const ORDERS_TABLE_DEFAULTS: TableQueryDefaults = { sort: 'placed_at', order: 'desc' };

/** The three status enums from `OrderSummary`, for the filters and the pills. */
export const ORDER_STATUSES = [
  'pending',
  'confirmed',
  'processing',
  'completed',
  'cancelled',
] as const;
export const PAYMENT_STATUSES = [
  'awaiting',
  'authorized',
  'captured',
  'partially_refunded',
  'refunded',
  'failed',
  'voided',
] as const;
export const FULFILLMENT_STATUSES = [
  'unfulfilled',
  'partially_fulfilled',
  'fulfilled',
  'partially_returned',
  'returned',
] as const;

export type PillTone = 'neutral' | 'accent' | 'success' | 'warning' | 'danger';

/**
 * Status → pill tone. Status is encoded as a pill with its name (the brief: never colour alone);
 * the tone is a second cue. `ok`/`warn`/`critical` are the semantic tokens, separate from the accent.
 */
export const STATUS_TONES: Record<string, PillTone> = {
  // order
  pending: 'neutral',
  confirmed: 'success',
  processing: 'accent',
  completed: 'success',
  cancelled: 'danger',
  // payment
  awaiting: 'neutral',
  authorized: 'warning',
  captured: 'success',
  partially_refunded: 'warning',
  refunded: 'neutral',
  failed: 'danger',
  // the authorization was released by cancelOrder before any capture (#466) — terminal, not an error
  voided: 'neutral',
  // fulfilment + shipment
  unfulfilled: 'neutral',
  partially_fulfilled: 'warning',
  fulfilled: 'success',
  partially_returned: 'warning',
  returned: 'neutral',
  picking: 'accent',
  packed: 'accent',
  label_created: 'accent',
  shipped: 'success',
  in_transit: 'accent',
  delivered: 'success',
  // refund + return
  succeeded: 'success',
  requested: 'warning',
  approved: 'accent',
  received: 'success',
  rejected: 'danger',
};

export function toneFor(status: string): PillTone {
  return STATUS_TONES[status] ?? 'neutral';
}

/** `pending`/`processing` read better with the underscore gone. */
export function statusLabel(status: string): string {
  return status.replaceAll('_', ' ');
}
