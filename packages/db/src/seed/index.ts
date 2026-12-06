import { createHash } from 'node:crypto';
import type { Pool } from 'pg';
import { createOrganizationClient, type Queryable } from '../client.js';

/**
 * Fixed ids used by `pnpm db:seed` and by every window's tests/mocks. Frozen with contracts-v0.1.
 * Pattern: 00000000-0000-4000-8000-0000000000NN for fixed entities; 3S00000K-0000-4000-8000-NNNNNNNNNNNN for
 * generated store data (S = store index 1..4, K = kind).
 */
export const SEED_IDS = {
  organization: '00000000-0000-4000-8000-000000000001',
  legalEntities: {
    brandA: '00000000-0000-4000-8000-000000000011',
    brandB: '00000000-0000-4000-8000-000000000012',
    brandC: '00000000-0000-4000-8000-000000000013',
    brandD: '00000000-0000-4000-8000-000000000014',
  },
  warehouses: {
    eu: '00000000-0000-4000-8000-000000000021',
    us: '00000000-0000-4000-8000-000000000022',
  },
  stores: {
    brandA: '00000000-0000-4000-8000-000000000031',
    brandB: '00000000-0000-4000-8000-000000000032',
    brandC: '00000000-0000-4000-8000-000000000033',
    brandD: '00000000-0000-4000-8000-000000000034',
  },
  users: {
    owner: '00000000-0000-4000-8000-000000000041',
    finance: '00000000-0000-4000-8000-000000000042',
    operations: '00000000-0000-4000-8000-000000000043',
    storeAdmin: '00000000-0000-4000-8000-000000000044',
    storeStaff: '00000000-0000-4000-8000-000000000045',
    support: '00000000-0000-4000-8000-000000000046',
    analyst: '00000000-0000-4000-8000-000000000047',
  },
  /** Service accounts (#565, #622): staff_user rows whose Keycloak user is a client's service account. */
  serviceAccounts: {
    crmSync: '00000000-0000-4000-8000-000000000061',
    analyticsSync: '00000000-0000-4000-8000-000000000062',
  },
  /** Plain publishable keys for local dev (`X-Publishable-Key`). Hashed in the database. */
  publishableKeys: {
    brandA: 'pk_brand-a_dev_00000000000000000000',
    brandB: 'pk_brand-b_dev_00000000000000000000',
    brandC: 'pk_brand-c_dev_00000000000000000000',
    brandD: 'pk_brand-d_dev_00000000000000000000',
  },
  /**
   * The shared stock pool (db 0191): ONE stock item two brands sell from — brand A's first variant and brand B's
   * first variant both map it; it is stocked in `wh-eu`. The variant ids are `seedId(1 | 2, KIND.variant, 1)`.
   */
  sharedStock: {
    stockItem: '00000000-0000-4000-8000-000000000051',
    variantBrandA: '31000003-0000-4000-8000-000000000001',
    variantBrandB: '32000003-0000-4000-8000-000000000001',
  },
} as const;

export interface SeedOptions {
  productsPerStore?: number;
  log?: (msg: string) => void;
}

interface StoreDef {
  key: 'brandA' | 'brandB' | 'brandC' | 'brandD';
  index: 1 | 2 | 3 | 4;
  code: string;
  name: string;
  legalEntity: { id: string; code: string; name: string; country: string; vat: string };
  currency: string;
  locales: string[];
  country: string;
  timezone: string;
  /** One row per market country (the home country first: its row keeps id n = 1). */
  taxRates: Array<{ country: string; name: string; rateBp: number; region: string | null }>;
  shippingCountries: string[];
  /** Theme primary colour; none = `theme: {}` (brand D, as the wizard's store has it: its look is its own tokens). */
  primary?: string;
  /**
   * Shipping option prices in the currency's MINOR unit: [standard, express]. Default [499, 999]. A zero-decimal
   * currency needs its own (JPY: the minor unit is the yen, so 499 would be ¥499, not ¥4.99).
   */
  shippingMinor?: [number, number];
  /** Product 1's price in minor units, pinned (brand D: ¥1,980, the amount the JPY tests name). */
  firstProductPriceMinor?: number;
}

const STORES: StoreDef[] = [
  {
    key: 'brandA',
    index: 1,
    code: 'brand-a',
    name: 'Brand A',
    legalEntity: {
      id: SEED_IDS.legalEntities.brandA,
      code: 'le-brand-a',
      name: 'Brand A B.V.',
      country: 'NL',
      vat: 'NL000000000B01',
    },
    currency: 'EUR',
    locales: ['en-GB', 'de-DE'],
    country: 'NL',
    timezone: 'Europe/Amsterdam',
    taxRates: [
      { country: 'NL', name: 'VAT 21%', rateBp: 2100, region: null },
      { country: 'DE', name: 'VAT 19%', rateBp: 1900, region: null },
      { country: 'BE', name: 'VAT 21%', rateBp: 2100, region: null },
      { country: 'FR', name: 'VAT 20%', rateBp: 2000, region: null },
    ],
    shippingCountries: ['NL', 'DE', 'BE', 'FR'],
    primary: '#1E40AF',
  },
  {
    key: 'brandB',
    index: 2,
    code: 'brand-b',
    name: 'Brand B',
    legalEntity: {
      id: SEED_IDS.legalEntities.brandB,
      code: 'le-brand-b',
      name: 'Brand B Ltd',
      country: 'GB',
      vat: 'GB000000000',
    },
    currency: 'GBP',
    locales: ['en-GB'],
    country: 'GB',
    timezone: 'Europe/London',
    taxRates: [{ country: 'GB', name: 'VAT 20%', rateBp: 2000, region: null }],
    shippingCountries: ['GB'],
    primary: '#047857',
  },
  {
    key: 'brandC',
    index: 3,
    code: 'brand-c',
    name: 'Brand C',
    legalEntity: {
      id: SEED_IDS.legalEntities.brandC,
      code: 'le-brand-c',
      name: 'Brand C Inc.',
      country: 'US',
      vat: '00-0000000',
    },
    currency: 'USD',
    locales: ['en-US'],
    country: 'US',
    timezone: 'America/New_York',
    taxRates: [{ country: 'US', name: 'NY sales tax 8.875%', rateBp: 888, region: 'NY' }],
    shippingCountries: ['US'],
    primary: '#B91C1C',
  },
  {
    // Brand D (#832): Japan — JPY is a ZERO-decimal currency, so every amount here is whole yen (minor = yen).
    // Onboarded first through the wizard (wave 3, #821); seeded so CI's fresh core can host its journeys. On a
    // database where the wizard's `brand-d` already exists under other ids, the seed skips D entirely (see seed()).
    key: 'brandD',
    index: 4,
    code: 'brand-d',
    name: 'Brand D',
    legalEntity: {
      id: SEED_IDS.legalEntities.brandD,
      code: 'le-brand-d',
      name: 'Brand D K.K.',
      country: 'JP',
      vat: 'T0000000000000',
    },
    currency: 'JPY',
    locales: ['ja-JP'],
    country: 'JP',
    timezone: 'Asia/Tokyo',
    taxRates: [{ country: 'JP', name: 'JCT 10%', rateBp: 1000, region: null }],
    shippingCountries: ['JP'],
    shippingMinor: [990, 1980],
    firstProductPriceMinor: 1980,
  },
];

const USERS: Array<{
  id: string;
  key: string;
  email: string;
  name: string;
  relation: string;
  objectType: 'organization' | 'store';
  objectIds: string[];
}> = [
  {
    id: SEED_IDS.users.owner,
    key: 'owner',
    email: 'owner@example.com',
    name: 'Olivia Owner',
    relation: 'owner',
    objectType: 'organization',
    objectIds: [SEED_IDS.organization],
  },
  {
    id: SEED_IDS.users.finance,
    key: 'finance',
    email: 'finance@example.com',
    name: 'Fin Finance',
    relation: 'finance',
    objectType: 'organization',
    objectIds: [SEED_IDS.organization],
  },
  {
    id: SEED_IDS.users.operations,
    key: 'operations',
    email: 'operations@example.com',
    name: 'Otto Operations',
    relation: 'operations',
    objectType: 'organization',
    objectIds: [SEED_IDS.organization],
  },
  {
    id: SEED_IDS.users.storeAdmin,
    key: 'store-admin',
    email: 'store-admin@example.com',
    name: 'Sam StoreAdmin',
    relation: 'store_admin',
    objectType: 'store',
    objectIds: [SEED_IDS.stores.brandA, SEED_IDS.stores.brandB],
  },
  {
    id: SEED_IDS.users.storeStaff,
    key: 'store-staff',
    email: 'store-staff@example.com',
    name: 'Stef StoreStaff',
    relation: 'store_staff',
    objectType: 'store',
    objectIds: [SEED_IDS.stores.brandA],
  },
  {
    id: SEED_IDS.users.support,
    key: 'support',
    email: 'support@example.com',
    name: 'Sue Support',
    relation: 'support',
    objectType: 'organization',
    objectIds: [SEED_IDS.organization],
  },
  {
    id: SEED_IDS.users.analyst,
    key: 'analyst',
    email: 'analyst@example.com',
    name: 'Ana Analyst',
    relation: 'analyst',
    objectType: 'organization',
    objectIds: [SEED_IDS.organization],
  },
];

const CATEGORIES = [
  { handle: 'tops', name: 'Tops', parent: null },
  { handle: 't-shirts', name: 'T-shirts', parent: 'tops' },
  { handle: 'hoodies', name: 'Hoodies', parent: 'tops' },
  { handle: 'bottoms', name: 'Bottoms', parent: null },
  { handle: 'jeans', name: 'Jeans', parent: 'bottoms' },
  { handle: 'shorts', name: 'Shorts', parent: 'bottoms' },
  { handle: 'accessories', name: 'Accessories', parent: null },
  { handle: 'caps', name: 'Caps', parent: 'accessories' },
  { handle: 'bags', name: 'Bags', parent: 'accessories' },
];
const LEAF = ['t-shirts', 'hoodies', 'jeans', 'shorts', 'caps', 'bags'];
const ADJ = [
  'Classic',
  'Relaxed',
  'Slim',
  'Heavy',
  'Light',
  'Organic',
  'Vintage',
  'Everyday',
  'Studio',
  'Coastal',
  'Urban',
  'Alpine',
];
const NOUN: Record<string, string[]> = {
  't-shirts': ['Tee', 'Crew Tee', 'V-neck Tee', 'Long-sleeve Tee'],
  hoodies: ['Hoodie', 'Zip Hoodie', 'Crewneck'],
  jeans: ['Jeans', 'Denim', 'Straight Jeans'],
  shorts: ['Shorts', 'Chino Shorts', 'Swim Shorts'],
  caps: ['Cap', 'Beanie', 'Bucket Hat'],
  bags: ['Tote', 'Backpack', 'Crossbody'],
};
const SIZES: Record<string, string[]> = {
  't-shirts': ['S', 'M', 'L', 'XL'],
  hoodies: ['S', 'M', 'L', 'XL'],
  jeans: ['30', '32', '34'],
  shorts: ['S', 'M', 'L'],
  caps: ['One size'],
  bags: ['One size'],
};
const COLORS = ['Black', 'White', 'Navy', 'Olive', 'Sand', 'Red'];
const MATERIALS = [
  'cotton',
  'organic cotton',
  'linen',
  'wool blend',
  'recycled polyester',
  'denim',
];

/** Deterministic PRNG so every environment gets identical seed data. */
function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Deterministic uuid: 3S00000K-0000-4000-8000-NNNNNNNNNNNN. */
export function seedId(storeIndex: number, kind: number, n: number): string {
  return `3${storeIndex}00000${kind.toString(16)}-0000-4000-8000-${n.toString(16).padStart(12, '0')}`;
}
const KIND = {
  category: 1,
  product: 2,
  variant: 3,
  price: 4,
  media: 5,
  channel: 6,
  priceList: 7,
  shipping: 8,
  tax: 9,
  apiKey: 0xa,
  promotion: 0xb,
  inventory: 0xc,
  domain: 0xd,
  locale: 0xe,
  currency: 0xf,
} as const;

const sha256 = (s: string) => createHash('sha256').update(s).digest('hex');
const kebab = (s: string) =>
  s
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/(^-|-$)/g, '');

/** Multi-row insert helper: columns → rows, ON CONFLICT DO NOTHING (idempotent seeds). */
async function bulk(
  tx: Queryable,
  table: string,
  columns: string[],
  rows: unknown[][],
  chunk = 500,
): Promise<void> {
  for (let i = 0; i < rows.length; i += chunk) {
    const part = rows.slice(i, i + chunk);
    const params: unknown[] = [];
    const values = part
      .map((r) => `(${r.map((v) => (params.push(v), `$${params.length}`)).join(',')})`)
      .join(',');
    await tx.query(
      `INSERT INTO ${table} (${columns.join(',')}) VALUES ${values} ON CONFLICT DO NOTHING`,
      params,
    );
  }
}

export interface TopUpOptions {
  /** Every seeded level is brought back to at least this many AVAILABLE units (default 25). */
  floor?: number;
  log?: (msg: string) => void;
}

/**
 * Local development only: test journeys place real orders against the shared seed, and a placed
 * order holds its units (`reserved`) for good, so popular variants run out (alpine-backpack and
 * alpine-beanie reached 0 on 2026-10-04). Re-running `seed` cannot help — its inserts are
 * `ON CONFLICT DO NOTHING`. This raises `on_hand` on every level of the seeded stores whose
 * `available` is below the floor, and writes the difference to the append-only `stock_movement`
 * ledger in the same transaction, so the projection and the ledger still agree. Reservations are
 * left alone: the orders that hold them are real rows.
 */
export async function topUpStock(
  pool: Pool,
  opts: TopUpOptions = {},
): Promise<{ levels: number; units: number }> {
  const floor = opts.floor ?? 25;
  if (!Number.isInteger(floor) || floor < 1 || floor > 1000) {
    throw new Error(
      `top-up floor must be an integer between 1 and 1000, got ${String(opts.floor)}`,
    );
  }
  const log = opts.log ?? ((m: string) => console.info(`seed: ${m}`));
  const hq = createOrganizationClient(pool, { organizationId: SEED_IDS.organization });
  return hq.transaction(async (tx) => {
    const r = await tx.query<{ levels: string; units: string | null }>(
      `WITH low AS (
         SELECT il.id, il.organization_id, il.stock_item_id, il.warehouse_id, $1::int - il.available AS delta
         FROM inventory_level il
         WHERE il.available < $1::int
           AND EXISTS (SELECT 1 FROM product_variant v
                       WHERE v.stock_item_id = il.stock_item_id AND v.store_id = ANY($2::uuid[]))
         FOR UPDATE OF il
       ), raised AS (
         UPDATE inventory_level il SET on_hand = il.on_hand + low.delta, updated_at = now()
         FROM low WHERE il.id = low.id
         RETURNING low.organization_id, low.stock_item_id, low.warehouse_id, low.delta
       ), ledger AS (
         -- a pool movement no store caused: store_id and variant_id stay NULL (organization scope)
         INSERT INTO stock_movement (organization_id, stock_item_id, warehouse_id, delta, reason, note)
         SELECT organization_id, stock_item_id, warehouse_id, delta, 'adjustment', 'seed top-up (local development)'
         FROM raised
         RETURNING delta
       )
       SELECT count(*) AS levels, sum(delta) AS units FROM ledger`,
      [floor, Object.values(SEED_IDS.stores)],
    );
    const levels = Number(r.rows[0]?.levels ?? 0);
    const units = Number(r.rows[0]?.units ?? 0);
    log(`top-up: ${levels} inventory levels raised to ${floor} available (+${units} units)`);
    return { levels, units };
  });
}

export async function seed(pool: Pool, opts: SeedOptions = {}): Promise<void> {
  const productsPerStore = opts.productsPerStore ?? 200;
  const log = opts.log ?? ((m: string) => console.info(`seed: ${m}`));
  const org = SEED_IDS.organization;
  const hq = createOrganizationClient(pool, { organizationId: org });

  // A store whose CODE already exists under ANOTHER id (brand-d onboarded through the wizard on a shared dev
  // database, #832) is skipped entirely — its legal entity, store, key, domain, tax, shipping, catalogue and stock.
  // `bulk` would otherwise drop the store row silently on UNIQUE (organization_id, code) and the first row that
  // references the seeded id (store_domain_store_id_fkey) would fail the whole seed for every window. The existing
  // store is never updated or deleted.
  const twins = await hq.query<{ code: string; id: string }>(
    `SELECT code, id FROM store WHERE organization_id = $1 AND code = ANY($2)`,
    [org, STORES.map((s) => s.code)],
  );
  const stores = STORES.filter((s) => {
    const twin = twins.rows.find((t) => t.code === s.code && t.id !== SEED_IDS.stores[s.key]);
    if (twin) {
      log(
        `skipped ${s.code}: a store with this code already exists under another id (${twin.id}); left untouched`,
      );
    }
    return !twin;
  });

  await hq.transaction(async (tx) => {
    await bulk(
      tx,
      'organization',
      ['id', 'slug', 'name', 'default_currency'],
      [[org, 'hq', 'HQ', 'EUR']],
    );
    await bulk(
      tx,
      'legal_entity',
      ['id', 'organization_id', 'code', 'name', 'country', 'currency', 'vat_number'],
      stores.map((s) => [
        s.legalEntity.id,
        org,
        s.legalEntity.code,
        s.legalEntity.name,
        s.legalEntity.country,
        s.currency,
        s.legalEntity.vat,
      ]),
    );
    await bulk(
      tx,
      'warehouse',
      ['id', 'organization_id', 'code', 'name', 'address', 'country', 'priority'],
      [
        [
          SEED_IDS.warehouses.eu,
          org,
          'wh-eu',
          'Rotterdam',
          JSON.stringify({
            line1: 'Waalhaven 1',
            city: 'Rotterdam',
            postal_code: '3089 JH',
            country: 'NL',
          }),
          'NL',
          10,
        ],
        [
          SEED_IDS.warehouses.us,
          org,
          'wh-us',
          'New Jersey',
          JSON.stringify({
            line1: '1 Port St',
            city: 'Newark',
            region: 'NJ',
            postal_code: '07114',
            country: 'US',
          }),
          'US',
          20,
        ],
      ],
    );
    await bulk(
      tx,
      'staff_user',
      ['id', 'organization_id', 'keycloak_subject', 'email', 'display_name'],
      USERS.map((u) => [u.id, org, `seed-${u.key}`, u.email, u.name]),
    );
    // Service accounts (#565, #622): the realm export pins each client's service-account user to `seed-<clientId>`,
    // so the token's sub resolves to these rows. Least privilege lives in the role rows below (no Keycloak roles).
    await bulk(
      tx,
      'staff_user',
      ['id', 'organization_id', 'keycloak_subject', 'email', 'display_name'],
      [
        [
          SEED_IDS.serviceAccounts.crmSync,
          org,
          'seed-crm-sync',
          'crm-sync@service.invalid',
          'CRM sync (service)',
        ],
        [
          SEED_IDS.serviceAccounts.analyticsSync,
          org,
          'seed-analytics-sync',
          'analytics-sync@service.invalid',
          'Analytics sync (service)',
        ],
      ],
    );
    await bulk(
      tx,
      'store',
      [
        'id',
        'organization_id',
        'legal_entity_id',
        'code',
        'name',
        'status',
        'default_currency',
        'default_locale',
        'default_country',
        'timezone',
        'content_space_id',
        'search_index',
        'theme',
        'settings',
      ],
      stores.map((s) => [
        SEED_IDS.stores[s.key],
        org,
        s.legalEntity.id,
        s.code,
        s.name,
        'active',
        s.currency,
        s.locales[0],
        s.country,
        s.timezone,
        s.code,
        `${s.code}_products`,
        JSON.stringify(
          s.primary ? { color: { primary: s.primary, primaryForeground: '#ffffff' } } : {},
        ),
        // `payment.invoice_allowed`: the seeded stores may take `invoice` (the manual provider) at checkout —
        // `Store.payment.methods` on GET /store (Store API 0.5.4, #350 / #358). Absent = false in production.
        // `support_refund_limit_minor` (#969): per currency, in that currency's minor units — 5000 in the store's
        // default currency (€50.00; ¥5,000 for brand D), what migration 0211 makes of the former bare 5000. A
        // currency without an entry (brand A also sells in USD) is one `support` may not refund in.
        JSON.stringify({
          support_refund_limit_minor: { [s.currency]: 5000 },
          payment: { invoice_allowed: true },
        }),
      ]),
    );
    await bulk(
      tx,
      'role_assignment',
      ['organization_id', 'staff_user_id', 'relation', 'object_type', 'object_id'],
      USERS.flatMap((u) => u.objectIds.map((o) => [org, u.id, u.relation, u.objectType, o])),
    );
    // The mirror of the service accounts' OpenFGA tuples (ADR 0002): crm-sync support on brand A; analytics-sync
    // analyst + finance on the organization (neither implies the other in model.fga).
    await bulk(
      tx,
      'role_assignment',
      ['organization_id', 'staff_user_id', 'relation', 'object_type', 'object_id'],
      [
        [org, SEED_IDS.serviceAccounts.crmSync, 'support', 'store', SEED_IDS.stores.brandA],
        [org, SEED_IDS.serviceAccounts.analyticsSync, 'analyst', 'organization', org],
        [org, SEED_IDS.serviceAccounts.analyticsSync, 'finance', 'organization', org],
      ],
    );
  });
  log('organization, legal entities, warehouses, stores, 7 staff users, 2 service accounts');

  for (const s of stores) {
    const storeId = SEED_IDS.stores[s.key];
    const rnd = mulberry32(1000 + s.index);
    const pick = <T>(arr: readonly T[]): T => arr[Math.floor(rnd() * arr.length)]!;
    const id = (kind: number, n: number) => seedId(s.index, kind, n);

    await hq.transaction(async (tx) => {
      await bulk(
        tx,
        'store_domain',
        ['id', 'organization_id', 'store_id', 'hostname', 'is_primary'],
        [[id(KIND.domain, 1), org, storeId, `shop.${s.code}.local`, true]],
      );
      await bulk(
        tx,
        'store_locale',
        ['id', 'organization_id', 'store_id', 'locale', 'is_default'],
        s.locales.map((l, i) => [id(KIND.locale, i + 1), org, storeId, l, i === 0]),
      );
      await bulk(
        tx,
        'store_currency',
        ['id', 'organization_id', 'store_id', 'currency', 'is_default'],
        [[id(KIND.currency, 1), org, storeId, s.currency, true]],
      );
      const channelId = id(KIND.channel, 1);
      await bulk(
        tx,
        'sales_channel',
        ['id', 'organization_id', 'store_id', 'code', 'name', 'type'],
        [[channelId, org, storeId, 'web', 'Web', 'web']],
      );
      const plain = SEED_IDS.publishableKeys[s.key];
      await bulk(
        tx,
        'store_api_key',
        [
          'id',
          'organization_id',
          'store_id',
          'name',
          'type',
          'key_prefix',
          'key_hash',
          'sales_channel_id',
        ],
        [
          [
            id(KIND.apiKey, 1),
            org,
            storeId,
            'storefront (dev)',
            'publishable',
            plain.slice(0, 8),
            sha256(plain),
            channelId,
          ],
        ],
      );
      const priceListId = id(KIND.priceList, 1);
      await bulk(
        tx,
        'price_list',
        ['id', 'organization_id', 'store_id', 'code', 'name', 'type', 'currency', 'status'],
        [
          [
            priceListId,
            org,
            storeId,
            `default-${s.currency.toLowerCase()}`,
            `Default ${s.currency}`,
            'default',
            s.currency,
            'active',
          ],
        ],
      );
      await bulk(
        tx,
        'tax_rate',
        ['id', 'organization_id', 'store_id', 'country', 'region', 'name', 'rate_bp'],
        s.taxRates.map((r, i) => [
          id(KIND.tax, i + 1),
          org,
          storeId,
          r.country,
          r.region,
          r.name,
          r.rateBp,
        ]),
      );
      await bulk(
        tx,
        'shipping_option',
        [
          'id',
          'organization_id',
          'store_id',
          'code',
          'name',
          'carrier',
          'price_minor',
          'currency',
          'countries',
        ],
        [
          [
            id(KIND.shipping, 1),
            org,
            storeId,
            'standard',
            'Standard (2–4 days)',
            'manual',
            s.shippingMinor?.[0] ?? 499,
            s.currency,
            s.shippingCountries,
          ],
          [
            id(KIND.shipping, 2),
            org,
            storeId,
            'express',
            'Express (next day)',
            'manual',
            s.shippingMinor?.[1] ?? 999,
            s.currency,
            s.shippingCountries,
          ],
        ],
      );
      await bulk(
        tx,
        'promotion',
        [
          'id',
          'organization_id',
          'store_id',
          'code',
          'name',
          'type',
          'value',
          'rules',
          'per_customer_limit',
          'status',
        ],
        [
          [
            id(KIND.promotion, 1),
            org,
            storeId,
            'WELCOME10',
            'Welcome 10%',
            'percentage',
            1000,
            JSON.stringify({ first_order_only: true }),
            1,
            'active',
          ],
        ],
      );

      const catId = new Map<string, string>();
      CATEGORIES.forEach((c, i) => catId.set(c.handle, id(KIND.category, i + 1)));
      await bulk(
        tx,
        'product_category',
        ['id', 'organization_id', 'store_id', 'parent_id', 'handle', 'name', 'position'],
        CATEGORIES.map((c, i) => [
          catId.get(c.handle),
          org,
          storeId,
          c.parent ? catId.get(c.parent) : null,
          c.handle,
          c.name,
          i,
        ]),
      );

      const products: unknown[][] = [];
      const options: unknown[][] = [];
      const variants: unknown[][] = [];
      const prices: unknown[][] = [];
      const media: unknown[][] = [];
      const inventory: unknown[][] = [];
      let sharedItem: { sku: string; name: string } | null = null;
      let variantN = 0;
      const handles = new Set<string>();
      for (let p = 1; p <= productsPerStore; p++) {
        const leaf = LEAF[(p - 1) % LEAF.length]!;
        const adj = pick(ADJ);
        const noun = pick(NOUN[leaf]!);
        let title = `${adj} ${noun}`;
        let handle = kebab(title);
        if (handles.has(handle)) {
          title = `${title} ${p}`;
          handle = `${handle}-${p}`;
        }
        handles.add(handle);
        const productId = id(KIND.product, p);
        const material = pick(MATERIALS);
        const drawn = 900 + Math.floor(rnd() * 120) * 50; // 9.00 … 68.50 in minor units (¥900 … ¥6,850 for JPY)
        // drawn first either way, so pinning D's first price never shifts the generator for anything after it
        const basePrice = p === 1 && s.firstProductPriceMinor ? s.firstProductPriceMinor : drawn;
        const onSale = rnd() < 0.25;
        products.push([
          productId,
          org,
          storeId,
          handle,
          title,
          `${material[0]!.toUpperCase()}${material.slice(1)}`,
          `${title} in ${material}. Seeded product #${p} of ${s.name}.`,
          'published',
          catId.get(leaf),
          s.name,
          [leaf, material.split(' ')[0]],
          JSON.stringify({ material }),
          JSON.stringify({ title, description: `${title} — ${s.name}` }),
          `https://picsum.photos/seed/${s.code}-${p}/800/1000`,
          new Date('2026-09-01T00:00:00Z'),
        ]);
        media.push([
          id(KIND.media, p),
          org,
          storeId,
          productId,
          null,
          `https://picsum.photos/seed/${s.code}-${p}/800/1000`,
          title,
          0,
        ]);
        const sizes = SIZES[leaf]!;
        const colors =
          sizes.length === 1
            ? [pick(COLORS)]
            : [pick(COLORS), pick(COLORS)].filter((c, i, a) => a.indexOf(c) === i);
        options.push([id(KIND.category, 1000 + p * 2), org, storeId, productId, 'Size', sizes, 0]);
        options.push([
          id(KIND.category, 1000 + p * 2 + 1),
          org,
          storeId,
          productId,
          'Color',
          colors,
          1,
        ]);
        let pos = 0;
        for (const size of sizes) {
          for (const color of colors) {
            variantN += 1;
            const variantId = id(KIND.variant, variantN);
            const sku = `${s.code.toUpperCase().replace('-', '')}-${String(p).padStart(4, '0')}-${kebab(size).toUpperCase()}-${color.slice(0, 3).toUpperCase()}`;
            // The shared pool: brand A's first variant owns the fixed item, brand B's first variant maps it too.
            // Every other variant arrives unmapped and gets its own item from 0191's trigger.
            const shared =
              variantId === SEED_IDS.sharedStock.variantBrandA ||
              variantId === SEED_IDS.sharedStock.variantBrandB;
            if (variantId === SEED_IDS.sharedStock.variantBrandA) {
              sharedItem = { sku, name: `${title} — ${size} / ${color}` };
            }
            variants.push([
              variantId,
              org,
              storeId,
              productId,
              sku,
              `${size} / ${color}`,
              JSON.stringify({ Size: size, Color: color }),
              true,
              false,
              150 + Math.floor(rnd() * 400),
              'PT',
              pos++,
              shared ? SEED_IDS.sharedStock.stockItem : null,
            ]);
            prices.push([
              id(KIND.price, variantN),
              org,
              storeId,
              priceListId,
              variantId,
              s.currency,
              basePrice,
              onSale ? Math.round(basePrice * 1.25) : null,
            ]);
            // the shared item is always stocked in wh-eu (the Integration 3 gate sells from it)
            const euStock = Math.max(Math.floor(rnd() * 40), shared ? 40 : 0);
            const usStock = Math.floor(rnd() * 20);
            inventory.push([
              id(KIND.inventory, variantN * 2 - 1),
              org,
              variantId,
              SEED_IDS.warehouses.eu,
              euStock,
            ]);
            inventory.push([
              id(KIND.inventory, variantN * 2),
              org,
              variantId,
              SEED_IDS.warehouses.us,
              usStock,
            ]);
          }
        }
      }
      await bulk(
        tx,
        'product',
        [
          'id',
          'organization_id',
          'store_id',
          'handle',
          'title',
          'subtitle',
          'description',
          'status',
          'category_id',
          'brand_name',
          'tags',
          'attributes',
          'seo',
          'thumbnail_url',
          'published_at',
        ],
        products,
      );
      await bulk(
        tx,
        'product_option',
        ['id', 'organization_id', 'store_id', 'product_id', 'name', '"values"', 'position'],
        options,
      );
      if (sharedItem) {
        // before the variants: the two shared variants reference it (organization scope may insert them mapped)
        await bulk(
          tx,
          'stock_item',
          ['id', 'organization_id', 'sku', 'name'],
          [[SEED_IDS.sharedStock.stockItem, org, sharedItem.sku, sharedItem.name]],
        );
      }
      // Only variants that do not exist yet reach the INSERT: 0191's BEFORE INSERT trigger gives an unmapped variant
      // its stock item BEFORE `ON CONFLICT DO NOTHING` discards the row, so re-inserting an existing variant would
      // leave an orphan stock item behind on every re-seed (and fail on a duplicate sku on the one after).
      const existing = await tx.query<{ id: string }>(
        'SELECT id FROM product_variant WHERE id = ANY($1::uuid[])',
        [variants.map((v) => v[0])],
      );
      const seeded = new Set(existing.rows.map((r) => r.id));
      await bulk(
        tx,
        'product_variant',
        [
          'id',
          'organization_id',
          'store_id',
          'product_id',
          'sku',
          'title',
          'options',
          'manage_inventory',
          'allow_backorder',
          'weight_g',
          'origin_country',
          'position',
          'stock_item_id',
        ],
        variants.filter((v) => !seeded.has(v[0] as string)),
      );
      await bulk(
        tx,
        'price',
        [
          'id',
          'organization_id',
          'store_id',
          'price_list_id',
          'variant_id',
          'currency',
          'amount_minor',
          'compare_at_minor',
        ],
        prices,
      );
      await bulk(
        tx,
        'product_media',
        ['id', 'organization_id', 'store_id', 'product_id', 'variant_id', 'url', 'alt', 'position'],
        media,
      );
      // Pool rows (0191): keyed by the variant's stock item. Brand B's shared variant resolves to the item brand A
      // already stocked, so its two rows conflict on (stock_item_id, warehouse_id) and are skipped — one pool.
      for (let i = 0; i < inventory.length; i += 500) {
        const part = inventory.slice(i, i + 500);
        await tx.query(
          `INSERT INTO inventory_level (id, organization_id, stock_item_id, warehouse_id, on_hand)
           SELECT x.id, x.organization_id, v.stock_item_id, x.warehouse_id, x.on_hand
           FROM unnest($1::uuid[], $2::uuid[], $3::uuid[], $4::uuid[], $5::int[])
                  AS x(id, organization_id, variant_id, warehouse_id, on_hand)
           JOIN product_variant v ON v.id = x.variant_id
           ON CONFLICT DO NOTHING`,
          [
            part.map((r) => r[0]),
            part.map((r) => r[1]),
            part.map((r) => r[2]),
            part.map((r) => r[3]),
            part.map((r) => r[4]),
          ],
        );
      }
      log(
        `${s.code}: ${products.length} products, ${variants.length} variants, ${inventory.length} inventory levels`,
      );
    });
  }
}
