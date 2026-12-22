import Link from 'next/link';
import { InvalidFiltersPanel } from '@/components/states/state-panel';
import {
  invalidFiltersFailure,
  paramsFromRecord,
  readUnlessInvalid,
} from '@/lib/table/filter-rules';
import { StoreSectionGuard } from '@/components/shell/section-guard';
import { Button } from '@/components/ui/button';
import { Card, CardBody, CardHeader } from '@/components/ui/card';
import { parseTableQuery, toContractQuery } from '@/lib/table/query-state';
import { MARKETING_PERMISSIONS } from '@/lib/marketing/permissions';
import { holds } from '@/lib/permissions/rules';
import { loadPrincipal } from '@/lib/principal';
import { listCampaigns } from '../_api';
import { MarketingNav } from '../section-nav';
import { CampaignsTable } from './campaigns-table';
import {
  CAMPAIGN_FILTER_KEYS,
  CAMPAIGN_FILTER_RULES,
  CAMPAIGNS_SORTABLE_COLUMNS,
  CAMPAIGNS_TABLE_DEFAULTS,
} from './campaigns-table.config';

export const dynamic = 'force-dynamic';

/** The campaign list: `listCampaigns` with the contract's own filters and sort. */
export default async function CampaignsPage({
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
    CAMPAIGN_FILTER_KEYS,
    CAMPAIGNS_TABLE_DEFAULTS,
    CAMPAIGNS_SORTABLE_COLUMNS,
    CAMPAIGN_FILTER_RULES,
  );
  const [result, principal] = await Promise.all([
    readUnlessInvalid(query, () =>
      listCampaigns(storeId, toContractQuery(query, { sortable: true })),
    ),
    loadPrincipal(),
  ]);
  const canAdmin =
    principal.ok && holds(principal.data, MARKETING_PERMISSIONS.launchCampaign, storeId);

  return (
    <StoreSectionGuard storeId={storeId} id="marketing">
      <div className="space-y-4">
        <MarketingNav storeId={storeId} active="campaigns" />
        <Card>
          <CardHeader
            title="Campaigns"
            description="Reading needs store_staff; creating, editing, launching, ending and deleting need store_admin. Spend is not reported by the API: the budget is the planned one."
            action={
              <Link href={`/${storeId}/marketing/campaigns/new`}>
                <Button size="sm">New campaign</Button>
              </Link>
            }
          />
          <CardBody>
            {/* A filter that can't be used: only the refusal and Clear filters, no export, search, bulk or paging
              that would act on the wider list (#1040 review). */}
            {(query.invalidFilters ?? []).length > 0 ? (
              <InvalidFiltersPanel
                error={invalidFiltersFailure(query.invalidFilters ?? []).error}
              />
            ) : (
              <>
                <CampaignsTable
                  storeId={storeId}
                  canAdmin={canAdmin}
                  rows={result.ok ? result.data.items : []}
                  total={result.ok ? result.data.total : 0}
                  query={query}
                  emptyAction={
                    <Link href={`/${storeId}/marketing/campaigns/new`}>
                      <Button>Create the first campaign</Button>
                    </Link>
                  }
                  error={result.ok ? undefined : { status: result.status, error: result.error }}
                />
              </>
            )}
          </CardBody>
        </Card>
      </div>
    </StoreSectionGuard>
  );
}
