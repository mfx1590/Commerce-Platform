import Link from 'next/link';
import { StoreSectionGuard } from '@/components/shell/section-guard';
import { ApiStatePanel } from '@/components/states/state-panel';
import { Badge } from '@/components/ui/badge';
import { Card, CardBody, CardHeader } from '@/components/ui/card';
import { getOrder, getStore, listWarehouses } from '@/lib/api/admin';
import { formatMoney } from '@/lib/forms/money';
import { orderPermissions, type OrderPermissions } from '@/lib/orders/permissions';
import { orderStatusMeaning } from '@/lib/orders/lifecycle';
import { forActions, forFulfilment, forLines, forPayments } from '@/lib/orders/projection';
import { loadPrincipal } from '@/lib/principal';
import { statusLabel, toneFor } from '../orders-table.config';
import { AddressBlock } from './address-block';
import { LineItemsPanel } from './line-items-panel';
import { OrderActions } from './order-actions';
import { PaymentsPanel } from './payments-panel';
import { FulfilmentPanel } from './shipments-panel';
import { Timeline } from './timeline';
import { ActivityPanel, activityPage } from '@/components/audit/activity-panel';
import { OrderActivityPanel } from '@/components/audit/order-activity-panel';
import { loadActivity, loadOrderPaymentActivity } from '@/lib/audit/load';

export const dynamic = 'force-dynamic';

const NO_PERMISSIONS: OrderPermissions = {
  canEditOrder: false,
  canCapture: false,
  canRefund: false,
  canRequestReturn: false,
  refundUnlimited: false,
  canFulfil: false,
  canReceiveReturn: false,
  canBuyLabel: false,
};

export default async function OrderDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ storeId: string; orderId: string }>;
  searchParams?: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { storeId, orderId } = await params;
  const page = activityPage((await searchParams)?.['activity']);
  const [order, store, principal] = await Promise.all([
    getOrder(storeId, orderId),
    getStore(storeId),
    loadPrincipal(),
  ]);

  if (!order.ok) {
    return (
      <StoreSectionGuard storeId={storeId} id="orders">
        <ApiStatePanel
          status={order.status}
          error={order.error}
          what="This order"
          storeId={storeId}
          backHref={`/${storeId}/orders`}
          backLabel="All orders"
        />
      </StoreSectionGuard>
    );
  }

  const current = order.data;
  // Since #920 the order has audit rows of its own (nine actions, from placement to an exchange
  // link) AND its payments have theirs. Two panels, because they answer different questions and
  // `listAuditLog` takes one entity id (#921).
  const paymentIds = current.payments.map((payment) => payment.id);
  const [activity, paymentActivity] = await Promise.all([
    loadActivity({ storeId, entityType: 'order', entityId: orderId, page }),
    loadOrderPaymentActivity(storeId, paymentIds),
  ]);
  const locale = store.ok ? store.data.default_locale : 'en-GB';
  // Resolved per payment currency in the refund form (#969); null when the store could not be read.
  const storeSettings = store.ok ? (store.data.settings ?? {}) : null;
  const permissions = principal.ok ? orderPermissions(principal.data, storeId) : NO_PERMISSIONS;
  // Warehouses are only needed by the fulfilment forms; the call is HQ-gated, so it is made only
  // for a principal who may fulfil, and fails alone.
  const warehouses =
    permissions.canFulfil || permissions.canReceiveReturn ? await listWarehouses() : null;
  const money = (amountMinor: number, currency: string) =>
    formatMoney(amountMinor, currency, locale);

  return (
    <StoreSectionGuard storeId={storeId} id="orders">
      <div className="space-y-6">
        <div className="flex flex-wrap items-center gap-3">
          <h1 className="text-xl font-semibold">Order #{current.display_id}</h1>
          {/* The status the core reports (#350 lifecycle); never derived here. */}
          <Badge tone={toneFor(current.status)}>{statusLabel(current.status)}</Badge>
          <Badge tone={toneFor(current.payment_status)}>
            {statusLabel(current.payment_status)}
          </Badge>
          <Badge tone={toneFor(current.fulfillment_status)}>
            {statusLabel(current.fulfillment_status)}
          </Badge>
          <Link href={`/${storeId}/orders`} className="text-accent ml-auto text-sm hover:underline">
            All orders
          </Link>
          <p className="text-muted basis-full text-sm" data-testid="order-status-meaning">
            {orderStatusMeaning(current.status)}
          </p>
        </div>

        <div className="grid gap-6 lg:grid-cols-3">
          <Card className="lg:col-span-2">
            <CardHeader
              title="Lines"
              description={
                permissions.canEditOrder
                  ? 'Before fulfilment a line can be lowered or cancelled; the last line cannot — cancel the order instead.'
                  : 'Quantities, prices and what has shipped or come back.'
              }
            />
            <CardBody>
              <LineItemsPanel
                storeId={storeId}
                order={forLines(current)}
                locale={locale}
                canEdit={permissions.canEditOrder}
              />
            </CardBody>
          </Card>

          <Card>
            <CardHeader title="Totals" />
            <CardBody>
              <dl className="space-y-1 text-sm">
                {(
                  [
                    ['Subtotal', current.totals.subtotal],
                    ['Discount', current.totals.discount],
                    ['Shipping', current.totals.shipping],
                    ['Tax', current.totals.tax],
                  ] as const
                ).map(([label, amount]) => (
                  <div key={label} className="flex justify-between">
                    <dt className="text-muted">{label}</dt>
                    <dd className="font-mono">{money(amount.amount_minor, amount.currency)}</dd>
                  </div>
                ))}
                <div className="border-line flex justify-between border-t pt-1 font-medium">
                  <dt>Total</dt>
                  <dd className="font-mono">
                    {money(current.totals.total.amount_minor, current.totals.total.currency)}
                  </dd>
                </div>
              </dl>
              <p className="text-muted mt-3 text-xs">
                {current.currency} · {current.locale}
                {current.promotion_codes.length > 0 && (
                  <> · codes {current.promotion_codes.join(', ')}</>
                )}
              </p>
              <p className="text-muted mt-1 text-xs">
                Shipping: {current.shipping_method.name} ({current.shipping_method.carrier}) ·{' '}
                {money(
                  current.shipping_method.price.amount_minor,
                  current.shipping_method.price.currency,
                )}
              </p>
            </CardBody>
          </Card>
        </div>

        <Card>
          <CardHeader
            title="Payments"
            description={
              permissions.canCapture
                ? 'An authorised payment is captured here, whole or in part; only captured payments can be refunded.'
                : 'Authorised and captured payments. Capturing needs store_admin on the store.'
            }
          />
          <CardBody>
            <PaymentsPanel
              storeId={storeId}
              order={forPayments(current)}
              locale={locale}
              canCapture={permissions.canCapture}
            />
          </CardBody>
        </Card>

        <div className="grid gap-6 lg:grid-cols-3">
          <Card className="lg:col-span-2">
            <CardHeader
              title="Customer"
              description="Personal data — shown because your relation allows it; it is never logged."
            />
            <CardBody className="grid gap-4 sm:grid-cols-3">
              <div className="min-w-0">
                <h3 className="text-muted mb-1 text-xs tracking-wide uppercase">Email</h3>
                <p className="text-sm break-all">{current.email}</p>
              </div>
              <AddressBlock title="Shipping address" address={current.shipping_address} />
              <AddressBlock title="Billing address" address={current.billing_address} />
            </CardBody>
          </Card>

          <Card>
            <CardHeader
              title="Actions"
              description="Each one asks first and is re-checked server-side."
            />
            <CardBody>
              <OrderActions
                storeId={storeId}
                order={forActions(current)}
                locale={locale}
                permissions={permissions}
                storeSettings={storeSettings}
                // A flag, not the customer's id: the id stays on the server (`orders-projection` test).
                guestOrder={current.customer_id === null}
              />
            </CardBody>
          </Card>
        </div>

        <Card>
          <CardHeader
            title="Fulfilment"
            description="Shipments and returns. Planning, picking, packing and receiving need operations on HQ."
          />
          <CardBody>
            <FulfilmentPanel
              storeId={storeId}
              order={forFulfilment(current)}
              locale={locale}
              permissions={permissions}
              warehouses={warehouses !== null && warehouses.ok ? warehouses.data.items : []}
            />
          </CardBody>
        </Card>

        <Card>
          <CardHeader title="Timeline" />
          <CardBody>
            <Timeline order={current} locale={locale} />
          </CardBody>
        </Card>

        <ActivityPanel
          activity={activity}
          entityType="order"
          basePath={`/${storeId}/orders/${orderId}`}
          note="A cancellation reason is recorded but not shown here; money movements are under Payment activity."
        />

        <OrderActivityPanel activity={paymentActivity} hasPayments={paymentIds.length > 0} />
      </div>
    </StoreSectionGuard>
  );
}
