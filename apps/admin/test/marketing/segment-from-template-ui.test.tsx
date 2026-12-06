/** #870 wave 1 item 6 (D3): the store's New segment page with an HQ template, and without the right to read them. */
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ReactNode } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { principals, SEED, type PrincipalKey } from '../fixtures/principals';

vi.mock('server-only', () => ({}));
const push = vi.hoisted(() => vi.fn());
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push, replace: vi.fn(), refresh: vi.fn(), back: vi.fn() }),
  usePathname: () => '/s/marketing/segments/new',
}));
vi.mock('@/components/shell/section-guard', () => ({
  StoreSectionGuard: ({ children }: { children: ReactNode }) => children,
}));
const principalOf = vi.hoisted(() => ({ current: 'owner' as string }));
vi.mock('@/lib/principal', () => ({
  loadPrincipal: async () => ({
    ok: true,
    status: 200,
    data: principals[principalOf.current as PrincipalKey],
  }),
}));
const api = vi.hoisted(() => ({
  getSegmentTemplate: vi.fn(),
  listSegmentTemplates: vi.fn(),
  getStore: vi.fn(),
  listCustomerGroups: vi.fn(),
  create: vi.fn(),
  createFrom: vi.fn(),
}));
vi.mock('@/app/(hq)/marketing/_api', () => ({
  getSegmentTemplate: api.getSegmentTemplate,
  listSegmentTemplates: api.listSegmentTemplates,
}));
vi.mock('@/lib/api/admin', () => ({
  getStore: api.getStore,
  listCustomerGroups: api.listCustomerGroups,
}));
vi.mock('@/app/(store)/[storeId]/marketing/_actions', () => ({
  createSegmentAction: api.create,
  createSegmentFromTemplateAction: api.createFrom,
}));

const { default: NewSegmentPage } =
  await import('@/app/(store)/[storeId]/marketing/segments/new/page');

const STORE = SEED.stores.brandA;
const ID = '82000000-0000-4000-8000-000000000001';
const FOREIGN = '40000000-0000-4000-8000-00000000000f';
const UPDATED = '2026-12-01T10:00:00Z';
const ok = <T,>(data: T) => ({ ok: true as const, status: 200, data });
const SPENT = { field: 'total_spent_minor', op: 'gte', value: 50000 };
const NOT_IN = { field: 'customer_group_ids', op: 'not_in', value: [FOREIGN] };
const template = (...rows: object[]) =>
  ok({
    id: ID,
    name: 'VIP',
    description: 'Spent a lot',
    rules: { v: 1, all: rows.map((row) => ({ any: [row] })) },
    updated_at: UPDATED,
  });

/** The page with its async child (the picker) resolved, as the server renders it. */
async function page(searchParams: Record<string, string> = {}) {
  const element = await NewSegmentPage({
    params: Promise.resolve({ storeId: STORE }),
    searchParams: Promise.resolve(searchParams),
  });
  return resolveAsync(element);
}
async function resolveAsync(node: ReactNode): Promise<ReactNode> {
  if (Array.isArray(node)) return Promise.all(node.map(resolveAsync)) as unknown as ReactNode;
  if (node === null || typeof node !== 'object' || !('props' in node)) return node;
  const element = node as React.ReactElement<{ children?: ReactNode }>;
  if (typeof element.type === 'function' && element.type.constructor.name === 'AsyncFunction') {
    return (element.type as (p: object) => Promise<ReactNode>)(element.props);
  }
  if (element.props.children === undefined) return element;
  const { cloneElement } = await import('react');
  const children = await resolveAsync(element.props.children);
  return Array.isArray(children)
    ? cloneElement(element, {}, ...(children as ReactNode[]))
    : cloneElement(element, {}, children);
}

beforeEach(() => {
  vi.resetAllMocks();
  principalOf.current = 'owner';
  api.getStore.mockResolvedValue(ok({ default_currency: 'EUR' }));
  api.listCustomerGroups.mockResolvedValue(ok({ items: [] }));
  api.listSegmentTemplates.mockResolvedValue(
    ok({ items: [{ id: ID, name: 'VIP', description: null }], total: 1, page: 1, limit: 100 }),
  );
});

describe('the list of templates', () => {
  it('links each one for a person with a role on the organization', async () => {
    render(<>{await page()}</>);
    expect(screen.getByRole('link', { name: 'VIP' })).toHaveAttribute(
      'href',
      `/${STORE}/marketing/segments/new?template=${ID}`,
    );
  });

  it('a store admin without one is told why none are listed; no template is asked for', async () => {
    principalOf.current = 'storeAdmin';
    render(<>{await page({ template: ID })}</>);
    expect(screen.getByText(/needs a role on the organization/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Create segment' })).toBeInTheDocument();
    expect(api.listSegmentTemplates).not.toHaveBeenCalled();
    expect(api.getSegmentTemplate).not.toHaveBeenCalled();
  });
});

describe('from a template', () => {
  it('waits for the amount in this store’s currency, then sends exactly that text', async () => {
    const user = userEvent.setup();
    api.getSegmentTemplate.mockResolvedValue(template(SPENT));
    api.createFrom.mockResolvedValue({ status: 'success', data: { id: 'new' } });
    render(<>{await page({ template: ID })}</>);
    const go = screen.getByRole('button', { name: 'Create segment from template' });
    expect(go).toBeDisabled();
    await user.click(screen.getByRole('checkbox', { name: /Total spent at least 500\.00 EUR/ }));
    await user.click(go);
    expect(api.createFrom).toHaveBeenCalledWith(
      STORE,
      ID,
      UPDATED,
      { name: 'VIP', description: 'Spent a lot' },
      'Total spent at least 500.00 EUR',
    );
    expect(push).toHaveBeenCalledWith(`/${STORE}/marketing/segments/new`);
  });

  it('no rules: says it is every customer', async () => {
    api.getSegmentTemplate.mockResolvedValue(template());
    render(<>{await page({ template: ID })}</>);
    expect(screen.getByText('every customer')).toBeInTheDocument();
  });

  it('a row that matches everybody here: no create, only the form with the rules', async () => {
    api.getSegmentTemplate.mockResolvedValue(template(NOT_IN));
    render(<>{await page({ template: ID })}</>);
    expect(screen.getByText(/this row matches everybody here/)).toBeInTheDocument();
    expect(screen.getByRole('alert')).toHaveTextContent(/matches everybody here/);
    expect(screen.queryByRole('button', { name: /Create segment/ })).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Change the rules first' })).toHaveAttribute(
      'href',
      `/${STORE}/marketing/segments/new?from=${ID}`,
    );
  });
});

describe('the form with a template’s rules', () => {
  it('says the segment is not recorded as made from it, and creates without template_id', async () => {
    const user = userEvent.setup();
    api.getSegmentTemplate.mockResolvedValue(template(SPENT, NOT_IN));
    api.create.mockResolvedValue({ status: 'success', data: { id: 'new' } });
    render(<>{await page({ from: ID })}</>);
    expect(screen.getByText(/not recorded as made from the template/)).toBeInTheDocument();
    expect(screen.getByLabelText('Value in EUR')).toHaveValue('500.00');
    await user.click(screen.getAllByRole('button', { name: 'Remove' })[1]!);
    await user.click(screen.getByRole('button', { name: 'Create segment' }));
    expect(api.create).toHaveBeenCalledWith(STORE, {
      name: 'VIP',
      description: 'Spent a lot',
      rules: { v: 1, all: [{ any: [SPENT] }] },
    });
  });

  it('unreadable rules prefill nothing: an empty form would mean every customer', async () => {
    api.getSegmentTemplate.mockResolvedValue(
      ok({ id: ID, name: 'VIP', description: null, rules: {}, updated_at: UPDATED }),
    );
    render(<>{await page({ from: ID })}</>);
    expect(screen.getByText(/rules could not be read/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Create segment' })).not.toBeInTheDocument();
  });
});
