import Link from 'next/link';
import { HqSectionGuard } from '@/components/shell/section-guard';
import { ForbiddenPanel, requiresRelation } from '@/components/states/state-panel';
import { Card, CardBody, CardHeader } from '@/components/ui/card';
import { MARKETING_PERMISSIONS } from '@/lib/marketing/permissions';
import { holds } from '@/lib/permissions/rules';
import { loadPrincipal } from '@/lib/principal';
import { createSegmentTemplateAction } from '../../_actions';
import { NewTemplateForm } from '../template-form';

export const dynamic = 'force-dynamic';

/** A new segment template (#870 item 6, D3): owner on organization:hq. */
export default async function NewTemplatePage() {
  const principal = await loadPrincipal();
  // A failed principal is the guard's to say; a principal without the role is refused here.
  const refused =
    principal.ok && !holds(principal.data, MARKETING_PERMISSIONS.createSegmentTemplate, '');
  return (
    <HqSectionGuard id="marketing">
      {refused ? (
        <ForbiddenPanel error={requiresRelation('owner', 'organization:hq')} />
      ) : (
        <Card>
          <CardHeader
            title="New segment template"
            description="A rule set any store can copy into a segment of its own."
            action={
              <Link href="/marketing/templates" className="text-muted text-sm">
                Back
              </Link>
            }
          />
          <CardBody>
            <NewTemplateForm create={createSegmentTemplateAction} />
          </CardBody>
        </Card>
      )}
    </HqSectionGuard>
  );
}
