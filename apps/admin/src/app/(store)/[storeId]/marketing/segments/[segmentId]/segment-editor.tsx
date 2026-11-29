'use client';

import { useRouter } from 'next/navigation';
import { useState, useTransition } from 'react';
import { ActionRefusal } from '@/components/states/action-refusal';
import { Button } from '@/components/ui/button';
import type { AdminComponents } from '@/lib/api/admin-client';
import type { ActionRefusalInfo, ActionResult } from '@/lib/forms/action-result';
import {
  describeRefresh,
  segmentNameMatches,
  type RefreshResult,
} from '@/lib/marketing/segment-edit';
import { toDraft, type SegmentRules } from '../_rules';
import { RuleBuilder } from '../rule-builder';

type Segment = AdminComponents['Segment'];
type SegmentBody = Pick<AdminComponents['SegmentInput'], 'name' | 'description' | 'rules'>;

const control = 'border-line bg-surface h-9 rounded-md border px-2 text-sm';

interface Failure {
  message: string | null;
  fields: Record<string, string>;
  refusal?: ActionRefusalInfo | undefined;
}

/**
 * One segment's editor (#870 wave 1 item 6, D2): name, description and rules saved together, from
 * their current values, with the `updated_at` the page was rendered with (bound on the server):
 * a segment changed in between saves nothing. The rules can be counted before saving (writes
 * nothing). Only counts are ever shown — never who the members are.
 */
export function SegmentEditor({
  segment,
  canWrite,
  preview,
  update,
}: {
  segment: Segment;
  canWrite: boolean;
  preview: (rules: SegmentRules) => Promise<ActionResult<{ count: number }>>;
  update: (body: SegmentBody) => Promise<ActionResult<Segment>>;
}) {
  const router = useRouter();
  const [name, setName] = useState(segment.name);
  const [description, setDescription] = useState(segment.description ?? '');
  const nameProblem = name.trim() === '' ? 'A name is needed.' : null;

  return (
    <div className="space-y-4">
      {canWrite && (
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
            {nameProblem !== null && (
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
      )}
      <RuleBuilder
        initial={toDraft(segment.rules)}
        canEdit={canWrite}
        preview={preview}
        {...(canWrite
          ? {
              save: async (rules: SegmentRules) => {
                if (nameProblem !== null) {
                  return { status: 'error' as const, formError: nameProblem };
                }
                const result = await update({
                  name: name.trim(),
                  description: description.trim() === '' ? null : description.trim(),
                  rules,
                });
                if (result.status === 'success') router.refresh();
                return result;
              },
            }
          : {})}
      />
    </div>
  );
}

/** Refresh the members: the count before and after; who joined or left is not reported. */
export function RefreshSegment({
  refresh,
}: {
  refresh: () => Promise<ActionResult<RefreshResult>>;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [said, setSaid] = useState<string | null>(null);
  const [failure, setFailure] = useState<Failure | null>(null);
  return (
    <div className="flex flex-wrap items-center gap-2 text-sm">
      <Button
        size="sm"
        variant="secondary"
        disabled={pending}
        onClick={() => {
          setSaid(null);
          setFailure(null);
          startTransition(async () => {
            const result = await refresh();
            if (result.status === 'success') {
              setSaid(
                `Refreshed: ${describeRefresh(result.data)}. Who joined or left is not reported.`,
              );
              router.refresh();
              return;
            }
            setFailure({ message: result.formError, fields: {}, refusal: result.refusal });
          });
        }}
      >
        {pending ? 'Refreshing…' : 'Refresh members'}
      </Button>
      {said !== null && (
        <span role="status" className="text-sm">
          {said}
        </span>
      )}
      <ActionRefusal refusal={failure?.refusal} message={failure?.message ?? null} />
    </div>
  );
}

/** Delete a segment and its members after its name is typed; a live campaign's segment is refused. */
export function DeleteSegment({
  name,
  storeId,
  remove,
}: {
  name: string;
  storeId: string;
  remove: (typedName: string) => Promise<ActionResult<null>>;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [asking, setAsking] = useState(false);
  const [typed, setTyped] = useState('');
  const [failure, setFailure] = useState<Failure | null>(null);
  if (!asking) {
    return (
      <Button size="sm" variant="secondary" onClick={() => setAsking(true)}>
        Delete segment…
      </Button>
    );
  }
  return (
    <div
      role="alertdialog"
      aria-label="Delete this segment?"
      className="border-danger/30 bg-danger/5 space-y-2 rounded-md border p-3 text-sm"
    >
      <p>
        Delete <strong>{name}</strong> and its member list? This cannot be undone. Type its name to
        confirm.
      </p>
      <input
        aria-label="Type the segment name to confirm"
        value={typed}
        onChange={(e) => setTyped(e.currentTarget.value)}
        className={control}
      />
      <div className="flex gap-2">
        <Button
          size="sm"
          disabled={pending || !segmentNameMatches(typed, name)}
          onClick={() => {
            setFailure(null);
            startTransition(async () => {
              const result = await remove(typed);
              if (result.status === 'success') {
                router.push(`/${storeId}/marketing/segments`);
                return;
              }
              setFailure({
                message: result.formError,
                fields: { ...result.fieldErrors },
                refusal: result.refusal,
              });
            });
          }}
        >
          {pending ? 'Deleting…' : 'Delete segment'}
        </Button>
        <Button size="sm" variant="secondary" disabled={pending} onClick={() => setAsking(false)}>
          Cancel
        </Button>
      </div>
      <ActionRefusal
        refusal={failure?.refusal}
        message={failure?.fields['confirm'] ?? failure?.message ?? null}
      />
    </div>
  );
}
