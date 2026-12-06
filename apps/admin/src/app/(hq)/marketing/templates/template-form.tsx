'use client';

import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState, useTransition } from 'react';
import {
  TEMPLATE_FIELDS,
  toTemplateDraft,
  type DraftGroup,
  type SegmentRules,
} from '@/app/(store)/[storeId]/marketing/segments/_rules';
import { lockedRowInWords } from '@/app/(store)/[storeId]/marketing/segments/_template';
import { RuleBuilder } from '@/app/(store)/[storeId]/marketing/segments/rule-builder';
import { ActionRefusal } from '@/components/states/action-refusal';
import { Button } from '@/components/ui/button';
import type { AdminComponents } from '@/lib/api/admin-client';
import type { ActionRefusalInfo, ActionResult } from '@/lib/forms/action-result';
import { confirmationMatches } from '@/lib/marketing/edit';
import { DISCARDED_MESSAGE, useEditNotice } from '@/lib/marketing/use-edit-notice';

type Template = AdminComponents['Segment'];
type TemplateBody = Pick<AdminComponents['SegmentInput'], 'name' | 'description' | 'rules'>;

const control = 'border-line bg-surface h-9 rounded-md border px-2 text-sm';

const NO_COUNT =
  'Customers belong to a store, so a template has no count: create a segment from it in a store and count there.';

/** Name, description and rules of a template, saved together. Used by the new and the edit page. */
function TemplateForm({
  template,
  rules,
  canWrite,
  currencies,
  saveLabel,
  save,
  onDirty,
  onEdited,
  onSaved,
}: {
  template: Pick<Template, 'name' | 'description'> | null;
  rules: SegmentRules;
  canWrite: boolean;
  /** Default currencies of the organization's stores; null = not read. */
  currencies: readonly string[] | null;
  saveLabel: string;
  save: (body: TemplateBody) => Promise<ActionResult<Template>>;
  onDirty?: (dirty: boolean) => void;
  onEdited?: () => void;
  /** `clean` is false when the form was edited again while the save was running. */
  onSaved: (data: Template, clean: boolean) => void;
}) {
  const [name, setName] = useState(template?.name ?? '');
  const [description, setDescription] = useState(template?.description ?? '');
  const [initial] = useState(() => toTemplateDraft(rules));
  const [groups, setGroups] = useState<readonly DraftGroup[]>(initial);
  const [refusedName, setRefusedName] = useState<string | null>(null);
  const edits = useRef(0);
  const dirty =
    name !== (template?.name ?? '') ||
    description !== (template?.description ?? '') ||
    JSON.stringify(groups) !== JSON.stringify(initial);
  useEffect(() => onDirty?.(dirty), [dirty, onDirty]);

  const empty = name.trim() === '' && (template !== null || name !== '');
  const nameProblem = empty ? 'A name is needed.' : refusedName;

  function edited(): void {
    edits.current += 1;
    onEdited?.();
  }

  return (
    <div className="space-y-4">
      {canWrite && (
        <div className="grid gap-4 md:grid-cols-2">
          <div className="flex flex-col gap-1 text-sm">
            <label className="flex flex-col gap-1">
              <span>Name</span>
              <input
                value={name}
                aria-invalid={nameProblem !== null}
                onChange={(e) => {
                  setName(e.currentTarget.value);
                  setRefusedName(null);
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
        // No amount is typed here, so no currency is needed.
        currency={null}
        fields={TEMPLATE_FIELDS}
        describeLocked={(predicate) => lockedRowInWords(predicate, currencies)}
        onEdit={(next) => {
          setGroups(next);
          edited();
        }}
        canEdit={canWrite}
        countUnavailable={NO_COUNT}
        preview={async () => ({ status: 'error' })}
        saveLabel={saveLabel}
        {...(canWrite
          ? {
              save: async (next: SegmentRules) => {
                if (name.trim() === '') {
                  return { status: 'error' as const, formError: 'A name is needed.' };
                }
                setRefusedName(null);
                const at = edits.current;
                const result = await save({
                  name: name.trim(),
                  description: description.trim() === '' ? null : description.trim(),
                  rules: next,
                });
                if (result.status === 'success') {
                  onSaved(result.data, edits.current === at);
                  return result;
                }
                const onName = result.fieldErrors['name'];
                if (onName === undefined) return result;
                setRefusedName(onName);
                return { ...result, formError: 'Not saved: see the name.' };
              },
            }
          : {})}
      />
      {canWrite && (
        <p className="text-muted text-xs">
          “Total spent” and “Customer group” are not offered in a template: an amount depends on the
          store’s currency and a group belongs to one store. Add them to the segment in the store.
        </p>
      )}
    </div>
  );
}

export function NewTemplateForm({
  create,
}: {
  create: (body: TemplateBody) => Promise<ActionResult<Template>>;
}) {
  const router = useRouter();
  return (
    <TemplateForm
      template={null}
      rules={{ v: 1, all: [] }}
      canWrite
      currencies={null}
      saveLabel="Create template"
      save={create}
      onSaved={(created) => router.push(`/marketing/templates/${created.id}`)}
    />
  );
}

/**
 * One template. The form is remounted on every new `updated_at`, so the values it sends always
 * belong to the `updated_at` the save is bound to (#976). What was said lives out here.
 */
export function TemplateWorkspace({
  template,
  rules,
  canWrite,
  currencies,
  update,
  remove,
}: {
  template: Template;
  rules: SegmentRules;
  canWrite: boolean;
  currencies: readonly string[] | null;
  update: (body: TemplateBody) => Promise<ActionResult<Template>>;
  remove: (typedName: string) => Promise<ActionResult<null>>;
}) {
  const router = useRouter();
  const notice = useEditNotice(template.updated_at);
  return (
    <div className="space-y-4">
      {canWrite && (
        <div className="border-line border-b pb-3">
          <DeleteTemplate name={template.name} remove={remove} />
        </div>
      )}
      {notice.discarded && (
        <p role="alert" className="text-danger text-sm">
          {DISCARDED_MESSAGE}
        </p>
      )}
      <TemplateForm
        key={template.updated_at}
        template={template}
        rules={rules}
        canWrite={canWrite}
        currencies={currencies}
        saveLabel="Save template"
        save={update}
        onDirty={notice.setDirty}
        onEdited={notice.edited}
        onSaved={(_, clean) => {
          notice.setSaved(clean);
          router.refresh();
        }}
      />
      {notice.saved && (
        <p role="status" className="text-success text-sm">
          Saved. Segments already created from this template keep their own rules.
        </p>
      )}
    </div>
  );
}

function DeleteTemplate({
  name,
  remove,
}: {
  name: string;
  remove: (typedName: string) => Promise<ActionResult<null>>;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [asking, setAsking] = useState(false);
  const [typed, setTyped] = useState('');
  const [failure, setFailure] = useState<{
    message: string | null;
    refusal: ActionRefusalInfo | undefined;
  } | null>(null);
  if (!asking) {
    return (
      <Button size="sm" variant="secondary" onClick={() => setAsking(true)}>
        Delete template…
      </Button>
    );
  }
  return (
    <div
      role="alertdialog"
      aria-label="Delete this template?"
      className="border-danger/30 bg-danger/5 space-y-2 rounded-md border p-3 text-sm"
    >
      <p>
        Delete <strong>{name}</strong>? This cannot be undone. Segments created from it keep their
        rules but lose their link to it, and count as changed: an open edit of one has to be
        reloaded. Type its name to confirm.
      </p>
      <input
        aria-label="Type the template name to confirm"
        value={typed}
        onChange={(e) => setTyped(e.currentTarget.value)}
        className={control}
      />
      <div className="flex gap-2">
        <Button
          size="sm"
          disabled={pending || !confirmationMatches(typed, name)}
          onClick={() => {
            setFailure(null);
            startTransition(async () => {
              const result = await remove(typed);
              if (result.status === 'success') {
                router.push('/marketing/templates');
                return;
              }
              setFailure({
                message: result.fieldErrors['confirm'] ?? result.formError,
                refusal: result.refusal,
              });
            });
          }}
        >
          {pending ? 'Deleting…' : 'Delete template'}
        </Button>
        <Button
          size="sm"
          variant="secondary"
          disabled={pending}
          onClick={() => {
            setAsking(false);
            setTyped('');
            setFailure(null);
          }}
        >
          Cancel
        </Button>
      </div>
      <ActionRefusal refusal={failure?.refusal} message={failure?.message ?? null} />
    </div>
  );
}
