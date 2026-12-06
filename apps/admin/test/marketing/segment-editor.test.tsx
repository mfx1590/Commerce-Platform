/**
 * #870 wave 1 item 6 (D2), the screens: the segment editor saves name, description and rules
 * together and shows the server's own refusal (the stale save); refresh says before → after and
 * that who changed is not reported; delete waits for the typed name; a new segment says its count
 * comes after creating instead of offering one that cannot be taken.
 */
import { act, fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { SegmentWorkspace } from '@/app/(store)/[storeId]/marketing/segments/[segmentId]/segment-editor';
import { NewSegmentForm } from '@/app/(store)/[storeId]/marketing/segments/new/new-segment-form';
import type { AdminComponents } from '@/lib/api/admin-client';

const push = vi.hoisted(() => vi.fn());
const refresh = vi.hoisted(() => vi.fn());
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push, replace: vi.fn(), refresh, back: vi.fn() }),
  usePathname: () => '/s1/marketing/segments',
}));

const SEGMENT = {
  id: '81000000-0000-4000-8000-000000000001',
  store_id: 's1',
  name: 'VIP',
  description: 'Bought twice',
  rules: { v: 1, all: [] },
  template_id: null,
  materialised_count: 120,
  last_materialised_at: null,
  created_at: '2026-11-01T00:00:00Z',
  updated_at: '2026-11-20T10:00:00Z',
} as unknown as AdminComponents['Segment'];

beforeEach(() => vi.clearAllMocks());

const STORED_RULES = {
  v: 1,
  all: [
    { any: [{ field: 'total_spent_minor', op: 'gte', value: 10000 }] },
    { any: [{ field: 'last_order_at', op: 'after', value: '2026-01-15T13:45:10Z' }] },
  ],
};

function workspace(over: Partial<Parameters<typeof SegmentWorkspace>[0]> = {}) {
  return (
    <SegmentWorkspace
      segment={SEGMENT}
      storeId="s1"
      canWrite
      currency="EUR"
      preview={vi.fn()}
      update={vi.fn().mockResolvedValue({ status: 'success', data: SEGMENT })}
      refresh={vi.fn()}
      remove={vi.fn()}
      {...over}
    />
  );
}

describe('the segment editor', () => {
  it('saves name, description and rules together, from their current values', async () => {
    const user = userEvent.setup();
    const update = vi.fn().mockResolvedValue({ status: 'success', data: SEGMENT });
    render(workspace({ update }));
    expect(screen.getByLabelText('Name')).toHaveValue('VIP');
    await user.clear(screen.getByLabelText('Name'));
    await user.type(screen.getByLabelText('Name'), 'Loyal');
    await user.click(screen.getByRole('button', { name: 'Save rules' }));
    expect(update).toHaveBeenCalledWith({
      name: 'Loyal',
      description: 'Bought twice',
      rules: { v: 1, all: [] },
    });
    expect(refresh).toHaveBeenCalled();
  });

  it("shows the server's own refusal — the stale save — not a generic one", async () => {
    const user = userEvent.setup();
    render(
      workspace({
        update: vi.fn().mockResolvedValue({
          status: 'error',
          fieldErrors: {},
          formError: 'This segment was changed since you opened it, so nothing was saved.',
        }),
      }),
    );
    await user.click(screen.getByRole('button', { name: 'Save rules' }));
    expect(await screen.findByText(/nothing was saved/)).toBeInTheDocument();
    expect(screen.queryByText(/^Saved\./)).not.toBeInTheDocument();
  });

  it('without store_admin: no name field, no save, no refresh, no delete', () => {
    render(workspace({ canWrite: false }));
    expect(screen.queryByLabelText('Name')).not.toBeInTheDocument();
    for (const name of ['Save rules', 'Refresh members', 'Delete segment…']) {
      expect(screen.queryByRole('button', { name })).not.toBeInTheDocument();
    }
  });
});

describe('#976 review: amounts and dates in the form', () => {
  const segment = { ...SEGMENT, rules: STORED_RULES } as unknown as typeof SEGMENT;

  it('shows 10 000 minor units as 100.00 EUR and a saved instant as its day; an untouched save is exact', async () => {
    const user = userEvent.setup();
    const update = vi.fn().mockResolvedValue({ status: 'success', data: segment });
    render(workspace({ segment, update }));
    expect(screen.getByLabelText('Value in EUR')).toHaveValue('100.00');
    // A date input given a full ISO string is blank: this is the value the browser shows.
    expect(screen.getByLabelText('Value')).toHaveValue('2026-01-15');
    expect(screen.getByText(/Saved as 2026-01-15 13:45:10 UTC, and kept exactly/)).toBeVisible();
    await user.click(screen.getByRole('button', { name: 'Save rules' }));
    expect(update.mock.calls[0]![0].rules).toEqual(STORED_RULES);
  });

  it('the store’s currency not read: the amount is not shown, and nothing can be saved or counted', () => {
    render(workspace({ segment, currency: null }));
    expect(screen.getByText(/currency could not be read/)).toBeInTheDocument();
    expect(screen.queryByDisplayValue('10000')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Save rules' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Count customers' })).toBeDisabled();
  });
});

describe('refresh', () => {
  it('says it runs the saved rules, then before → after and that who changed is not reported', async () => {
    const user = userEvent.setup();
    render(
      workspace({
        refresh: vi
          .fn()
          .mockResolvedValue({ status: 'success', data: { before: 120, after: 134, at: null } }),
      }),
    );
    expect(screen.getByText('Runs the saved rules.')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Refresh members' }));
    expect(await screen.findByRole('status')).toHaveTextContent(
      'Refreshed: 120 → 134 members (+14). Who joined or left is not reported.',
    );
  });

  it('is held while the form has unsaved changes — a name or a rule — and back when they are undone', async () => {
    const user = userEvent.setup();
    render(workspace());
    const button = screen.getByRole('button', { name: 'Refresh members' });
    await user.type(screen.getByLabelText('Name'), 's');
    expect(button).toBeDisabled();
    expect(screen.getByText(/Save your changes first/)).toBeInTheDocument();
    await user.type(screen.getByLabelText('Name'), '{Backspace}');
    expect(button).toBeEnabled();
    await user.click(screen.getByRole('button', { name: '+ and group' }));
    expect(button).toBeDisabled();
    await user.click(screen.getByRole('button', { name: 'Remove' }));
    expect(button).toBeEnabled();
  });
});

describe('what the page says around the form (#976 nits)', () => {
  const at = (updated_at: string) => ({ segment: { ...SEGMENT, updated_at } });

  it('a changed date is no longer "saved as", and midnight needs no note', async () => {
    const rules = {
      v: 1,
      all: [{ any: [{ field: 'last_order_at', op: 'after', value: '2026-01-15T00:00:00Z' }] }],
    };
    const { unmount } = render(workspace({ segment: { ...SEGMENT, rules } as never }));
    expect(screen.queryByText(/Saved as/)).not.toBeInTheDocument();
    unmount();
    render(workspace({ segment: { ...SEGMENT, rules: STORED_RULES } as never }));
    fireEvent.change(screen.getByLabelText('Value'), { target: { value: '2026-02-01' } });
    expect(screen.queryByText(/Saved as/)).not.toBeInTheDocument();
  });

  it('"Saved. The members change at the next refresh." goes when that refresh has run', async () => {
    const user = userEvent.setup();
    const done = { status: 'success', data: { before: 1, after: 2, at: null } };
    const props = { refresh: vi.fn().mockResolvedValue(done) };
    const { rerender } = render(workspace(props));
    await user.click(screen.getByRole('button', { name: 'Save rules' }));
    rerender(workspace({ ...props, ...at('2026-11-20T10:05:00Z') }));
    expect(screen.getByText(/^Saved\./)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Refresh members' }));
    expect(await screen.findByText(/1 → 2 members/)).toBeInTheDocument();
    expect(screen.queryByText(/^Saved\./)).not.toBeInTheDocument();
  });

  it('says when newer values replaced unsaved edits, and not after its own save', async () => {
    const user = userEvent.setup();
    const { rerender } = render(workspace());
    await user.type(screen.getByLabelText('Name'), '!');
    await user.click(screen.getByRole('button', { name: 'Save rules' }));
    rerender(workspace(at('2026-11-20T10:05:00Z')));
    expect(screen.queryByText(/changes were dropped/)).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: '+ and group' }));
    rerender(workspace(at('2026-11-20T10:06:00Z')));
    expect(screen.getByText(/changes were dropped/)).toBeInTheDocument();
    await user.type(screen.getByLabelText('Name'), '!');
    expect(screen.queryByText(/changes were dropped/)).not.toBeInTheDocument();
  });

  it('edits made while the save was running are not called saved', async () => {
    const user = userEvent.setup();
    let finish: (value: unknown) => void = () => {};
    const update = vi.fn().mockReturnValue(new Promise((resolve) => (finish = resolve)));
    const { rerender } = render(workspace({ update }));
    await user.click(screen.getByRole('button', { name: 'Save rules' }));
    await user.type(screen.getByLabelText('Name'), '!');
    await act(async () => finish({ status: 'success', data: SEGMENT }));
    rerender(workspace({ update, ...at('2026-11-20T10:05:00Z') }));
    expect(screen.getByText(/changes were dropped/)).toBeInTheDocument();
    expect(screen.queryByText(/^Saved\./)).not.toBeInTheDocument();
  });
});

describe('the page refreshes under an open form', () => {
  it('the form shows the new record, so old values never travel with a new updated_at', async () => {
    const user = userEvent.setup();
    const { rerender } = render(workspace());
    await user.type(screen.getByLabelText('Name'), ' (mine)');
    // `update` is bound to the page's CURRENT updated_at, so what it sends must be current too.
    const update = vi.fn().mockResolvedValue({ status: 'success', data: SEGMENT });
    const renamed = { ...SEGMENT, name: 'By a colleague', updated_at: '2026-11-20T10:05:00Z' };
    rerender(workspace({ segment: renamed, update }));
    expect(screen.getByLabelText('Name')).toHaveValue('By a colleague');
    expect(screen.getByRole('button', { name: 'Refresh members' })).toBeEnabled();
    await user.click(screen.getByRole('button', { name: 'Save rules' }));
    expect(update.mock.calls[0]![0]).toMatchObject({ name: 'By a colleague' });
    // "Saved." survives the remount the save causes, and goes at the next edit.
    rerender(workspace({ segment: { ...renamed, updated_at: '2026-11-20T10:06:00Z' }, update }));
    expect(screen.getByRole('status')).toHaveTextContent(
      'Saved. The members change at the next refresh.',
    );
    await user.type(screen.getByLabelText('Name'), '!');
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
  });
});

describe('delete', () => {
  it('waits for the exact name, and shows a 409 naming the campaign', async () => {
    const user = userEvent.setup();
    const remove = vi.fn().mockResolvedValue({
      status: 'error',
      fieldErrors: {},
      formError: 'Not deleted: used by “Autumn”, which has not ended.',
    });
    render(workspace({ remove }));
    await user.click(screen.getByRole('button', { name: 'Delete segment…' }));
    const dialog = screen.getByRole('alertdialog', { name: 'Delete this segment?' });
    const go = within(dialog).getByRole('button', { name: 'Delete segment' });
    const typed = within(dialog).getByLabelText('Type the segment name to confirm');
    await user.type(typed, 'vip');
    expect(go).toBeDisabled();
    await user.clear(typed);
    await user.type(typed, 'VIP');
    await user.click(go);
    expect(remove).toHaveBeenCalledWith('VIP');
    expect(await within(dialog).findByText(/used by “Autumn”/)).toBeInTheDocument();
    expect(push).not.toHaveBeenCalled();
  });
});

describe('a new segment', () => {
  it('says the count comes after creating, and creates with the rules', async () => {
    const user = userEvent.setup();
    const create = vi.fn().mockResolvedValue({ status: 'success', data: { id: 'new-id' } });
    render(<NewSegmentForm storeId="s1" currency="EUR" create={create} />);
    expect(screen.queryByRole('button', { name: 'Count customers' })).not.toBeInTheDocument();
    expect(
      screen.getByText(/counted on the segment's page once it is created/),
    ).toBeInTheDocument();
    await user.type(screen.getByLabelText('Name'), 'First-timers');
    await user.click(screen.getByRole('button', { name: 'Create segment' }));
    expect(create).toHaveBeenCalledWith(
      expect.objectContaining({ name: 'First-timers', description: null }),
    );
    expect(push).toHaveBeenCalledWith('/s1/marketing/segments/new-id');
  });
});
