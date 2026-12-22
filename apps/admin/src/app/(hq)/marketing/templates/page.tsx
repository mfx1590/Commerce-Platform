import Link from 'next/link';
import { paramsFromRecord, readUnlessInvalid } from '@/lib/table/filter-rules';
import { HqSectionGuard } from '@/components/shell/section-guard';
import { Button } from '@/components/ui/button';
import { Card, CardBody, CardHeader } from '@/components/ui/card';
import { MARKETING_PERMISSIONS } from '@/lib/marketing/permissions';
import { holds } from '@/lib/permissions/rules';
import { loadPrincipal } from '@/lib/principal';
import { parseTableQuery, toContractQuery } from '@/lib/table/query-state';
import { listSegmentTemplates } from '../_api';
import { TemplatesTable } from './templates-table';

export const dynamic = 'force-dynamic';

/** Every segment template of the organization (#870 item 6, D3). Owners write, other HQ roles read. */
export default async function TemplatesPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const raw = await searchParams;
  // Every value kept: a filter given twice is named, not dropped (#1040 review).
  const params = paramsFromRecord(raw);
  const query = parseTableQuery(params, [], { sort: null, order: 'desc' }, [], {});
  const [result, principal] = await Promise.all([
    readUnlessInvalid(query, () => listSegmentTemplates(toContractQuery(query))),
    loadPrincipal(),
  ]);
  const canWrite =
    principal.ok && holds(principal.data, MARKETING_PERMISSIONS.createSegmentTemplate, '');
  const newTemplate = canWrite ? (
    <Link href="/marketing/templates/new">
      <Button size="sm">New template</Button>
    </Link>
  ) : undefined;

  return (
    <HqSectionGuard id="marketing">
      <Card>
        <CardHeader
          title="Segment templates"
          description="Rule sets any store can copy into a segment. A segment keeps the rules it was created with: changing or deleting a template never changes it. Newest first; writing needs the owner role."
          action={
            <div className="flex items-center gap-3">
              <Link href="/marketing" className="text-muted text-sm">
                Back
              </Link>
              {newTemplate}
            </div>
          }
        />
        <CardBody>
          <TemplatesTable
            rows={result.ok ? result.data.items : []}
            total={result.ok ? result.data.total : 0}
            query={query}
            emptyAction={newTemplate}
            error={result.ok ? undefined : { status: result.status, error: result.error }}
          />
        </CardBody>
      </Card>
    </HqSectionGuard>
  );
}
