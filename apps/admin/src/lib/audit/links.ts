/**
 * Where an audit entry's record can be opened.
 *
 * Built on the server. Every id in a link has passed the uuid check, the ones taken out of a
 * `before` / `after` body included, so a body can choose a record and never a path. Null when there is no
 * page, when the entry deleted the record, or when the id isn't there. Pure.
 */

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export interface LinkableEntry {
  action: string;
  store_id: string | null;
  entity_type: string;
  entity_id: string;
  before?: unknown;
  after?: unknown;
}

const uuid = (value: unknown): string | null =>
  typeof value === 'string' && UUID.test(value) ? value : null;

/** One named id out of the bodies: `after` first, `before` for an entry that only has that. */
function idIn(entry: LinkableEntry, field: string): string | null {
  for (const body of [entry.after, entry.before]) {
    if (typeof body !== 'object' || body === null || Array.isArray(body)) continue;
    if (!Object.hasOwn(body, field)) continue;
    const found = uuid((body as Record<string, unknown>)[field]);
    if (found !== null) return found;
  }
  return null;
}

/** Pages of the record itself, by its own id: gone once the entry deleted it. */
const OWN_PAGE: Readonly<Record<string, string>> = {
  product: 'catalog',
  order: 'orders',
  customer: 'customers',
  promotion: 'promotions',
  price_list: 'promotions/price-lists',
  campaign: 'marketing/campaigns',
  product_feed: 'marketing/feeds',
  segment: 'marketing/segments',
};

/** Parts of a store that are managed on its Settings page. */
const ON_SETTINGS = new Set([
  'store_domain',
  'store_api_key',
  'shipping_option',
  'tax_rate',
  'sales_channel',
]);

export function recordHref(entry: LinkableEntry): string | null {
  const id = uuid(entry.entity_id);
  if (id === null) return null;

  // Organization-level records.
  if (entry.entity_type === 'store') return `/stores/${id}`;
  if (entry.entity_type === 'staff_user') return `/roles?user=${id}`;
  if (entry.entity_type === 'role_assignment') {
    const user = idIn(entry, 'staff_user_id');
    return user === null ? null : `/roles?user=${user}`;
  }
  const deleted = entry.action.endsWith('.delete');
  if (entry.entity_type === 'segment' && entry.store_id === null) {
    return deleted ? null : '/marketing';
  }

  const store = uuid(entry.store_id);
  if (store === null) return null;

  if (ON_SETTINGS.has(entry.entity_type)) return `/${store}/settings`;
  switch (entry.entity_type) {
    // `search/media.ts` writes the PRODUCT's id here, also when an image was deleted.
    case 'product_media':
      return `/${store}/catalog/${id}`;
    case 'product_variant': {
      const product = idIn(entry, 'product_id');
      return product === null ? null : `/${store}/catalog/${product}`;
    }
    case 'customer_address': {
      const customer = idIn(entry, 'customer_id');
      return customer === null ? null : `/${store}/customers/${customer}`;
    }
    case 'payment': {
      const order = idIn(entry, 'order_id');
      return order === null ? null : `/${store}/orders/${order}`;
    }
  }
  // `product.media.delete` on the product itself deletes an image, not the product.
  if (deleted && entry.action !== 'product.media.delete') return null;
  return Object.hasOwn(OWN_PAGE, entry.entity_type)
    ? `/${store}/${OWN_PAGE[entry.entity_type]}/${id}`
    : null;
}
