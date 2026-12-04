/**
 * #870 wave 1 item 6 (D1), the screens: every edit starts at the current values; an untouched
 * campaign saves back exactly as it was (seconds in a date, metadata) with the `updated_at` it was
 * rendered with; the budget goes in minor units of its currency; delete waits for the typed name;
 * the feed editor keeps the mapping and unknown filter keys; the attribution window goes to the URL.
 */
import { fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  CampaignEditor,
  DeleteCampaign,
} from '@/app/(store)/[storeId]/marketing/campaigns/[campaignId]/campaign-editor';
import { FeedEditor } from '@/app/(store)/[storeId]/marketing/feeds/[feedId]/feed-editor';
import { AttributionControls } from '@/app/(store)/[storeId]/marketing/attribution-controls';
import type { AdminComponents } from '@/lib/api/admin-client';

const replace = vi.hoisted(() => vi.fn());
const push = vi.hoisted(() => vi.fn());
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push, replace, refresh: vi.fn(), back: vi.fn() }),
  usePathname: () => '/s1/marketing',
}));

const PROMO = '70000000-0000-4000-8000-000000000001';
const SEG = '71000000-0000-4000-8000-000000000001';
const CAMPAIGN = {
  id: '80000000-0000-4000-8000-000000000001',
  store_id: 's1',
  name: 'Autumn',
  type: 'email',
  status: 'draft',
  starts_at: '2026-12-01T09:00:30Z',
  ends_at: null,
  budget: { amount_minor: 150000, currency: 'EUR' },
  utm_source: 'newsletter',
  utm_medium: 'email',
  utm_campaign: 'autumn',
  promotion_id: PROMO,
  segment_id: null,
  landing_path: '/autumn',
  external_ref: null,
  launched_at: null,
  ended_at: null,
  metadata: { owner_note: 'keep me' },
  created_at: '2026-11-01T00:00:00Z',
  updated_at: '2026-11-20T10:00:00Z',
} as unknown as AdminComponents['Campaign'];

function editor(save = vi.fn().mockResolvedValue({ status: 'success', data: CAMPAIGN })) {
  render(
    <CampaignEditor
      campaign={CAMPAIGN}
      currencies={['EUR', 'JPY']}
      promotions={[{ id: PROMO, name: 'Autumn 10%' }]}
      segments={[{ id: SEG, name: 'VIP' }]}
      save={save}
    />,
  );
  return save;
}

beforeEach(() => vi.clearAllMocks());

describe('the campaign editor', () => {
  it('starts at the current values; an untouched save sends the campaign back exactly, with its updated_at', async () => {
    const user = userEvent.setup();
    const save = editor();
    expect(screen.getByLabelText('Name')).toHaveValue('Autumn');
    expect(screen.getByLabelText('Budget amount')).toHaveValue('1500.00');
    expect(screen.getByLabelText('Promotion')).toHaveValue(PROMO);
    await user.click(screen.getByRole('button', { name: 'Save campaign' }));
    expect(save).toHaveBeenCalledWith('2026-11-20T10:00:00Z', {
      name: 'Autumn',
      type: 'email',
      starts_at: '2026-12-01T09:00:30Z',
      ends_at: null,
      budget: { amount_minor: 150000, currency: 'EUR' },
      utm_source: 'newsletter',
      utm_medium: 'email',
      utm_campaign: 'autumn',
      promotion_id: PROMO,
      segment_id: null,
      landing_path: '/autumn',
      external_ref: null,
      metadata: { owner_note: 'keep me' },
    });
  });

  it('a budget is typed in major units and sent in minor units of its currency; a segment is chosen by name', async () => {
    const user = userEvent.setup();
    const save = editor();
    const amount = screen.getByLabelText('Budget amount');
    await user.clear(amount);
    await user.type(amount, '1980');
    await user.selectOptions(screen.getByLabelText('Budget currency'), 'JPY');
    await user.selectOptions(screen.getByLabelText('Segment'), 'VIP');
    await user.click(screen.getByRole('button', { name: 'Save campaign' }));
    expect(save.mock.calls[0]![1]).toMatchObject({
      budget: { amount_minor: 1980, currency: 'JPY' },
      segment_id: SEG,
    });
  });

  it('a budget that is not money holds Save and says why; a cleared budget is null', async () => {
    const user = userEvent.setup();
    const save = editor();
    const amount = screen.getByLabelText('Budget amount');
    await user.clear(amount);
    await user.type(amount, '12.345');
    expect(screen.getByRole('button', { name: 'Save campaign' })).toBeDisabled();
    await user.clear(amount);
    await user.click(screen.getByRole('button', { name: 'Save campaign' }));
    expect(save.mock.calls[0]![1].budget).toBeNull();
  });

  it('the stale refusal is shown, nothing is claimed saved', async () => {
    const user = userEvent.setup();
    editor(
      vi.fn().mockResolvedValue({
        status: 'error',
        fieldErrors: {},
        formError: 'This campaign was changed since you opened it, so nothing was saved.',
      }),
    );
    await user.click(screen.getByRole('button', { name: 'Save campaign' }));
    expect(await screen.findByText(/nothing was saved/)).toBeInTheDocument();
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
  });
});

describe('#974 review: the budget when the store could not be read', () => {
  it('no budget input; saving sends the budget back exactly as it was', async () => {
    const user = userEvent.setup();
    const save = vi.fn().mockResolvedValue({ status: 'success', data: CAMPAIGN });
    render(
      <CampaignEditor
        campaign={CAMPAIGN}
        currencies={null}
        promotions={[]}
        segments={[]}
        save={save}
      />,
    );
    expect(screen.queryByLabelText('Budget amount')).not.toBeInTheDocument();
    expect(screen.queryByLabelText('Budget currency')).not.toBeInTheDocument();
    expect(screen.getByRole('note')).toHaveTextContent("store's currencies could not be read");
    await user.click(screen.getByRole('button', { name: 'Save campaign' }));
    expect(save.mock.calls[0]![1].budget).toEqual({ amount_minor: 150000, currency: 'EUR' });
  });

  it('no invented EUR: a campaign without a budget and an unread store stays without one', async () => {
    const user = userEvent.setup();
    const save = vi.fn().mockResolvedValue({ status: 'success', data: CAMPAIGN });
    render(
      <CampaignEditor
        campaign={{ ...CAMPAIGN, budget: null } as typeof CAMPAIGN}
        currencies={null}
        promotions={[]}
        segments={[]}
        save={save}
      />,
    );
    expect(screen.queryByText(/EUR/)).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Save campaign' }));
    expect(save.mock.calls[0]![1].budget).toBeNull();
  });

  it('a legacy currency is offered only as the kept current one, and said', () => {
    render(
      <CampaignEditor
        campaign={
          { ...CAMPAIGN, budget: { amount_minor: 5000, currency: 'GBP' } } as typeof CAMPAIGN
        }
        currencies={['EUR', 'JPY']}
        promotions={[]}
        segments={[]}
        save={vi.fn()}
      />,
    );
    const options = within(screen.getByLabelText('Budget currency')).getAllByRole('option');
    expect(options.map((o) => o.textContent)).toEqual([
      'GBP (kept as it is: no longer a store currency)',
      'EUR',
      'JPY',
    ]);
  });
});

describe('delete', () => {
  it('waits for the exact name', async () => {
    const user = userEvent.setup();
    const remove = vi.fn().mockResolvedValue({ status: 'success', data: null });
    render(<DeleteCampaign name="Autumn" storeId="s1" remove={remove} />);
    await user.click(screen.getByRole('button', { name: 'Delete draft…' }));
    const dialog = screen.getByRole('alertdialog', { name: 'Delete this campaign?' });
    const go = within(dialog).getByRole('button', { name: 'Delete campaign' });
    expect(go).toBeDisabled();
    await user.type(within(dialog).getByLabelText('Type the campaign name to confirm'), 'autumn');
    expect(go).toBeDisabled();
    await user.clear(within(dialog).getByLabelText('Type the campaign name to confirm'));
    await user.type(within(dialog).getByLabelText('Type the campaign name to confirm'), 'Autumn');
    await user.click(go);
    expect(remove).toHaveBeenCalledWith('Autumn');
    expect(push).toHaveBeenCalledWith('/s1/marketing/campaigns');
  });
});

describe('the feed editor', () => {
  it('keeps the mapping and unknown filter keys; categories by name; tags de-duplicated', async () => {
    const user = userEvent.setup();
    const CAT = '72000000-0000-4000-8000-000000000001';
    const save = vi.fn().mockResolvedValue({ status: 'success', data: {} });
    render(
      <FeedEditor
        feed={
          {
            id: 'f1',
            name: 'Google',
            channel: 'google_merchant',
            locale: 'en-GB',
            currency: 'EUR',
            status: 'active',
            filters: { tags: ['linen'], future_key: 1 },
            mapping: { brand: 'Brand A' },
            updated_at: '2026-11-20T10:00:00Z',
          } as unknown as AdminComponents['ProductFeed']
        }
        currencies={['EUR']}
        locales={['en-GB']}
        categories={[{ id: CAT, name: 'Kitchen' }]}
        save={save}
      />,
    );
    expect(screen.getByText(/brand → "Brand A"/)).toBeInTheDocument();
    await user.click(screen.getByRole('checkbox', { name: 'Kitchen' }));
    const tags = screen.getByLabelText(/Tags/);
    await user.clear(tags);
    await user.type(tags, 'linen, kitchen, linen');
    await user.click(screen.getByRole('button', { name: 'Save feed' }));
    expect(save).toHaveBeenCalledWith('2026-11-20T10:00:00Z', {
      name: 'Google',
      channel: 'google_merchant',
      locale: 'en-GB',
      currency: 'EUR',
      status: 'active',
      mapping: { brand: 'Brand A' },
      filters: {
        future_key: 1,
        category_ids: [CAT],
        tags: ['linen', 'kitchen'],
        in_stock_only: false,
      },
    });
  });
});

describe('#974 review: a feed in error', () => {
  const ERRORED = {
    id: 'f2',
    name: 'Meta',
    channel: 'meta',
    locale: 'en-GB',
    currency: 'EUR',
    status: 'error',
    filters: {},
    mapping: {},
    updated_at: '2026-11-20T10:00:00Z',
  } as unknown as AdminComponents['ProductFeed'];

  // The core writes `draft` when a save leaves the status out, and refuses `error`: there is no save
  // that keeps it, so none is made until someone chooses.
  it('is shown as "error" and is not saved until a status is chosen', async () => {
    const user = userEvent.setup();
    const save = vi.fn().mockResolvedValue({ status: 'success', data: {} });
    render(
      <FeedEditor
        feed={ERRORED}
        currencies={['EUR']}
        locales={['en-GB']}
        categories={[]}
        save={save}
      />,
    );
    const status = screen.getByLabelText('Status');
    expect(status).toHaveValue('error');
    expect(within(status).getByRole('option', { selected: true })).toHaveTextContent(
      'error — the last publish failed; choose a status to save',
    );
    expect(status).toHaveAccessibleDescription(/Choose the status this feed should have/);
    expect(screen.getByRole('button', { name: 'Save feed' })).toBeDisabled();
    // Enter in a field submits the form past the button: still nothing saved.
    fireEvent.submit(screen.getByRole('form', { name: 'Edit feed' }));
    expect(save).not.toHaveBeenCalled();

    await user.selectOptions(status, 'paused');
    expect(screen.queryByText(/Choose the status this feed should have/)).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Save feed' }));
    expect(save).toHaveBeenCalledTimes(1);
    expect(save.mock.calls[0]![1]).toMatchObject({ status: 'paused' });
  });
});

describe('the page refreshes under an open form (a launch, a publish, a save)', () => {
  // The stale check is only as good as the pair it sends: values and `updated_at` from ONE read.
  it('campaign: the form shows the new record, so old values never travel with a new updated_at', async () => {
    const user = userEvent.setup();
    const save = vi.fn().mockResolvedValue({ status: 'success', data: CAMPAIGN });
    const ui = (campaign: typeof CAMPAIGN) => (
      <CampaignEditor
        campaign={campaign}
        currencies={['EUR']}
        promotions={[]}
        segments={[]}
        save={save}
      />
    );
    const { rerender } = render(ui(CAMPAIGN));
    rerender(
      ui({ ...CAMPAIGN, name: 'Renamed by a colleague', updated_at: '2026-11-20T10:05:00Z' }),
    );
    expect(screen.getByLabelText('Name')).toHaveValue('Renamed by a colleague');
    await user.click(screen.getByRole('button', { name: 'Save campaign' }));
    expect(save.mock.calls[0]![0]).toBe('2026-11-20T10:05:00Z');
    expect(save.mock.calls[0]![1]).toMatchObject({ name: 'Renamed by a colleague' });
    // "Saved." survives the remount the save itself causes.
    rerender(ui({ ...CAMPAIGN, updated_at: '2026-11-20T10:06:00Z' }));
    expect(screen.getByRole('status')).toHaveTextContent('Saved.');
  });

  it('feed: a publish that failed while the form was open shows as error and holds Save', () => {
    const feed = {
      id: 'f3',
      name: 'Meta',
      channel: 'meta',
      locale: 'en-GB',
      currency: 'EUR',
      status: 'active',
      filters: {},
      mapping: {},
      updated_at: '2026-11-20T10:00:00Z',
    } as unknown as AdminComponents['ProductFeed'];
    const ui = (f: typeof feed) => (
      <FeedEditor
        feed={f}
        currencies={['EUR']}
        locales={['en-GB']}
        categories={[]}
        save={vi.fn()}
      />
    );
    const { rerender } = render(ui(feed));
    expect(screen.getByRole('button', { name: 'Save feed' })).toBeEnabled();
    rerender(ui({ ...feed, status: 'error', updated_at: '2026-11-20T10:05:00Z' }));
    expect(screen.getByLabelText('Status')).toHaveValue('error');
    expect(screen.getByRole('button', { name: 'Save feed' })).toBeDisabled();
  });
});

describe('the attribution window', () => {
  it('touch and range go to the URL, other parameters kept', async () => {
    const user = userEvent.setup();
    render(
      <AttributionControls
        search={{ x: '1' }}
        fromDay="2026-10-28"
        toDay="2026-11-26"
        touch="last"
      />,
    );
    await user.selectOptions(screen.getByLabelText('Touch'), 'first');
    expect(replace).toHaveBeenLastCalledWith('/s1/marketing?x=1&touch=first');
  });
});
