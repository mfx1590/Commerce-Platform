/**
 * `useTermSearch` when a URL filter changes while a search is in flight, with every answer held and released by
 * hand, so the order is the test's and never the machine's.
 *
 * The flaky "a URL filter that changes while searching…" test (Dependabot #978, 2026-12-04) was this: the search box
 * is a form action, so the term commits together with the first answer. A filter that changed before that was marked as
 * seen and never searched for, and the old filter's rows stayed on screen under the new filter, with nothing pending.
 */
import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { startTransition, useState } from 'react';
import { describe, expect, it, vi } from 'vitest';
import {
  useTermSearch,
  type TermSearchControl,
  type TermSearchRequest,
} from '@/components/table/use-term-search';

type Filters = Record<string, string>;
const NEW = { group_id: 'new' };

function setup() {
  const answers: ((row: string) => Promise<void>)[] = [];
  const run = vi.fn(
    (_term: string, _request: TermSearchRequest) =>
      new Promise<{ status: 'success'; data: { rows: string[]; total: number } }>((resolve) => {
        answers.push((row) =>
          act(async () => resolve({ status: 'success', data: { rows: [row], total: 1 } })),
        );
      }),
  );
  let setFilters: (filters: Filters) => void = () => undefined;
  let control: TermSearchControl | undefined;
  function Probe() {
    const [filters, set] = useState<Filters>({ group_id: 'old' });
    setFilters = set;
    const search = useTermSearch<string>({
      query: { page: 1, limit: 20, sort: null, order: 'desc', filters },
      run,
    });
    control = search.control;
    return (
      <form action={() => search.control.submit('jane')}>
        <button>Search</button>
        <output>
          {JSON.stringify({
            rows: search.rows,
            filters: search.query.filters,
            pending: search.control.pending,
          })}
        </output>
      </form>
    );
  }
  render(<Probe />);
  return {
    run,
    answer: (index: number, row: string) => answers[index]!(row),
    search: () => userEvent.click(screen.getByRole('button')),
    change: (how: 'at once' | 'in a transition', filters: Filters) =>
      act(async () =>
        how === 'at once' ? setFilters(filters) : startTransition(() => setFilters(filters)),
      ),
    clear: () => act(async () => control!.submit(null)),
    shown: () => JSON.parse(screen.getByRole('status').textContent) as Record<string, unknown>,
  };
}

const SETTLED = { rows: ['new row'], filters: { ...NEW, q: 'jane' }, pending: false };

describe('a URL filter that changes while a search is in flight', () => {
  // The Next router applies an address change in a transition; a plain re-render is the other case.
  it.each(['at once', 'in a transition'] as const)(
    'during the FIRST search, %s: the new filter is searched for and its rows are the ones that stay',
    async (how) => {
      const table = setup();
      await table.search();
      await table.change(how, NEW);
      await table.answer(0, 'old row');
      expect(table.run).toHaveBeenCalledTimes(2);
      expect(table.run).toHaveBeenLastCalledWith(
        'jane',
        expect.objectContaining({ page: 1, filters: NEW }),
      );
      // Until the new answer lands the table is busy: old rows are never shown as the settled result.
      expect(table.shown()['pending']).toBe(true);
      await table.answer(1, 'new row');
      expect(table.shown()).toEqual(SETTLED);
    },
  );

  it('the OLD answer arriving last never replaces the new rows', async () => {
    const table = setup();
    await table.search();
    await table.change('at once', NEW);
    await table.answer(1, 'new row');
    await table.answer(0, 'old row');
    expect(table.shown()).toEqual(SETTLED);
  });

  it('the same during a later search', async () => {
    const table = setup();
    await table.search();
    await table.answer(0, 'first');
    await table.search();
    await table.change('at once', NEW);
    await table.answer(2, 'new row');
    await table.answer(1, 'old row');
    expect(table.run).toHaveBeenCalledTimes(3);
    expect(table.shown()).toEqual(SETTLED);
  });

  it('after the search is cleared, a filter change searches nothing', async () => {
    const table = setup();
    await table.search();
    await table.answer(0, 'first');
    await table.clear();
    await table.change('at once', NEW);
    expect(table.run).toHaveBeenCalledTimes(1);
    expect(table.shown()).toEqual({ rows: null, filters: NEW, pending: false });
  });
});
