import { StoreSectionGuard } from '@/components/shell/section-guard';
import { ApiStatePanel } from '@/components/states/state-panel';
import { Badge } from '@/components/ui/badge';
import { Card, CardBody, CardHeader } from '@/components/ui/card';
import { formatMoney } from '@/lib/forms/money';
import { attributionWindow } from '@/lib/marketing/edit';
import {
  getAbandonedCartReport,
  getAttributionReport,
  getPromotionReport,
  listCampaigns,
} from './_api';
import { AttributionControls, AttributionCsvButton } from './attribution-controls';
import { MarketingNav } from './section-nav';
import { reportWindow } from './_sections';

export const dynamic = 'force-dynamic';

/**
 * Marketing Overview (#149): revenue by channel and campaign, and the promotions behind it, over the last 30
 * days.
 *
 * **Every number here comes from `attribution` rows and orders** — the reports are computed server-side in
 * `apps/core/src/modules/marketing`, never from a pixel or an ad platform's own figure. That is the point of
 * the section, so the screen says it rather than leaving the reader to assume.
 *
 * Both reports are `viewer` on the store (the spec's "any relation" convention), so an HQ analyst reading
 * through sees the same numbers store staff do.
 */
export default async function MarketingOverviewPage({
  params,
  searchParams,
}: {
  params: Promise<{ storeId: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { storeId } = await params;
  const raw = await searchParams;
  const window = reportWindow(30);
  // #870 item 6 (D1): the attribution report takes any range and first or last touch, from the URL.
  const asked = attributionWindow(
    {
      ...(typeof raw['from'] === 'string' ? { from: raw['from'] } : {}),
      ...(typeof raw['to'] === 'string' ? { to: raw['to'] } : {}),
      ...(typeof raw['touch'] === 'string' ? { touch: raw['touch'] } : {}),
    },
    new Date(),
  );

  const [attribution, promotions, recovery, campaigns] = await Promise.all([
    getAttributionReport(storeId, { from: asked.from, to: asked.to, touch: asked.touch }),
    getPromotionReport(storeId, window),
    getAbandonedCartReport(storeId, window),
    // Names for the CSV's campaign column.
    listCampaigns(storeId, { limit: 100, page: 1 }),
  ]);
  const campaignNames = campaigns.ok
    ? Object.fromEntries(campaigns.data.items.map((c) => [c.id, c.name]))
    : {};
  const range = `${asked.fromDay} – ${asked.toDay} (UTC days)`;

  return (
    <StoreSectionGuard storeId={storeId} id="marketing">
      <div className="space-y-4">
        <MarketingNav storeId={storeId} active="" />

        <Card>
          <CardHeader
            title="Revenue by channel"
            description={`${asked.touch === 'first' ? 'First' : 'Last'}-touch attribution, ${range}, from orders — not from a pixel. Revenue is in the store's default currency only.`}
            action={
              <div className="flex items-center gap-2">
                <Badge tone="neutral">{asked.touch} touch</Badge>
                {attribution.ok && (
                  <AttributionCsvButton report={attribution.data} campaignNames={campaignNames} />
                )}
              </div>
            }
          />
          <CardBody className="space-y-3">
            <AttributionControls
              search={Object.fromEntries(
                Object.entries(raw).filter((e): e is [string, string] => typeof e[1] === 'string'),
              )}
              fromDay={asked.fromDay}
              toDay={asked.toDay}
              touch={asked.touch}
            />
            {asked.problem !== null && (
              <p role="alert" className="text-warning text-sm">
                {asked.problem}
              </p>
            )}
            <p className="text-muted text-xs">
              The range applies to this report; the promotion and recovery tiles below show the last
              30 days.
            </p>
            {!attribution.ok ? (
              <ApiStatePanel
                status={attribution.status}
                error={attribution.error}
                what="attribution report"
                storeId={storeId}
                hint="Reports need any relation on this store (viewer)."
              />
            ) : attribution.data.items.length === 0 ? (
              <p className="text-muted text-sm">
                No orders in {range}, so there is nothing to attribute.
              </p>
            ) : (
              <table className="w-full text-sm">
                <caption className="sr-only">Revenue by source, medium and campaign</caption>
                <thead className="text-muted text-xs uppercase">
                  <tr className="border-line border-b">
                    <th className="py-2 text-left font-medium">Source</th>
                    <th className="py-2 text-left font-medium">Medium</th>
                    <th className="py-2 text-left font-medium">Campaign</th>
                    <th className="py-2 text-right font-medium">Orders</th>
                    <th className="py-2 text-right font-medium">Revenue</th>
                  </tr>
                </thead>
                <tbody className="divide-line divide-y">
                  {attribution.data.items.map((item, index) => (
                    <tr key={`${item.utm_source ?? 'none'}-${item.utm_medium ?? 'none'}-${index}`}>
                      <td className="py-2">{item.utm_source ?? '—'}</td>
                      <td className="py-2">{item.utm_medium ?? '—'}</td>
                      <td className="py-2">{item.utm_campaign ?? '—'}</td>
                      <td className="py-2 text-right font-mono tabular-nums">
                        {item.orders_count}
                      </td>
                      <td className="py-2 text-right font-mono tabular-nums">
                        {formatMoney(item.revenue.amount_minor, item.revenue.currency)}
                      </td>
                    </tr>
                  ))}
                </tbody>
                <tfoot>
                  <tr className="border-line border-t font-medium">
                    <td className="py-2" colSpan={3}>
                      Total
                    </td>
                    <td className="py-2 text-right font-mono tabular-nums">
                      {attribution.data.totals.orders_count}
                    </td>
                    <td className="py-2 text-right font-mono tabular-nums">
                      {formatMoney(
                        attribution.data.totals.revenue.amount_minor,
                        attribution.data.totals.revenue.currency,
                      )}
                    </td>
                  </tr>
                </tfoot>
              </table>
            )}
          </CardBody>
        </Card>

        <Card>
          <CardHeader
            title="Top promotions"
            description="Uses, discount given and the revenue of the orders that used each code."
          />
          <CardBody>
            {!promotions.ok ? (
              <ApiStatePanel
                status={promotions.status}
                error={promotions.error}
                what="promotion report"
                storeId={storeId}
              />
            ) : promotions.data.items.length === 0 ? (
              <p className="text-muted text-sm">No promotion was used in the last 30 days.</p>
            ) : (
              <table className="w-full text-sm">
                <caption className="sr-only">Promotions by use</caption>
                <thead className="text-muted text-xs uppercase">
                  <tr className="border-line border-b">
                    <th className="py-2 text-left font-medium">Code</th>
                    <th className="py-2 text-right font-medium">Uses</th>
                    <th className="py-2 text-right font-medium">Discount given</th>
                    <th className="py-2 text-right font-medium">Revenue</th>
                  </tr>
                </thead>
                <tbody className="divide-line divide-y">
                  {promotions.data.items.map((item) => (
                    <tr key={item.promotion_id}>
                      <td className="py-2 font-mono text-xs">{item.code ?? 'automatic'}</td>
                      <td className="py-2 text-right font-mono tabular-nums">{item.uses}</td>
                      <td className="py-2 text-right font-mono tabular-nums">
                        {formatMoney(
                          item.discount_given.amount_minor,
                          item.discount_given.currency,
                        )}
                      </td>
                      <td className="py-2 text-right font-mono tabular-nums">
                        {formatMoney(item.revenue.amount_minor, item.revenue.currency)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </CardBody>
        </Card>

        <Card>
          <CardHeader
            title="Abandoned-cart recovery"
            description="How many abandoned carts came back, and what that was worth, over the last 30 days."
          />
          <CardBody>
            {!recovery.ok ? (
              <ApiStatePanel
                status={recovery.status}
                error={recovery.error}
                what="abandoned-cart report"
                storeId={storeId}
                hint="Reports need any relation on this store (viewer)."
              />
            ) : (
              <>
                <dl className="grid grid-cols-2 gap-x-6 gap-y-3 text-sm md:grid-cols-4">
                  <div>
                    <dt className="text-muted text-xs uppercase">Abandoned</dt>
                    <dd className="font-mono text-lg tabular-nums">
                      {recovery.data.abandoned_count}
                    </dd>
                    <dd className="text-muted font-mono text-xs tabular-nums">
                      {formatMoney(
                        recovery.data.abandoned_value.amount_minor,
                        recovery.data.abandoned_value.currency,
                      )}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-muted text-xs uppercase">Links opened</dt>
                    <dd className="font-mono text-lg tabular-nums">
                      {recovery.data.redeemed_count}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-muted text-xs uppercase">Recovered</dt>
                    <dd className="font-mono text-lg tabular-nums">
                      {recovery.data.recovered_count}
                    </dd>
                    <dd className="text-muted font-mono text-xs tabular-nums">
                      {formatMoney(
                        recovery.data.recovered_value.amount_minor,
                        recovery.data.recovered_value.currency,
                      )}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-muted text-xs uppercase">Recovery rate</dt>
                    <dd className="font-mono text-lg tabular-nums">
                      {(recovery.data.recovery_rate * 100).toFixed(1)}%
                    </dd>
                  </div>
                </dl>
                <p className="text-muted mt-3 text-xs">
                  A cart counts once, however many times its link was opened. Recovered value is the
                  order total — what the customer actually paid after coming back — and a recovery
                  whose order was later cancelled counts in neither column.
                </p>
              </>
            )}
          </CardBody>
        </Card>
      </div>
    </StoreSectionGuard>
  );
}
