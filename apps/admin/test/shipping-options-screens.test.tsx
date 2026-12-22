/**
 * Shipping options on screen (#809): Store settings lists, adds (price in the chosen currency's own
 * units: JPY whole yen), edits and deactivates options, with the live store's 409 said in words; the
 * readiness panel turns activateStore's 409 `shipping_options` into one "Create a shipping option for
 * XX" form per uncovered country, offered only with store_admin (tax's too), else the relation needed.
 */
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ActivatePanel } from '@/app/(hq)/onboarding/[storeId]/activate-panel';
import {
  CreateShippingOptionForm,
  ShippingOptionsTable,
} from '@/components/shipping-options/shipping-option-forms';

vi.mock('server-only', () => ({}));
const refresh = vi.hoisted(() => vi.fn());
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), refresh, back: vi.fn() }),
  usePathname: () => '/',
}));
const storeActions = vi.hoisted(() => ({ activateStoreAction: vi.fn() }));
vi.mock('@/app/actions/stores', () => storeActions);
vi.mock('@/app/actions/tax-rates', () => ({
  createTaxRateAction: vi.fn(),
  updateTaxRateAction: vi.fn(),
  deleteTaxRateAction: vi.fn(),
}));
const shipActions = vi.hoisted(() => ({
  createShippingOptionAction: vi.fn(),
  createCountryShippingOptionAction: vi.fn(),
  updateShippingOptionAction: vi.fn(),
  setShippingOptionActiveAction: vi.fn(),
}));
vi.mock('@/app/actions/shipping-options', () => shipActions);

const STORE = '00000000-0000-4000-8000-000000000034';
const option = (over: Record<string, unknown> = {}) => ({
  id: '76000000-0000-4000-8000-000000000001',
  code: 'standard',
  name: 'Standard',
  carrier: 'manual',
  service: null,
  price: { amount_minor: 1980, currency: 'JPY' },
  countries: ['JP'],
  sales_channel_id: null,
  rules: {},
  is_active: true,
  updated_at: '2026-12-01T09:30:00.000Z',
  ...over,
});
const blocked = (missing: string[], shipping?: string[], tax?: string[]) => ({
  status: 'error' as const,
  fieldErrors: {},
  formError: 'Cannot activate.',
  missing,
  ...(shipping === undefined ? {} : { missingShippingCountries: shipping }),
  ...(tax === undefined ? {} : { missingTaxCountries: tax }),
});

beforeEach(() => {
  vi.clearAllMocks();
});

describe('Store settings › Shipping options', () => {
  it('lists each option with its price in its own currency and its countries', () => {
    render(
      <ShippingOptionsTable
        storeId={STORE}
        options={[
          option(),
          option({
            id: 'x',
            code: 'eu',
            price: { amount_minor: 495, currency: 'EUR' },
            countries: ['NL', 'DE'],
            is_active: false,
          }),
        ]}
        canManage
        locale="en-GB"
      />,
    );
    const jp = screen.getByRole('row', { name: 'Shipping option Standard (standard)' });
    expect(jp).toHaveTextContent('¥1,980');
    expect(jp).toHaveTextContent('JP');
    expect(jp).toHaveTextContent('active');
    const eu = screen.getByRole('row', { name: 'Shipping option Standard (eu)' });
    expect(eu).toHaveTextContent('€4.95');
    expect(eu).toHaveTextContent('NL, DE');
    expect(
      within(eu).getByRole('button', { name: 'Reactivate Standard (eu)' }),
    ).toBeInTheDocument();
  });

  it('reads only, below store_admin: no Edit or Deactivate', () => {
    render(
      <ShippingOptionsTable
        storeId={STORE}
        options={[option()]}
        canManage={false}
        locale="en-GB"
      />,
    );
    expect(screen.queryByRole('button', { name: /Edit|Deactivate/ })).toBeNull();
  });

  it('adds a JPY option: the price field asks for whole yen, and what was typed goes to the action', async () => {
    shipActions.createShippingOptionAction.mockResolvedValue({ status: 'success', data: option() });
    const user = userEvent.setup();
    render(
      <CreateShippingOptionForm
        storeId={STORE}
        currencies={['JPY', 'USD']}
        defaultCurrency="JPY"
        defaultCountry="JP"
      />,
    );
    const form = screen.getByRole('form', { name: 'Add a shipping option' });
    expect(within(form).getByText('Amount in JPY, whole units')).toBeInTheDocument();
    await user.type(within(form).getByLabelText('Code'), 'standard');
    await user.type(within(form).getByLabelText('Name'), 'Standard');
    await user.type(within(form).getByLabelText('Price (JPY)'), '1980');
    await user.click(within(form).getByRole('button', { name: 'Add shipping option' }));

    expect(shipActions.createShippingOptionAction).toHaveBeenCalledWith(STORE, {
      code: 'standard',
      name: 'Standard',
      price: '1980',
      currency: 'JPY',
      countries: 'JP',
      is_active: true,
      // This form stays the quick one (#870 item 7, B2): the default carrier, no service, every
      // channel, no rules. Carrier, service, channel and the rules are edited per option.
      carrier: 'manual',
      service: '',
      sales_channel_id: '',
      min_subtotal: '',
      max_weight_g: '',
      free_over_subtotal: '',
      live: false,
    });
    expect(await screen.findByRole('status')).toHaveTextContent(
      /^Added Standard: (JP)?¥1,980 to JP.$/,
    );
    expect(refresh).toHaveBeenCalled();
  });

  it('switching to a two-decimal currency changes what the price field asks for', async () => {
    const user = userEvent.setup();
    render(
      <CreateShippingOptionForm
        storeId={STORE}
        currencies={['JPY', 'USD']}
        defaultCurrency="JPY"
        defaultCountry="JP"
      />,
    );
    await user.selectOptions(screen.getByLabelText('Currency'), 'USD');
    expect(screen.getByLabelText('Price (USD)')).toBeInTheDocument();
    expect(screen.getByText('Amount in USD')).toBeInTheDocument();
  });

  it('deactivating on a live store, refused by the core, is said in words and stays listed', async () => {
    shipActions.setShippingOptionActiveAction.mockResolvedValue({
      status: 'error',
      fieldErrors: {},
      formError:
        "Not saved: the store is live, and this would leave JP without an active shipping option in the store's currency — carts to JP could not check out. Add or keep another active option for JP first.",
    });
    const user = userEvent.setup();
    render(<ShippingOptionsTable storeId={STORE} options={[option()]} canManage locale="en-GB" />);
    await user.click(screen.getByRole('button', { name: 'Deactivate Standard (standard)' }));

    // `is_active` alone: nothing else can be overwritten by this click (#977 review).
    expect(shipActions.setShippingOptionActiveAction).toHaveBeenCalledWith(
      STORE,
      option().id,
      false,
    );
    expect(shipActions.updateShippingOptionAction).not.toHaveBeenCalled();
    expect(
      await screen.findByText(/would leave JP without an active shipping option/),
    ).toBeInTheDocument();
    expect(refresh).not.toHaveBeenCalled();
  });

  it('edits name, price and countries in one save', async () => {
    shipActions.updateShippingOptionAction.mockResolvedValue({ status: 'success', data: option() });
    const user = userEvent.setup();
    render(<ShippingOptionsTable storeId={STORE} options={[option()]} canManage locale="en-GB" />);
    await user.click(screen.getByRole('button', { name: 'Edit Standard (standard)' }));
    const form = screen.getByRole('form', { name: 'Edit Standard (standard)' });
    const price = within(form).getByLabelText('Price (JPY)');
    expect(price).toHaveValue('1980');
    await user.clear(price);
    await user.type(price, '2200');
    await user.type(within(form).getByLabelText('Countries'), ', KR');
    await user.click(within(form).getByRole('button', { name: 'Save' }));
    // The baseline the form was rendered with goes along with what was typed, so the action can
    // refuse a save on an option that moved since (#977 review).
    expect(shipActions.updateShippingOptionAction.mock.calls[0]?.[2]).toMatchObject({
      name: 'Standard',
      price: '1980',
      countries: 'JP',
    });
    expect(shipActions.updateShippingOptionAction.mock.calls[0]?.[3]).toMatchObject({
      name: 'Standard',
      price: '2200',
      countries: 'JP, KR',
    });
    expect(shipActions.updateShippingOptionAction.mock.calls[0]?.[4]).toEqual([]);
    expect(refresh).toHaveBeenCalled();
  });

  it('deactivating sends is_active and nothing else, so no stale field can be written', async () => {
    /*
     * Two bugs, in sequence, and this is the test for the second.
     *
     * First the payload left the rules out, so deactivating WIPED the free-shipping threshold.
     * Then it carried the rules — read when the page rendered — so deactivating wrote a stale
     * snapshot back over whatever another admin had changed since: a lost update rather than a
     * wipe (#977 review). The fix is to send neither: `is_active` has its own action.
     */
    shipActions.setShippingOptionActiveAction.mockResolvedValue({
      status: 'success',
      data: option(),
    });
    const withRules = {
      ...option(),
      service: 'UPSGround',
      rules: { free_over_subtotal_minor: 10_000, live: true, promo_badge: 'xmas' },
    };
    const user = userEvent.setup();
    render(<ShippingOptionsTable storeId={STORE} options={[withRules]} canManage locale="en-GB" />);
    await user.click(screen.getByRole('button', { name: 'Deactivate Standard (standard)' }));

    expect(shipActions.setShippingOptionActiveAction).toHaveBeenCalledWith(
      STORE,
      option().id,
      false,
    );
    expect(shipActions.updateShippingOptionAction).not.toHaveBeenCalled();
  });

  it('edits the carrier fields and the rules, in the option’s own currency', async () => {
    shipActions.updateShippingOptionAction.mockResolvedValue({ status: 'success', data: option() });
    const user = userEvent.setup();
    render(<ShippingOptionsTable storeId={STORE} options={[option()]} canManage locale="en-GB" />);
    await user.click(screen.getByRole('button', { name: 'Edit Standard (standard)' }));
    const form = screen.getByRole('form', { name: 'Edit Standard (standard)' });

    await user.type(within(form).getByLabelText('Carrier service'), 'UPSGround');
    await user.type(within(form).getByLabelText('Free over subtotal (JPY)'), '10000');
    await user.click(within(form).getByLabelText(/Price from the carrier/));
    await user.click(within(form).getByRole('button', { name: 'Save' }));

    // Both of these are consequential, so the dialog comes first and nothing is sent yet.
    const dialog = screen.getByRole('group', { name: /Confirm the Standard \(standard\) change/ });
    expect(within(dialog).getByText('Free over subtotal')).toBeInTheDocument();
    expect(within(dialog).getByText('Price from the carrier')).toBeInTheDocument();
    expect(shipActions.updateShippingOptionAction).not.toHaveBeenCalled();

    await user.click(within(dialog).getByRole('button', { name: 'Yes, save it' }));
    expect(shipActions.updateShippingOptionAction.mock.calls[0]?.[3]).toMatchObject({
      service: 'UPSGround',
      free_over_subtotal: '10000',
      live: true,
    });
    // The confirmation names what it confirmed, and the action recomputes it.
    expect(shipActions.updateShippingOptionAction.mock.calls[0]?.[4]).toEqual([
      { path: 'free_over_subtotal', to: '10000' },
      { path: 'live', to: 'on' },
    ]);
  });

  it('a weight limit is saved without interrupting anyone', async () => {
    shipActions.updateShippingOptionAction.mockResolvedValue({ status: 'success', data: option() });
    const user = userEvent.setup();
    render(<ShippingOptionsTable storeId={STORE} options={[option()]} canManage locale="en-GB" />);
    await user.click(screen.getByRole('button', { name: 'Edit Standard (standard)' }));
    const form = screen.getByRole('form', { name: 'Edit Standard (standard)' });
    await user.type(within(form).getByLabelText('Up to weight (g)'), '2000');
    await user.click(within(form).getByRole('button', { name: 'Save' }));

    expect(screen.queryByRole('group', { name: /Confirm/ })).toBeNull();
    expect(shipActions.updateShippingOptionAction.mock.calls[0]?.[4]).toEqual([]);
  });

  it('flags live pricing with no service, before anything is sent', async () => {
    const user = userEvent.setup();
    render(<ShippingOptionsTable storeId={STORE} options={[option()]} canManage locale="en-GB" />);
    await user.click(screen.getByRole('button', { name: 'Edit Standard (standard)' }));
    const form = screen.getByRole('form', { name: 'Edit Standard (standard)' });
    await user.click(within(form).getByLabelText(/Price from the carrier/));

    expect(within(form).getByRole('alert')).toHaveTextContent(/Add a carrier service/);
  });

  it('names the integration live rates actually come from', async () => {
    const user = userEvent.setup();
    render(
      <ShippingOptionsTable
        storeId={STORE}
        options={[{ ...option(), service: 'UPSGround' }]}
        provider={{ read: true, name: 'easypost' }}
        canManage
        locale="en-GB"
      />,
    );
    await user.click(screen.getByRole('button', { name: 'Edit Standard (standard)' }));
    const form = screen.getByRole('form', { name: 'Edit Standard (standard)' });
    await user.click(within(form).getByLabelText(/Price from the carrier/));

    // Rates are shopped from the STORE's integration, not from the option's carrier, and the two
    // have to agree or the option silently keeps its flat price.
    expect(within(form).getByText(/Rates come from this store/)).toHaveTextContent(/easypost/);
  });

  it('says the provider is unknown when the store could not be read', async () => {
    // The table's default. Asserting "manual" here would be stating the CORE's default as a fact
    // about this store, which is exactly what the #977 review called out.
    const user = userEvent.setup();
    render(
      <ShippingOptionsTable
        storeId={STORE}
        options={[{ ...option(), service: 'UPSGround' }]}
        canManage
        locale="en-GB"
      />,
    );
    await user.click(screen.getByRole('button', { name: 'Edit Standard (standard)' }));
    const form = screen.getByRole('form', { name: 'Edit Standard (standard)' });
    await user.click(within(form).getByLabelText(/Price from the carrier/));

    expect(within(form).getByText(/could not be read/)).toBeInTheDocument();
    expect(within(form).queryByText(/Rates come from this store/)).toBeNull();
    // No claim about matching either, since there is nothing to match against.
    expect(within(form).queryByText(/will not match carrier/)).toBeNull();
  });

  it('names the manual provider’s real services, and its currencies when they do not fit', async () => {
    const user = userEvent.setup();
    render(
      <ShippingOptionsTable
        storeId={STORE}
        options={[option()]}
        provider={{ read: true, name: 'manual' }}
        canManage
        locale="en-GB"
      />,
    );
    await user.click(screen.getByRole('button', { name: 'Edit Standard (standard)' }));
    const form = screen.getByRole('form', { name: 'Edit Standard (standard)' });

    // Knowable, so named instead of a made-up "e.g. UPSGround".
    expect(
      within(form).getByText(/manual_standard, manual_express, manual_international/),
    ).toBeInTheDocument();
    // The fixture option is JPY, which the manual provider does not quote in at all.
    expect(within(form).getByText(/quotes only in EUR, GBP, USD/)).toBeInTheDocument();
  });

  it('says what happens when no usable rate comes back, wherever live is on', async () => {
    const user = userEvent.setup();
    render(
      <ShippingOptionsTable
        storeId={STORE}
        options={[{ ...option(), service: 'UPSGround' }]}
        provider={{ read: true, name: 'easypost' }}
        canManage
        locale="en-GB"
      />,
    );
    await user.click(screen.getByRole('button', { name: 'Edit Standard (standard)' }));
    const form = screen.getByRole('form', { name: 'Edit Standard (standard)' });
    await user.click(within(form).getByLabelText(/Price from the carrier/));

    const note = within(form).getByText(/charges this flat price/);
    expect(note).toHaveTextContent(/carrier is down/);
    expect(note).toHaveTextContent(/no warehouse with an address/);
    expect(note).toHaveTextContent(/free-over threshold still applies/i);
  });

  it('offers the store’s channels as a picker, not a uuid box', async () => {
    const user = userEvent.setup();
    render(
      <ShippingOptionsTable
        storeId={STORE}
        options={[option()]}
        channels={[{ id: 'c1', code: 'web-eu', name: 'Web EU', type: 'web', is_active: true }]}
        canManage
        locale="en-GB"
      />,
    );
    await user.click(screen.getByRole('button', { name: 'Edit Standard (standard)' }));
    const channel = within(
      screen.getByRole('form', { name: 'Edit Standard (standard)' }),
    ).getByLabelText('Sales channel');
    expect(
      within(channel)
        .getAllByRole('option')
        .map((option) => option.textContent),
    ).toEqual(['every channel', 'Web EU (web-eu)']);
  });
});

describe('the readiness panel’s shipping step', () => {
  const panel = (over: { canCreateTax?: boolean; canCreateShipping?: boolean } = {}) =>
    render(
      <ActivatePanel
        storeId={STORE}
        status="draft"
        defaultCurrency="JPY"
        canCreateTax={over.canCreateTax ?? true}
        canCreateShipping={over.canCreateShipping ?? true}
      />,
    );

  it('names each uncovered country, creates one option per country in the store currency, then activates', async () => {
    storeActions.activateStoreAction
      .mockResolvedValueOnce(blocked(['shipping_options'], ['JP']))
      .mockResolvedValueOnce({ status: 'success', data: { id: STORE, status: 'active' } });
    shipActions.createCountryShippingOptionAction.mockResolvedValue({
      status: 'success',
      data: { outcome: 'created', option: option({ code: 'standard-jp' }) },
    });
    const user = userEvent.setup();
    panel();
    await user.click(screen.getByRole('button', { name: 'Activate' }));

    expect(await screen.findByRole('list', { name: 'Missing prerequisites' })).toHaveTextContent(
      'a shipping option for JP',
    );
    const step = screen.getByRole('region', { name: 'Shipping options to create' });
    expect(within(step).getByRole('link', { name: 'Settings › Shipping options' })).toHaveAttribute(
      'href',
      `/${STORE}/settings#shipping-options`,
    );
    const form = within(step).getByRole('form', { name: 'Create a shipping option for JP' });
    expect(within(form).getByText('Amount in JPY, whole units')).toBeInTheDocument();
    await user.type(within(form).getByLabelText('Price (JPY)'), '1980');
    await user.click(within(form).getByRole('button', { name: 'Create a shipping option for JP' }));
    expect(shipActions.createCountryShippingOptionAction).toHaveBeenCalledWith(STORE, {
      country: 'JP',
      currency: 'JPY',
      name: 'Standard',
      price: '1980',
    });
    expect(
      await within(step).findByText('JP: shipping option created (standard-jp).'),
    ).toBeInTheDocument();
    expect(within(step).getByText(/activate again/)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Activate' }));
    expect(storeActions.activateStoreAction).toHaveBeenCalledTimes(2);
    expect(refresh).toHaveBeenCalled();
  });

  it('without store_admin: the relation it needs, no create form — for tax and shipping alike', async () => {
    storeActions.activateStoreAction.mockResolvedValue(
      blocked(['tax_rates', 'shipping_options'], ['JP'], ['JP']),
    );
    const user = userEvent.setup();
    panel({ canCreateTax: false, canCreateShipping: false });
    await user.click(screen.getByRole('button', { name: 'Activate' }));

    const shipping = await screen.findByRole('region', { name: 'Shipping options to create' });
    expect(shipping).toHaveTextContent(
      `Creating shipping options needs store_admin on store:${STORE}.`,
    );
    expect(within(shipping).queryByRole('form')).toBeNull();
    const tax = screen.getByRole('region', { name: 'Tax rates to create' });
    expect(tax).toHaveTextContent(`Creating tax rates needs store_admin on store:${STORE}.`);
    expect(within(tax).queryByRole('form')).toBeNull();
  });

  it('a refused create stays on its form, in words', async () => {
    storeActions.activateStoreAction.mockResolvedValue(blocked(['shipping_options'], ['JP']));
    shipActions.createCountryShippingOptionAction.mockResolvedValue({
      status: 'error',
      fieldErrors: { price: 'JPY has no decimals.' },
      formError: null,
    });
    const user = userEvent.setup();
    panel();
    await user.click(screen.getByRole('button', { name: 'Activate' }));
    const form = await screen.findByRole('form', { name: 'Create a shipping option for JP' });
    await user.type(within(form).getByLabelText('Price (JPY)'), '19.5');
    await user.click(within(form).getByRole('button', { name: 'Create a shipping option for JP' }));
    expect(await within(form).findByText('JPY has no decimals.')).toBeInTheDocument();
    expect(screen.queryByText(/JP: shipping option created/)).toBeNull();
  });

  it('an inactive standard option is reactivated rather than refused, and the panel says so', async () => {
    storeActions.activateStoreAction.mockResolvedValue(blocked(['shipping_options'], ['JP']));
    shipActions.createCountryShippingOptionAction.mockResolvedValue({
      status: 'success',
      data: { outcome: 'reactivated', option: option({ code: 'standard-jp' }) },
    });
    const user = userEvent.setup();
    panel();
    await user.click(screen.getByRole('button', { name: 'Activate' }));
    const form = await screen.findByRole('form', { name: 'Create a shipping option for JP' });
    await user.type(within(form).getByLabelText('Price (JPY)'), '1980');
    await user.click(within(form).getByRole('button', { name: 'Create a shipping option for JP' }));
    expect(
      await screen.findByText('JP: the inactive option standard-jp was reactivated.'),
    ).toBeInTheDocument();
  });
});
