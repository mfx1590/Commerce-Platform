'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState, useTransition } from 'react';
import { ActionRefusal } from '@/components/states/action-refusal';
import { Button } from '@/components/ui/button';
import type { AdminComponents } from '@/lib/api/admin-client';
import type { ActionRefusalInfo, ActionResult } from '@/lib/forms/action-result';
import type { TemplateSummary } from '../_template';

const control = 'border-line bg-surface h-9 rounded-md border px-2 text-sm';

/**
 * A segment straight from an HQ template: what each rule means in THIS store, then create. An
 * amount is confirmed in the store's own currency first; a template that would match everybody
 * here cannot be used as it is, only through the form.
 */
export function FromTemplate({
  storeId,
  template,
  summary,
  create,
}: {
  storeId: string;
  template: { id: string; name: string; description: string | null };
  summary: TemplateSummary;
  create: (
    input: { name: string; description: string | null },
    confirmed: string | null,
  ) => Promise<ActionResult<AdminComponents['Segment']>>;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [name, setName] = useState(template.name);
  const [description, setDescription] = useState(template.description ?? '');
  /** The text that was ticked, not a boolean: a new text is not confirmed by an old tick. */
  const [confirmed, setConfirmed] = useState<string | null>(null);
  const [failure, setFailure] = useState<{
    message: string | null;
    name: string | null;
    refusal: ActionRefusalInfo | undefined;
  } | null>(null);
  const blocked = summary.blocked.length > 0;
  const unconfirmed = summary.confirmation !== null && confirmed !== summary.confirmation;
  const nameProblem = name.trim() === '' ? 'A name is needed.' : (failure?.name ?? null);

  return (
    <div className="space-y-4">
      <section aria-label="What this template means in this store" className="space-y-2 text-sm">
        {summary.groups.length === 0 ? (
          !blocked && (
            <p>
              This template has no rules: the segment is <strong>every customer</strong> of this
              store.
            </p>
          )
        ) : (
          <>
            <p className="text-muted">
              A customer is in the segment when every group matches; in a group, one row is enough.
            </p>
            <ol className="list-decimal space-y-2 pl-5">
              {summary.groups.map((rows, g) => (
                <li key={g}>
                  {rows.map((row, r) => (
                    <p key={r}>
                      {r > 0 && <span className="text-muted">or </span>}
                      {row.text}
                      {row.note !== null && (
                        <span className="text-muted block text-xs">{row.note}</span>
                      )}
                    </p>
                  ))}
                </li>
              ))}
            </ol>
          </>
        )}
      </section>

      {blocked ? (
        <div role="alert" className="text-danger space-y-1 text-sm">
          {summary.blocked.map((reason) => (
            <p key={reason}>{reason}</p>
          ))}
        </div>
      ) : (
        <>
          <div className="grid gap-4 md:grid-cols-2">
            <div className="flex flex-col gap-1 text-sm">
              <label className="flex flex-col gap-1">
                <span>Name</span>
                <input
                  value={name}
                  onChange={(e) => {
                    setName(e.currentTarget.value);
                    setFailure(null);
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
                onChange={(e) => setDescription(e.currentTarget.value)}
                className={control}
              />
            </label>
          </div>
          {summary.confirmation !== null && (
            <label className="flex items-start gap-2 text-sm">
              <input
                type="checkbox"
                checked={!unconfirmed}
                onChange={(e) =>
                  setConfirmed(e.currentTarget.checked ? summary.confirmation : null)
                }
              />
              <span>
                In this store the template means: <strong>{summary.confirmation}</strong>. That is
                what I want.
              </span>
            </label>
          )}
        </>
      )}

      <div className="flex flex-wrap items-center gap-3">
        {!blocked && (
          <Button
            size="sm"
            disabled={pending || unconfirmed || name.trim() === ''}
            onClick={() => {
              setFailure(null);
              startTransition(async () => {
                const result = await create(
                  {
                    name: name.trim(),
                    description: description.trim() === '' ? null : description.trim(),
                  },
                  confirmed,
                );
                if (result.status === 'success') {
                  router.push(`/${storeId}/marketing/segments/${result.data.id}`);
                  return;
                }
                const { name: onName, ...others } = result.fieldErrors;
                setFailure({
                  name: onName ?? null,
                  message: result.formError ?? Object.values(others)[0] ?? null,
                  refusal: result.refusal,
                });
              });
            }}
          >
            {pending ? 'Creating…' : 'Create segment from template'}
          </Button>
        )}
        <Link href={`/${storeId}/marketing/segments/new?from=${template.id}`}>
          <Button size="sm" variant="secondary">
            Change the rules first
          </Button>
        </Link>
        <span className="text-muted text-xs">
          Changing them opens the form with these rules; that segment is not recorded as made from
          the template.
        </span>
      </div>
      <ActionRefusal refusal={failure?.refusal} message={failure?.message ?? null} />
    </div>
  );
}
