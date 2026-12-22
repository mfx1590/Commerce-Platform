import { StoreSectionGuard } from '@/components/shell/section-guard';
import { paramsFromRecord, readUnlessInvalid } from '@/lib/table/filter-rules';
import { Card, CardBody, CardHeader } from '@/components/ui/card';
import { parseTableQuery, toContractQuery } from '@/lib/table/query-state';
import Link from 'next/link';
import { Button } from '@/components/ui/button';
import { MARKETING_PERMISSIONS } from '@/lib/marketing/permissions';
import { holds } from '@/lib/permissions/rules';
import { loadPrincipal } from '@/lib/principal';
import { listSegments } from '../_api';
import { MarketingNav } from '../section-nav';
import { SegmentsTable } from './segments-table';
import {
  SEGMENT_FILTER_KEYS,
  SEGMENT_FILTER_RULES,
  SEGMENTS_SORTABLE_COLUMNS,
  SEGMENTS_TABLE_DEFAULTS,
} from './segments-table.config';

export const dynamic = 'force-dynamic';

export default async function SegmentsPage({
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
    SEGMENT_FILTER_KEYS,
    SEGMENTS_TABLE_DEFAULTS,
    SEGMENTS_SORTABLE_COLUMNS,
    SEGMENT_FILTER_RULES,
  );
  const [result, principal] = await Promise.all([
    readUnlessInvalid(query, () =>
      listSegments(storeId, toContractQuery(query, { sortable: true })),
    ),
    loadPrincipal(),
  ]);
  const canAdmin =
    principal.ok && holds(principal.data, MARKETING_PERMISSIONS.createSegment, storeId);

  return (
    <StoreSectionGuard storeId={storeId} id="marketing">
      <div className="space-y-4">
        <MarketingNav storeId={storeId} active="segments" />
        <Card>
          <CardHeader
            title="Segments"
            description="Who a campaign reaches. Members are refreshed on demand, not continuously; only counts are shown. The API sorts segments but has no filters."
            action={
              canAdmin ? (
                <Link href={`/${storeId}/marketing/segments/new`}>
                  <Button size="sm">New segment</Button>
                </Link>
              ) : undefined
            }
          />
          <CardBody>
            <SegmentsTable
              storeId={storeId}
              canAdmin={canAdmin}
              rows={result.ok ? result.data.items : []}
              total={result.ok ? result.data.total : 0}
              query={query}
              error={result.ok ? undefined : { status: result.status, error: result.error }}
            />
          </CardBody>
        </Card>
      </div>
    </StoreSectionGuard>
  );
}
