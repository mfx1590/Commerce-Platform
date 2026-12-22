/**
 * Every action the platform records, with the entity type it is recorded on, for the HQ audit filter.
 *
 * `test/audit-drift.test.ts` reads the core's and auth-sdk's own writers and fails when this list and
 * theirs differ, so a new action can't be missing from the filter unnoticed.
 */

/** `null`: more than one entity type records it, so the type can't narrow the read. */
export const AUDITED_ACTIONS: Readonly<Record<string, string | null>> = {
  'campaign.create': 'campaign',
  'campaign.delete': 'campaign',
  'campaign.end': 'campaign',
  'campaign.launch': 'campaign',
  'campaign.update': 'campaign',
  'cart_recovery.redeem': 'cart_recovery',
  'customer.create': 'customer',
  'customer.erase': 'customer',
  'customer.export_request': 'customer',
  'customer.identity_deleted': 'customer',
  'customer.link': 'customer',
  'customer.update': 'customer',
  'customer_address.create': 'customer_address',
  'customer_address.delete': 'customer_address',
  'customer_address.update': 'customer_address',
  'customer_export.download': 'customer_export',
  'cycle_count.apply': 'cycle_count',
  'cycle_count.approve': 'cycle_count',
  'cycle_count.create': 'cycle_count',
  'cycle_count.flag': 'cycle_count',
  'feed.create': 'product_feed',
  'feed.delete': 'product_feed',
  'feed.publish': 'product_feed',
  'feed.update': 'product_feed',
  'fraud.block': 'cart',
  'order.cancel': 'order',
  // #922: customer erasure removed the free-text cancel note of an order (`orders/service.ts`).
  'order.cancel_note_erase': 'order',
  'order.exchange_link': 'order',
  'order.line_item_cancel': 'order',
  'order.line_item_update': 'order',
  'order.place': 'order',
  // #918: a refund failed at the PSP on a cancelled order, or two refund rows contradict each other
  // (`orders/service.ts` `setRefundAttentionInTx` / `clearRefundAttentionInTx`).
  'order.refund_attention': 'order',
  'order.refund_attention_cleared': 'order',
  'order.return': 'order',
  'order.ship': 'order',
  'order.status_change': 'order',
  'order.update': 'order',
  'payment.capture': 'payment',
  'payment.capture_failed': 'payment',
  'price.upsert': 'price_list',
  'price_list.create': 'price_list',
  'product.archive': 'product',
  'product.create': 'product',
  // Two writers: catalog/service.ts on the product, search/media.ts on product_media.
  'product.media.add': null,
  'product.media.delete': null,
  'product.media.update': null,
  'product.publish': 'product',
  'product.update': 'product',
  'product_category.create': 'product_category',
  'product_variant.create': 'product_variant',
  'product_variant.update': 'product_variant',
  'promotion.create': 'promotion',
  'promotion.update': 'promotion',
  'role_assignment.create': 'role_assignment',
  'role_assignment.delete': 'role_assignment',
  'sales_channel.create': 'sales_channel',
  'segment.create': 'segment',
  'segment.delete': 'segment',
  'segment.materialize': 'segment',
  'segment.update': 'segment',
  'segment_template.create': 'segment',
  'segment_template.delete': 'segment',
  'segment_template.update': 'segment',
  'shipping_option.create': 'shipping_option',
  'shipping_option.update': 'shipping_option',
  'staff_user.create': 'staff_user',
  'stock_movement.create': 'stock_movement',
  'store.activate': 'store',
  'store.create': 'store',
  'store.onboard': 'store',
  'store.update': 'store',
  'store_api_key.create': 'store_api_key',
  'store_api_key.revoke': 'store_api_key',
  'store_currency.create': 'store',
  'store_domain.create': 'store_domain',
  'store_domain.update': 'store_domain',
  'store_locale.create': 'store',
  'tax_rate.create': 'tax_rate',
  'tax_rate.delete': 'tax_rate',
  'tax_rate.update': 'tax_rate',
  'variant.stock_item_mapped': 'product_variant',
};

export function isAuditedAction(value: string): boolean {
  return Object.hasOwn(AUDITED_ACTIONS, value);
}

/** The kinds the filter offers. A service account is a staff entry with a known id (#861). */
export const ACTOR_KINDS = ['staff', 'service', 'customer', 'system'] as const;
export type FilterActorKind = (typeof ACTOR_KINDS)[number];

export const ACTOR_KIND_LABELS: Readonly<Record<FilterActorKind, string>> = {
  staff: 'Staff',
  service: 'Service account',
  customer: 'Customer',
  system: 'System',
};

/** Read from the entry itself, never from the name shown: a person whose name can't be read is still staff. */
export function actorKindOf(
  entry: { actor_type: 'staff' | 'customer' | 'system'; actor_id: string | null },
  isServiceAccount: (id: string) => boolean,
): FilterActorKind {
  if (entry.actor_type !== 'staff') return entry.actor_type;
  return entry.actor_id !== null && isServiceAccount(entry.actor_id) ? 'service' : 'staff';
}
