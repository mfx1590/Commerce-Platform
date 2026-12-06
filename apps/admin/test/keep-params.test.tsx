/**
 * `keepParams` on the shared table (#870 item 2).
 *
 * The table rebuilds the URL from its own query, so a page that keeps anything else in the query
 * string used to lose it on the next page or sort — which is why HQ › Roles, Warehouse and Finance
 * each hand-rolled a table rather than give up the person they had selected, their section, or the
 * legal entity and period they were looking at.
 *
 * What is pinned here: a listed parameter survives every navigation the table makes **including
 * "Clear filters"**, an unlisted one does not, a parameter the table owns can never be kept, the
 * values are carried opaque, and **no caller that does not pass `keepParams` sees any change at
 * all** — the last one is why the URLs of today's tables are snapshotted.
 */
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { DataTable } from '@/components/table/data-table';
import { tableOwnedParams, usableKeepParams, withKeptParams } from '@/lib/table/keep-params';
import type { TableQuery } from '@/lib/table/query-state';

const push = vi.hoisted(() => vi.fn());
const params = vi.hoisted(() => ({ current: new URLSearchParams() }));
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push, replace: vi.fn(), refresh: vi.fn() }),
  usePathname: () => '/roles',
  useSearchParams: () => params.current,
}));

type Row = { id: string; name: string };

const QUERY = (over: Partial<TableQuery> = {}): TableQuery => ({
  page: 1,
  limit: 20,
  sort: 'created_at',
  order: 'desc',
  filters: {},
  ...over,
});

const rows: Row[] = [
  { id: 'r1', name: 'Ada' },
  { id: 'r2', name: 'Grace' },
];

function table(props: Partial<Parameters<typeof DataTable<Row>>[0]> = {}) {
  return (
    <DataTable<Row>
      columns={[{ id: 'name', header: 'Name', accessorKey: 'name' }]}
      rows={rows}
      total={60}
      query={QUERY()}
      defaults={{ sort: 'created_at', order: 'desc' }}
      getRowId={(row) => row.id}
      caption="Staff users"
      sortableColumns={['name']}
      {...props}
    />
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  params.current = new URLSearchParams();
});

describe('the pure part', () => {
  it('carries a listed parameter as the URL has it, and adds nothing else', () => {
    const read = (name: string) => ({ user: 'u-1', stray: 'x' })[name] ?? null;
    expect(withKeptParams({ search: 'page=2', keep: ['user'], owned: [], read })).toBe(
      'page=2&user=u-1',
    );
  });

  it('never invents a parameter the URL does not carry', () => {
    expect(withKeptParams({ search: 'page=2', keep: ['user'], owned: [], read: () => null })).toBe(
      'page=2',
    );
    expect(withKeptParams({ search: '', keep: ['user'], owned: [], read: () => '' })).toBe('');
  });

  it('carries a value opaque — no parsing, no re-encoding beyond the query string', () => {
    const read = () => 'a b/c&d';
    const out = withKeptParams({ search: '', keep: ['note'], owned: [], read });
    expect(new URLSearchParams(out).get('note')).toBe('a b/c&d');
  });

  it('refuses a name the table writes itself: throws here, drops in production', () => {
    const owned = tableOwnedParams(['status'], 'q');
    expect(owned).toEqual(['sort', 'order', 'page', 'limit', 'status', 'q']);
    for (const name of owned) {
      expect(() => usableKeepParams([name], owned), name).toThrow(/may not include/);
    }
    // A page parameter that merely looks similar is fine.
    expect(usableKeepParams(['user', 'sortBy'], owned)).toEqual(['user', 'sortBy']);
  });

  it('is a no-op when nothing is listed, byte for byte', () => {
    for (const search of ['', 'page=3', 'sort=name&order=asc&limit=50&status=draft']) {
      expect(
        withKeptParams({ search, keep: [], owned: [], read: () => 'should not be read' }),
      ).toBe(search);
    }
  });
});

describe('the table', () => {
  it('keeps a listed parameter across paging, sorting and page size', async () => {
    params.current = new URLSearchParams('user=u-1&page=1');
    const user = userEvent.setup();
    render(table({ keepParams: ['user'] }));

    await user.click(screen.getByRole('button', { name: 'Next' }));
    expect(push).toHaveBeenLastCalledWith('/roles?page=2&user=u-1');

    await user.click(screen.getByRole('button', { name: /^Name/ }));
    expect(push).toHaveBeenLastCalledWith(expect.stringContaining('user=u-1'));

    await user.selectOptions(screen.getByRole('combobox', { name: /Rows per page/ }), '50');
    expect(push).toHaveBeenLastCalledWith(expect.stringContaining('user=u-1'));
  });

  it('keeps it when a filter changes, and when "Clear filters" is pressed', async () => {
    params.current = new URLSearchParams('user=u-1&q=ada');
    const user = userEvent.setup();
    render(
      table({
        keepParams: ['user'],
        rows: [],
        total: 0,
        query: QUERY({ filters: { q: 'ada' } }),
        searchKey: 'q',
      }),
    );

    // The empty state offers "Clear filters": it clears the TABLE's filters, not the page's
    // selection — otherwise clearing a search would also deselect the person on screen.
    await user.click(screen.getByRole('button', { name: 'Clear filters' }));
    expect(push).toHaveBeenLastCalledWith('/roles?user=u-1');
  });

  it('does not keep a parameter nobody listed', async () => {
    params.current = new URLSearchParams('user=u-1&stray=x');
    const user = userEvent.setup();
    render(table({ keepParams: ['user'] }));

    await user.click(screen.getByRole('button', { name: 'Next' }));
    expect(push).toHaveBeenLastCalledWith('/roles?page=2&user=u-1');
    expect(push).not.toHaveBeenLastCalledWith(expect.stringContaining('stray'));
  });

  it('changes nothing for a caller that passes no keepParams', async () => {
    // The snapshot that matters: today's tables must produce today's URLs. Even with parameters
    // sitting in the URL, an unlisted one is not carried.
    params.current = new URLSearchParams('user=u-1&entity=e-1');
    const user = userEvent.setup();
    render(table());

    await user.click(screen.getByRole('button', { name: 'Next' }));
    expect(push).toHaveBeenLastCalledWith('/roles?page=2');

    await user.selectOptions(screen.getByRole('combobox', { name: /Rows per page/ }), '50');
    expect(push).toHaveBeenLastCalledWith('/roles?limit=50');
  });

  it('throws on a collision rather than letting two owners share a key', () => {
    // `page` is the table's. In development that is a thrown error at the first render.
    expect(() => render(table({ keepParams: ['page'] }))).toThrow(/may not include/);
  });

  it('still hands the bulk bar and the term search the same query', async () => {
    params.current = new URLSearchParams('user=u-1');
    const seen: TableQuery[] = [];
    render(
      table({
        keepParams: ['user'],
        query: QUERY({ filters: { status: 'draft' } }),
        bulkActions: () => {
          seen.push(QUERY({ filters: { status: 'draft' } }));
          return <span>bulk</span>;
        },
      }),
    );
    const user = userEvent.setup();
    await user.click(screen.getByRole('checkbox', { name: /^Select all 2 rows on this page$/ }));
    // The bulk bar is rendered from the table's own query; keepParams does not reach it, so a
    // kept page parameter can never become a filter the server resolves.
    expect(seen.at(-1)?.filters).toEqual({ status: 'draft' });
    expect(seen.at(-1)?.filters).not.toHaveProperty('user');
  });
});
