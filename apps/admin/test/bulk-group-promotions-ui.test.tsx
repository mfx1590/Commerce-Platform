/**
 * The bulk bars for customer groups and promotions (#870 wave 1 item 2) — what a reader is told
 * BEFORE anything is written.
 *
 * The action tests cover what reaches the API; these cover the three claims the screen makes that a
 * specialist acts on: that bulk assignment needs store admin (and that one customer can still be
 * changed), that a group with a price list changes what those customers pay, and that enabling
 * promotions publishes any drafts among them.
 */
import { render, screen, waitFor, within } from '@testing-library/react';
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
// The customers table gained #946's POST-backed search when main merged, and a client component
// importing a 'use server' module is a `server-only` throw in vitest (there is no boundary to
// erase). Fifth instance of this in three PRs: mock the action module, do not import it for real.
const searchLists = vi.hoisted(() => ({
  searchCustomersAction: vi.fn(),
  searchOrdersAction: vi.fn(),
}));
vi.mock('@/app/actions/search-lists', () => searchLists);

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
      total={40}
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

  it('offers no default: nothing is assignable until a group or the removal is chosen', async () => {
    // The picker used to default to "no group (remove)", so one mis-click took 500 customers out
    // of their group and their price list with it (#999 review).
    const user = userEvent.setup();
    render(table());
    await tick(user, '20000000-0000-4000-8000-000000000001');

    const select = screen.getByLabelText('Group to assign');
    expect(select).toHaveValue('');
    expect(
      within(select)
        .getAllByRole('option')
        .map((option) => option.textContent),
    ).toEqual(['choose a group…', 'VIP', 'Wholesale', 'no group (remove them from theirs)']);
    // No action at all until a choice is made, and the bar says why.
    expect(screen.queryByRole('button', { name: /Assign group/ })).toBeNull();
    expect(screen.getByText(/Choose a group first/)).toBeInTheDocument();
  });

  it('removal is explicit, and then says what the customers keep', async () => {
    const user = userEvent.setup();
    render(table());
    await tick(user, '20000000-0000-4000-8000-000000000001');
    await user.selectOptions(screen.getByLabelText('Group to assign'), 'remove');
    await user.click(screen.getByRole('button', { name: /Assign group/ }));

    const question = screen.getByText(/Assign 1 customer to no group\?/);
    expect(question).toHaveTextContent(/keep any price list that is not scoped to a group/);
  });

  it('sends the SEARCH’s filters when a term is active, so "all matching" means what is on screen', async () => {
    /*
     * The interaction the main merge surfaced (#999). While a term search is active the rows come
     * from `searchCustomersAction`, and `use-term-search` puts the in-memory `q` into
     * `search.query.filters` precisely so bulk actions and exports can use it. Passing the PAGE's
     * filters instead would make "all matching" resolve every customer matching the GROUP filter
     * while the reader is looking at a searched subset — more customers than they can see.
     */
    bulkCustomers.bulkAssignCustomerGroupAction.mockResolvedValue({
      status: 'success',
      data: { results: [], counts: { done: 0, skipped: 0, failed: 0, unknown: 0, refused: 0 } },
    });
    searchLists.searchCustomersAction.mockResolvedValue({
      status: 'success',
      // The action answers { rows, total } (see TermSearchRun), not the API's page shape.
      data: { rows: [customerRow(9)], total: 40 },
    });
    const user = userEvent.setup();
    render(table());

    await user.type(screen.getByRole('searchbox'), 'jane');
    await user.click(screen.getByRole('button', { name: 'Search' }));
    // Wait for the searched row itself, not just the call: the table renders the answer.
    await waitFor(() => expect(screen.getByText('person9@example.test')).toBeInTheDocument());

    await user.click(screen.getByRole('checkbox', { name: 'Select all 1 rows on this page' }));
    await user.click(screen.getByRole('button', { name: 'Select all 40 matching' }));
    await user.selectOptions(screen.getByLabelText('Group to assign'), WHOLESALE);
    await user.click(screen.getByRole('button', { name: /Assign group/ }));
    await user.type(screen.getByLabelText('Type 40 to confirm'), '40');
    await user.click(screen.getByRole('button', { name: 'Yes, assign group 40 customers' }));

    const [, , sent] = bulkCustomers.bulkAssignCustomerGroupAction.mock.calls[0] ?? [];
    expect(sent).toMatchObject({ mode: 'all-matching' });
    // The term travels as `q`, which is already one of CUSTOMER_FILTER_KEYS, so the server re-runs
    // the same search rather than a wider one.
    expect((sent as { filters: Record<string, string> }).filters).toMatchObject({ q: 'jane' });
  });

  it('sends no q when no term is active', async () => {
    bulkCustomers.bulkAssignCustomerGroupAction.mockResolvedValue({
      status: 'success',
      data: { results: [], counts: { done: 0, skipped: 0, failed: 0, unknown: 0, refused: 0 } },
    });
    const user = userEvent.setup();
    render(table());

    await user.click(screen.getByRole('checkbox', { name: 'Select all 2 rows on this page' }));
    await user.click(screen.getByRole('button', { name: 'Select all 40 matching' }));
    await user.selectOptions(screen.getByLabelText('Group to assign'), WHOLESALE);
    await user.click(screen.getByRole('button', { name: /Assign group/ }));
    await user.type(screen.getByLabelText('Type 40 to confirm'), '40');
    await user.click(screen.getByRole('button', { name: 'Yes, assign group 40 customers' }));

    const [, , sent] = bulkCustomers.bulkAssignCustomerGroupAction.mock.calls[0] ?? [];
    expect((sent as { filters: Record<string, string> }).filters).not.toHaveProperty('q');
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

  it('counts the drafts it can see AND says how many are ticked elsewhere', async () => {
    /*
     * Ticks survive paging — the selection is a set of ids, not a page — so a draft ticked on page
     * 1 used to go live from page 2 with no mention of it at all (#999 review). The dialog now says
     * what it knows and then says plainly that there are more.
     */
    const user = userEvent.setup();
    const { rerender } = render(table([promotionRow(1, 'draft'), promotionRow(2, 'draft')]));
    await tick(user, '30000000-0000-4000-8000-000000000001');
    await tick(user, '30000000-0000-4000-8000-000000000002');

    // Page two: the same two ids are still ticked, and neither row is on screen.
    rerender(table([promotionRow(3, 'draft'), promotionRow(4, 'active')]));
    await tick(user, '30000000-0000-4000-8000-000000000003');
    await user.click(screen.getByRole('button', { name: 'Enable' }));

    const question = screen.getByText(/Enable 3 promotions\?/);
    expect(question).toHaveTextContent(/One of them is a draft and will be published\./);
    expect(question).toHaveTextContent(
      /2 more are ticked on other pages — any drafts among them go live too\./,
    );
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
