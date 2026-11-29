import { StoreSectionGuard } from '@/components/shell/section-guard';
import { ApiStatePanel } from '@/components/states/state-panel';
import { Card, CardBody, CardHeader } from '@/components/ui/card';
import { getMe } from '@/lib/api/admin';
import {
  deleteSegmentAction,
  materializeSegmentAction,
  previewSegmentAction,
  updateSegmentAction,
} from '../../_actions';
import { getSegment } from '../../_api';
import { MarketingNav } from '../../section-nav';
import { DeleteSegment, RefreshSegment, SegmentEditor } from './segment-editor';

export const dynamic = 'force-dynamic';

/**
 * One segment: its name, description and rules (edited together, guarded against a stale save), a
 * live count, the refresh (count before → after) and delete (#870 item 6, D2). Only counts are
 * shown — never who the members are.
 *
 * Editing needs `store_admin` and the server enforces it; the relations from `GET /admin/me` only decide
 * whether the Save button is offered. A principal who edits anyway gets the refusal panel, which is more
 * useful than a silently missing button.
 */
export default async function SegmentDetailPage({
  params,
}: {
  params: Promise<{ storeId: string; segmentId: string }>;
}) {
  const { storeId, segmentId } = await params;
  const [result, me] = await Promise.all([getSegment(storeId, segmentId), getMe()]);

  if (!result.ok) {
    return (
      <StoreSectionGuard storeId={storeId} id="marketing">
        <div className="space-y-4">
          <MarketingNav storeId={storeId} active="segments" />
          <ApiStatePanel
            status={result.status}
            error={result.error}
            what="segment"
            storeId={storeId}
            backHref={`/${storeId}/marketing/segments`}
            backLabel="Back to segments"
          />
        </div>
      </StoreSectionGuard>
    );
  }

  const segment = result.data;
  const relations = me.ok
    ? (me.data.stores.find((store) => store.store_id === storeId)?.relations ?? [])
    : [];
  const canWrite = relations.includes('store_admin') || relations.includes('owner');

  // Bound on the server — an arrow wrapper does not cross the boundary (global gotcha).
  const preview = previewSegmentAction.bind(null, storeId, segmentId);
  // Before #870 item 6 (D2) the page passed an inline async arrow here, which is not a server
  // action and cannot cross to a client component. Bound actions only, now.
  const update = updateSegmentAction.bind(null, storeId, segmentId, segment.updated_at);
  const refresh = materializeSegmentAction.bind(null, storeId, segmentId);
  const remove = deleteSegmentAction.bind(null, storeId, segmentId);

  return (
    <StoreSectionGuard storeId={storeId} id="marketing">
      <div className="space-y-4">
        <MarketingNav storeId={storeId} active="segments" />
        <Card>
          <CardHeader
            title={segment.name}
            description={segment.description ?? 'No description.'}
            action={
              <span className="text-muted text-xs">
                <span className="font-mono tabular-nums">{segment.materialised_count}</span> members
                {segment.last_materialised_at === null
                  ? ' · never refreshed'
                  : ` · refreshed ${segment.last_materialised_at.slice(0, 10)}`}
              </span>
            }
          />
          <CardBody className="space-y-4">
            {canWrite && (
              <div className="border-line flex flex-wrap items-start justify-between gap-3 border-b pb-3">
                <RefreshSegment refresh={refresh} />
                <DeleteSegment name={segment.name} storeId={storeId} remove={remove} />
              </div>
            )}
            <SegmentEditor
              segment={segment}
              canWrite={canWrite}
              preview={preview}
              update={update}
            />
          </CardBody>
        </Card>
      </div>
    </StoreSectionGuard>
  );
}
