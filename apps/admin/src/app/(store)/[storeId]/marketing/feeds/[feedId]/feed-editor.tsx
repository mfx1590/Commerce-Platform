'use client';

import { useRouter } from 'next/navigation';
import { useId, useState, useTransition } from 'react';
import { ActionRefusal } from '@/components/states/action-refusal';
import { Button } from '@/components/ui/button';
import type { AdminComponents } from '@/lib/api/admin-client';
import type { ActionRefusalInfo, ActionResult } from '@/lib/forms/action-result';
import { confirmationMatches, feedInputOf, parseTags } from '@/lib/marketing/edit';
import { CHANNEL_LABEL, FEED_CHANNELS } from '../feeds-table.config';

type ProductFeed = AdminComponents['ProductFeed'];
type ProductFeedInput = AdminComponents['ProductFeedInput'];

const control = 'border-line bg-surface h-9 rounded-md border px-2 text-sm';

interface Failure {
  message: string | null;
  fields: Record<string, string>;
  refusal?: ActionRefusalInfo | undefined;
}

/**
 * Edit a feed (#870 wave 1 item 6, D1). Every field starts at its current value and the WHOLE feed
 * is sent (`updateFeed` replaces it) with the `updated_at` the page was rendered with — a feed
 * changed in between (another edit, a publish) saves nothing. Categories are chosen by name. The
 * channel mapping overrides are kept exactly as they are (shown, not edited here).
 */
export function FeedEditor(props: FeedEditorProps) {
  const [saved, setSaved] = useState(false);
  // Remounted on every new `updated_at` (as #675 does for the product form). The stale check sends
  // the `updated_at` of what the form SHOWS: if the form kept its typed values across a refresh of
  // the page (a save, a launch, a publish), the old values would travel with the new `updated_at`
  // and overwrite whatever changed in between. "Saved." lives here, so it survives the remount.
  return <FeedForm key={props.feed.updated_at} {...props} saved={saved} onSaved={setSaved} />;
}

interface FeedEditorProps {
  feed: ProductFeed;
  currencies: readonly string[];
  locales: readonly string[];
  categories: readonly { id: string; name: string }[];
  save: (renderedUpdatedAt: string, body: ProductFeedInput) => Promise<ActionResult<ProductFeed>>;
}

function FeedForm({
  feed,
  currencies,
  locales,
  categories,
  save,
  saved,
  onSaved,
}: FeedEditorProps & { saved: boolean; onSaved: (saved: boolean) => void }) {
  const router = useRouter();
  const current = feedInputOf(feed);
  const filters = (current.filters ?? {}) as {
    category_ids?: string[];
    tags?: string[];
    in_stock_only?: boolean;
  };
  const statusId = useId();
  const statusProblemId = useId();
  const [pending, startTransition] = useTransition();
  const [name, setName] = useState(current.name);
  const [channel, setChannel] = useState(current.channel);
  const [locale, setLocale] = useState(current.locale);
  const [currency, setCurrency] = useState(current.currency);
  // The feed's real status, `error` included (#974 review). `error` is set by publishing only: the
  // core refuses it in a save, and writes `draft` when a save leaves the status out. So an errored
  // feed is not saved until someone chooses the status it should have.
  const [status, setStatus] = useState<string>(feed.status);
  const statusProblem =
    status === 'error'
      ? 'Choose the status this feed should have: the core cannot keep “error” on a save.'
      : undefined;
  const [categoryIds, setCategoryIds] = useState<string[]>(filters.category_ids ?? []);
  const [tags, setTags] = useState((filters.tags ?? []).join(', '));
  const [inStockOnly, setInStockOnly] = useState(filters.in_stock_only === true);
  const [failure, setFailure] = useState<Failure | null>(null);
  const nameProblem = name.trim() === '' ? 'A name is needed.' : undefined;
  const unknownCategories = categoryIds.filter((id) => !categories.some((c) => c.id === id));
  const mapping = Object.entries(current.mapping ?? {});
  const withCurrent = (list: readonly string[], value: string) => [...new Set([value, ...list])];

  return (
    <form
      aria-label="Edit feed"
      className="space-y-4"
      onSubmit={(event) => {
        event.preventDefault();
        if (pending || nameProblem !== undefined || statusProblem !== undefined) return;
        const body: ProductFeedInput = {
          ...current,
          name: name.trim(),
          channel,
          locale,
          currency,
          status: status as NonNullable<ProductFeedInput['status']>,
          // Unknown keys of the filters object are kept; the three edited here are replaced.
          filters: {
            ...(current.filters ?? {}),
            category_ids: categoryIds,
            tags: parseTags(tags),
            in_stock_only: inStockOnly,
          },
        };
        setFailure(null);
        onSaved(false);
        startTransition(async () => {
          const result = await save(feed.updated_at, body);
          if (result.status === 'success') {
            onSaved(true);
            router.refresh();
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
      <div className="grid gap-4 md:grid-cols-3">
        <label className="flex flex-col gap-1 text-sm">
          <span>Name</span>
          <input
            value={name}
            onChange={(e) => setName(e.currentTarget.value)}
            className={control}
          />
          {(failure?.fields['name'] ?? nameProblem) !== undefined && (
            <span role="alert" className="text-danger text-xs">
              {failure?.fields['name'] ?? nameProblem}
            </span>
          )}
        </label>
        <label className="flex flex-col gap-1 text-sm">
          <span>Channel</span>
          <select
            value={channel}
            onChange={(e) => setChannel(e.currentTarget.value as ProductFeedInput['channel'])}
            className={control}
          >
            {FEED_CHANNELS.map((c) => (
              <option key={c} value={c}>
                {CHANNEL_LABEL[c] ?? c}
              </option>
            ))}
          </select>
        </label>
        {/* The problem sits outside the label, so the field's name stays "Status". */}
        <div className="flex flex-col gap-1 text-sm">
          <label htmlFor={statusId}>Status</label>
          <select
            id={statusId}
            aria-invalid={statusProblem !== undefined}
            aria-describedby={statusProblem === undefined ? undefined : statusProblemId}
            value={status}
            onChange={(e) => setStatus(e.currentTarget.value)}
            className={control}
          >
            {feed.status === 'error' && (
              <option value="error">
                error — the last publish failed; choose a status to save
              </option>
            )}
            <option value="draft">draft</option>
            <option value="active">active</option>
            <option value="paused">paused</option>
          </select>
          {(failure?.fields['status'] ?? statusProblem) !== undefined && (
            <span id={statusProblemId} role="alert" className="text-danger text-xs">
              {failure?.fields['status'] ?? statusProblem}
            </span>
          )}
        </div>
        <label className="flex flex-col gap-1 text-sm">
          <span>Locale</span>
          <select
            value={locale}
            onChange={(e) => setLocale(e.currentTarget.value)}
            className={control}
          >
            {withCurrent(locales, current.locale).map((l) => (
              <option key={l} value={l}>
                {l}
                {locales.includes(l) ? '' : ' (not a store locale)'}
              </option>
            ))}
          </select>
        </label>
        <label className="flex flex-col gap-1 text-sm">
          <span>Currency</span>
          <select
            value={currency}
            onChange={(e) => setCurrency(e.currentTarget.value)}
            className={control}
          >
            {withCurrent(currencies, current.currency).map((c) => (
              <option key={c} value={c}>
                {c}
                {currencies.includes(c) ? '' : ' (not a store currency)'}
              </option>
            ))}
          </select>
          {failure?.fields['currency'] !== undefined && (
            <span role="alert" className="text-danger text-xs">
              {failure.fields['currency']}
            </span>
          )}
        </label>
      </div>

      <fieldset className="border-line space-y-3 rounded border p-3">
        <legend className="text-muted px-1 text-xs uppercase">Which products</legend>
        <div className="space-y-1">
          <p className="text-sm">Categories (none ticked = every category)</p>
          <div className="flex flex-wrap gap-3">
            {categories.map((category) => (
              <label key={category.id} className="flex items-center gap-1 text-sm">
                <input
                  type="checkbox"
                  checked={categoryIds.includes(category.id)}
                  onChange={(e) => {
                    const on = e.currentTarget.checked;
                    setCategoryIds((ids) =>
                      on ? [...ids, category.id] : ids.filter((id) => id !== category.id),
                    );
                  }}
                />
                {category.name}
              </label>
            ))}
          </div>
          {unknownCategories.length > 0 && (
            <p className="text-warning text-xs">
              {unknownCategories.length} chosen{' '}
              {unknownCategories.length === 1 ? 'category is' : 'categories are'} not in the
              store&apos;s list (deleted?): kept unless you clear them.{' '}
              <button
                type="button"
                className="underline"
                onClick={() =>
                  setCategoryIds((ids) => ids.filter((id) => !unknownCategories.includes(id)))
                }
              >
                Clear them
              </button>
            </p>
          )}
        </div>
        <label className="flex flex-col gap-1 text-sm">
          <span>Tags (comma separated; empty = any tag)</span>
          <input
            value={tags}
            onChange={(e) => setTags(e.currentTarget.value)}
            className={control}
          />
        </label>
        <label className="flex items-center gap-2 text-sm">
          <input
            type="checkbox"
            checked={inStockOnly}
            onChange={(e) => setInStockOnly(e.currentTarget.checked)}
          />
          In stock only
        </label>
      </fieldset>

      <div className="text-xs">
        <p className="text-muted">
          Channel mapping overrides (kept as they are; not edited here):{' '}
          {mapping.length === 0 ? 'none.' : ''}
        </p>
        {mapping.length > 0 && (
          <ul className="font-mono">
            {mapping.map(([key, value]) => (
              <li key={key}>
                {key} → {JSON.stringify(value)}
              </li>
            ))}
          </ul>
        )}
      </div>

      <p className="text-muted text-xs">
        Saving changes the definition; the published file changes on the next publish.
      </p>
      <div className="flex items-center gap-3">
        <Button
          type="submit"
          size="sm"
          disabled={pending || nameProblem !== undefined || statusProblem !== undefined}
        >
          {pending ? 'Saving…' : 'Save feed'}
        </Button>
        {saved && (
          <span role="status" className="text-success text-xs">
            Saved.
          </span>
        )}
      </div>
      <ActionRefusal refusal={failure?.refusal} message={failure?.message ?? null} />
    </form>
  );
}

/** Delete a feed after its name is typed: the definition goes and its file stops being served. */
export function DeleteFeed({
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
        Delete feed…
      </Button>
    );
  }
  return (
    <div
      role="alertdialog"
      aria-label="Delete this feed?"
      className="border-danger/30 bg-danger/5 space-y-2 rounded-md border p-3 text-sm"
    >
      <p>
        Delete <strong>{name}</strong>? The channel stops receiving its file; this cannot be undone.
        Type its name to confirm.
      </p>
      <input
        aria-label="Type the feed name to confirm"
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
                router.push(`/${storeId}/marketing/feeds`);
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
          {pending ? 'Deleting…' : 'Delete feed'}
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
