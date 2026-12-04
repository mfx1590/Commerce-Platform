/**
 * The HQ audit view's filters, parsed once and used by both the page and its CSV export.
 *
 * The export must answer the same question as the screen — "export the visible columns" is a lie
 * if the two parse `?from=` differently — so the parsing lives here and both call it.
 *
 * Pure: no `next/*`, no I/O.
 */

import { ACTOR_KINDS, AUDITED_ACTIONS, isAuditedAction, type FilterActorKind } from './actions';
import { PAGE_SIZES } from '../table/page-size';
import { dayEnd, dayStart, isDay, canonicalZone } from './zone';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const INSTANT = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/;

/** The most one read may ask for: `components/parameters/Limit`, enforced by the core too. */
export const MAX_LIMIT = 100;
export const DEFAULT_LIMIT = 50;

/**
 * The entity types that are written today: **26**.
 *
 * Two writers, not one — the first pass of this screen missed the second and the filter was short
 * by three types (#896 review). `apps/core/src/lib/audit.ts` (`writeAudit`, 54 call sites) accounts
 * for 24, and `packages/auth-sdk/src/audit/write.ts` (`audit`) adds `role_assignment` and
 * `staff_user` — the role grants and revokes, which are the rows an owner is most likely to come
 * here for.
 *
 * A filter the API would accept but nothing ever wrote is a dead end for the reader, so the select
 * offers exactly these. `order` arrived with #920 (the REQUEST this screen filed, #887) and is in
 * the list now — nine actions, from placement to an exchange link.
 */
export const AUDITED_ENTITY_TYPES = [
  'campaign',
  'cart',
  'cart_recovery',
  'customer',
  'customer_address',
  'customer_export',
  'cycle_count',
  'order',
  'payment',
  'price_list',
  'product',
  'product_category',
  'product_feed',
  'product_media',
  'product_variant',
  'promotion',
  'role_assignment',
  'sales_channel',
  'segment',
  'shipping_option',
  'staff_user',
  'stock_movement',
  'store',
  'store_api_key',
  'store_domain',
  'tax_rate',
] as const;

export interface AuditQuery {
  page: number;
  limit: number;
  order: 'asc' | 'desc';
  storeId: string | null;
  entityType: string | null;
  entityId: string | null;
  actorId: string | null;
  /** The API has no parameter for these two (#1001): they are answered by a bounded search, `search.ts`. */
  action: string | null;
  actorKind: FilterActorKind | null;
  /** Calendar days as typed in the form (`YYYY-MM-DD`), or null. Days of `zone`. */
  from: string | null;
  to: string | null;
  /** Where a continued search starts: only entries up to this instant. Used only while searching. */
  before: string | null;
  /** The zone times are shown in and days are counted in; null = none chosen yet (read as UTC). */
  zone: string | null;
  /**
   * Parameters that were given and can't be used, in the reader's words. They are never dropped in silence:
   * leaving a filter out shows MORE than was asked for, so the page reads nothing and says which one is wrong.
   */
  invalid: readonly string[];
}

export interface ReadableParams {
  get: (name: string) => string | null;
}

function positiveInt(raw: string | null, fallback: number): number {
  if (raw === null) return fallback;
  const value = Number.parseInt(raw, 10);
  if (!Number.isFinite(value) || value < 1) return fallback;
  return value;
}

const isInstant = (value: string) => INSTANT.test(value) && !Number.isNaN(Date.parse(value));

export function parseAuditQuery(params: ReadableParams): AuditQuery {
  const invalid: string[] = [];
  /** A form sends an empty field as `''`: that is "no filter", not a wrong one. */
  const read = (name: string, label: string, valid: (value: string) => boolean): string | null => {
    const raw = (params.get(name) ?? '').trim();
    if (raw === '') return null;
    if (valid(raw)) return raw;
    invalid.push(label);
    return null;
  };
  const uuid = (value: string) => UUID.test(value);

  const zone = read('tz', 'time zone', (value) => canonicalZone(value) !== null);

  return {
    page: positiveInt(params.get('page'), 1),
    limit: Number(
      read('limit', 'rows per page', (value) => PAGE_SIZES.map(String).includes(value)) ??
        DEFAULT_LIMIT,
    ),
    order: params.get('order') === 'asc' ? 'asc' : 'desc',
    storeId: read('store_id', 'store', uuid),
    entityType: read('entity_type', 'entity type', (value) =>
      (AUDITED_ENTITY_TYPES as readonly string[]).includes(value),
    ),
    entityId: read('entity_id', 'entity id', uuid),
    actorId: read('actor_id', 'actor', uuid),
    action: read('action', 'action', isAuditedAction),
    actorKind: read('actor_kind', 'actor kind', (value) =>
      (ACTOR_KINDS as readonly string[]).includes(value),
    ) as FilterActorKind | null,
    from: read('from', 'from day', isDay),
    to: read('to', 'to day', isDay),
    before: read('before', 'continue-from time', isInstant),
    zone: zone === null ? null : canonicalZone(zone),
    invalid,
  };
}

/** The zone in use: the one chosen, else UTC. */
export function zoneOf(query: AuditQuery): string {
  return query.zone ?? 'UTC';
}

/** True when a filter the API can't answer is set, so the entries have to be read and looked through. */
export function isSearch(query: AuditQuery): boolean {
  return query.action !== null || query.actorKind !== null;
}

/**
 * The entity type an action is recorded on, when it isn't the one chosen: the two can't match anything
 * together, and saying so beats a search that finds nothing.
 */
export function actionMismatch(query: AuditQuery): string | null {
  if (query.action === null || query.entityType === null) return null;
  const type = AUDITED_ACTIONS[query.action] ?? null;
  return type !== null && type !== query.entityType ? type : null;
}

/** Exactly the parameters `listAuditLog` defines; nothing else is sent. */
export function toListQuery(query: AuditQuery): Record<string, string | number> {
  const contract: Record<string, string | number> = {
    page: query.page,
    limit: query.limit,
    sort: 'created_at',
    order: query.order,
  };
  const zone = zoneOf(query);
  // An action is recorded on one entity type (bar three), and the API does filter by that.
  const entityType =
    query.entityType ?? (query.action === null ? null : (AUDITED_ACTIONS[query.action] ?? null));
  if (query.storeId !== null) contract['store_id'] = query.storeId;
  if (entityType !== null) contract['entity_type'] = entityType;
  if (query.entityId !== null) contract['entity_id'] = query.entityId;
  if (query.actorId !== null) contract['actor_id'] = query.actorId;
  if (query.from !== null) contract['from'] = dayStart(query.from, zone);
  const ends = [
    query.to === null ? null : dayEnd(query.to, zone),
    isSearch(query) ? query.before : null,
  ].filter((value) => value !== null);
  // Same format, so text order is time order.
  if (ends.length > 0) contract['to'] = ends.sort()[0]!;
  return contract;
}

/** Back to a query string for a link, omitting defaults. */
export function toSearch(query: AuditQuery): string {
  const params = new URLSearchParams();
  if (query.storeId !== null) params.set('store_id', query.storeId);
  if (query.entityType !== null) params.set('entity_type', query.entityType);
  if (query.entityId !== null) params.set('entity_id', query.entityId);
  if (query.actorId !== null) params.set('actor_id', query.actorId);
  if (query.action !== null) params.set('action', query.action);
  if (query.actorKind !== null) params.set('actor_kind', query.actorKind);
  if (query.from !== null) params.set('from', query.from);
  if (query.to !== null) params.set('to', query.to);
  if (query.before !== null && isSearch(query)) params.set('before', query.before);
  if (query.order !== 'desc') params.set('order', query.order);
  if (query.page > 1) params.set('page', String(query.page));
  if (query.limit !== DEFAULT_LIMIT) params.set('limit', String(query.limit));
  if (query.zone !== null) params.set('tz', query.zone);
  return params.toString();
}

/** True when at least one filter is set — used to offer "Clear filters" honestly. */
export function isFiltered(query: AuditQuery): boolean {
  return (
    query.storeId !== null ||
    query.entityType !== null ||
    query.entityId !== null ||
    query.actorId !== null ||
    query.from !== null ||
    query.to !== null ||
    query.invalid.length > 0 ||
    isSearch(query)
  );
}

/** The address with every filter gone and the reader's zone, order and page size kept. */
export function clearedSearch(query: AuditQuery): string {
  return toSearch({ ...parseAuditQuery({ get: () => null }), ...pick(query) });
}

function pick({ zone, order, limit }: AuditQuery): Pick<AuditQuery, 'zone' | 'order' | 'limit'> {
  return { zone, order, limit };
}

/** Everything recorded on one entity, keeping the zone. Null for a type the filter doesn't offer. */
export function entityHistorySearch(
  entityType: string,
  entityId: string,
  query: AuditQuery,
): string | null {
  if (!(AUDITED_ENTITY_TYPES as readonly string[]).includes(entityType) || !UUID.test(entityId)) {
    return null;
  }
  return toSearch({
    ...parseAuditQuery({ get: () => null }),
    ...pick(query),
    entityType,
    entityId,
  });
}
