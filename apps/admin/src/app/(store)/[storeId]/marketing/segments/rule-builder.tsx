'use client';

import { useState, useTransition } from 'react';
import { ActionRefusal } from '@/components/states/action-refusal';
import { Button } from '@/components/ui/button';
import type { ActionRefusalInfo } from '@/lib/forms/action-result';
import {
  CONSENT_CHANNELS,
  SEGMENT_FIELDS,
  fieldHint,
  predicateFor,
  predicateProblem,
  specFor,
  toRules,
  type DraftGroup,
  type DraftPredicate,
  type FieldSpec,
  type SegmentPredicate,
  type SegmentRules,
  type StoreCurrency,
} from './_rules';
import { instantInWords } from './_template';

/** The date input shows a day; a saved instant inside that day is said, or it would be hidden. */
function savedInstantNote(row: DraftPredicate): string | null {
  const { original } = row;
  if (original === undefined || row.value !== original.shown) return null;
  const said = instantInWords(original.value);
  return said === original.shown
    ? null
    : `Saved as ${said}, and kept exactly unless you change the date. `;
}

/**
 * The segment rule builder.
 *
 * The grammar is an **AND of ORs**: every group has to match, and a group matches when any one of its rows
 * does. The UI says exactly that in words, because a builder that renders boolean structure without naming it
 * is how people ship a segment that means the opposite of what they intended.
 *
 * `toRules` (a plain module, tested separately) is the only thing that turns rows into contract JSON, so the
 * shape the screen sends is the shape the tests assert.
 */
export function RuleBuilder({
  initial,
  canEdit,
  preview,
  save,
  countUnavailable,
  saveLabel = 'Save rules',
  currency,
  onEdit,
  fields = SEGMENT_FIELDS,
  describeLocked,
}: {
  /** The store's default currency; null = not read, and an amount is neither shown nor saved. */
  currency: StoreCurrency;
  /** The fields offered; a template leaves out the ones that depend on the store. */
  fields?: readonly FieldSpec[];
  /** A locked row in words, and what to know about it. */
  describeLocked?: (predicate: SegmentPredicate) => { text: string; note: string };
  /** Every change of the rows, so the page knows whether the form is dirty. */
  onEdit?: (groups: readonly DraftGroup[]) => void;
  /** The save button ("Create segment" on the new-segment page). */
  saveLabel?: string;
  /** Said instead of offering a count (the API previews existing segments only). */
  countUnavailable?: string;
  initial: DraftGroup[];
  canEdit: boolean;
  /** Bound on the server: `(rules) => previewSegmentAction(storeId, segmentId, rules)`. */
  preview: (rules: SegmentRules) => Promise<{
    status: 'success' | 'error';
    data?: { count: number };
    refusal?: ActionRefusalInfo;
  }>;
  /** Bound on the server; omitted when the principal may not write. */
  save?: (rules: SegmentRules) => Promise<{
    status: 'success' | 'error';
    formError?: string | null;
    refusal?: ActionRefusalInfo | undefined;
  }>;
}) {
  const [groups, setGroups] = useState<DraftGroup[]>(initial);
  const [count, setCount] = useState<number | null>(null);
  const [refusal, setRefusal] = useState<ActionRefusalInfo | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  const rules = toRules(groups, currency);
  const complete = rules !== null;

  function update(next: DraftGroup[]): void {
    setGroups(next);
    onEdit?.(next);
    // The count belongs to the rules that produced it; keeping it on screen while the rules change would
    // show a number for a segment that no longer exists.
    setCount(null);
    setMessage(null);
  }

  function runPreview(): void {
    if (rules === null) return;
    setRefusal(null);
    setMessage(null);
    startTransition(async () => {
      const result = await preview(rules);
      if (result.status === 'success' && result.data) setCount(result.data.count);
      else if (result.refusal) setRefusal(result.refusal);
      else setMessage('The count could not be taken just now.');
    });
  }

  function runSave(): void {
    if (rules === null || save === undefined) return;
    setRefusal(null);
    setMessage(null);
    startTransition(async () => {
      const result = await save(rules);
      if (result.status === 'error') {
        if (result.refusal) setRefusal(result.refusal);
        else setMessage(result.formError ?? 'The rules were refused. Check the fields above.');
      }
      // "Saved." is the page's to say: a save remounts this form on the saved values.
    });
  }

  return (
    <div className="space-y-4">
      <p className="text-muted text-sm">
        A customer is in this segment when <strong>every</strong> group below matches. Within a
        group, <strong>any</strong> one row is enough. No groups at all means every customer of the
        store.
      </p>

      {groups.map((group, groupIndex) => (
        <fieldset key={groupIndex} className="border-line rounded border p-3">
          <legend className="text-muted px-1 text-xs uppercase">
            {groupIndex === 0 ? 'Group' : 'and group'} {groupIndex + 1}
          </legend>

          <div className="space-y-2">
            {group.any.map((row, rowIndex) => {
              const spec = specFor(row.field);
              const problem = predicateProblem(row, currency);
              const removeRow = (
                <button
                  type="button"
                  className="text-muted hover:text-ink px-1 py-1 text-xs"
                  onClick={() => {
                    const next = structuredClone(groups);
                    next[groupIndex]!.any.splice(rowIndex, 1);
                    if (next[groupIndex]!.any.length === 0) next.splice(groupIndex, 1);
                    update(next);
                  }}
                >
                  Remove
                </button>
              );
              if (row.locked !== undefined) {
                const said = describeLocked?.(row.locked) ?? { text: spec?.label ?? '', note: '' };
                return (
                  <div key={rowIndex} className="flex flex-wrap items-start gap-2">
                    {rowIndex > 0 ? <span className="text-muted py-2 text-xs">or</span> : null}
                    <span className="py-1 text-sm">{said.text}</span>
                    {canEdit ? removeRow : null}
                    <span className="text-muted py-1 text-xs">{said.note}</span>
                  </div>
                );
              }
              return (
                <div key={rowIndex} className="flex flex-wrap items-start gap-2">
                  {rowIndex > 0 ? <span className="text-muted py-2 text-xs">or</span> : null}

                  <select
                    aria-label="Field"
                    className="border-line bg-surface rounded border px-2 py-1 text-sm"
                    value={row.field}
                    disabled={!canEdit}
                    onChange={(event) => {
                      const next = structuredClone(groups);
                      next[groupIndex]!.any[rowIndex] = predicateFor(event.target.value);
                      update(next);
                    }}
                  >
                    {fields.map((f) => (
                      <option key={f.field} value={f.field}>
                        {f.label}
                      </option>
                    ))}
                  </select>

                  <select
                    aria-label="Comparison"
                    className="border-line bg-surface rounded border px-2 py-1 text-sm"
                    value={row.op}
                    disabled={!canEdit}
                    onChange={(event) => {
                      const next = structuredClone(groups);
                      next[groupIndex]!.any[rowIndex]!.op = event.target.value;
                      update(next);
                    }}
                  >
                    {(spec?.ops ?? []).map((o) => (
                      <option key={o.op} value={o.op}>
                        {o.label}
                      </option>
                    ))}
                  </select>

                  {spec?.value === 'consent' ? (
                    <select
                      aria-label="Value"
                      className="border-line bg-surface rounded border px-2 py-1 text-sm"
                      value={row.value}
                      disabled={!canEdit}
                      onChange={(event) => {
                        const next = structuredClone(groups);
                        next[groupIndex]!.any[rowIndex]!.value = event.target.value;
                        update(next);
                      }}
                    >
                      <option value="">Pick a channel</option>
                      {CONSENT_CHANNELS.map((channel) => (
                        <option key={channel} value={channel}>
                          {channel}
                        </option>
                      ))}
                    </select>
                  ) : (
                    <input
                      aria-label={
                        spec?.value === 'money' && currency !== null
                          ? `Value in ${currency}`
                          : 'Value'
                      }
                      type={spec?.value === 'timestamp' ? 'date' : 'text'}
                      inputMode={
                        spec?.value === 'integer'
                          ? 'numeric'
                          : spec?.value === 'money'
                            ? 'decimal'
                            : undefined
                      }
                      className="border-line bg-surface rounded border px-2 py-1 text-sm"
                      value={row.value}
                      disabled={!canEdit}
                      onChange={(event) => {
                        const next = structuredClone(groups);
                        next[groupIndex]!.any[rowIndex]!.value = event.target.value;
                        update(next);
                      }}
                    />
                  )}

                  {canEdit ? removeRow : null}

                  {problem === null ? (
                    <span className="text-muted py-1 text-xs">
                      {savedInstantNote(row)}
                      {spec === undefined ? null : fieldHint(spec, currency)}
                    </span>
                  ) : (
                    <span className="text-critical py-1 text-xs">{problem}</span>
                  )}
                </div>
              );
            })}

            {canEdit ? (
              <button
                type="button"
                className="text-accent text-xs hover:underline"
                onClick={() => {
                  const next = structuredClone(groups);
                  next[groupIndex]!.any.push(predicateFor('orders_count'));
                  update(next);
                }}
              >
                + or…
              </button>
            ) : null}
          </div>
        </fieldset>
      ))}

      {canEdit ? (
        <button
          type="button"
          className="text-accent text-sm hover:underline"
          onClick={() => update([...groups, { any: [predicateFor('orders_count')] }])}
        >
          + and group
        </button>
      ) : null}

      <div className="border-line flex flex-wrap items-center gap-3 border-t pt-3">
        {countUnavailable === undefined && (
          <Button
            size="sm"
            variant="secondary"
            onClick={runPreview}
            disabled={!complete || isPending}
          >
            {isPending ? 'Counting…' : 'Count customers'}
          </Button>
        )}
        {save === undefined ? null : (
          <Button size="sm" onClick={runSave} disabled={!complete || isPending}>
            {saveLabel}
          </Button>
        )}
        {countUnavailable !== undefined ? (
          <span className="text-muted text-sm">{countUnavailable}</span>
        ) : count === null ? (
          <span className="text-muted text-sm">
            {complete
              ? 'The count is taken live and writes nothing.'
              : 'Finish every row to take a count.'}
          </span>
        ) : (
          <span className="text-sm">
            <strong className="font-mono tabular-nums">{count}</strong>{' '}
            {count === 1 ? 'customer matches' : 'customers match'} right now.
          </span>
        )}
      </div>

      <ActionRefusal refusal={refusal ?? undefined} message={message} />
    </div>
  );
}
