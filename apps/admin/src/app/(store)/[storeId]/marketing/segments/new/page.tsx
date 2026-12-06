import Link from 'next/link';
import type { ReactNode } from 'react';
import { getSegmentTemplate, listSegmentTemplates } from '@/app/(hq)/marketing/_api';
import { StoreSectionGuard } from '@/components/shell/section-guard';
import { ApiStatePanel } from '@/components/states/state-panel';
import { Card, CardBody, CardHeader } from '@/components/ui/card';
import { getStore, listCustomerGroups } from '@/lib/api/admin';
import { UUID } from '@/lib/marketing/action-helpers';
import { rulesAreExplicit } from '@/lib/marketing/segment-edit';
import { holds } from '@/lib/permissions/rules';
import { loadPrincipal } from '@/lib/principal';
import { createSegmentAction, createSegmentFromTemplateAction } from '../../_actions';
import { MarketingNav } from '../../section-nav';
import { toDraft } from '../_rules';
import { hasGroupRow, summariseTemplate } from '../_template';
import { FromTemplate } from './from-template';
import { NewSegmentForm } from './new-segment-form';

export const dynamic = 'force-dynamic';

/** `listSegmentTemplates` / `getSegmentTemplate`: any role on the organization. */
const READ_TEMPLATES = { relation: 'viewer', object: 'organization' } as const;

/**
 * A new segment (#870 item 6): name, description and rules (D2), straight from an HQ template
 * (`?template=`, D3), or from a template's rules changed first (`?from=`). Needs store_admin.
 */
export default async function NewSegmentPage({
  params,
  searchParams,
}: {
  params: Promise<{ storeId: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { storeId } = await params;
  const raw = await searchParams;
  const idOf = (key: string): string | null => {
    const value = raw[key];
    return typeof value === 'string' && UUID.test(value) ? value : null;
  };
  const templateId = idOf('template');
  const fromId = idOf('from');
  const [store, principal] = await Promise.all([getStore(storeId), loadPrincipal()]);
  const currency = store.ok ? store.data.default_currency : null;
  const canReadTemplates = principal.ok && holds(principal.data, READ_TEMPLATES, '');

  const chosen =
    canReadTemplates && (templateId ?? fromId) !== null
      ? await getSegmentTemplate((templateId ?? fromId)!)
      : null;

  let title = 'New segment';
  let description =
    'Creating needs store_admin. The members are counted and refreshed once it exists.';
  let body: ReactNode;
  if (chosen !== null && !chosen.ok) {
    body = <ApiStatePanel status={chosen.status} error={chosen.error} what="segment template" />;
  } else if (chosen !== null && templateId !== null) {
    const template = chosen.data;
    const groups = hasGroupRow(template.rules) ? await listCustomerGroups(storeId) : null;
    title = `New segment from “${template.name}”`;
    description =
      'The segment copies the template’s rules now. A later change of the template does not reach it.';
    body = (
      <FromTemplate
        key={template.updated_at}
        storeId={storeId}
        template={{
          id: template.id,
          name: template.name,
          description: template.description ?? null,
        }}
        summary={summariseTemplate(
          template.rules,
          currency,
          groups === null || !groups.ok ? null : groups.data.items,
        )}
        create={createSegmentFromTemplateAction.bind(
          null,
          storeId,
          template.id,
          template.updated_at,
        )}
      />
    );
  } else if (chosen !== null && !rulesAreExplicit(chosen.data.rules)) {
    // An empty form would be "every customer", which is not what this template says.
    body = (
      <p className="text-sm">This template’s rules could not be read, so nothing is prefilled.</p>
    );
  } else {
    body = (
      <NewSegmentForm
        // "Back" from a prefilled form leads to the empty one: same component, new values.
        key={chosen === null ? 'blank' : chosen.data.id}
        storeId={storeId}
        currency={currency}
        create={createSegmentAction.bind(null, storeId)}
        {...(chosen === null
          ? {}
          : {
              prefill: {
                templateName: chosen.data.name,
                description: chosen.data.description ?? null,
                groups: toDraft(chosen.data.rules, currency),
              },
            })}
      />
    );
  }

  return (
    <StoreSectionGuard storeId={storeId} id="marketing">
      <div className="space-y-4">
        <MarketingNav storeId={storeId} active="segments" />
        {chosen === null && <TemplatePicker storeId={storeId} canRead={canReadTemplates} />}
        <Card>
          <CardHeader
            title={title}
            description={description}
            action={
              <Link
                href={
                  chosen === null
                    ? `/${storeId}/marketing/segments`
                    : `/${storeId}/marketing/segments/new`
                }
                className="text-muted text-sm"
              >
                Back
              </Link>
            }
          />
          <CardBody>{body}</CardBody>
        </Card>
      </div>
    </StoreSectionGuard>
  );
}

/** The HQ templates to start from, or why this person sees none (#993). */
async function TemplatePicker({ storeId, canRead }: { storeId: string; canRead: boolean }) {
  const templates = canRead ? await listSegmentTemplates({ page: 1, limit: 100 }) : null;
  return (
    <Card>
      <CardHeader
        title="Start from a template"
        description="Rule sets kept by HQ for every store."
      />
      <CardBody className="text-sm">
        {templates === null ? (
          <p className="text-muted">
            None are listed for you: reading HQ’s templates needs a role on the organization, and
            yours is on the store only. Create the segment below, or ask someone with an HQ role.
          </p>
        ) : !templates.ok ? (
          <ApiStatePanel
            status={templates.status}
            error={templates.error}
            what="segment templates"
          />
        ) : templates.data.items.length === 0 ? (
          <p className="text-muted">HQ has no templates yet.</p>
        ) : (
          <>
            <ul className="max-h-64 space-y-1 overflow-y-auto">
              {templates.data.items.map((template) => (
                <li key={template.id}>
                  <Link
                    href={`/${storeId}/marketing/segments/new?template=${template.id}`}
                    className="text-accent hover:underline"
                  >
                    {template.name}
                  </Link>
                  <span className="text-muted ml-2 text-xs">{template.description ?? ''}</span>
                </li>
              ))}
            </ul>
            {templates.data.total > templates.data.items.length && (
              <p className="text-muted mt-2 text-xs">
                The {templates.data.items.length} newest of {templates.data.total} are listed.
              </p>
            )}
          </>
        )}
      </CardBody>
    </Card>
  );
}
