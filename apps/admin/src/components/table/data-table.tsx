'use client';

import {
  flexRender,
  getCoreRowModel,
  useReactTable,
  type ColumnDef,
  type VisibilityState,
} from '@tanstack/react-table';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { useEffect, useMemo, useRef, useState, useTransition, type ReactNode } from 'react';
import { Button } from '@/components/ui/button';
import { pageSizeOptions } from '@/lib/table/page-size';
import { tableOwnedParams, usableKeepParams, withKeptParams } from '@/lib/table/keep-params';
import { ApiStatePanel, EmptyPanel, InvalidFiltersPanel } from '@/components/states/state-panel';
import { invalidFiltersFailure } from '@/lib/table/filter-rules';
import type { AdminError } from '@/lib/api/admin-client';
import {
  ariaSort,
  describeRange,
  nextSort,
  pageCount,
  toSearchParams,
  withFilter,
  withPage,
  type TableQuery,
  type TableQueryDefaults,
} from '@/lib/table/query-state';
import {
  EMPTY_SELECTION,
  canOfferSelectAll,
  clearSelection,
  describeSelection,
  isEmptySelection,
  isPageFullySelected,
  isRowSelected,
  selectAllMatching,
  selectionCount,
  togglePage,
  toggleRow,
  type Selection,
} from '@/lib/table/selection';
import { cn } from '@/lib/utils';
import { ScrollRegion } from '@/components/ui/scroll-region';
import type { TermSearchControl } from './use-term-search';

export interface DataTableProps<T> {
  /** Typed against `AdminComponents['Store' | 'Product' | 'OrderSummary' | …]` at the call site. */
  columns: ColumnDef<T, unknown>[];
  rows: readonly T[];
  total: number;
  /** Parsed from `searchParams` on the server and passed down, so the first paint is already correct. */
  query: TableQuery;
  defaults?: TableQueryDefaults;
  getRowId: (row: T) => string;
  /** Names the table for screen readers; also the heading of the empty state. */
  caption: string;
  /** Column ids whose headers become sort buttons. */
  sortableColumns?: readonly string[];
  /**
   * Renders the bulk bar's actions. Receives the live selection so it can name the count, and
   * `clear` to drop the selection once an action has run (#870 wave 1 item 2).
   */
  bulkActions?: (selection: Selection, helpers: { clear: () => void }) => ReactNode;
  /** Filter key wired to the search box (`q` for every list in contracts-v0.1). */
  searchKey?: string;
  /**
   * The filter parameters this list CONFIGURES, whether or not any of them is in the URL right now.
   *
   * Only `keepParams` needs it, and then it needs it badly (#1009 review): the collision check read
   * `Object.keys(query.filters)`, which holds the filters currently SET. A page keeping `?status=`
   * while the table also offers a `status` filter would pass the check on a URL with no status in
   * it and then have two owners writing one key. Pass this whenever you pass `keepParams`; the
   * fallback is only there so the dozens of tables that keep nothing need no change.
   */
  filterKeys?: readonly string[];
  /**
   * POST-backed search (#946): the term goes to this control, never to the URL. While a term is active,
   * paging, sorting and page size go to it as well, and the URL keeps only the other filters.
   */
  termSearch?: TermSearchControl;
  searchPlaceholder?: string;
  /**
   * Parameters this PAGE owns that the table must carry over when it navigates, by name.
   *
   * The table rebuilds the URL from its own query, so without this a page's other state — the
   * person `?user=` selects on Roles, Warehouse's section, Finance's view descriptor — disappears
   * on the next page or sort (#870 item 2). Default none: a caller that does not pass this behaves
   * exactly as before. A name the table writes itself is refused (see `lib/table/keep-params.ts`).
   */
  keepParams?: readonly string[];
  emptyState?: ReactNode;
  /** Offered when the list is empty *and* unfiltered — "create your first product". */
  emptyAction?: ReactNode;
  /** A failed request renders in place of the rows rather than taking down the route. */
  error?: { status: number; error: AdminError } | undefined;
}

export function DataTable<T>({
  columns,
  rows,
  total,
  query,
  defaults,
  getRowId,
  caption,
  sortableColumns = [],
  bulkActions,
  searchKey,
  searchPlaceholder,
  filterKeys,
  keepParams = [],
  termSearch,
  emptyState,
  emptyAction,
  error,
}: DataTableProps<T>) {
  const router = useRouter();
  const pathname = usePathname();
  const [isPending, startTransition] = useTransition();
  const [visibility, setVisibility] = useState<VisibilityState>({});
  const [selection, setSelection] = useState<Selection>(EMPTY_SELECTION);

  const table = useReactTable({
    data: rows as T[],
    columns,
    state: { columnVisibility: visibility },
    onColumnVisibilityChange: setVisibility,
    getCoreRowModel: getCoreRowModel(),
    // The server does all three; the table is a renderer, not a data engine.
    manualPagination: true,
    manualSorting: true,
    manualFiltering: true,
    getRowId: (row) => getRowId(row),
  });

  const pageIds = useMemo(() => rows.map(getRowId), [rows, getRowId]);

  // Changing what is being matched changes what "all matching" means, so a selection made under the
  // old filter must not survive it. Paging does not reset: ticking rows across pages is deliberate.
  const filterSignature = JSON.stringify(query.filters);
  const previousSignature = useRef(filterSignature);
  useEffect(() => {
    if (previousSignature.current !== filterSignature) {
      previousSignature.current = filterSignature;
      setSelection(EMPTY_SELECTION);
    }
  }, [filterSignature]);
  // While a search is pending the rows on screen are about to be replaced, so nothing can be ticked
  // (#970 review): a selection is always made on the rows it names. Submitting a term already resets the
  // selection (the effective filters gain `q`); paging within a search keeps it, as paging always does.
  const selectionLocked = termSearch?.pending === true;

  const searchParams = useSearchParams();
  /*
   * What this table writes: its own parameters, the filter keys it is CONFIGURED with — not the
   * ones a given URL happens to set (#1009 review) — and the search key. A `keepParams` name that
   * collides with one of these is a programming mistake, so it throws in development rather than
   * letting two owners fight over one key.
   */
  const owned = tableOwnedParams(filterKeys ?? Object.keys(query.filters), searchKey);
  /*
   * Checked at RENDER, not at the first navigation: a `keepParams` name that collides with one
   * the table writes is a programming mistake, and a mistake that only surfaces when somebody
   * happens to press "Next" is a mistake that ships. This throws in development; in production
   * the name is dropped with a warning.
   */
  const kept = usableKeepParams(keepParams, owned);

  const searching = termSearch !== undefined && termSearch.term !== null;
  const navigate = (next: TableQuery) => {
    if (searching) {
      termSearch.navigate(next);
      return;
    }
    // With a POST-backed search the search key never reaches the URL, whatever the query holds.
    const { [searchKey ?? '']: _term, ...urlFilters } = next.filters;
    const search = withKeptParams({
      search: toSearchParams(
        termSearch !== undefined && searchKey !== undefined
          ? { ...next, filters: urlFilters }
          : next,
        defaults,
      ),
      keep: kept,
      owned: [],
      read: (name) => searchParams.get(name),
    });
    startTransition(() => {
      router.push(search === '' ? pathname : `${pathname}?${search}`);
    });
  };

  const pages = pageCount(total, query.limit);
  const range = describeRange(query.page, query.limit, total);
  const selected = selectionCount(selection);

  // A query with a filter that can't be used (#1040 review) gets no controls at all: search, export, bulk and
  // paging would all act on the list WITHOUT that filter. The page shows this already; this is the second lock.
  if ((query.invalidFilters ?? []).length > 0) {
    return <InvalidFiltersPanel error={invalidFiltersFailure(query.invalidFilters ?? []).error} />;
  }

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-3">
        {searchKey !== undefined && (
          <form
            className="flex items-center gap-2"
            action={(formData) => {
              const value = formData.get('search');
              const typed = typeof value === 'string' ? value : null;
              if (termSearch !== undefined) {
                termSearch.submit(typed);
                return;
              }
              navigate(withFilter(query, searchKey, typed));
            }}
          >
            <label htmlFor={`${caption}-search`} className="sr-only">
              Search {caption}
            </label>
            <input
              id={`${caption}-search`}
              name="search"
              type="search"
              // #970 review: the browser must not remember typed emails as form history either.
              autoComplete="off"
              key={termSearch === undefined ? undefined : (termSearch.term ?? '')}
              defaultValue={
                termSearch === undefined
                  ? (query.filters[searchKey] ?? '')
                  : (termSearch.term ?? '')
              }
              {...(termSearch === undefined
                ? {}
                : { 'aria-describedby': `${caption}-search-note` })}
              placeholder={searchPlaceholder ?? 'Search'}
              className="border-line bg-surface h-9 w-56 rounded-md border px-3 text-sm"
            />
            <Button type="submit" variant="secondary" size="sm" disabled={termSearch?.pending}>
              {termSearch?.pending ? 'Searching…' : 'Search'}
            </Button>
            {searching && (
              <Button
                type="button"
                variant="secondary"
                size="sm"
                onClick={() => termSearch.submit(null)}
              >
                Clear search
              </Button>
            )}
          </form>
        )}
        {searching && termSearch.message !== null && (
          <p role="alert" className="text-danger basis-full text-sm">
            {termSearch.message}
          </p>
        )}
        {termSearch !== undefined && (
          <p id={`${caption}-search-note`} className="text-muted basis-full text-xs">
            Search terms aren&apos;t kept in the address, so they don&apos;t land in browser
            history. Reloading the page clears the search.
          </p>
        )}

        <details className="relative ml-auto">
          <summary className="border-line bg-surface hover:bg-canvas inline-flex h-9 cursor-pointer list-none items-center rounded-md border px-3 text-sm">
            Columns
          </summary>
          <div className="border-line bg-surface absolute right-0 z-10 mt-1 w-56 rounded-md border p-2 shadow-md">
            {table.getAllLeafColumns().map((column) => (
              <label key={column.id} className="flex items-center gap-2 px-1 py-1 text-sm">
                <input
                  type="checkbox"
                  checked={column.getIsVisible()}
                  onChange={column.getToggleVisibilityHandler()}
                />
                {column.id}
              </label>
            ))}
          </div>
        </details>
      </div>

      {!isEmptySelection(selection) && (
        <div
          className="border-accent/20 bg-accent/5 flex flex-wrap items-center gap-3 rounded-md border px-3 py-2 text-sm"
          role="status"
        >
          <span>{describeSelection(selection)}</span>
          {canOfferSelectAll(selection, pageIds, total) && (
            <Button
              variant="secondary"
              size="sm"
              onClick={() => setSelection(selectAllMatching(total))}
            >
              Select all {total} matching
            </Button>
          )}
          <Button variant="secondary" size="sm" onClick={() => setSelection(clearSelection())}>
            Clear
          </Button>
          {bulkActions !== undefined && (
            <div className="ml-auto flex items-center gap-2">
              {bulkActions(selection, {
                clear: () => {
                  setSelection(clearSelection());
                  if (searching) termSearch.refresh();
                },
              })}
            </div>
          )}
        </div>
      )}

      {error !== undefined ? (
        // One dispatcher, so a 401 here looks like a 401 everywhere else.
        <ApiStatePanel status={error.status} error={error.error} what={caption} />
      ) : rows.length === 0 ? (
        searching && termSearch.message !== null ? null : searching ? (
          <EmptyTable
            caption={caption}
            query={query}
            action={emptyAction}
            keep={kept}
            onClearTerm={() => termSearch.submit(null)}
          />
        ) : (
          (emptyState ?? (
            <EmptyTable caption={caption} query={query} action={emptyAction} keep={kept} />
          ))
        )
      ) : (
        <ScrollRegion label={caption} className="border-line bg-surface rounded-lg border">
          <table
            className="w-full text-sm"
            aria-busy={isPending || termSearch?.pending === true}
            aria-label={caption}
          >
            <caption className="sr-only">{caption}</caption>
            <thead className="border-line bg-canvas border-b">
              {table.getHeaderGroups().map((headerGroup) => (
                <tr key={headerGroup.id}>
                  {bulkActions !== undefined && (
                    <th scope="col" className="w-10 px-3 py-2">
                      <input
                        type="checkbox"
                        aria-label={`Select all ${rows.length} rows on this page`}
                        checked={isPageFullySelected(selection, pageIds)}
                        disabled={selectionLocked}
                        onChange={() => setSelection(togglePage(selection, pageIds))}
                      />
                    </th>
                  )}
                  {headerGroup.headers.map((header) => {
                    const sortable = sortableColumns.includes(header.column.id);
                    const label = flexRender(header.column.columnDef.header, header.getContext());
                    return (
                      <th
                        key={header.id}
                        scope="col"
                        aria-sort={sortable ? ariaSort(query, header.column.id) : undefined}
                        className="px-3 py-2 text-left font-medium"
                      >
                        {sortable ? (
                          <button
                            type="button"
                            className="hover:text-accent inline-flex items-center gap-1"
                            onClick={() => navigate(nextSort(query, header.column.id))}
                          >
                            {label}
                            <span aria-hidden="true" className="text-muted">
                              {query.sort !== header.column.id
                                ? '↕'
                                : query.order === 'asc'
                                  ? '↑'
                                  : '↓'}
                            </span>
                          </button>
                        ) : (
                          label
                        )}
                      </th>
                    );
                  })}
                </tr>
              ))}
            </thead>
            <tbody
              className={cn('divide-line divide-y', (isPending || selectionLocked) && 'opacity-60')}
            >
              {table.getRowModel().rows.map((row) => (
                <tr key={row.id} className="hover:bg-canvas">
                  {bulkActions !== undefined && (
                    <td className="px-3 py-2">
                      <input
                        type="checkbox"
                        aria-label={`Select row ${row.id}`}
                        checked={isRowSelected(selection, row.id)}
                        disabled={selectionLocked}
                        onChange={() => setSelection(toggleRow(selection, row.id))}
                      />
                    </td>
                  )}
                  {row.getVisibleCells().map((cell) => (
                    <td key={cell.id} className="px-3 py-2">
                      {flexRender(cell.column.columnDef.cell, cell.getContext())}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </ScrollRegion>
      )}

      {total > 0 && (
        <div className="flex items-center gap-3 text-sm">
          <p className="text-muted" aria-live="polite">
            {range}
            {selected > 0 && ` · ${selected} selected`}
          </p>
          <div className="ml-auto flex items-center gap-2">
            <label className="text-muted flex items-center gap-1">
              Rows per page
              <select
                aria-label={`Rows per page of ${caption}`}
                value={query.limit}
                disabled={isPending}
                onChange={(event) =>
                  navigate({ ...query, limit: Number(event.currentTarget.value), page: 1 })
                }
                className="border-line bg-surface h-8 rounded-md border px-1"
              >
                {pageSizeOptions(query.limit).map((size) => (
                  <option key={size} value={size}>
                    {size}
                  </option>
                ))}
              </select>
            </label>
            <Button
              variant="secondary"
              size="sm"
              disabled={query.page <= 1 || isPending}
              onClick={() => navigate(withPage(query, query.page - 1))}
            >
              Previous
            </Button>
            <span className="text-muted">
              Page {query.page} of {Math.max(pages, 1)}
            </span>
            <Button
              variant="secondary"
              size="sm"
              disabled={query.page >= pages || isPending}
              onClick={() => navigate(withPage(query, query.page + 1))}
            >
              Next
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}

/**
 * "Nothing here yet" and "your filter matched nothing" are different problems with different next
 * actions: the first wants a create button, the second wants the filter cleared. Conflating them
 * leaves someone staring at an empty catalog wondering whether the import failed.
 */
function EmptyTable({
  caption,
  query,
  action,
  keep,
  onClearTerm,
}: {
  caption: string;
  query: TableQuery;
  action: ReactNode;
  /** The page's own parameters, which "Clear filters" must NOT clear. */
  keep: readonly string[];
  /** A POST-backed search is active: "Clear filters" drops the term too. */
  onClearTerm?: () => void;
}) {
  const filtered = Object.keys(query.filters).length > 0;
  return filtered ? (
    <EmptyPanel
      title={`No ${caption.toLowerCase()} match this filter`}
      description="Nothing here matched what you searched for."
      action={
        <ClearFiltersButton keep={keep} {...(onClearTerm === undefined ? {} : { onClearTerm })} />
      }
    />
  ) : (
    <EmptyPanel
      title={`No ${caption.toLowerCase()} yet`}
      {...(action === undefined ? {} : { action })}
    />
  );
}

/**
 * Clears every filter by navigating to the bare path — the URL is the state.
 *
 * "Every filter" means the TABLE's. A page parameter the caller listed in `keepParams` is not a
 * filter and survives: clearing a search must not also deselect the person whose roles are on
 * screen (#870 item 2).
 */
function ClearFiltersButton({
  keep,
  onClearTerm,
}: {
  keep: readonly string[];
  onClearTerm?: () => void;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  return (
    <Button
      variant="secondary"
      onClick={() => {
        onClearTerm?.();
        const search = withKeptParams({
          search: '',
          keep,
          owned: [],
          read: (name) => searchParams.get(name),
        });
        router.push(search === '' ? pathname : `${pathname}?${search}`);
      }}
    >
      Clear filters
    </Button>
  );
}
