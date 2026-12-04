import Link from 'next/link';
import { StoreSectionGuard } from '@/components/shell/section-guard';
import { Card, CardBody, CardHeader } from '@/components/ui/card';
import { getStore } from '@/lib/api/admin';
import { createSegmentAction } from '../../_actions';
import { MarketingNav } from '../../section-nav';
import { NewSegmentForm } from './new-segment-form';

export const dynamic = 'force-dynamic';

/** A new segment (#870 item 6, D2): name, description, rules. Creating needs store_admin. */
export default async function NewSegmentPage({ params }: { params: Promise<{ storeId: string }> }) {
  const { storeId } = await params;
  const store = await getStore(storeId);
  const create = createSegmentAction.bind(null, storeId);
  return (
    <StoreSectionGuard storeId={storeId} id="marketing">
      <div className="space-y-4">
        <MarketingNav storeId={storeId} active="segments" />
        <Card>
          <CardHeader
            title="New segment"
            description="Creating needs store_admin. The members are counted and refreshed once it exists."
            action={
              <Link href={`/${storeId}/marketing/segments`} className="text-muted text-sm">
                Back
              </Link>
            }
          />
          <CardBody>
            <NewSegmentForm
              storeId={storeId}
              currency={store.ok ? store.data.default_currency : null}
              create={create}
            />
          </CardBody>
        </Card>
      </div>
    </StoreSectionGuard>
  );
}
