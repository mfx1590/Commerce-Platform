/**
 * The bulk bars for customer groups and promotions (#870 wave 1 item 2) — what a reader is told
 * BEFORE anything is written.
 *
 * The action tests cover what reaches the API; these cover the three claims the screen makes that a
 * specialist acts on: that bulk assignment needs store admin (and that one customer can still be
 * changed), that a group with a price list changes what those customers pay, and that enabling
 * promotions publishes any drafts among them.
 */
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { SEED } from './fixtures/principals';

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn(), replace: vi.fn() }),
  usePathname: () => '/list',
  useSearchParams: () => new URLSearchParams(),
}));

const bulkCustomers = vi.hoisted(() => ({ bulkAssignCustomerGroupAction: vi.fn() }));
vi.mock('@/app/actions/bulk-customers', () => bulkCustomers);
const bulkPromotions = vi.hoisted(() => ({ bulkSetPromotionStatusAction: vi.fn() }));
vi.mock('@/app/actions/bulk-promotions', () => bulkPromotions);

const { CustomersTable } = await import('@/app/(store)/[storeId]/customers/customers-table');
const { PromotionsTable } = await import('@/app/(store)/[storeId]/promotions/promotions-table');
const { forCustomerRow } = await import('@/lib/customers/projection');
const { forPromotionRow } = await import('@/lib/promotions/projection');

const STORE = SEED.stores.brandA;
const WHOLESALE = '40000000-0000-4000-8000-000000000001';
const VIP = '40000000-0000-4000-8000-000000000002';
const QUERY = { page: 1, limit: 20, sort: 'created_at', order: 'desc' as const, filters: {} };

/**
 * Rows are built with the REAL projections, not by hand: `CustomerRow` and `PromotionRow` are
 * branded `ClientSafe` types, so a hand-written object does not typecheck — and a fixture that
 * cannot drift from the type the component receives is the whole point (the #977 lesson).
 */
const customerRow = (n: number) =>
  forCustomerRow({
    id: `20000000-0000-4000-8000-${String(n).padStart(12, '0')}`,
    identity_id: null,
    email: `person${n}@example.test`,
    first_name: 'Jane',
    last_name: `Number ${n}`,
    phone: null,
    customer_group_id: null,
    status: 'registered',
    consent: {},
    created_at: '2026-01-01T00:00:00Z',
  });

const promotionRow = (n: number, status: 'draft' | 'active' | 'disabled' = 'draft') =>
  forPromotionRow(
    {
      id: `30000000-0000-4000-8000-${String(n).padStart(12, '0')}`,
      code: `SAVE${n}`,
      name: `Promotion ${n}`,
      type: 'percentage',
      value: 1000,
      currency: null,
      status,
      starts_at: null,
      ends_at: null,
      usage_limit: null,
      usage_count: 0,
      stackable: false,
      exclusive: false,
      rules: { get_discount_bp: 0 },
    },
    'en-GB',
  );

/** Tick one row by id, the way the shared table names its checkboxes. */
async function tick(user: ReturnType<typeof userEvent.setup>, id: string): Promise<void> {
  await user.click(screen.getByRole('checkbox', { name: `Select row ${id}` }));
}

beforeEach(() => {
  vi.clearAllMocks();
});

describe('the customers bulk bar', () => {
  const table = (over: Record<string, unknown> = {}) => (
    <CustomersTable
      storeId={STORE}
      rows={[customerRow(1), customerRow(2)]}
      total={2}
      query={QUERY}
      groupNames={{ [WHOLESALE]: 'Wholesale', [VIP]: 'VIP' }}
      canAssignGroup
      {...over}
    />
  );

  it('tells a support reader why they cannot, and what they can still do', async () => {
    const user = userEvent.setup();
    render(table({ canAssignGroup: false }));
    await tick(user, '20000000-0000-4000-8000-000000000001');

    const bar = screen.getByText(/Bulk assignment needs store admin/);
    expect(bar).toHaveTextContent(/price lists and promotions/);
    // The point of saying it rather than hiding it: the detail page still works.
    expect(bar).toHaveTextContent(/one customer’s group on their own page/);
    expect(screen.queryByRole('button', { name: /Assign group/ })).toBeNull();
  });

  it('offers the groups by name, with "no group" meaning removal', async () => {
    const user = userEvent.setup();
    render(table());
    await tick(user, '20000000-0000-4000-8000-000000000001');

    const select = screen.getByLabelText('Group to assign');
    expect(
      within(select)
        .getAllByRole('option')
        .map((option) => option.textContent),
    ).toEqual(['no group (remove)', 'VIP', 'Wholesale']);
  });

  it('says in the confirmation that a group with a price list changes what they pay', async () => {
    const user = userEvent.setup();
    render(table({ groupsWithPriceList: [WHOLESALE] }));
    await tick(user, '20000000-0000-4000-8000-000000000001');
    await user.selectOptions(screen.getByLabelText('Group to assign'), WHOLESALE);
    await user.click(screen.getByRole('button', { name: /Assign group/ }));

    const question = screen.getByText(/Assign 1 customer to Wholesale\?/);
    expect(question).toHaveTextContent(/price list, so what these customers pay changes/);
    // Nothing is sent until the count is typed: this rewrites customer records.
    expect(bulkCustomers.bulkAssignCustomerGroupAction).not.toHaveBeenCalled();
  });

  it('does not claim a price change for a group that has none', async () => {
    const user = userEvent.setup();
    render(table({ groupsWithPriceList: [WHOLESALE] }));
    await tick(user, '20000000-0000-4000-8000-000000000001');
    await user.selectOptions(screen.getByLabelText('Group to assign'), VIP);
    await user.click(screen.getByRole('button', { name: /Assign group/ }));

    expect(screen.getByText(/Assign 1 customer to VIP\?/)).not.toHaveTextContent(
      /what these customers pay changes/,
    );
  });
});

describe('the promotions bulk bar', () => {
  const table = (rows: ReturnType<typeof promotionRow>[], canManage = true) => (
    <PromotionsTable
      storeId={STORE}
      rows={rows}
      total={rows.length}
      query={QUERY}
      canManage={canManage}
    />
  );

  it('is not offered at all without the relation — no selection, so nothing to misread', () => {
    render(table([promotionRow(1)], false));
    // The shared table shows row checkboxes only when a bulk action exists, so without the
    // relation there is no selection UI at all. (Customers is deliberately different: there the
    // bar explains why bulk assignment is store-admin only, which needs a selection to appear in.)
    expect(screen.queryByRole('checkbox', { name: /^Select / })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Enable' })).toBeNull();
  });

  it('says how many of the ticked promotions are drafts that would be published', async () => {
    const user = userEvent.setup();
    render(table([promotionRow(1, 'draft'), promotionRow(2, 'draft')]));
    await tick(user, '30000000-0000-4000-8000-000000000001');
    await tick(user, '30000000-0000-4000-8000-000000000002');
    await user.click(screen.getByRole('button', { name: 'Enable' }));

    const question = screen.getByText(/Enable 2 promotions\?/);
    expect(question).toHaveTextContent(/2 of them are drafts and will be published/);
    expect(question).toHaveTextContent(/dates have passed is reported as not discounting/);
  });

  it('says nothing about drafts when none are ticked', async () => {
    const user = userEvent.setup();
    render(table([promotionRow(1, 'disabled')]));
    await tick(user, '30000000-0000-4000-8000-000000000001');
    await user.click(screen.getByRole('button', { name: 'Enable' }));

    expect(screen.getByText(/Enable 1 promotion\?/)).not.toHaveTextContent(/drafts/);
  });

  it('warns that disabling takes a discount out of a basket already holding it', async () => {
    const user = userEvent.setup();
    render(table([promotionRow(1, 'active')]));
    await tick(user, '30000000-0000-4000-8000-000000000001');
    await user.click(screen.getByRole('button', { name: 'Disable…' }));

    expect(screen.getByText(/Disable 1 promotion\?/)).toHaveTextContent(
      /loses it at the next price calculation/,
    );
    expect(bulkPromotions.bulkSetPromotionStatusAction).not.toHaveBeenCalled();
  });
});
