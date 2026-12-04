'use client';

import { useRouter } from 'next/navigation';
import { useState, useTransition } from 'react';
import { ActionRefusal } from '@/components/states/action-refusal';
import { Button } from '@/components/ui/button';
import type { AdminComponents } from '@/lib/api/admin-client';
import { isoToLocalInput, scheduleValue } from '@/lib/catalog/merchandising';
import type { ActionRefusalInfo, ActionResult } from '@/lib/forms/action-result';
import { formatMoneyInput, moneyErrorMessage, parseMoney } from '@/lib/forms/money';
import { campaignInputOf, confirmationMatches } from '@/lib/marketing/edit';
import { CAMPAIGN_TYPES } from '../campaigns-table.config';

type Campaign = AdminComponents['Campaign'];
type CampaignInput = AdminComponents['CampaignInput'];

const control = 'border-line bg-surface h-9 rounded-md border px-2 text-sm';

interface Failure {
  message: string | null;
  fields: Record<string, string>;
  refusal?: ActionRefusalInfo | undefined;
}

function Field({
  label,
  hint,
  error,
  children,
}: {
  label: string;
  hint?: string;
  error?: string | undefined;
  children: React.ReactNode;
}) {
  // The hint and the error sit OUTSIDE the label, so the field's name is just its label.
  return (
    <div className="flex flex-col gap-1 text-sm">
      <label className="flex flex-col gap-1">
        <span>{label}</span>
        {children}
      </label>
      {hint !== undefined && <span className="text-muted text-xs">{hint}</span>}
      {error !== undefined && (
        <span role="alert" className="text-danger text-xs">
          {error}
        </span>
      )}
    </div>
  );
}

/**
 * Edit a campaign (#870 wave 1 item 6, D1). Every field starts at its current value and the WHOLE
 * campaign is sent (`updateCampaign` replaces it), with the `updated_at` the page was rendered with:
 * if the campaign changed in between, nothing is saved and the screen says to reload. Dates are
 * typed in the person's own time and become instants here, in the browser; an untouched date goes
 * back exactly as it was (#963). The budget is typed in major units and sent in minor units of the
 * chosen currency. Promotion and segment are chosen by name.
 */
export function CampaignEditor(props: CampaignEditorProps) {
  const [saved, setSaved] = useState(false);
  // Remounted on every new `updated_at` (as #675 does for the product form). The stale check sends
  // the `updated_at` of what the form SHOWS: if the form kept its typed values across a refresh of
  // the page (a save, a launch, a publish), the old values would travel with the new `updated_at`
  // and overwrite whatever changed in between. "Saved." lives here, so it survives the remount.
  return (
    <CampaignForm key={props.campaign.updated_at} {...props} saved={saved} onSaved={setSaved} />
  );
}

interface CampaignEditorProps {
  campaign: Campaign;
  /**
   * The store's currencies: a newly chosen budget currency is one of them (#974 review). null =
   * the store could not be read: the budget is shown, not edited, and sent back as it is.
   */
  currencies: readonly string[] | null;
  promotions: readonly { id: string; name: string }[];
  segments: readonly { id: string; name: string }[];
  save: (renderedUpdatedAt: string, body: CampaignInput) => Promise<ActionResult<Campaign>>;
}

function CampaignForm({
  campaign,
  currencies,
  promotions,
  segments,
  save,
  saved,
  onSaved,
}: CampaignEditorProps & { saved: boolean; onSaved: (saved: boolean) => void }) {
  const router = useRouter();
  const current = campaignInputOf(campaign);
  const [pending, startTransition] = useTransition();
  const [name, setName] = useState(current.name);
  const [type, setType] = useState(current.type);
  const [opened] = useState(() => ({
    starts: isoToLocalInput(current.starts_at ?? null),
    ends: isoToLocalInput(current.ends_at ?? null),
  }));
  const [starts, setStarts] = useState(opened.starts);
  const [ends, setEnds] = useState(opened.ends);
  // No invented default (#974 review): the current currency, else the store's first.
  const budgetCurrency0 = current.budget?.currency ?? currencies?.[0] ?? null;
  const budgetEditable = currencies !== null && budgetCurrency0 !== null;
  const [budgetCurrency, setBudgetCurrency] = useState(budgetCurrency0 ?? '');
  const [budget, setBudget] = useState(
    current.budget ? formatMoneyInput(current.budget.amount_minor, current.budget.currency) : '',
  );
  const [text, setText] = useState({
    utm_source: current.utm_source ?? '',
    utm_medium: current.utm_medium ?? '',
    utm_campaign: current.utm_campaign ?? '',
    landing_path: current.landing_path ?? '',
    external_ref: current.external_ref ?? '',
  });
  const [promotionId, setPromotionId] = useState(current.promotion_id ?? '');
  const [segmentId, setSegmentId] = useState(current.segment_id ?? '');
  const [failure, setFailure] = useState<Failure | null>(null);

  const startsAt = scheduleValue(current.starts_at ?? null, opened.starts, starts);
  const endsAt = scheduleValue(current.ends_at ?? null, opened.ends, ends);
  const parsedBudget =
    !budgetEditable || budget.trim() === '' ? null : parseMoney(budget, budgetCurrency);
  const problems: Record<string, string> = {};
  if (name.trim() === '') problems['name'] = 'A name is needed.';
  if (startsAt === undefined) problems['starts_at'] = 'Not a date and time.';
  if (endsAt === undefined) problems['ends_at'] = 'Not a date and time.';
  if (
    typeof startsAt === 'string' &&
    typeof endsAt === 'string' &&
    Date.parse(endsAt) <= Date.parse(startsAt)
  ) {
    problems['ends_at'] = 'The end must be after the start.';
  }
  if (parsedBudget !== null && !parsedBudget.ok) {
    problems['budget'] = moneyErrorMessage(parsedBudget.reason, budgetCurrency, budget);
  }
  const problem = (field: string) => failure?.fields[field] ?? problems[field];
  const orNull = (value: string) => (value.trim() === '' ? null : value.trim());

  const knownPromotion = promotionId === '' || promotions.some((p) => p.id === promotionId);
  const knownSegment = segmentId === '' || segments.some((s) => s.id === segmentId);

  return (
    <form
      aria-label="Edit campaign"
      className="space-y-4"
      onSubmit={(event) => {
        event.preventDefault();
        if (pending || Object.keys(problems).length > 0) return;
        const body: CampaignInput = {
          ...current,
          name: name.trim(),
          type,
          starts_at: startsAt ?? null,
          ends_at: endsAt ?? null,
          // Not editable (the store's currencies unread): the budget goes back exactly as it was.
          budget: !budgetEditable
            ? (current.budget ?? null)
            : parsedBudget === null || !parsedBudget.ok
              ? null
              : { amount_minor: parsedBudget.amountMinor, currency: budgetCurrency },
          utm_source: orNull(text.utm_source),
          utm_medium: orNull(text.utm_medium),
          utm_campaign: orNull(text.utm_campaign),
          landing_path: orNull(text.landing_path),
          external_ref: orNull(text.external_ref),
          promotion_id: promotionId === '' ? null : promotionId,
          segment_id: segmentId === '' ? null : segmentId,
        };
        setFailure(null);
        onSaved(false);
        startTransition(async () => {
          const result = await save(campaign.updated_at, body);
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
      <div className="grid gap-4 md:grid-cols-2">
        <Field label="Name" error={problem('name')}>
          <input
            value={name}
            onChange={(e) => setName(e.currentTarget.value)}
            className={control}
          />
        </Field>
        <Field label="Type">
          <select
            value={type}
            onChange={(e) => setType(e.currentTarget.value as CampaignInput['type'])}
            className={control}
          >
            {CAMPAIGN_TYPES.map((t) => (
              <option key={t} value={t}>
                {t.replace('_', ' ')}
              </option>
            ))}
          </select>
        </Field>
        <Field
          label="Starts"
          hint={`Your local time (${Intl.DateTimeFormat().resolvedOptions().timeZone}); empty = no planned start.`}
          error={problem('starts_at')}
        >
          <input
            type="datetime-local"
            value={starts}
            onChange={(e) => setStarts(e.currentTarget.value)}
            className={control}
          />
        </Field>
        <Field label="Ends" hint="Empty = no planned end." error={problem('ends_at')}>
          <input
            type="datetime-local"
            value={ends}
            onChange={(e) => setEnds(e.currentTarget.value)}
            className={control}
          />
        </Field>
        {!budgetEditable ? (
          <div className="flex flex-col gap-1 text-sm">
            <span>Budget</span>
            <span className="font-mono">
              {current.budget
                ? `${formatMoneyInput(current.budget.amount_minor, current.budget.currency)} ${current.budget.currency}`
                : 'none'}
            </span>
            <span role="note" className="text-warning text-xs">
              {currencies === null
                ? "Not editable now: the store's currencies could not be read. Saving keeps the budget as it is."
                : 'Not editable: the store has no currencies.'}
            </span>
          </div>
        ) : (
          <Field
            label="Budget"
            hint="The planned budget, in the currency shown; empty = none. Spend is not reported by the API."
            error={problem('budget')}
          >
            <div className="flex gap-2">
              <input
                inputMode="decimal"
                aria-label="Budget amount"
                value={budget}
                onChange={(e) => setBudget(e.currentTarget.value)}
                className={`${control} w-32`}
              />
              <select
                aria-label="Budget currency"
                value={budgetCurrency}
                onChange={(e) => setBudgetCurrency(e.currentTarget.value)}
                className={control}
              >
                {[...new Set([budgetCurrency0 ?? '', ...(currencies ?? [])])].map((c) => (
                  <option key={c} value={c}>
                    {c}
                    {(currencies ?? []).includes(c)
                      ? ''
                      : ' (kept as it is: no longer a store currency)'}
                  </option>
                ))}
              </select>
            </div>
          </Field>
        )}
        <Field label="Promotion" hint="The offer the campaign carries, by name.">
          <select
            value={promotionId}
            onChange={(e) => setPromotionId(e.currentTarget.value)}
            className={control}
          >
            <option value="">No promotion</option>
            {!knownPromotion && (
              <option value={promotionId}>(a promotion not in the first 100)</option>
            )}
            {promotions.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Segment" hint="Who the campaign is for, by name.">
          <select
            value={segmentId}
            onChange={(e) => setSegmentId(e.currentTarget.value)}
            className={control}
          >
            <option value="">No segment</option>
            {!knownSegment && <option value={segmentId}>(a segment not in the first 100)</option>}
            {segments.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>
        </Field>
      </div>

      <fieldset className="border-line grid gap-3 rounded border p-3 md:grid-cols-3">
        <legend className="text-muted px-1 text-xs uppercase">Attribution</legend>
        {(['utm_source', 'utm_medium', 'utm_campaign'] as const).map((key) => (
          <Field
            key={key}
            label={key}
            {...(key === 'utm_campaign'
              ? { hint: 'What the attribution report matches on; empty = never credited.' }
              : {})}
          >
            <input
              value={text[key]}
              onChange={(e) => {
                const value = e.currentTarget.value;
                setText((t) => ({ ...t, [key]: value }));
              }}
              className={control}
            />
          </Field>
        ))}
      </fieldset>
      <div className="grid gap-4 md:grid-cols-2">
        <Field label="Landing path">
          <input
            value={text.landing_path}
            onChange={(e) => {
              const value = e.currentTarget.value;
              setText((t) => ({ ...t, landing_path: value }));
            }}
            className={control}
          />
        </Field>
        <Field label="External ref" hint="The flow or campaign id at the channel.">
          <input
            value={text.external_ref}
            onChange={(e) => {
              const value = e.currentTarget.value;
              setText((t) => ({ ...t, external_ref: value }));
            }}
            className={control}
          />
        </Field>
      </div>

      <div className="flex items-center gap-3">
        <Button type="submit" size="sm" disabled={pending || Object.keys(problems).length > 0}>
          {pending ? 'Saving…' : 'Save campaign'}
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

/** Delete a DRAFT campaign: the name is typed first, because it cannot be undone. */
export function DeleteCampaign({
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
        Delete draft…
      </Button>
    );
  }
  return (
    <div
      role="alertdialog"
      aria-label="Delete this campaign?"
      className="border-danger/30 bg-danger/5 space-y-2 rounded-md border p-3 text-sm"
    >
      <p>
        Delete <strong>{name}</strong>? It cannot be undone. Type its name to confirm.
      </p>
      <input
        aria-label="Type the campaign name to confirm"
        value={typed}
        onChange={(e) => setTyped(e.currentTarget.value)}
        className={control}
      />
      {failure?.fields['confirm'] !== undefined && (
        <p role="alert" className="text-danger text-xs">
          {failure.fields['confirm']}
        </p>
      )}
      <div className="flex gap-2">
        <Button
          size="sm"
          disabled={pending || !confirmationMatches(typed, name)}
          onClick={() => {
            setFailure(null);
            startTransition(async () => {
              const result = await remove(typed);
              if (result.status === 'success') {
                router.push(`/${storeId}/marketing/campaigns`);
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
          {pending ? 'Deleting…' : 'Delete campaign'}
        </Button>
        <Button size="sm" variant="secondary" disabled={pending} onClick={() => setAsking(false)}>
          Cancel
        </Button>
      </div>
      <ActionRefusal refusal={failure?.refusal} message={failure?.message ?? null} />
    </div>
  );
}
