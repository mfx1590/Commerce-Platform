/**
 * #870 wave 1 item 6 (D3), the HQ template screens: which rules are offered, how a stored
 * store-bound row is shown and sent back, the duplicate name on the name, the remount on a new
 * `updated_at`, and the typed delete.
 */
import { act, render, screen, within } from '@testing-library/react';
import { startTransition } from 'react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NewTemplateForm, TemplateWorkspace } from '@/app/(hq)/marketing/templates/template-form';
import { TemplatesTable } from '@/app/(hq)/marketing/templates/templates-table';
import type { AdminComponents } from '@/lib/api/admin-client';
import type { ActionResult } from '@/lib/forms/action-result';

const push = vi.hoisted(() => vi.fn());
const refresh = vi.hoisted(() => vi.fn());
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push, replace: vi.fn(), refresh, back: vi.fn() }),
  usePathname: () => '/marketing/templates',
  useSearchParams: () => new URLSearchParams(),
}));

const RULES: AdminComponents['SegmentRules'] = {
  v: 1,
  all: [
    { any: [{ field: 'total_spent_minor', op: 'gte', value: 50000 }] },
    {
      any: [
        {
          field: 'customer_group_ids',
          op: 'not_in',
          value: ['40000000-0000-4000-8000-000000000001'],
        },
      ],
    },
    { any: [{ field: 'last_order_at', op: 'after', value: '2026-01-15T13:45:10Z' }] },
  ],
};
const TEMPLATE = {
  id: '82000000-0000-4000-8000-000000000001',
  store_id: null,
  name: 'VIP',
  description: 'Spent a lot',
  rules: RULES,
  template_id: null,
  materialised_count: 0,
  last_materialised_at: null,
  created_at: '2026-11-01T00:00:00Z',
  updated_at: '2026-12-01T10:00:00Z',
} as AdminComponents['Segment'];

beforeEach(() => vi.clearAllMocks());

function workspace(over: Partial<Parameters<typeof TemplateWorkspace>[0]> = {}) {
  return (
    <TemplateWorkspace
      template={TEMPLATE}
      rules={RULES}
      canWrite
      currencies={['EUR', 'JPY']}
      update={vi.fn().mockResolvedValue({ status: 'success', data: TEMPLATE })}
      remove={vi.fn()}
      {...over}
    />
  );
}

describe('the template form', () => {
  it('shows a stored amount in each store currency, and sends every stored row back exactly', async () => {
    const user = userEvent.setup();
    const update = vi.fn().mockResolvedValue({ status: 'success', data: TEMPLATE });
    render(workspace({ update }));
    expect(screen.getByText('Total spent at least 500.00 EUR / 50,000 JPY')).toBeInTheDocument();
    expect(screen.getByText('Customer group is not one of 1 stored group')).toBeInTheDocument();
    expect(
      screen.getByText(/in every other store this row matches everybody/i),
    ).toBeInTheDocument();
    await user.clear(screen.getByLabelText('Name'));
    await user.type(screen.getByLabelText('Name'), 'Best');
    await user.click(screen.getByRole('button', { name: 'Save template' }));
    expect(update).toHaveBeenCalledWith({
      name: 'Best',
      description: 'Spent a lot',
      rules: RULES,
    });
  });

  it('the stores not read: the bare number, said to be one', () => {
    render(workspace({ currencies: null }));
    expect(screen.getByText('Total spent at least 50000 (minor units)')).toBeInTheDocument();
    expect(screen.getByText(/currencies could not be read/)).toBeInTheDocument();
  });

  it('offers neither "Total spent" nor "Customer group", nor a count; a stored row can go', async () => {
    const user = userEvent.setup();
    const update = vi.fn().mockResolvedValue({ status: 'success', data: TEMPLATE });
    render(workspace({ update }));
    const field = screen.getByLabelText('Field');
    const offered = within(field)
      .getAllByRole('option')
      .map((o) => o.textContent);
    expect(offered).toEqual(['Orders placed', 'Last order', 'Tag', 'Marketing consent', 'Country']);
    expect(screen.queryByRole('button', { name: 'Count customers' })).not.toBeInTheDocument();
    expect(screen.getByText(/a template has no count/)).toBeInTheDocument();
    await user.click(screen.getAllByRole('button', { name: 'Remove' })[0]!);
    await user.click(screen.getByRole('button', { name: 'Save template' }));
    expect(update.mock.calls[0]![0].rules).toEqual({ v: 1, all: RULES.all.slice(1) });
  });

  it('a role that may only read sees the rules and no control that writes', () => {
    render(workspace({ canWrite: false }));
    expect(screen.getByText(/500\.00 EUR/)).toBeInTheDocument();
    expect(screen.queryByLabelText('Name')).not.toBeInTheDocument();
    for (const name of ['Save template', 'Delete template…', 'Remove', '+ and group']) {
      expect(screen.queryByRole('button', { name })).not.toBeInTheDocument();
    }
  });

  it('a name that is taken is said on the name and goes when it is changed', async () => {
    const user = userEvent.setup();
    const create = vi.fn().mockResolvedValue({
      status: 'error',
      fieldErrors: { name: 'Another template already has this name.' },
      formError: null,
    });
    render(<NewTemplateForm create={create} />);
    await user.type(screen.getByLabelText('Name'), 'VIP');
    await user.click(screen.getByRole('button', { name: 'Create template' }));
    expect(await screen.findByText('Another template already has this name.')).toBeInTheDocument();
    expect(screen.getByText('Not saved: see the name.')).toBeInTheDocument();
    expect(push).not.toHaveBeenCalled();
    await user.type(screen.getByLabelText('Name'), '2');
    expect(screen.queryByText('Another template already has this name.')).not.toBeInTheDocument();
  });

  it('creating opens the new template', async () => {
    const user = userEvent.setup();
    const create = vi.fn().mockResolvedValue({ status: 'success', data: TEMPLATE });
    render(<NewTemplateForm create={create} />);
    await user.type(screen.getByLabelText('Name'), 'VIP');
    await user.click(screen.getByRole('button', { name: 'Create template' }));
    expect(create).toHaveBeenCalledWith({
      name: 'VIP',
      description: null,
      rules: { v: 1, all: [] },
    });
    expect(push).toHaveBeenCalledWith(`/marketing/templates/${TEMPLATE.id}`);
  });
});

describe('a new updated_at under the open form', () => {
  it('shows the new record and says that unsaved changes were dropped', async () => {
    const user = userEvent.setup();
    const { rerender } = render(workspace());
    await user.type(screen.getByLabelText('Name'), ' mine');
    rerender(
      workspace({
        template: { ...TEMPLATE, name: 'By a colleague', updated_at: '2026-12-01T10:05:00Z' },
      }),
    );
    expect(screen.getByLabelText('Name')).toHaveValue('By a colleague');
    expect(screen.getByRole('alert')).toHaveTextContent(/changes were dropped/);
    await user.type(screen.getByLabelText('Name'), '!');
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  // The save runs in an async transition. `user.click` returns before React has finished it, and a
  // plain `rerender` landing then is held back: under load the old form was still on screen (the flake
  // window 10 saw). These tests settle the save themselves, so nothing depends on the timing.
  function heldSave() {
    let settle!: () => void;
    const update = vi.fn(
      () =>
        new Promise<ActionResult<typeof TEMPLATE>>((resolve) => {
          settle = () => resolve({ status: 'success', data: TEMPLATE });
        }),
    );
    return { update, settle: () => settle() };
  }
  const SAVED = { ...TEMPLATE, name: 'VIP!', updated_at: '2026-12-01T10:05:00Z' };

  it('after its own save it says "Saved", not that anything was dropped', async () => {
    const user = userEvent.setup();
    const { update, settle } = heldSave();
    const { rerender } = render(workspace({ update }));
    await user.type(screen.getByLabelText('Name'), '!');
    await user.click(screen.getByRole('button', { name: 'Save template' }));
    expect(update).toHaveBeenCalledTimes(1);
    expect(refresh).not.toHaveBeenCalled();
    await act(async () => settle());
    expect(refresh).toHaveBeenCalledTimes(1);
    await act(async () => rerender(workspace({ update, template: SAVED })));
    expect(screen.getByLabelText('Name')).toHaveValue('VIP!');
    expect(screen.getByRole('status')).toHaveTextContent(/^Saved\./);
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('also when the refreshed page arrives inside the save, as router.refresh() brings it', async () => {
    const user = userEvent.setup();
    const { update, settle } = heldSave();
    const { rerender } = render(workspace({ update }));
    refresh.mockImplementationOnce(() =>
      startTransition(() => rerender(workspace({ update, template: SAVED }))),
    );
    await user.type(screen.getByLabelText('Name'), '!');
    await user.click(screen.getByRole('button', { name: 'Save template' }));
    await act(async () => settle());
    expect(screen.getByLabelText('Name')).toHaveValue('VIP!');
    expect(screen.getByRole('status')).toHaveTextContent(/^Saved\./);
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('an edit made while the save runs is not called saved, and the remount says it was dropped', async () => {
    const user = userEvent.setup();
    const { update, settle } = heldSave();
    const { rerender } = render(workspace({ update }));
    await user.type(screen.getByLabelText('Name'), '!');
    await user.click(screen.getByRole('button', { name: 'Save template' }));
    await user.type(screen.getByLabelText('Description'), ' more');
    await act(async () => settle());
    await act(async () => rerender(workspace({ update, template: SAVED })));
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
    expect(screen.getByRole('alert')).toHaveTextContent(/changes were dropped/);
  });
});

describe('delete', () => {
  it('waits for the exact name, then returns to the list', async () => {
    const user = userEvent.setup();
    const remove = vi.fn().mockResolvedValue({ status: 'success', data: null });
    render(workspace({ remove }));
    await user.click(screen.getByRole('button', { name: 'Delete template…' }));
    const dialog = screen.getByRole('alertdialog');
    const go = within(dialog).getByRole('button', { name: 'Delete template' });
    await user.type(within(dialog).getByRole('textbox'), 'vip');
    expect(go).toBeDisabled();
    await user.clear(within(dialog).getByRole('textbox'));
    await user.type(within(dialog).getByRole('textbox'), 'VIP');
    await user.click(go);
    expect(remove).toHaveBeenCalledWith('VIP');
    expect(push).toHaveBeenCalledWith('/marketing/templates');
  });
});

describe('the list', () => {
  it('links each template and says its rules in short; no rules is "every customer"', () => {
    render(
      <TemplatesTable
        rows={[TEMPLATE, { ...TEMPLATE, id: 'x', name: 'All', rules: { v: 1, all: [] } }]}
        total={2}
        query={{ page: 1, limit: 20, sort: null, order: 'desc', q: '', filters: {} } as never}
      />,
    );
    expect(screen.getByRole('link', { name: 'VIP' })).toHaveAttribute(
      'href',
      `/marketing/templates/${TEMPLATE.id}`,
    );
    expect(screen.getByText('3 rules in 3 groups')).toBeInTheDocument();
    expect(screen.getByText('every customer')).toBeInTheDocument();
  });
});
