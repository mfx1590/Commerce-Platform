import Link from 'next/link';
import { HqSectionGuard } from '@/components/shell/section-guard';
import { ApiStatePanel, StatePanel } from '@/components/states/state-panel';
import { Card, CardBody, CardHeader } from '@/components/ui/card';
import { listStores } from '@/lib/api/admin';
import { MARKETING_PERMISSIONS } from '@/lib/marketing/permissions';
import { rulesAreExplicit } from '@/lib/marketing/segment-edit';
import { holds } from '@/lib/permissions/rules';
import { loadPrincipal } from '@/lib/principal';
import { deleteSegmentTemplateAction, updateSegmentTemplateAction } from '../../_actions';
import { getSegmentTemplate } from '../../_api';
import { TemplateWorkspace } from '../template-form';

export const dynamic = 'force-dynamic';

const back = (
  <Link href="/marketing/templates" className="text-muted text-sm">
    Back
  </Link>
);

/** The stores' default currencies, each once, or null when they were not all read. */
async function defaultCurrencies(): Promise<string[] | null> {
  const found = new Set<string>();
  for (let page = 1; page <= 10; page += 1) {
    const read = await listStores({ page, limit: 100 });
    if (!read.ok) return null;
    for (const store of read.data.items) found.add(store.default_currency);
    if (page * 100 >= read.data.total) return [...found].sort();
  }
  return null;
}

/**
 * One segment template (#870 item 6, D3). Owners edit and delete; other HQ roles read it. A stored
 * "Total spent" row is shown in each store's default currency, because its number has none.
 */
export default async function TemplatePage({
  params,
}: {
  params: Promise<{ templateId: string }>;
}) {
  const { templateId } = await params;
  const [result, principal] = await Promise.all([getSegmentTemplate(templateId), loadPrincipal()]);
  if (!result.ok) {
    return (
      <HqSectionGuard id="marketing">
        <ApiStatePanel
          status={result.status}
          error={result.error}
          what="segment template"
          backHref="/marketing/templates"
          backLabel="Back to templates"
        />
      </HqSectionGuard>
    );
  }
  const template = result.data;
  const rules = template.rules;
  if (!rulesAreExplicit(rules)) {
    return (
      <HqSectionGuard id="marketing">
        <StatePanel
          title={template.name}
          description="This template’s stored rules could not be read, so it cannot be shown or edited here."
          action={back}
        />
      </HqSectionGuard>
    );
  }
  const hasAmount = rules.all.some((group) =>
    group.any.some((row) => row.field === 'total_spent_minor'),
  );
  const currencies = hasAmount ? await defaultCurrencies() : null;
  const canWrite =
    principal.ok && holds(principal.data, MARKETING_PERMISSIONS.updateSegmentTemplate, '');

  return (
    <HqSectionGuard id="marketing">
      <Card>
        <CardHeader
          title={template.name}
          description={template.description ?? 'No description.'}
          action={back}
        />
        <CardBody className="space-y-4">
          {!canWrite && (
            <p className="text-muted text-sm">
              You can read this template. Changing it needs the owner role on the organization.
            </p>
          )}
          <TemplateWorkspace
            template={template}
            rules={rules}
            canWrite={canWrite}
            currencies={currencies}
            update={updateSegmentTemplateAction.bind(null, templateId, template.updated_at)}
            remove={deleteSegmentTemplateAction.bind(null, templateId)}
          />
        </CardBody>
      </Card>
    </HqSectionGuard>
  );
}
