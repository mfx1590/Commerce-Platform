import { StoreSectionGuard } from '@/components/shell/section-guard';
import { InvalidFiltersPanel } from '@/components/states/state-panel';
import {
  invalidFiltersFailure,
  paramsFromRecord,
  readUnlessInvalid,
} from '@/lib/table/filter-rules';
import { Card, CardBody, CardHeader } from '@/components/ui/card';
import { parseTableQuery, toContractQuery } from '@/lib/table/query-state';
import { listFeeds } from '../_api';
import { MarketingNav } from '../section-nav';
import { FeedsTable } from './feeds-table';
import { FEED_FILTER_KEYS, FEED_FILTER_RULES, FEEDS_TABLE_DEFAULTS } from './feeds-table.config';

export const dynamic = 'force-dynamic';

export default async function FeedsPage({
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
    FEED_FILTER_KEYS,
    FEEDS_TABLE_DEFAULTS,
    [],
    FEED_FILTER_RULES,
  );
  const result = await readUnlessInvalid(query, () => listFeeds(storeId, toContractQuery(query)));

  return (
    <StoreSectionGuard storeId={storeId} id="marketing">
      <div className="space-y-4">
        <MarketingNav storeId={storeId} active="feeds" />
        <Card>
          <CardHeader
            title="Product feeds"
            description="What Google Merchant and Meta fetch. Publishing regenerates the file; the channel picks it up on its own schedule."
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
                <FeedsTable
                  storeId={storeId}
                  rows={result.ok ? result.data.items : []}
                  total={result.ok ? result.data.total : 0}
                  query={query}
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
