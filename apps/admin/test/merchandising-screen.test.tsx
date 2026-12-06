/**
 * Search merchandising, the screen (#870 wave 1 item 5, PR C): filters in the URL, read-only for
 * store_staff, rules naming products shoppers would not see, the publish result per rule (and the
 * API's counts disagreeing, said), the editor choosing products by name and holding Save on a
 * problem.
 */
import { fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { RulesScreen } from '@/app/(store)/[storeId]/catalog/merchandising/rules-screen';
import { publishShown, ruleFields, type MerchandisingRule } from '@/lib/catalog/merchandising';

const replace = vi.hoisted(() => vi.fn());
const refresh = vi.hoisted(() => vi.fn());
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), replace, refresh, back: vi.fn() }),
  usePathname: () => '/s1/catalog/merchandising',
}));
const actions = vi.hoisted(() => ({
  bulkRulesAction: vi.fn(),
  publishRulesAction: vi.fn(),
  createRuleAction: vi.fn(),
  updateRuleAction: vi.fn(),
  searchProductsForRuleAction: vi.fn(),
}));
vi.mock('@/app/actions/merchandising', () => actions);

const CAT = '00000000-0000-4000-8000-000000000201';
const P1 = '00000000-0000-4000-8000-000000000301';
const P2 = '00000000-0000-4000-8000-000000000302';
const P3 = '00000000-0000-4000-8000-000000000303';
const NOW = '2026-11-25T12:00:00.000Z';

const base = {
  pins: [] as string[],
  boosts: [] as { product_id: string; weight: number }[],
  buries: [] as string[],
  enabled: true,
  starts_at: null,
  ends_at: null,
  published_at: '2026-11-20T00:00:00Z',
  created_at: '2026-11-01T00:00:00Z',
  updated_at: '2026-11-01T00:00:00Z',
};
const KITCHEN: MerchandisingRule = {
  ...base,
  id: '30000000-0000-4000-8000-000000000501',
  scope: { type: 'category', category_id: CAT, query: null },
  pins: [P1, P2],
  boosts: [{ product_id: P3, weight: 60 }],
  updated_at: '2026-11-21T00:00:00Z',
};
const TOWEL: MerchandisingRule = {
  ...base,
  id: '30000000-0000-4000-8000-000000000502',
  scope: { type: 'query', category_id: null, query: 'towel' },
  enabled: false,
  published_at: null,
};

function screenFor({
  canAdmin = true,
  filters = {} as Record<string, string>,
  rules = [KITCHEN, TOWEL],
} = {}) {
  return render(
    <RulesScreen
      storeId="s1"
      rules={rules}
      categories={[{ id: CAT, name: 'Kitchen' }]}
      categoriesError={null}
      products={{
        [P1]: { title: 'Linen tea towel', status: 'published' },
        [P2]: { title: null, status: 'missing' },
        [P3]: { title: 'Apron', status: 'archived' },
      }}
      unreadNames={0}
      filters={filters}
      canAdmin={canAdmin}
      now={NOW}
    />,
  );
}

beforeEach(() => vi.clearAllMocks());

describe('the rules list', () => {
  it('each rule: scope in words, state, counts, never published, products shoppers would not see', () => {
    screenFor();
    const rows = within(screen.getByRole('table')).getAllByRole('row').slice(1);
    expect(rows[0]).toHaveTextContent('Category Kitchen');
    expect(rows[0]).toHaveTextContent('Live');
    expect(rows[0]).toHaveTextContent('2 / 1 / 0');
    expect(rows[0]).toHaveTextContent(
      '1 product no longer exists; 1 not published (draft or archived)',
    );
    expect(rows[1]).toHaveTextContent('Search “towel”');
    expect(rows[1]).toHaveTextContent('Disabled');
    expect(rows[1]).toHaveTextContent('never published');
  });

  it('a rule that is off now says when it was LAST included, not that it is in the index', () => {
    screenFor({
      rules: [
        KITCHEN,
        { ...KITCHEN, id: '30000000-0000-4000-8000-000000000503', enabled: false },
        { ...KITCHEN, id: '30000000-0000-4000-8000-000000000504', ends_at: '2026-11-24T00:00:00Z' },
      ],
    });
    const cells = within(screen.getByRole('table'))
      .getAllByRole('row')
      .slice(1)
      .map((row) => within(row).getAllByRole('cell')[5]!.textContent);
    expect(cells[0]).not.toContain('last included');
    expect(cells[1]).toMatch(/^last included 2026-11-20/);
    expect(cells[2]).toMatch(/^last included 2026-11-20/);
  });

  it('filters go to the URL and apply to the full list', async () => {
    const user = userEvent.setup();
    screenFor();
    await user.selectOptions(screen.getByLabelText('State'), 'disabled');
    expect(replace).toHaveBeenCalledWith('/s1/catalog/merchandising?state=disabled');
    screenFor({ filters: { scope: 'query' } });
    expect(screen.getAllByText(/1 of 2 rules match the filters/)[0]).toBeInTheDocument();
  });

  it('store_staff reads: no New rule, no publish, no selection, no edit', () => {
    screenFor({ canAdmin: false });
    expect(screen.queryByRole('button', { name: 'New rule' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Publish to search/ })).not.toBeInTheDocument();
    expect(screen.queryByRole('checkbox')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^Edit/ })).not.toBeInTheDocument();
  });

  it('ticking a rule offers Enable, Disable and Delete…', async () => {
    const user = userEvent.setup();
    screenFor();
    await user.click(screen.getByRole('checkbox', { name: 'Select Search “towel”' }));
    const bar = screen.getByRole('region', { name: 'Bulk actions' });
    for (const name of ['Enable', 'Disable', 'Delete…']) {
      expect(within(bar).getByRole('button', { name })).toBeInTheDocument();
    }
  });
});

describe('Publish to search', () => {
  it('says what a publish now does, asks, then reports every rule and a disagreement', async () => {
    const user = userEvent.setup();
    actions.publishRulesAction.mockResolvedValue({
      status: 'success',
      data: {
        index: 'brand-a_products',
        published: 2,
        skipped: 1,
        mismatch:
          'The search service counted 2 published and 1 skipped; the rules read back show 1 published and 1 skipped.',
        rows: [
          { id: KITCHEN.id, outcome: 'published', why: 'In the index since 2026-11-25T12:00:01Z.' },
          { id: TOWEL.id, outcome: 'skipped', why: 'Disabled.' },
        ],
      },
    });
    screenFor();
    expect(screen.getByText(/A publish now puts/)).toHaveTextContent(
      'A publish now puts 1 live rule in the search index and skips 1',
    );
    await user.click(screen.getByRole('button', { name: 'Publish to search…' }));
    await user.click(screen.getByRole('button', { name: 'Yes, publish' }));
    const result = await screen.findByRole('region', { name: 'Publish result' });
    expect(within(result).getByRole('status')).toHaveTextContent(
      'Published to brand-a_products: 2 in the index, 1 skipped.',
    );
    expect(within(result).getByRole('alert')).toHaveTextContent('counted 2 published');
    expect(within(result).getByText('Category Kitchen').closest('li')).toHaveTextContent(
      'Published',
    );
    expect(within(result).getByText('Search “towel”').closest('li')).toHaveTextContent(
      'SkippedSearch “towel”Disabled.',
    );
    expect(refresh).toHaveBeenCalled();
  });

  it('a refused publish shows the reason; nothing is reported as published', async () => {
    const user = userEvent.setup();
    actions.publishRulesAction.mockResolvedValue({
      status: 'error',
      fieldErrors: {},
      formError:
        'Nothing was published: no search credentials (the store has no search index or credentials set up).',
    });
    screenFor();
    await user.click(screen.getByRole('button', { name: 'Publish to search…' }));
    await user.click(screen.getByRole('button', { name: 'Yes, publish' }));
    expect(await screen.findByText(/Nothing was published/)).toBeInTheDocument();
    expect(screen.queryByRole('region', { name: 'Publish result' })).not.toBeInTheDocument();
  });
});

describe('the editor', () => {
  it('products are chosen by name; one already in a list is not offered twice; the scope is fixed on edit', async () => {
    const user = userEvent.setup();
    actions.searchProductsForRuleAction.mockResolvedValue({
      status: 'success',
      data: [
        { id: P1, title: 'Linen tea towel', status: 'published' },
        { id: '00000000-0000-4000-8000-000000000304', title: 'Oven glove', status: 'draft' },
      ],
    });
    actions.updateRuleAction.mockResolvedValue({ status: 'success', data: KITCHEN });
    screenFor();
    await user.click(screen.getByRole('button', { name: 'Edit Category Kitchen' }));
    const form = screen.getByRole('form', { name: 'Edit Category Kitchen' });
    expect(within(form).getByRole('radio', { name: 'A category' })).toBeDisabled();
    await user.type(within(form).getByLabelText('Find a product to add to hidden'), 'o');
    fireEvent.keyDown(within(form).getByLabelText('Find a product to add to hidden'), {
      key: 'Enter',
    });
    const found = await within(form).findByRole('list', { name: 'Products to add to hidden' });
    expect(
      within(found).getByRole('button', { name: 'Add Linen tea towel to hidden' }),
    ).toBeDisabled();
    expect(within(found).getByText(/draft: not shown to shoppers/)).toBeInTheDocument();
    await user.click(within(found).getByRole('button', { name: 'Add Oven glove to hidden' }));
    // Hiding asks first, by name, and locks the fields; only then is anything sent.
    const GLOVE = '00000000-0000-4000-8000-000000000304';
    expect(within(form).getByRole('region', { name: 'What this save changes' })).toHaveTextContent(
      'Hidden from this search: Oven glove',
    );
    await user.click(within(form).getByRole('button', { name: 'Save rule' }));
    const ask = within(form).getByRole('alertdialog', { name: 'Hide these products?' });
    expect(ask).toHaveTextContent('Not ranked last: removed from its results');
    expect(within(ask).getByRole('listitem')).toHaveTextContent('Oven glove');
    expect(within(form).getByRole('checkbox', { name: 'Enabled' })).toBeDisabled();
    expect(actions.updateRuleAction).not.toHaveBeenCalled();
    await user.click(within(ask).getByRole('button', { name: 'Yes, hide and save' }));
    expect(actions.updateRuleAction).toHaveBeenCalledWith(
      's1',
      KITCHEN.id,
      ruleFields(KITCHEN),
      expect.objectContaining({ pins: [P1, P2], buries: [GLOVE] }),
      [GLOVE],
    );
    expect(refresh).toHaveBeenCalled();
  });

  it('a bad weight holds Save and says why', async () => {
    const user = userEvent.setup();
    screenFor();
    await user.click(screen.getByRole('button', { name: 'Edit Category Kitchen' }));
    const weight = screen.getByRole('spinbutton', { name: 'Weight of Apron' });
    await user.clear(weight);
    await user.type(weight, '150');
    expect(screen.getByText('A boost weight is a whole number from 1 to 100.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Save rule' })).toBeDisabled();
  });

  it('pins move up and down', async () => {
    const user = userEvent.setup();
    actions.updateRuleAction.mockResolvedValue({ status: 'success', data: KITCHEN });
    screenFor();
    await user.click(screen.getByRole('button', { name: 'Edit Category Kitchen' }));
    await user.click(screen.getByRole('button', { name: 'Move Linen tea towel down' }));
    await user.click(screen.getByRole('button', { name: 'Save rule' }));
    expect(actions.updateRuleAction).toHaveBeenCalledWith(
      's1',
      KITCHEN.id,
      ruleFields(KITCHEN),
      expect.objectContaining({ pins: [P2, P1] }),
      [],
    );
  });
});

describe('what the screen claims (follow-up to #963)', () => {
  it('says the storefront does not read the rules yet, with the issue; never "shown last"', async () => {
    const user = userEvent.setup();
    const { container } = screenFor();
    const gap = screen.getByRole('note', { name: 'Storefront gap' });
    expect(gap).toHaveTextContent(
      'These rules are published to the search index. The storefront’s product list does not read them yet',
    );
    expect(within(gap).getByRole('link')).toHaveAttribute(
      'href',
      expect.stringMatching(/issues\/985$/),
    );
    // Published, then stamped later by the same publish: not "changed since" (#986).
    expect(screen.queryByText(/changed since/i)).toBeNull();
    await user.click(screen.getByRole('button', { name: 'Edit Category Kitchen' }));
    expect(container).toHaveTextContent('Not ranked last: not there at all.');
    expect(container).not.toHaveTextContent(/shown last/i);
    expect(container).toHaveTextContent('does not start by itself');
  });

  it('the publish dialog names what goes out, what it hides and what does NOT go out, and sends that', async () => {
    const user = userEvent.setup();
    const hiding = { ...KITCHEN, buries: [P1], pins: [] };
    const later: MerchandisingRule = {
      ...TOWEL,
      id: '30000000-0000-4000-8000-000000000503',
      scope: { type: 'query', category_id: null, query: 'advent' },
      enabled: true,
      starts_at: '2026-12-10T09:00:00Z',
    };
    actions.publishRulesAction.mockResolvedValue({
      status: 'error',
      fieldErrors: {},
      formError: 'no',
    });
    render(
      <RulesScreen
        storeId="s1"
        rules={[hiding, later, TOWEL]}
        categories={[{ id: CAT, name: 'Kitchen' }]}
        categoriesError={null}
        products={{ [P1]: { title: 'Linen tea towel', status: 'published' } }}
        unreadNames={0}
        filters={{}}
        canAdmin
        now={NOW}
      />,
    );
    expect(screen.getByText('Publish again after 2026-12-10 09:00 UTC')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Publish to search…' }));
    expect(
      within(screen.getByRole('list', { name: 'Goes out' })).getByRole('listitem'),
    ).toHaveTextContent('Category Kitchen — hidden from this search: Linen tea towel');
    const stays = within(screen.getByRole('list', { name: 'Not in this publish' }));
    expect(stays.getAllByRole('listitem').map((li) => li.textContent)).toEqual([
      'Search “advent”: starts 2026-12-10 09:00 UTC: NOT in this publish. Publish again after it starts.',
      'Search “towel”: disabled',
    ]);
    await user.click(screen.getByRole('button', { name: 'Yes, publish' }));
    expect(actions.publishRulesAction).toHaveBeenCalledWith(
      's1',
      publishShown([hiding, later, TOWEL], new Date(NOW)),
    );
    expect(refresh).toHaveBeenCalled(); // refused: the list is read again
  });

  it('the query filter works without the address ever holding it', async () => {
    const user = userEvent.setup();
    const { container } = screenFor();
    await user.type(screen.getByRole('textbox', { name: 'Query contains' }), 'tow');
    expect(screen.queryByRole('button', { name: 'Edit Category Kitchen' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Edit Search “towel”' })).toBeInTheDocument();
    await user.selectOptions(screen.getByRole('combobox', { name: 'Scope' }), 'query');
    const addresses = [
      ...replace.mock.calls.map(([url]) => String(url)),
      ...[...container.querySelectorAll('[href]')].map((el) => el.getAttribute('href') ?? ''),
    ];
    expect(addresses).toContain('/s1/catalog/merchandising?scope=query');
    expect(addresses.filter((a) => /[?&]q=|tow/.test(a))).toEqual([]);
  });

  it('a product in two lists the core accepts can be added, with a warning', async () => {
    const user = userEvent.setup();
    actions.searchProductsForRuleAction.mockResolvedValue({
      status: 'success',
      data: [{ id: P1, title: 'Linen tea towel', status: 'published' }],
    });
    screenFor();
    await user.click(screen.getByRole('button', { name: 'Edit Category Kitchen' }));
    await user.type(screen.getByLabelText('Find a product to add to boosted'), 'l{Enter}');
    await user.click(await screen.findByRole('button', { name: 'Add Linen tea towel to boosted' }));
    expect(screen.getByRole('note', { name: 'Products in two lists' })).toHaveTextContent(
      'Linen tea towel is pinned and boosted',
    );
    expect(screen.getByRole('button', { name: 'Save rule' })).toBeEnabled();
  });
});
