import type { ReactNode } from 'react';
import { cn } from '@/lib/utils';

/**
 * A region that scrolls sideways, reachable by keyboard — the one place `overflow-x-auto` is
 * written in this app (#995).
 *
 * The admin is full of wide tables in `overflow-x-auto` wrappers. A wrapper that scrolls and holds
 * nothing focusable is unreachable without a pointer: the columns past the fold simply do not
 * exist for somebody using a keyboard. axe calls it `scrollable-region-focusable`, and the first
 * run of the accessibility gate found it on the order lines.
 *
 * ## Why every region gets its own tab stop, including the ones with links inside
 *
 * The review asked for the extra tab stop to be kept out of regions whose content is already
 * keyboard-reachable. Having looked at all fourteen, **no call site can promise that**, and two
 * reasons say so rather than one:
 *
 * 1. **Focusable content here is conditional.** The order lines table does contain buttons and
 *    inputs — and axe still flagged it, because the scanned order was not editable, so none of them
 *    rendered. Every other table is the same shape: row links exist only when there are rows,
 *    sortable headers only for sortable columns, row actions only for a principal who may act. A
 *    table that can render empty can render with nothing focusable in it.
 * 2. **A focusable child does not make the scrolling operable** (WCAG 2.1.1). Tabbing to a link in
 *    the first column does not scroll the region; axe exempts that case to avoid false positives,
 *    not because it serves the user.
 *
 * So the rule is simple enough to keep: wherever this app scrolls content sideways, it is a named
 * region with a tab stop. One stop per table, which is what GOV.UK and most design systems do.
 */
export interface ScrollRegionProps {
  /**
   * What the region is, for a screen reader — "Order lines", "Tax rates". A focusable region with
   * no accessible name is announced as nothing at all, so this is required rather than optional.
   * The table inside usually carries the same words in its own `aria-label`.
   */
  label: string;
  /** Extra classes for the wrapper (borders, radius, spacing) — the overflow is always applied. */
  className?: string;
  children: ReactNode;
}

export function ScrollRegion({ label, className, children }: ScrollRegionProps) {
  return (
    <div
      className={cn('overflow-x-auto', className)}
      // A deliberate tab stop on a non-interactive element: see the note above.
      tabIndex={0}
      role="region"
      aria-label={label}
    >
      {children}
    </div>
  );
}
