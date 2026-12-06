'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';
import type { AdminComponents } from '@/lib/api/admin-client';
import type { ActionResult } from '@/lib/forms/action-result';
import { emptyDraft, type DraftGroup, type SegmentRules, type StoreCurrency } from '../_rules';
import { RuleBuilder } from '../rule-builder';

const control = 'border-line bg-surface h-9 rounded-md border px-2 text-sm';

/**
 * Name, description and rules of a new segment. The API counts customers only for a segment that
 * exists (`previewSegment` takes its id), so the count is offered on the segment's page after
 * creating — said here instead of a count that cannot be taken.
 */
export function NewSegmentForm({
  storeId,
  currency,
  create,
  prefill,
}: {
  storeId: string;
  /** The rows of an HQ template, to change before creating. The segment is an ordinary one. */
  prefill?: { templateName: string; description: string | null; groups: DraftGroup[] };
  /** The store's default currency; null = the store could not be read. */
  currency: StoreCurrency;
  create: (
    body: AdminComponents['SegmentInput'],
  ) => Promise<ActionResult<AdminComponents['Segment']>>;
}) {
  const router = useRouter();
  const [name, setName] = useState(prefill?.templateName ?? '');
  const [description, setDescription] = useState(prefill?.description ?? '');
  const nameProblem = name.trim() === '' ? 'A name is needed.' : null;
  return (
    <div className="space-y-4">
      {prefill !== undefined && (
        <p className="text-sm">
          These are the rules of the template <strong>{prefill.templateName}</strong>, to change
          here first. The segment is created as your own: it is not recorded as made from the
          template.
        </p>
      )}
      <div className="grid gap-4 md:grid-cols-2">
        <div className="flex flex-col gap-1 text-sm">
          <label className="flex flex-col gap-1">
            <span>Name</span>
            <input
              value={name}
              onChange={(e) => setName(e.currentTarget.value)}
              className={control}
            />
          </label>
          {nameProblem !== null && name !== '' && (
            <span role="alert" className="text-danger text-xs">
              {nameProblem}
            </span>
          )}
        </div>
        <label className="flex flex-col gap-1 text-sm">
          <span>Description</span>
          <input
            value={description}
            onChange={(e) => setDescription(e.currentTarget.value)}
            className={control}
          />
        </label>
      </div>
      <RuleBuilder
        initial={prefill?.groups ?? emptyDraft()}
        currency={currency}
        canEdit
        saveLabel="Create segment"
        countUnavailable="The customers are counted on the segment's page once it is created."
        preview={async () => ({ status: 'error' })}
        save={async (rules: SegmentRules) => {
          if (nameProblem !== null) return { status: 'error' as const, formError: nameProblem };
          const result = await create({
            name: name.trim(),
            description: description.trim() === '' ? null : description.trim(),
            rules,
          });
          if (result.status === 'success')
            router.push(`/${storeId}/marketing/segments/${result.data.id}`);
          return result;
        }}
      />
    </div>
  );
}
