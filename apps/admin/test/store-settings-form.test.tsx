/**
 * The settings card form (#870 item 7): the diff before a consequential save, and money.
 *
 * The confirm step is a courtesy — `saveStoreSettingsAction` refuses an unconfirmed change to a
 * `CONFIRM_PATHS` path anyway (`test/store-settings-action.test.ts`). What this file holds is that
 * the reader is *shown* what would change before being asked, that an ordinary change is not
 * interrupted, and that an amount is read and sent in the store's own currency.
 */
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { SettingsCardForm } from '@/app/(store)/[storeId]/settings/settings-card-form';
import { cardValues } from '@/lib/settings/fields';
import { SEED } from './fixtures/principals';

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn(), back: vi.fn() }),
  usePathname: () => '/settings',
}));

const save = vi.hoisted(() => vi.fn());
vi.mock('@/app/actions/store-settings', () => ({ saveStoreSettingsAction: save }));

const STORE = SEED.stores.brandA;
const LOADED = '2026-11-25T10:00:00.000Z';

const SETTINGS = {
  tax: { provider: 'table', prices_include_tax: false, shipping_taxable: true },
  fraud: { providers: ['rules'], velocity: { max_orders: 5, window_minutes: 60 } },
  support_refund_limit_minor: { EUR: 5000, JPY: 5000 },
};

const form = (
  cardId: 'tax' | 'fraud' | 'refunds',
  currency = 'EUR',
  settings: Record<string, unknown> = SETTINGS,
  currencies: readonly string[] = ['EUR', 'JPY', 'GBP'],
) => (
  <SettingsCardForm
    storeId={STORE}
    cardId={cardId}
    current={cardValues(cardId, settings)}
    updatedAt={LOADED}
    currency={currency}
    currencies={currencies}
    locale="en-GB"
  />
);

beforeEach(() => {
  vi.clearAllMocks();
  save.mockResolvedValue({ status: 'success', data: { updated_at: '2026-11-25T11:00:00.000Z' } });
});

describe('a consequential change is shown before it is asked about', () => {
  it('turning tax-inclusive prices on shows the diff and sends nothing yet', async () => {
    const user = userEvent.setup();
    render(form('tax'));

    await user.selectOptions(screen.getByLabelText('Prices include tax'), 'true');
    await user.click(screen.getByRole('button', { name: /Save tax/ }));

    const dialog = screen.getByRole('group', { name: /Confirm the tax change/ });
    expect(within(dialog).getByText(/Prices include tax/)).toBeTruthy();
    expect(within(dialog).getByText('off')).toBeTruthy();
    expect(within(dialog).getByText('on')).toBeTruthy();
    expect(save).not.toHaveBeenCalled();

    await user.click(within(dialog).getByRole('button', { name: 'Yes, save it' }));
    // Only the touched field is sent, and the confirmation names it with its value (#968 review).
    expect(save).toHaveBeenCalledWith(STORE, 'tax', { 'tax.prices_include_tax': true }, LOADED, [
      { path: 'tax.prices_include_tax', to: true },
    ]);
  });

  it('cancelling sends nothing and leaves the draft alone', async () => {
    const user = userEvent.setup();
    render(form('fraud'));

    // Dropping a fraud check is in the confirm set: it lets more orders through unchecked.
    await user.click(
      within(screen.getByRole('group', { name: 'Checks to run' })).getByLabelText('rules'),
    );
    await user.click(screen.getByRole('button', { name: /Save fraud/ }));
    const dialog = screen.getByRole('group', { name: /Confirm the fraud change/ });
    expect(within(dialog).getByText('rules')).toBeTruthy();
    // Unchecking everything CLEARS the path rather than storing `[]`: the core then runs both
    // checks, which is the safe reading and what the hint now says. Switching fraud checking off
    // is deliberately not reachable from a checkbox.
    expect(within(dialog).getByText('not set')).toBeTruthy();

    await user.click(within(dialog).getByRole('button', { name: 'Cancel' }));
    expect(save).not.toHaveBeenCalled();
    expect(screen.queryByRole('group', { name: /Confirm the fraud change/ })).toBeNull();
  });

  it('an ordinary change is saved without interrupting anyone', async () => {
    const user = userEvent.setup();
    render(form('tax'));

    // `tax.provider` is not in the confirm set; `shipping_taxable` joined it in the #968 review.
    await user.selectOptions(screen.getByLabelText('Calculated by'), 'stripe');
    await user.click(screen.getByRole('button', { name: /Save tax/ }));

    expect(screen.queryByRole('group', { name: /Confirm/ })).toBeNull();
    expect(save).toHaveBeenCalledWith(STORE, 'tax', { 'tax.provider': 'stripe' }, LOADED, []);
  });

  it('sends ONLY the touched field, never the untouched ones (#968 review)', async () => {
    // The defect this fixes: the card submitted every field, so an absent `fraud.providers` went
    // out as `[]` — switching fraud checking off on a store nobody had touched.
    const user = userEvent.setup();
    render(form('fraud'));

    await user.selectOptions(
      screen.getByLabelText(/Billing and shipping countries differ/),
      'allow',
    );
    await user.click(screen.getByRole('button', { name: /Save fraud/ }));
    await user.click(screen.getByRole('button', { name: 'Yes, save it' }));

    expect(save).toHaveBeenCalledWith(
      STORE,
      'fraud',
      // Exactly one key: `providers`, `velocity.*` and `radar_highest` are not in the request.
      { 'fraud.country_mismatch': 'allow' },
      LOADED,
      [{ path: 'fraud.country_mismatch', to: 'allow' }],
    );
  });

  it('an edit after the dialog opens withdraws the confirmation', async () => {
    const user = userEvent.setup();
    render(form('tax'));

    await user.selectOptions(screen.getByLabelText('Prices include tax'), 'true');
    await user.click(screen.getByRole('button', { name: /Save tax/ }));
    expect(screen.getByRole('group', { name: /Confirm the tax change/ })).toBeTruthy();

    await user.selectOptions(screen.getByLabelText('Calculated by'), 'stripe');
    expect(screen.queryByRole('group', { name: /Confirm the tax change/ })).toBeNull();
    expect(save).not.toHaveBeenCalled();
  });

  it('shows the core default for a field nobody has set', () => {
    render(form('fraud'));
    // `fraud.radar_highest` is absent from the fixture. It must not read as a value: an absent
    // path means the core's own default, which for this one is to REFUSE the payment.
    const select = screen.getByLabelText(/Radar/);
    expect(select).toHaveValue('');
    expect(within(select).getByRole('option', { selected: true })).toHaveTextContent(
      /not set \(default: block/,
    );
  });

  it('saving with nothing changed asks nothing and sends nothing', async () => {
    const user = userEvent.setup();
    render(form('tax'));
    await user.click(screen.getByRole('button', { name: /Save tax/ }));
    expect(save).not.toHaveBeenCalled();
    expect(screen.getByRole('status')).toHaveTextContent('Saved.');
  });
});

describe('the support refund limit: one amount per store currency (#969)', () => {
  const limitBox = (code: string) => screen.getByLabelText(code, { exact: true });

  it('shows each store currency in its own unit, and an unlisted one as "may not"', () => {
    render(form('refunds'));
    expect(limitBox('EUR')).toHaveValue('50.00');
    // 5000 minor units of JPY is ¥5,000 — never 50.00.
    expect(limitBox('JPY')).toHaveValue('5000');
    expect(limitBox('GBP')).toHaveValue('');
    expect(screen.getByText('Empty: support may not refund in GBP.')).toBeTruthy();
  });

  it('a raised amount is sent in that currency’s minor units, after a diff in words', async () => {
    const user = userEvent.setup();
    render(form('refunds'));
    await user.clear(limitBox('EUR'));
    await user.type(limitBox('EUR'), '600');
    await user.type(limitBox('GBP'), '45');
    await user.click(screen.getByRole('button', { name: /Save refunds/ }));

    const dialog = screen.getByRole('group', { name: /Confirm the refunds change/ });
    expect(
      within(dialog).getByText(
        /^EUR €50\.00, JPY JP¥5,000; support may not refund in any other currency$/,
      ),
    ).toBeTruthy();
    expect(
      within(dialog).getByText(
        /^EUR €600\.00, GBP £45\.00, JPY JP¥5,000; support may not refund in any other currency$/,
      ),
    ).toBeTruthy();
    expect(save).not.toHaveBeenCalled();
    await user.click(within(dialog).getByRole('button', { name: 'Yes, save it' }));
    const to = { EUR: 60_000, JPY: 5000, GBP: 4500 };
    expect(save).toHaveBeenCalledWith(
      STORE,
      'refunds',
      { support_refund_limit_minor: to },
      LOADED,
      [{ path: 'support_refund_limit_minor', to }],
    );
  });

  it('emptying ONE currency means support may no longer refund in it: the entry is left out', async () => {
    const user = userEvent.setup();
    render(form('refunds'));
    await user.clear(limitBox('JPY'));
    expect(screen.getByText('Empty: support may not refund in JPY.')).toBeTruthy();
    await user.click(screen.getByRole('button', { name: /Save refunds/ }));
    await user.click(screen.getByRole('button', { name: 'Yes, save it' }));
    expect(save).toHaveBeenCalledWith(
      STORE,
      'refunds',
      { support_refund_limit_minor: { EUR: 5000 } },
      LOADED,
      [{ path: 'support_refund_limit_minor', to: { EUR: 5000 } }],
    );
  });

  it('every box empty is not "no limit": support may not refund in any currency, and the diff says so', async () => {
    const user = userEvent.setup();
    render(form('refunds'));
    await user.clear(limitBox('EUR'));
    await user.clear(limitBox('JPY'));
    await user.click(screen.getByRole('button', { name: /Save refunds/ }));
    const dialog = screen.getByRole('group', { name: /Confirm the refunds change/ });
    expect(within(dialog).getByText('support may not refund in any currency')).toBeTruthy();
    await user.click(within(dialog).getByRole('button', { name: 'Yes, save it' }));
    expect(save).toHaveBeenCalledWith(
      STORE,
      'refunds',
      { support_refund_limit_minor: {} },
      LOADED,
      [{ path: 'support_refund_limit_minor', to: {} }],
    );
  });

  it('removing the WHOLE limit is its own control, and asks first in words', async () => {
    const user = userEvent.setup();
    render(form('refunds'));
    await user.click(
      screen.getByRole('button', { name: 'Remove the limit: support may refund any amount' }),
    );
    expect(screen.getByText(/support may refund any amount, in any currency/)).toBeTruthy();
    await user.click(screen.getByRole('button', { name: /Save refunds/ }));
    const dialog = screen.getByRole('group', { name: /Confirm the refunds change/ });
    expect(
      within(dialog).getByText('not set: support may refund any amount, in any currency'),
    ).toBeTruthy();
    expect(save).not.toHaveBeenCalled();
    await user.click(within(dialog).getByRole('button', { name: 'Yes, save it' }));
    expect(save).toHaveBeenCalledWith(
      STORE,
      'refunds',
      { support_refund_limit_minor: undefined },
      LOADED,
      [{ path: 'support_refund_limit_minor', to: undefined }],
    );
  });

  it('with no limit set, it says so, and starts one per currency on request', async () => {
    const user = userEvent.setup();
    render(form('refunds', 'EUR', {}, ['EUR', 'JPY']));
    expect(screen.queryByLabelText('EUR', { exact: true })).toBeNull();
    await user.click(screen.getByRole('button', { name: 'Set a limit per currency' }));
    await user.type(limitBox('EUR'), '20');
    await user.click(screen.getByRole('button', { name: /Save refunds/ }));
    await user.click(screen.getByRole('button', { name: 'Yes, save it' }));
    expect(save).toHaveBeenCalledWith(
      STORE,
      'refunds',
      { support_refund_limit_minor: { EUR: 2000 } },
      LOADED,
      [{ path: 'support_refund_limit_minor', to: { EUR: 2000 } }],
    );
  });

  it('refuses an amount that is not one, naming the currency, before anything is sent', async () => {
    const user = userEvent.setup();
    render(form('refunds'));
    await user.clear(limitBox('EUR'));
    await user.type(limitBox('EUR'), 'lots');
    await user.click(screen.getByRole('button', { name: /Save refunds/ }));
    expect(save).not.toHaveBeenCalled();
    expect(screen.getByRole('alert')).toHaveTextContent('lots is not an amount in EUR.');
  });
});

describe('lists and the country map (#870 item 7 PR B)', () => {
  const shipping = (over: Record<string, unknown> = {}) => (
    <SettingsCardForm
      storeId={STORE}
      cardId="shipping"
      current={cardValues('shipping', {
        shipping: {
          provider: 'easypost',
          carrier_account_ids: ['ca_1', 'ca_2'],
          ...over,
        },
      })}
      updatedAt={LOADED}
      currency="EUR"
      currencies={['EUR']}
      locale="en-GB"
    />
  );

  it('shows a list one per line and sends it as an array', async () => {
    const user = userEvent.setup();
    render(shipping());

    const accounts = screen.getByLabelText(/Carrier accounts/);
    expect(accounts).toHaveValue('ca_1\nca_2');
    await user.clear(accounts);
    await user.type(accounts, 'ca_1\nca_3');
    await user.click(screen.getByRole('button', { name: /Save shipping/ }));
    await user.click(screen.getByRole('button', { name: 'Yes, save it' }));

    // Exactly one key: `provider` was not touched, so it is not sent.
    expect(save).toHaveBeenCalledWith(
      STORE,
      'shipping',
      { 'shipping.carrier_account_ids': ['ca_1', 'ca_3'] },
      LOADED,
      [{ path: 'shipping.carrier_account_ids', to: ['ca_1', 'ca_3'] }],
    );
  });

  it('asks before swapping carrier accounts, because that changes who is billed', async () => {
    const user = userEvent.setup();
    render(shipping());

    const accounts = screen.getByLabelText(/Carrier accounts/);
    await user.clear(accounts);
    await user.type(accounts, 'ca_9');
    await user.click(screen.getByRole('button', { name: /Save shipping/ }));

    const dialog = screen.getByRole('group', { name: /Confirm the shipping defaults change/ });
    expect(within(dialog).getByText('ca_1, ca_2')).toBeTruthy();
    expect(within(dialog).getByText('ca_9')).toBeTruthy();
    expect(save).not.toHaveBeenCalled();
  });

  it('reads the country map as lines and sends it as an object', async () => {
    const user = userEvent.setup();
    render(
      <SettingsCardForm
        storeId={STORE}
        cardId="fulfillment"
        current={cardValues('fulfillment', {
          fulfillment: { routing: { countries: { NL: 'wh-eu' } } },
        })}
        updatedAt={LOADED}
        currency="EUR"
        currencies={['EUR']}
        locale="en-GB"
      />,
    );

    const map = screen.getByLabelText(/Per-country overrides/);
    expect(map).toHaveValue('NL = wh-eu');
    await user.clear(map);
    await user.type(map, 'NL = wh-eu\njp: wh-jp');
    await user.click(screen.getByRole('button', { name: /Save fulfilment/ }));
    // Which warehouse ships is consequential (#971 review), so it is confirmed against the diff.
    await user.click(screen.getByRole('button', { name: 'Yes, save it' }));

    expect(save).toHaveBeenCalledWith(
      STORE,
      'fulfillment',
      // A lower-case country is upper-cased, and a colon is accepted because somebody will type one.
      { 'fulfillment.routing.countries': { NL: 'wh-eu', JP: 'wh-jp' } },
      LOADED,
      [{ path: 'fulfillment.routing.countries', to: { NL: 'wh-eu', JP: 'wh-jp' } }],
    );
  });

  it('an emptied list clears the path instead of sending an empty array', async () => {
    // `[]` is a VALUE: an empty account list would be stored as "no accounts at all". Absent is
    // what means "whatever accounts the carrier itself defaults to".
    const user = userEvent.setup();
    render(shipping());

    await user.clear(screen.getByLabelText(/Carrier accounts/));
    await user.click(screen.getByRole('button', { name: /Save shipping/ }));
    await user.click(screen.getByRole('button', { name: 'Yes, save it' }));

    expect(save).toHaveBeenCalledWith(
      STORE,
      'shipping',
      { 'shipping.carrier_account_ids': undefined },
      LOADED,
      [{ path: 'shipping.carrier_account_ids', to: undefined }],
    );
  });

  it('offers no Services box at all, because nothing in the core reads it (#971 review)', () => {
    render(shipping({ services: ['ups_ground'] }));
    // The page shows a stored value read-only, labelled as having no effect. It is never an input.
    expect(screen.queryByLabelText(/Services offered/)).toBeNull();
  });

  it('refuses two lines for the same country, naming it', async () => {
    const user = userEvent.setup();
    render(
      <SettingsCardForm
        storeId={STORE}
        cardId="fulfillment"
        current={cardValues('fulfillment', {})}
        updatedAt={LOADED}
        currency="EUR"
        currencies={['EUR']}
        locale="en-GB"
      />,
    );

    // `nl` and `NL` are the same destination: the second line would silently win.
    await user.type(screen.getByLabelText(/Per-country overrides/), 'NL = wh-eu\nnl = wh-ams');
    await user.click(screen.getByRole('button', { name: /Save fulfilment/ }));

    expect(save).not.toHaveBeenCalled();
    expect(screen.getByText(/NL is on more than one line/)).toBeTruthy();
  });

  it('shows the core default for a list nobody has set, and it is not "none"', () => {
    render(
      <SettingsCardForm
        storeId={STORE}
        cardId="shipping"
        current={cardValues('shipping', {})}
        updatedAt={LOADED}
        currency="EUR"
        currencies={['EUR']}
        locale="en-GB"
      />,
    );
    // An absent `services` offers EVERYTHING the carrier quotes. Reading it as "none offered" is
    // backwards, which is why the default is spelled out rather than left as an empty box.
    expect(screen.getByText(/not set .default: none sent/)).toBeTruthy();
    const format = screen.getByLabelText('Label format');
    expect(format).toHaveValue('');
    // An enum, not a free-text box: the core accepts only pdf/png/zpl and silently ignores the
    // rest, so a typed `PDF417` would have looked accepted.
    expect(
      within(format)
        .getAllByRole('option')
        .map((option) => option.textContent),
    ).toEqual(['not set (default: pdf)', 'pdf', 'png', 'zpl']);
  });

  it('says which line is wrong rather than dropping it', async () => {
    const user = userEvent.setup();
    render(
      <SettingsCardForm
        storeId={STORE}
        cardId="fulfillment"
        current={cardValues('fulfillment', {})}
        updatedAt={LOADED}
        currency="EUR"
        currencies={['EUR']}
        locale="en-GB"
      />,
    );

    await user.type(screen.getByLabelText(/Per-country overrides/), 'Netherlands = wh-eu');
    await user.click(screen.getByRole('button', { name: /Save fulfilment/ }));

    expect(save).not.toHaveBeenCalled();
    expect(screen.getByText(/"Netherlands = wh-eu" is not/)).toBeTruthy();
  });
});

describe('what the action says comes back to the field', () => {
  it('puts a field error on its own input', async () => {
    save.mockResolvedValue({
      status: 'error',
      fieldErrors: { 'fraud.velocity.max_orders': 'A whole number, 1 or more.' },
      formError: 'Some fields are not valid.',
    });
    const user = userEvent.setup();
    render(form('fraud'));

    await user.selectOptions(
      screen.getByLabelText(/Billing and shipping countries differ/),
      'allow',
    );
    await user.click(screen.getByRole('button', { name: /Save fraud/ }));
    await user.click(screen.getByRole('button', { name: 'Yes, save it' }));

    expect(screen.getByText('A whole number, 1 or more.')).toBeTruthy();
  });
});
