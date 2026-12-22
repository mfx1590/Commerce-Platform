import Link from 'next/link';
import {
  invalidFiltersFailure,
  paramsFromRecord,
  readUnlessInvalid,
} from '@/lib/table/filter-rules';
import { DateRangeFilter } from '@/components/table/url-filters';
import { StoreSectionGuard } from '@/components/shell/section-guard';
import { EmptyPanel, InvalidFiltersPanel } from '@/components/states/state-panel';
import { Button } from '@/components/ui/button';
import { Card, CardBody, CardHeader } from '@/components/ui/card';
import { getStore, listOrders } from '@/lib/api/admin';
import { orderPermissions } from '@/lib/orders/permissions';
import { forOrderRows } from '@/lib/orders/projection';
import { loadPrincipal } from '@/lib/principal';
import { parseTableQuery, toContractQuery } from '@/lib/table/query-state';
import { OrderFilters } from './order-filters';
import { OrdersTable } from './orders-table';
import {
  ORDER_FILTER_RULES,
  ORDER_URL_FILTER_KEYS,
  ORDERS_SORTABLE_COLUMNS,
  ORDERS_TABLE_DEFAULTS,
} from './orders-table.config';

export const dynamic = 'force-dynamic';

/**
 * The orders list: `listOrders` with the contract's filters and sort, money in the store's locale.
 * The store is read in parallel and fails alone — a 403 on `getStore` costs the locale (en-GB is
 * used), never the list.
 */
export default async function OrdersPage({
  params,
  searchParams,
}: {
  params: Promise<{ storeId: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { storeId } = await params;
  const raw = await searchParams;

  // Every value kept: a filter given twice is named, not dropped (#1040 review).
  const search = paramsFromRecord(raw);

  const query = parseTableQuery(
    search,
    ORDER_URL_FILTER_KEYS,
    ORDERS_TABLE_DEFAULTS,
    ORDERS_SORTABLE_COLUMNS,
    ORDER_FILTER_RULES,
  );
  const [result, store, principal] = await Promise.all([
    readUnlessInvalid(query, () => listOrders(storeId, toContractQuery(query, { sortable: true }))),
    getStore(storeId),
    loadPrincipal(),
  ]);
  const locale = store.ok ? store.data.default_locale : 'en-GB';
  const access = principal.ok ? orderPermissions(principal.data, storeId) : null;
  const canFulfil = access?.canFulfil ?? false;

  return (
    <StoreSectionGuard storeId={storeId} id="orders">
      <Card>
        <CardHeader
          title="Orders"
          description="Placed, paid and fulfilled, in one list. Every action is re-checked against your permissions on the server."
          {...(canFulfil
            ? {
                action: (
                  <Link href={`/${storeId}/orders/pick-lists`}>
                    <Button size="sm" variant="secondary">
                      Pick lists
                    </Button>
                  </Link>
                ),
              }
            : {})}
        />
        <CardBody className="space-y-3">
          {/* A filter that can't be used: only the refusal and Clear filters, no export, search, bulk or paging
              that would act on the wider list (#1040 review). */}
          {(query.invalidFilters ?? []).length > 0 ? (
            <InvalidFiltersPanel error={invalidFiltersFailure(query.invalidFilters ?? []).error} />
          ) : (
            <>
              {query.filters['customer_id'] !== undefined && (
                <p
                  role="note"
                  className="border-line flex flex-wrap items-center gap-2 rounded-md border px-3 py-2 text-sm"
                >
                  <span>Showing one customer&rsquo;s orders.</span>
                  <Link
                    href={`/${storeId}/customers/${query.filters['customer_id']}`}
                    className="text-accent hover:underline"
                  >
                    Open the customer
                  </Link>
                  <Link href={`/${storeId}/orders`} className="text-accent hover:underline">
                    Show all orders
                  </Link>
                </p>
              )}
              <OrderFilters query={query} />
              <DateRangeFilter
                query={query}
                defaults={ORDERS_TABLE_DEFAULTS}
                fromKey="placed_from"
                toKey="placed_to"
                label="Placed"
              />
              <OrdersTable
                storeId={storeId}
                locale={locale}
                rows={result.ok ? forOrderRows(result.data.items) : []}
                total={result.ok ? result.data.total : 0}
                query={query}
                emptyState={
                  <EmptyPanel
                    title="No orders yet"
                    description="Orders appear here the moment a checkout completes on the storefront."
                  />
                }
                error={result.ok ? undefined : { status: result.status, error: result.error }}
                canCancel={access?.canEditOrder ?? false}
                canCapture={access?.canCapture ?? false}
              />
            </>
          )}
        </CardBody>
      </Card>
    </StoreSectionGuard>
  );
}
