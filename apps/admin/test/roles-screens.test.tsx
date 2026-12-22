import { render, screen, within } from '@testing-library/react';
import type { ReactNode } from 'react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import RolesPage from '@/app/(hq)/roles/page';
import { AssignRoleForm, InviteUserForm } from '@/app/(hq)/roles/role-forms';
import { SEED, type PrincipalKey } from './fixtures/principals';
import type * as SectionGuard from '@/components/shell/section-guard';

vi.mock('server-only', () => ({}));
const refresh = vi.hoisted(() => vi.fn());
const push = vi.hoisted(() => vi.fn());
/** The URL the table reads for its kept parameters; set it per test. */
const url = vi.hoisted(() => ({ current: new URLSearchParams() }));
vi.mock('next/navigation', () => ({
  // `DataTable` reads the current query string (keepParams, #870 item 2).
  useSearchParams: () => url.current,
  useRouter: () => ({ push, refresh, back: vi.fn() }),
  usePathname: () => '/roles',
}));
const actions = vi.hoisted(() => ({
  inviteUserAction: vi.fn(),
  assignRoleAction: vi.fn(),
  revokeRoleAction: vi.fn(),
}));
vi.mock('@/app/actions/roles', () => actions);
// The term never reaches the URL (#946, #1009 review): the search box calls this action.
const search = vi.hoisted(() => ({ searchStaffUsersAction: vi.fn() }));
vi.mock('@/app/actions/search-lists', () => search);
// An async server component cannot render nested in RTL; the page tests pass through it and the
// guard itself is called directly below (and pinned per role in test/role-access.test.ts).
vi.mock('@/components/shell/section-guard', () => ({
  HqSectionGuard: ({ children }: { children: ReactNode }) => children,
}));
const principalOf = vi.hoisted(() => ({ current: 'owner' as string }));
vi.mock('@/lib/principal', () => ({
  loadPrincipal: async () => {
    if (principalOf.current.startsWith('fail:')) {
      const status = Number(principalOf.current.slice('fail:'.length));
      return {
        ok: false,
        status,
        error:
          status === 0
            ? { code: 'network_error', message: 'fetch failed' }
            : {
                code: status === 401 ? 'unauthorized' : 'internal',
                message: 'authorization service unavailable',
              },
      };
    }
    return {
      ok: true,
      status: 200,
      data: (await import('./fixtures/principals')).principals[principalOf.current as PrincipalKey],
    };
  },
}));
const api = vi.hoisted(() => ({
  listUsers: vi.fn(),
  listStores: vi.fn(),
  listUserRoles: vi.fn(),
  listAuditLog: vi.fn(),
}));
vi.mock('@/lib/api/admin', () => api);

const USER = '00000000-0000-4000-8000-000000000044';
const ORG = '00000000-0000-4000-8000-000000000001';
const ok = <T,>(data: T) => ({ ok: true as const, status: 200, data });
const stores = [{ id: SEED.stores.brandA, label: 'Brand A (brand-a)' }];

beforeEach(() => {
  vi.clearAllMocks();
  url.current = new URLSearchParams();
  principalOf.current = 'owner';
  search.searchStaffUsersAction.mockResolvedValue({
    status: 'success',
    data: { rows: [], total: 0 },
  });
  api.listUsers.mockResolvedValue(
    ok({
      items: [
        {
          id: USER,
          email: 'store-admin@example.com',
          display_name: 'Sam StoreAdmin',
          status: 'active',
          last_login_at: '2026-10-08T09:00:00Z',
        },
      ],
      page: 1,
      limit: 20,
      total: 60,
    }),
  );
  api.listStores.mockResolvedValue(
    ok({
      items: [{ id: SEED.stores.brandA, code: 'brand-a', name: 'Brand A' }],
      page: 1,
      limit: 100,
      total: 1,
    }),
  );
  api.listUserRoles.mockResolvedValue(
    ok({
      items: [
        {
          id: '00000000-0000-4000-8000-000000000071',
          relation: 'store_admin',
          object_type: 'store',
          object_id: SEED.stores.brandA,
          created_at: '2026-09-04T00:00:00Z',
        },
      ],
    }),
  );
  api.listAuditLog.mockResolvedValue(
    ok({
      items: [
        {
          id: '00000000-0000-4000-8000-000000000081',
          store_id: SEED.stores.brandA,
          actor_id: USER,
          actor_type: 'staff',
          action: 'product.published',
          entity_type: 'product',
          entity_id: '00000000-0000-4000-8000-000000000091',
          before: { title: 'secret-before' },
          after: null,
          request_id: null,
          created_at: '2026-10-07T12:00:00Z',
        },
      ],
      page: 1,
      limit: 20,
      total: 1,
    }),
  );
});

async function renderPage(params: Record<string, string | string[]> = {}) {
  render(await RolesPage({ searchParams: Promise.resolve(params) }));
}

describe('the roles screen', () => {
  it.each(['storeAdmin', 'finance'] as const)(
    '%s gets the 403 panel naming owner on hq',
    async (role) => {
      principalOf.current = role;
      const { HqSectionGuard } = await vi.importActual<typeof SectionGuard>(
        '@/components/shell/section-guard',
      );
      render(await HqSectionGuard({ id: 'roles', children: <p>the roles screen</p> }));
      expect(screen.queryByText('the roles screen')).toBeNull();
      expect(document.body).toHaveTextContent(/You need the owner relation on organization:hq/);
    },
  );

  it.each([
    ['fail:503', 'Admin API returned 503'],
    ['fail:401', 'Your session has ended'],
    ['fail:0', 'Could not reach the Admin API'],
  ])(
    'a failed /admin/me (%s) is shown as what it is, never "you need the owner relation" (#860)',
    async (failure, title) => {
      principalOf.current = failure;
      const { HqSectionGuard } = await vi.importActual<typeof SectionGuard>(
        '@/components/shell/section-guard',
      );
      render(await HqSectionGuard({ id: 'roles', children: <p>the roles screen</p> }));
      expect(screen.queryByText('the roles screen')).toBeNull();
      expect(screen.getByText(title)).toBeInTheDocument();
      expect(document.body).not.toHaveTextContent(/You need the owner relation/);
      expect(document.body).not.toHaveTextContent(/You do not have access/);
    },
  );

  it('the store guard reports a failed /admin/me the same way', async () => {
    principalOf.current = 'fail:503';
    const { StoreSectionGuard } = await vi.importActual<typeof SectionGuard>(
      '@/components/shell/section-guard',
    );
    render(
      await StoreSectionGuard({
        storeId: SEED.stores.brandA,
        id: 'catalog',
        children: <p>the catalog</p>,
      }),
    );
    expect(screen.getByText('Admin API returned 503')).toBeInTheDocument();
    expect(document.body).not.toHaveTextContent(/You need the/);
  });

  it('owner passes the real guard', async () => {
    const { HqSectionGuard } = await vi.importActual<typeof SectionGuard>(
      '@/components/shell/section-guard',
    );
    render(await HqSectionGuard({ id: 'roles', children: <p>the roles screen</p> }));
    expect(screen.getByText('the roles screen')).toBeInTheDocument();
  });

  it('owner sees the users and the invite form', async () => {
    await renderPage();
    const table = screen.getByRole('table', { name: 'Staff users' });
    expect(within(table).getByText('Sam StoreAdmin')).toBeInTheDocument();
    expect(screen.getByRole('form', { name: 'Invite a staff user' })).toBeInTheDocument();
    expect(api.listUserRoles).not.toHaveBeenCalled();
  });

  it('managing a user lists their relations with Revoke, and their audit entries per store with actor_id', async () => {
    await renderPage({ user: USER });
    const relations = screen.getByRole('list', { name: 'Relations' });
    expect(within(relations).getByText('Brand A (brand-a)')).toBeInTheDocument();
    expect(
      within(relations).getByRole('button', { name: 'Revoke store_admin on Brand A (brand-a)' }),
    ).toBeInTheDocument();
    expect(api.listAuditLog).toHaveBeenCalledWith({
      actor_id: USER,
      store_id: SEED.stores.brandA,
      limit: 20,
    });
    expect(screen.getByText('product.published')).toBeInTheDocument();
    // The before/after bodies are never rendered.
    expect(document.body.innerHTML).not.toContain('secret-before');
  });

  it('a service account is marked, offers View, and its card is read-only (#860)', async () => {
    const CRM = '00000000-0000-4000-8000-000000000061';
    api.listUsers.mockResolvedValue(
      ok({
        items: [
          {
            id: CRM,
            email: 'crm-sync@service.invalid',
            display_name: 'CRM sync (service)',
            status: 'active',
            last_login_at: null,
          },
        ],
        page: 1,
        limit: 20,
        total: 1,
      }),
    );
    api.listUserRoles.mockResolvedValue(
      ok({
        items: [
          {
            id: '00000000-0000-4000-8000-000000000072',
            relation: 'support',
            object_type: 'store',
            object_id: SEED.stores.brandA,
            created_at: '2026-09-04T00:00:00Z',
          },
        ],
      }),
    );
    await renderPage({ user: CRM });
    const row = screen.getByRole('row', { name: /CRM sync \(service\)/ });
    expect(within(row).getByText('service account')).toBeInTheDocument();
    expect(within(row).getByRole('link', { name: 'View CRM sync (service)' })).toHaveTextContent(
      'View',
    );
    expect(within(row).queryByRole('link', { name: /^Manage/ })).toBeNull();

    expect(screen.getByRole('note')).toHaveTextContent(
      'pnpm --filter @platform/auth-sdk provision:service-accounts',
    );
    const relations = screen.getByRole('list', { name: 'Relations' });
    expect(within(relations).getByText('support')).toBeInTheDocument();
    expect(within(relations).queryByRole('button', { name: /^Revoke/ })).toBeNull();
    expect(screen.queryByRole('form', { name: /Assign/i })).toBeNull();
  });

  it('a person still gets Manage, Revoke and the assign form', async () => {
    await renderPage({ user: USER });
    expect(screen.getByRole('link', { name: 'Manage Sam StoreAdmin' })).toBeInTheDocument();
    expect(screen.queryByRole('note')).toBeNull();
  });

  it('a user id that is not a uuid selects nobody', async () => {
    await renderPage({ user: '../x' });
    expect(api.listUserRoles).not.toHaveBeenCalled();
  });

  it('refuses two selections: ?user=a&user=b selects nobody rather than guessing', async () => {
    // A repeated parameter is a crafted or a mangled URL. Picking one of them is how a panel ends
    // up showing one person's relations under another person's name (#1009 review).
    await renderPage({ user: [USER, '00000000-0000-4000-8000-000000000045'] });
    expect(api.listUserRoles).not.toHaveBeenCalled();
    expect(screen.queryByRole('list', { name: 'Relations' })).toBeNull();
  });

  it('shows the panel for a person who is NOT on the page in view, by id', async () => {
    /*
     * The #1009 BLOCK itself: the list is one page now, so `?user=` plus page 2 (or a sort, or a
     * search) used to leave the panel empty — the person was looked for in `items`. Everything in
     * the panel is read by the id; the name is the only thing the Admin API cannot give for one
     * (no `getUser` — CONTRACT CHANGE #1013), so the id stands in for it.
     */
    const OFF_PAGE = '00000000-0000-4000-8000-000000000045';
    await renderPage({ user: OFF_PAGE, page: '2' });

    expect(api.listUserRoles).toHaveBeenCalledWith(OFF_PAGE);
    expect(api.listAuditLog).toHaveBeenCalledWith({
      actor_id: OFF_PAGE,
      store_id: SEED.stores.brandA,
      limit: 20,
    });
    // The panel is there, and says who it is as well as it can.
    expect(
      screen.getByRole('heading', { name: `Selected: ${OFF_PAGE.slice(0, 8)}` }),
    ).toBeVisible();
    const relations = screen.getByRole('list', { name: 'Relations' });
    expect(within(relations).getByText('Brand A (brand-a)')).toBeInTheDocument();
    expect(
      within(relations).getByRole('button', { name: 'Revoke store_admin on Brand A (brand-a)' }),
    ).toBeInTheDocument();
    expect(screen.getByText('product.published')).toBeInTheDocument();
    expect(screen.getByRole('form', { name: /Assign/i })).toBeInTheDocument();
  });

  it('a well-formed id that is nobody says so, and offers no Assign form', async () => {
    // #1009 re-review. A 404 from `listUserRoles` is the only unambiguous "no such staff user" the
    // admin can get today (the contract documents none; `getUser` — #1013 — is the real answer).
    api.listUserRoles.mockResolvedValue({
      ok: false,
      status: 404,
      error: { code: 'not_found', message: 'no such user' },
    });
    await renderPage({ user: '00000000-0000-4000-8000-0000000000ff' });

    expect(screen.getByRole('heading', { name: 'No such staff user' })).toBeVisible();
    expect(document.body).toHaveTextContent('No staff user with this id');
    // Nothing to assign a relation to, so nothing is offered — and no error panel pretending the
    // Admin API broke.
    expect(screen.queryByRole('form', { name: /Assign/i })).toBeNull();
    expect(screen.queryByRole('list', { name: 'Relations' })).toBeNull();
    expect(screen.queryByText('What this person changed')).toBeNull();
  });

  it('a service account selected off-page is still read-only (#860 by id)', async () => {
    const CRM = '00000000-0000-4000-8000-000000000061';
    await renderPage({ user: CRM });
    expect(screen.getByRole('note')).toHaveTextContent('provision:service-accounts');
    expect(screen.queryByRole('form', { name: /Assign/i })).toBeNull();
  });

  it('reads nothing at all when the principal may not open the section', async () => {
    // #1004's rule, applied here: the guard decides BEFORE the lists. The API would refuse anyway;
    // a screen must not ask for what it already knows it may not have.
    principalOf.current = 'storeAdmin';
    await renderPage({ user: USER });
    expect(api.listUsers).not.toHaveBeenCalled();
    expect(api.listStores).not.toHaveBeenCalled();
    expect(api.listUserRoles).not.toHaveBeenCalled();
    expect(api.listAuditLog).not.toHaveBeenCalled();
  });

  it('reads nothing when /admin/me itself failed', async () => {
    principalOf.current = 'fail:503';
    await renderPage();
    expect(api.listUsers).not.toHaveBeenCalled();
  });
});

describe('the staff list on the shared table (#870 item 2)', () => {
  it('sends the sort and the page as the operation’s own parameters — and nothing else', async () => {
    await renderPage({ q: 'ada', sort: 'email', order: 'asc', page: '2', limit: '50', user: USER });

    const sent = api.listUsers.mock.calls[0]?.[0] as Record<string, unknown>;
    expect(sent).toEqual({ sort: 'email', order: 'asc', page: 2, limit: 50 });
    // `user` selects the person BELOW the list. It is not a filter and must never be sent: the
    // operation would answer 400, and it is not the list that is being narrowed.
    expect(sent).not.toHaveProperty('user');
    // A `q` left in a bookmarked address is IGNORED, not forwarded: the term is the search
    // action's, and honouring it here would put it back in the URL on the next navigation (#946).
    expect(sent).not.toHaveProperty('q');
  });

  it('searches through the action, with the term in the body and never in the address', async () => {
    url.current = new URLSearchParams(`user=${USER}`);
    await renderPage({ user: USER });

    const user = userEvent.setup();
    await user.type(screen.getByRole('searchbox', { name: /Search Staff users/i }), 'ada');
    await user.click(screen.getByRole('button', { name: 'Search' }));

    expect(search.searchStaffUsersAction).toHaveBeenCalledWith(
      'ada',
      expect.objectContaining({ page: 1 }),
    );
    // Not a navigation, so nothing about the typed name or email is in history or in a `Referer`.
    expect(push).not.toHaveBeenCalled();
    expect(api.listUsers).toHaveBeenCalledTimes(1);
  });

  it('refuses a sort the operation does not offer, rather than passing it on', async () => {
    await renderPage({ sort: 'last_login_at' });
    const sent = api.listUsers.mock.calls[0]?.[0] as Record<string, unknown>;
    // The table declares only the operation's enum sortable: email, display_name, created_at.
    expect(sent['sort']).toBe('created_at');
  });

  it('offers NO CSV export anywhere on the page, because the rows carry staff emails', async () => {
    // The same rule as the customers list: a download of every staff email is a bulk extraction of
    // personal data. The email stays on screen — an operator managing roles has to tell two people
    // apart — and there is no way to take the whole list away in one file.
    await renderPage();
    for (const name of [/export/i, /download/i]) {
      expect(screen.queryByRole('button', { name })).toBeNull();
      expect(screen.queryByRole('link', { name })).toBeNull();
    }
    expect(document.body).not.toHaveTextContent(/csv/i);
  });

  it('keeps the selected person when the list is paged', async () => {
    // The whole reason this list could not use the shared table before `keepParams`: paging would
    // have emptied the panel below it.
    url.current = new URLSearchParams(`user=${USER}`);
    await renderPage({ user: USER });

    await userEvent.setup().click(screen.getByRole('button', { name: 'Next' }));
    const pushed = String(push.mock.calls.at(-1)?.[0] ?? '');
    expect(pushed).toContain(`user=${USER}`);
    expect(pushed).toContain('page=2');
  });

  it('Manage keeps the list exactly where the operator left it', async () => {
    // The other direction of the same rule: opening somebody from page 3 of a sorted list and
    // coming back to page 1 of the default order is losing the operator's place (#1009 review).
    url.current = new URLSearchParams('page=3&sort=email&order=asc&limit=50');
    await renderPage({ page: '3', sort: 'email', order: 'asc', limit: '50' });

    const href = screen.getByRole('link', { name: 'Manage Sam StoreAdmin' }).getAttribute('href');
    expect(href).toContain(`user=${USER}`);
    for (const kept of ['page=3', 'sort=email', 'order=asc', 'limit=50']) {
      expect(href).toContain(kept);
    }
  });
});

describe('invite', () => {
  it('offers only grantable pairs: finance on the organization, never on a store', async () => {
    const user = userEvent.setup();
    render(<InviteUserForm organizationId={ORG} stores={stores} />);
    await user.selectOptions(screen.getByLabelText('Initial relation on'), 'store');
    let options = within(screen.getByLabelText('Relation'))
      .getAllByRole('option')
      .map((o) => o.textContent);
    expect(options).not.toContain('finance');
    await user.selectOptions(screen.getByLabelText('Initial relation on'), 'organization');
    options = within(screen.getByLabelText('Relation'))
      .getAllByRole('option')
      .map((o) => o.textContent);
    expect(options).toContain('finance');
  });

  it('sends the person and the initial relation on the organization with its id', async () => {
    const user = userEvent.setup();
    actions.inviteUserAction.mockResolvedValue({
      status: 'success',
      data: {
        user: { id: USER, email: 'new@example.com' },
        assignment: { id: 'a' },
        assignmentError: null,
      },
    });
    render(<InviteUserForm organizationId={ORG} stores={stores} />);
    await user.type(screen.getByLabelText(/^Email/), 'new@example.com');
    await user.type(screen.getByLabelText(/^Display name/), 'New Person');
    await user.selectOptions(screen.getByLabelText('Initial relation on'), 'organization');
    await user.selectOptions(screen.getByLabelText('Relation'), 'finance');
    await user.click(screen.getByRole('button', { name: 'Invite' }));
    expect(actions.inviteUserAction).toHaveBeenCalledWith({
      email: 'new@example.com',
      display_name: 'New Person',
      initial: { relation: 'finance', object_type: 'organization', object_id: ORG },
    });
    expect(await screen.findByRole('status')).toHaveTextContent(
      /Invited new@example.com.*Keycloak/,
    );
  });

  it('a taken email (409) shows under the email field', async () => {
    const user = userEvent.setup();
    actions.inviteUserAction.mockResolvedValue({
      status: 'error',
      fieldErrors: { email: 'A staff user with this email already exists.' },
      formError: null,
    });
    render(<InviteUserForm organizationId={ORG} stores={stores} />);
    await user.type(screen.getByLabelText(/^Email/), 'store-admin@example.com');
    await user.type(screen.getByLabelText(/^Display name/), 'Sam');
    await user.click(screen.getByRole('button', { name: 'Invite' }));
    expect(
      await screen.findByText('A staff user with this email already exists.'),
    ).toBeInTheDocument();
  });

  it('invited but the initial grant failed: said, with the user shown', async () => {
    const user = userEvent.setup();
    actions.inviteUserAction.mockResolvedValue({
      status: 'success',
      data: {
        user: { id: USER, email: 'new@example.com' },
        assignment: null,
        assignmentError: 'Invited, but the initial relation was not granted: nope',
      },
    });
    render(<InviteUserForm organizationId={ORG} stores={stores} />);
    await user.type(screen.getByLabelText(/^Email/), 'new@example.com');
    await user.type(screen.getByLabelText(/^Display name/), 'New Person');
    await user.click(screen.getByRole('button', { name: 'Invite' }));
    const status = await screen.findByRole('status');
    expect(status).toHaveTextContent('Invited new@example.com');
    expect(status).toHaveTextContent('Invited, but the initial relation was not granted: nope');
  });
});

describe('assign and revoke', () => {
  it('assign sends the relation on the chosen store', async () => {
    const user = userEvent.setup();
    actions.assignRoleAction.mockResolvedValue({ status: 'success', data: { id: 'a' } });
    render(<AssignRoleForm userId={USER} organizationId={ORG} stores={stores} />);
    await user.selectOptions(screen.getByLabelText('Relation'), 'support');
    await user.click(screen.getByRole('button', { name: 'Assign' }));
    expect(actions.assignRoleAction).toHaveBeenCalledWith(USER, {
      relation: 'support',
      object_type: 'store',
      object_id: SEED.stores.brandA,
    });
  });

  it('revoke asks first; the confirmation sends', async () => {
    const user = userEvent.setup();
    actions.revokeRoleAction.mockResolvedValue({ status: 'success', data: null });
    await renderPage({ user: USER });
    await user.click(screen.getByRole('button', { name: /^Revoke store_admin/ }));
    expect(screen.getByRole('alertdialog')).toHaveTextContent(/ends the person’s current sessions/);
    expect(actions.revokeRoleAction).not.toHaveBeenCalled();
    await user.click(screen.getByRole('button', { name: 'Yes, revoke' }));
    expect(actions.revokeRoleAction).toHaveBeenCalledWith(
      USER,
      '00000000-0000-4000-8000-000000000071',
    );
  });
});
