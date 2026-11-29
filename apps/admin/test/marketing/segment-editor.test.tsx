/**
 * #870 wave 1 item 6 (D2), the screens: the segment editor saves name, description and rules
 * together and shows the server's own refusal (the stale save); refresh says before → after and
 * that who changed is not reported; delete waits for the typed name; a new segment says its count
 * comes after creating instead of offering one that cannot be taken.
 */
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  DeleteSegment,
  RefreshSegment,
  SegmentEditor,
} from '@/app/(store)/[storeId]/marketing/segments/[segmentId]/segment-editor';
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

describe('the segment editor', () => {
  it('saves name, description and rules together, from their current values', async () => {
    const user = userEvent.setup();
    const update = vi.fn().mockResolvedValue({ status: 'success', data: SEGMENT });
    render(<SegmentEditor segment={SEGMENT} canWrite preview={vi.fn()} update={update} />);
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
      <SegmentEditor
        segment={SEGMENT}
        canWrite
        preview={vi.fn()}
        update={vi.fn().mockResolvedValue({
          status: 'error',
          fieldErrors: {},
          formError: 'This segment was changed since you opened it, so nothing was saved.',
        })}
      />,
    );
    await user.click(screen.getByRole('button', { name: 'Save rules' }));
    expect(await screen.findByText(/nothing was saved/)).toBeInTheDocument();
  });

  it('without store_admin: no name field, no save', () => {
    render(<SegmentEditor segment={SEGMENT} canWrite={false} preview={vi.fn()} update={vi.fn()} />);
    expect(screen.queryByLabelText('Name')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Save rules' })).not.toBeInTheDocument();
  });
});

describe('refresh and delete', () => {
  it('refresh says before → after and that who changed is not reported', async () => {
    const user = userEvent.setup();
    render(
      <RefreshSegment
        refresh={vi
          .fn()
          .mockResolvedValue({ status: 'success', data: { before: 120, after: 134, at: null } })}
      />,
    );
    await user.click(screen.getByRole('button', { name: 'Refresh members' }));
    expect(await screen.findByRole('status')).toHaveTextContent(
      'Refreshed: 120 → 134 members (+14). Who joined or left is not reported.',
    );
  });

  it('delete waits for the exact name, and shows a 409 naming the campaign', async () => {
    const user = userEvent.setup();
    const remove = vi.fn().mockResolvedValue({
      status: 'error',
      fieldErrors: {},
      formError: 'Not deleted: used by “Autumn”, which has not ended.',
    });
    render(<DeleteSegment name="VIP" storeId="s1" remove={remove} />);
    await user.click(screen.getByRole('button', { name: 'Delete segment…' }));
    const dialog = screen.getByRole('alertdialog', { name: 'Delete this segment?' });
    const go = within(dialog).getByRole('button', { name: 'Delete segment' });
    await user.type(within(dialog).getByLabelText('Type the segment name to confirm'), 'vip');
    expect(go).toBeDisabled();
    await user.clear(within(dialog).getByLabelText('Type the segment name to confirm'));
    await user.type(within(dialog).getByLabelText('Type the segment name to confirm'), 'VIP');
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
    render(<NewSegmentForm storeId="s1" create={create} />);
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
