'use client';

import { useRouter } from 'next/navigation';
import { ScrollRegion } from '@/components/ui/scroll-region';
import { useState, useTransition, type FormEvent } from 'react';
import { SelectField, TextField } from '@/components/form/fields';
import { ActionRefusal } from '@/components/states/action-refusal';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  createCountryShippingOptionAction,
  createShippingOptionAction,
  updateShippingOptionAction,
  setShippingOptionActiveAction,
} from '@/app/actions/shipping-options';
import type { AdminComponents } from '@/lib/api/admin-client';
import type { ActionRefusalInfo } from '@/lib/forms/action-result';
import { currencyDigits, formatMoney, formatMoneyInput } from '@/lib/forms/money';
import {
  consequentialOptionChanges,
  optionFormValues,
  optionNeedsConfirmation,
  type OptionFormValues,
  carrierCanMatch,
  LIVE_FALLBACK_NOTE,
  serviceHint,
  type StoreProviderInfo,
} from '@/lib/shipping-options';

type ShippingOption = AdminComponents['ShippingOption'];
type SalesChannel = AdminComponents['SalesChannel'];

interface Failure {
  message: string | null;
  refusal?: ActionRefusalInfo | undefined;
  fieldErrors?: Readonly<Record<string, string>>;
}

function failureOf(result: {
  formError: string | null;
  refusal?: ActionRefusalInfo | undefined;
  fieldErrors: Readonly<Record<string, string>>;
}): Failure {
  return { message: result.formError, refusal: result.refusal, fieldErrors: result.fieldErrors };
}

/** The price field's hint: the money field's wording, so JPY says "whole units" (#810). */
function priceHint(currency: string): string {
  return `Amount in ${currency}${currencyDigits(currency) === 0 ? ', whole units' : ''}`;
}

// ---------------------------------------------------------------------------- readiness panel

/**
 * The readiness panel's "Create a shipping option for XX": one active, flat-priced (`manual`)
 * option for a market country the activation 409 named, in the store's default currency — the one
 * activation checks. The action creates `standard-<cc>`, or reactivates an inactive one, or takes the
 * next free code (#815 review); `onCreated` gets the country and what was done, in words.
 */
export function ShippingOptionQuickCreate({
  storeId,
  country,
  currency,
  onCreated,
}: {
  storeId: string;
  country: string;
  currency: string;
  onCreated: (country: string, done: string) => void;
}) {
  const [pending, startTransition] = useTransition();
  const [name, setName] = useState('Standard');
  const [price, setPrice] = useState('');
  const [failure, setFailure] = useState<Failure | null>(null);

  const submit = (event: FormEvent) => {
    event.preventDefault();
    setFailure(null);
    startTransition(async () => {
      const result = await createCountryShippingOptionAction(storeId, {
        country,
        currency,
        name,
        price,
      });
      if (result.status === 'success') {
        const { outcome, option } = result.data;
        onCreated(
          country,
          outcome === 'reactivated'
            ? `${country}: the inactive option ${option.code} was reactivated.`
            : `${country}: shipping option created (${option.code}).`,
        );
        return;
      }
      setFailure(failureOf(result));
    });
  };

  return (
    <form
      onSubmit={submit}
      noValidate
      aria-label={`Create a shipping option for ${country}`}
      className="flex flex-wrap items-end gap-3"
    >
      <span className="font-mono text-sm">{country}</span>
      <TextField
        label="Option name"
        value={name}
        onChange={(event) => setName(event.currentTarget.value)}
        error={failure?.fieldErrors?.['name']}
      />
      <TextField
        label={`Price (${currency})`}
        inputMode="decimal"
        value={price}
        hint={priceHint(currency)}
        onChange={(event) => setPrice(event.currentTarget.value)}
        error={failure?.fieldErrors?.['price'] ?? failure?.fieldErrors?.['code']}
      />
      <Button type="submit" size="sm" disabled={pending}>
        {pending ? 'Creating…' : `Create a shipping option for ${country}`}
      </Button>
      <p className="text-muted basis-full text-xs">
        A flat price on the <code>manual</code> carrier. Carrier pricing, weight limits and
        free-shipping thresholds are set per option on Store › Settings.
      </p>
      <div className="basis-full">
        <ActionRefusal refusal={failure?.refusal} message={failure?.message ?? null} />
      </div>
    </form>
  );
}

/** The labels the confirm dialog shows, so a path is never shown raw. */
const CONFIRM_LABELS: Record<string, string> = {
  free_over_subtotal: 'Free over subtotal',
  live: 'Price from the carrier',
};

// ---------------------------------------------------------------------------- store settings

function OptionRow({
  storeId,
  option,
  channels,
  provider,
  canManage,
  locale,
}: {
  storeId: string;
  option: ShippingOption;
  channels: readonly SalesChannel[];
  /** What the page could learn about the integration live rates are shopped from. */
  provider: StoreProviderInfo;
  canManage: boolean;
  locale: string;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [editing, setEditing] = useState(false);
  const currency = option.price.currency;
  const [name, setName] = useState(option.name);
  const [price, setPrice] = useState(formatMoneyInput(option.price.amount_minor, currency));
  const [countries, setCountries] = useState(option.countries.join(', '));
  const [carrier, setCarrier] = useState(option.carrier);
  const [service, setService] = useState(option.service ?? '');
  const [channel, setChannel] = useState(option.sales_channel_id ?? '');
  /**
   * The option exactly as this page was given it. Everything the form does is measured against it:
   * what to send (typed ≠ baseline), and whether the option moved under us — the action re-reads and
   * refuses when its own copy no longer matches this (#977 review).
   */
  const baseline = optionFormValues(option);
  const [minSubtotal, setMinSubtotal] = useState(baseline.min_subtotal);
  const [maxWeight, setMaxWeight] = useState(baseline.max_weight_g);
  const [freeOver, setFreeOver] = useState(baseline.free_over_subtotal);
  const [live, setLive] = useState(baseline.live);
  const [failure, setFailure] = useState<Failure | null>(null);
  const [pendingSave, setPendingSave] = useState<{
    typed: OptionFormValues;
    changes: Array<{ path: string; to: string }>;
  } | null>(null);
  const label = `${option.name} (${option.code})`;

  const typedNow = (): OptionFormValues => ({
    name,
    price,
    countries,
    carrier,
    service,
    sales_channel_id: channel,
    min_subtotal: minSubtotal,
    max_weight_g: maxWeight,
    free_over_subtotal: freeOver,
    live,
  });

  const send = (typed: OptionFormValues, confirmed: Array<{ path: string; to: string }>) =>
    startTransition(async () => {
      setFailure(null);
      const result = await updateShippingOptionAction(
        storeId,
        option.id,
        baseline,
        typed,
        confirmed,
      );
      if (result.status === 'success') {
        setPendingSave(null);
        setEditing(false);
        router.refresh();
        return;
      }
      setPendingSave(null);
      setFailure(failureOf(result));
    });

  /** Save what is in the boxes, asking first about anything that gives shipping away. */
  const save = () => {
    const typed = typedNow();
    const changes = consequentialOptionChanges(baseline, typed, currency);
    if (optionNeedsConfirmation(changes)) {
      setPendingSave({ typed, changes });
      return;
    }
    send(typed, []);
  };

  /** Activate or deactivate, and nothing else: no other field is in this request at all. */
  const setActive = (isActive: boolean) =>
    startTransition(async () => {
      setFailure(null);
      const result = await setShippingOptionActiveAction(storeId, option.id, isActive);
      if (result.status === 'success') {
        router.refresh();
        return;
      }
      setFailure(failureOf(result));
    });

  return (
    <tr aria-label={`Shipping option ${label}`}>
      <td className="py-2 font-mono">{option.code}</td>
      {editing ? (
        <td colSpan={3}>
          <form
            aria-label={`Edit ${label}`}
            noValidate
            className="flex flex-wrap items-end gap-2"
            onSubmit={(event) => {
              event.preventDefault();
              save();
            }}
          >
            <TextField
              label="Name"
              value={name}
              onChange={(event) => setName(event.currentTarget.value)}
              error={failure?.fieldErrors?.['name']}
            />
            <TextField
              label={`Price (${currency})`}
              inputMode="decimal"
              value={price}
              hint={priceHint(currency)}
              onChange={(event) => setPrice(event.currentTarget.value)}
              error={failure?.fieldErrors?.['price']}
            />
            <TextField
              label="Countries"
              hint="Two-letter codes, e.g. JP, KR"
              value={countries}
              onChange={(event) => setCountries(event.currentTarget.value)}
              error={failure?.fieldErrors?.['countries']}
            />
            <TextField
              label="Carrier"
              hint="Which carrier a live rate must come from, e.g. manual or easypost. It has to match what the store’s integration returns, or this option keeps its flat price."
              value={carrier}
              onChange={(event) => setCarrier(event.currentTarget.value)}
              error={failure?.fieldErrors?.['carrier']}
            />
            <TextField
              label="Carrier service"
              hint={serviceHint(provider, currency)}
              value={service}
              onChange={(event) => setService(event.currentTarget.value)}
              error={failure?.fieldErrors?.['service']}
            />
            <SelectField
              label="Sales channel"
              hint="Which channel may offer this option."
              options={[
                { value: '', label: 'every channel' },
                ...channels.map((option) => ({
                  value: option.id,
                  label: `${option.name} (${option.code})`,
                })),
              ]}
              value={channel}
              onChange={(event) => setChannel(event.currentTarget.value)}
              error={failure?.fieldErrors?.['sales_channel_id']}
            />
            <TextField
              label={`Offered from subtotal (${currency})`}
              inputMode="decimal"
              hint="Empty = offered at any subtotal. 0 is not the same thing: it is a threshold every cart meets."
              value={minSubtotal}
              onChange={(event) => setMinSubtotal(event.currentTarget.value)}
              error={failure?.fieldErrors?.['min_subtotal']}
            />
            <TextField
              label="Up to weight (g)"
              inputMode="numeric"
              hint="Empty = no weight limit. A variant with no weight counts as 500 g."
              value={maxWeight}
              onChange={(event) => setMaxWeight(event.currentTarget.value)}
              error={failure?.fieldErrors?.['max_weight_g']}
            />
            <TextField
              label={`Free over subtotal (${currency})`}
              inputMode="decimal"
              hint="Empty = never free. 0 would make EVERY cart ship free. Applied after pricing, so it overrides a live carrier rate too."
              value={freeOver}
              onChange={(event) => setFreeOver(event.currentTarget.value)}
              error={failure?.fieldErrors?.['free_over_subtotal']}
            />
            <div className="basis-full">
              <label className="flex items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  checked={live}
                  onChange={(event) => setLive(event.currentTarget.checked)}
                />
                Price from the carrier (needs a service)
              </label>
              {live && service.trim() === '' ? (
                <p role="alert" className="text-danger mt-1 text-xs">
                  Add a carrier service, or this stays on the flat price: with no service the
                  carrier is never asked. Saving like this is refused.
                </p>
              ) : null}
              {live && service.trim() !== '' ? (
                <p className="text-muted mt-1 text-xs">
                  {/*
                    Three separate things, and each is only said when it is true (#977 review):
                    WHICH integration is asked (rates come from the store's
                    `settings.shipping.provider`, not from this option's carrier); whether the
                    carrier could match one of its rates at all; and what happens when no usable
                    rate comes back. When the store could not be read we say that, rather than
                    asserting `manual` — the default is the CORE's, not a fact about this store.
                  */}
                  {provider.read ? (
                    <>
                      Rates come from this store’s <strong>{provider.name}</strong> integration,
                      matched on carrier and service.
                      {carrierCanMatch(carrier, provider.name)
                        ? ''
                        : ` A rate from ${provider.name} will not match carrier “${carrier}”, so this option would keep its flat price.`}{' '}
                    </>
                  ) : (
                    <>
                      This store’s shipping settings could not be read, so which integration would
                      be asked is unknown.{' '}
                    </>
                  )}
                  {LIVE_FALLBACK_NOTE}
                </p>
              ) : null}
            </div>
            <Button type="submit" size="sm" disabled={pending}>
              Save
            </Button>
            <Button
              type="button"
              size="sm"
              variant="secondary"
              disabled={pending}
              onClick={() => setEditing(false)}
            >
              Cancel
            </Button>
            {pendingSave !== null ? (
              <div
                role="group"
                aria-label={`Confirm the ${label} change`}
                className="border-line basis-full rounded-md border p-2 text-sm"
              >
                <ul className="mb-2 space-y-1">
                  {pendingSave.changes.map((change) => (
                    <li key={change.path}>
                      <span className="font-medium">
                        {CONFIRM_LABELS[change.path] ?? change.path}
                      </span>{' '}
                      →{' '}
                      <span className="font-mono">{change.to === '' ? 'not set' : change.to}</span>
                    </li>
                  ))}
                </ul>
                <div className="flex gap-2">
                  <Button
                    type="button"
                    size="sm"
                    disabled={pending}
                    onClick={() => send(pendingSave.typed, pendingSave.changes)}
                  >
                    Yes, save it
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="secondary"
                    disabled={pending}
                    onClick={() => setPendingSave(null)}
                  >
                    Cancel
                  </Button>
                </div>
              </div>
            ) : null}
          </form>
        </td>
      ) : (
        <>
          <td>{option.name}</td>
          <td className="font-mono">{formatMoney(option.price.amount_minor, currency, locale)}</td>
          <td className="font-mono">{option.countries.join(', ')}</td>
        </>
      )}
      <td>
        <Badge tone={option.is_active ? 'success' : 'neutral'}>
          {option.is_active ? 'active' : 'inactive'}
        </Badge>
      </td>
      <td className="space-y-1 text-right">
        {canManage && !editing && (
          <div className="flex justify-end gap-2">
            <Button
              size="sm"
              variant="secondary"
              aria-label={`Edit ${label}`}
              onClick={() => setEditing(true)}
            >
              Edit
            </Button>
            <Button
              size="sm"
              variant="secondary"
              disabled={pending}
              aria-label={`${option.is_active ? 'Deactivate' : 'Reactivate'} ${label}`}
              onClick={() => setActive(!option.is_active)}
            >
              {option.is_active ? 'Deactivate' : 'Reactivate'}
            </Button>
          </div>
        )}
        <ActionRefusal refusal={failure?.refusal} message={failure?.message ?? null} />
      </td>
    </tr>
  );
}

/** The store's options: code, name, price, countries, state; Edit and (De)activate for store admins. */
export function ShippingOptionsTable({
  storeId,
  options,
  channels = [],
  // A table rendered without the store read tells the truth about not knowing.
  provider = { read: false },
  canManage,
  locale,
}: {
  storeId: string;
  options: readonly ShippingOption[];
  /** The store's sales channels, so the channel is picked rather than typed as a uuid. */
  channels?: readonly SalesChannel[];
  /** What the page could learn about the store's shipping integration, for the live hints. */
  provider?: StoreProviderInfo;
  canManage: boolean;
  locale: string;
}) {
  if (options.length === 0) {
    return (
      <p className="text-muted text-sm">
        No shipping options yet: no cart can check out, and the store cannot be activated.
      </p>
    );
  }
  return (
    <ScrollRegion label="Shipping options">
      <table className="w-full text-sm" aria-label="Shipping options">
        <thead className="text-muted text-left text-xs">
          <tr>
            <th className="py-1">Code</th>
            <th>Name</th>
            <th>Price</th>
            <th>Countries</th>
            <th>State</th>
            <th />
          </tr>
        </thead>
        <tbody className="divide-line divide-y">
          {options.map((option) => (
            <OptionRow
              key={option.id}
              storeId={storeId}
              option={option}
              channels={channels}
              provider={provider}
              canManage={canManage}
              locale={locale}
            />
          ))}
        </tbody>
      </table>
    </ScrollRegion>
  );
}

/** Add an option: code, name, price in the chosen store currency, countries. Active on creation. */
export function CreateShippingOptionForm({
  storeId,
  currencies,
  defaultCurrency,
  defaultCountry,
}: {
  storeId: string;
  currencies: readonly string[];
  defaultCurrency: string;
  defaultCountry: string;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [code, setCode] = useState('');
  const [name, setName] = useState('');
  const [currency, setCurrency] = useState(defaultCurrency);
  const [price, setPrice] = useState('');
  const [countries, setCountries] = useState(defaultCountry);
  const [failure, setFailure] = useState<Failure | null>(null);
  const [done, setDone] = useState<string | null>(null);

  return (
    <form
      aria-label="Add a shipping option"
      noValidate
      className="border-line grid gap-3 border-t pt-3 sm:grid-cols-3"
      onSubmit={(event) => {
        event.preventDefault();
        setFailure(null);
        setDone(null);
        startTransition(async () => {
          const result = await createShippingOptionAction(storeId, {
            code,
            name,
            price,
            currency,
            countries,
            is_active: true,
            // This form stays the quick one: a flat price on the contract's default carrier, with
            // no service, every channel and no rules. Carrier, service, channel and the four rules
            // are edited per option in the table above, where there is room to explain each.
            carrier: 'manual',
            service: '',
            sales_channel_id: '',
            min_subtotal: '',
            max_weight_g: '',
            free_over_subtotal: '',
            live: false,
          });
          if (result.status === 'success') {
            setDone(
              `Added ${result.data.name}: ${formatMoney(result.data.price.amount_minor, result.data.price.currency)} to ${result.data.countries.join(', ')}.`,
            );
            setCode('');
            setName('');
            setPrice('');
            router.refresh();
            return;
          }
          setFailure(failureOf(result));
        });
      }}
    >
      <TextField
        label="Code"
        hint="Short and unique in the store, e.g. standard"
        value={code}
        onChange={(event) => setCode(event.currentTarget.value)}
        error={failure?.fieldErrors?.['code']}
      />
      <TextField
        label="Name"
        hint="What the customer sees, e.g. Standard (2–4 days)"
        value={name}
        onChange={(event) => setName(event.currentTarget.value)}
        error={failure?.fieldErrors?.['name']}
      />
      <SelectField
        label="Currency"
        value={currency}
        onChange={(event) => setCurrency(event.currentTarget.value)}
        options={currencies.map((c) => ({ value: c, label: c }))}
        error={failure?.fieldErrors?.['currency']}
      />
      <TextField
        label={`Price (${currency})`}
        inputMode="decimal"
        value={price}
        hint={priceHint(currency)}
        onChange={(event) => setPrice(event.currentTarget.value)}
        error={failure?.fieldErrors?.['price']}
      />
      <TextField
        label="Countries"
        hint="Two-letter codes, e.g. JP, KR"
        value={countries}
        onChange={(event) => setCountries(event.currentTarget.value)}
        error={failure?.fieldErrors?.['countries']}
      />
      <div className="flex items-end">
        <Button type="submit" disabled={pending}>
          {pending ? 'Adding…' : 'Add shipping option'}
        </Button>
      </div>
      {/*
        The scope call, said out loud rather than left for someone to discover: this form creates a
        flat-priced option on the default carrier. Carrier, service, channel and the rules are edited
        per option in the table above, where each has room to be explained.
      */}
      <p className="text-muted sm:col-span-3 text-sm">
        Creates a flat price on the <code>manual</code> carrier, offered on every channel with no
        rules. To price from a carrier, or to set a weight limit or a free-shipping threshold, add
        the option and then <strong>Edit</strong> it in the table above.
      </p>
      <div className="sm:col-span-3">
        {done !== null && (
          <p role="status" className="text-success text-sm">
            {done}
          </p>
        )}
        <ActionRefusal refusal={failure?.refusal} message={failure?.message ?? null} />
      </div>
    </form>
  );
}
