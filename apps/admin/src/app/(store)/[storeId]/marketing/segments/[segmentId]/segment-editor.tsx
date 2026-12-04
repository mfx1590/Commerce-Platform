'use client';

import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState, useTransition } from 'react';
import { ActionRefusal } from '@/components/states/action-refusal';
import { Button } from '@/components/ui/button';
import type { AdminComponents } from '@/lib/api/admin-client';
import type { ActionRefusalInfo, ActionResult } from '@/lib/forms/action-result';
import {
  describeRefresh,
  segmentNameMatches,
  type RefreshResult,
} from '@/lib/marketing/segment-edit';
import { DISCARDED_MESSAGE, useEditNotice } from '@/lib/marketing/use-edit-notice';
import { toDraft, type DraftGroup, type SegmentRules, type StoreCurrency } from '../_rules';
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
 * One segment's screen: refresh and delete (store_admin), and the editor. It knows whether the form
 * is dirty, because a refresh runs the SAVED rules (#976 review): with unsaved changes it would
 * count customers for rules nobody sees, so it waits for the save.
 *
 * The editor is remounted on every new `updated_at` (as #675 does for the product form). `update`
 * is bound to the `updated_at` of the page as it is NOW; if the form kept its values across a
 * refresh of the page, old values would travel with the new `updated_at`, past the stale check.
 * What was said ("Saved.", "120 → 134 members", "your changes were dropped") lives out here, so it
 * survives the remount.
 */
export function SegmentWorkspace({
  segment,
  storeId,
  canWrite,
  currency,
  preview,
  update,
  refresh,
  remove,
}: {
  segment: Segment;
  storeId: string;
  canWrite: boolean;
  /** The store's default currency; null = the store could not be read. */
  currency: StoreCurrency;
  preview: (rules: SegmentRules) => Promise<ActionResult<{ count: number }>>;
  update: (body: SegmentBody) => Promise<ActionResult<Segment>>;
  refresh: () => Promise<ActionResult<RefreshResult>>;
  remove: (typedName: string) => Promise<ActionResult<null>>;
}) {
  const notice = useEditNotice(segment.updated_at);
  return (
    <div className="space-y-4">
      {canWrite && (
        <div className="border-line flex flex-wrap items-start justify-between gap-3 border-b pb-3">
          <RefreshSegment
            refresh={refresh}
            dirty={notice.dirty}
            // "The members change at the next refresh" is over once it has run.
            onRefreshed={() => notice.setSaved(false)}
          />
          <DeleteSegment name={segment.name} storeId={storeId} remove={remove} />
        </div>
      )}
      {notice.discarded && (
        <p role="alert" className="text-danger text-sm">
          {DISCARDED_MESSAGE}
        </p>
      )}
      <SegmentEditor
        key={segment.updated_at}
        segment={segment}
        canWrite={canWrite}
        currency={currency}
        preview={preview}
        update={update}
        onDirty={notice.setDirty}
        onEdited={notice.edited}
        onSaved={notice.setSaved}
      />
      {notice.saved && (
        <p role="status" className="text-success text-sm">
          Saved. The members change at the next refresh.
        </p>
      )}
    </div>
  );
}

/**
 * One segment's editor (#870 wave 1 item 6, D2): name, description and rules saved together, from
 * their current values, with the `updated_at` the page was rendered with (bound on the server):
 * a segment changed in between saves nothing. The rules can be counted before saving (writes
 * nothing). Only counts are ever shown — never who the members are.
 */
function SegmentEditor({
  segment,
  canWrite,
  currency,
  preview,
  update,
  onDirty,
  onEdited,
  onSaved,
}: {
  segment: Segment;
  canWrite: boolean;
  currency: StoreCurrency;
  onDirty: (dirty: boolean) => void;
  onEdited: () => void;
  /** False when the form was edited again while the save was running: those edits are not saved. */
  onSaved: (clean: boolean) => void;
  preview: (rules: SegmentRules) => Promise<ActionResult<{ count: number }>>;
  update: (body: SegmentBody) => Promise<ActionResult<Segment>>;
}) {
  const router = useRouter();
  const [name, setName] = useState(segment.name);
  const [description, setDescription] = useState(segment.description ?? '');
  const [initial] = useState(() => toDraft(segment.rules, currency));
  const [groups, setGroups] = useState<readonly DraftGroup[]>(initial);
  const nameProblem = name.trim() === '' ? 'A name is needed.' : null;
  const edits = useRef(0);
  function edited(): void {
    edits.current += 1;
    onEdited();
  }
  const dirty =
    name !== segment.name ||
    description !== (segment.description ?? '') ||
    JSON.stringify(groups) !== JSON.stringify(initial);
  useEffect(() => onDirty(dirty), [dirty, onDirty]);

  return (
    <div className="space-y-4">
      {canWrite && (
        <div className="grid gap-4 md:grid-cols-2">
          <div className="flex flex-col gap-1 text-sm">
            <label className="flex flex-col gap-1">
              <span>Name</span>
              <input
                value={name}
                onChange={(e) => {
                  setName(e.currentTarget.value);
                  edited();
                }}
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
              onChange={(e) => {
                setDescription(e.currentTarget.value);
                edited();
              }}
              className={control}
            />
          </label>
        </div>
      )}
      <RuleBuilder
        initial={initial}
        currency={currency}
        onEdit={(next) => {
          setGroups(next);
          edited();
        }}
        canEdit={canWrite}
        preview={preview}
        {...(canWrite
          ? {
              save: async (rules: SegmentRules) => {
                if (nameProblem !== null) {
                  return { status: 'error' as const, formError: nameProblem };
                }
                const at = edits.current;
                const result = await update({
                  name: name.trim(),
                  description: description.trim() === '' ? null : description.trim(),
                  rules,
                });
                if (result.status === 'success') {
                  onSaved(edits.current === at);
                  router.refresh();
                }
                return result;
              },
            }
          : {})}
      />
    </div>
  );
}

/**
 * Refresh the members from the SAVED rules: the count before and after; who joined or left is not
 * reported. Held while the form has unsaved changes.
 */
function RefreshSegment({
  refresh,
  dirty,
  onRefreshed,
}: {
  onRefreshed: () => void;
  dirty: boolean;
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
        disabled={pending || dirty}
        onClick={() => {
          setSaid(null);
          setFailure(null);
          startTransition(async () => {
            const result = await refresh();
            if (result.status === 'success') {
              onRefreshed();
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
      <span className="text-muted text-xs">
        {dirty
          ? 'Save your changes first: a refresh runs the saved rules, not the ones on screen.'
          : 'Runs the saved rules.'}
      </span>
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
function DeleteSegment({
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
