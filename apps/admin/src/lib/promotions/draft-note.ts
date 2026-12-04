import { isRowSelected, type Selection } from '../table/selection';

/**
 * What the Enable confirmation says about drafts among the ticked promotions.
 *
 * **Ticks survive paging** (the selection is a set of ids, not a page), so counting only the rows
 * on screen under-reports: a draft ticked on page 1 would go live from page 2 with no mention of it
 * at all. That was the #999 review's first finding. So this says what it knows — the drafts it can
 * see — and then says plainly how many more are ticked elsewhere, without pretending to know what
 * they are.
 *
 * With "all matching" there is nothing to count here: the server resolves that selection, so the
 * sentence says drafts are published too and leaves the number out.
 *
 * Pure: no React, no `next/*`.
 */
export function draftNote(
  rows: readonly { id: string; status: string }[],
  selection: Selection,
): string {
  if (selection.mode === 'all-matching') return ' Any drafts among them are published too.';

  const onPage = new Set(rows.map((row) => row.id));
  const known = rows.filter((row) => row.status === 'draft' && isRowSelected(selection, row.id));
  const elsewhere = [...selection.ids].filter((id) => !onPage.has(id)).length;

  const parts: string[] = [];
  if (known.length === 1) parts.push('One of them is a draft and will be published.');
  else if (known.length > 1) {
    parts.push(`${known.length} of them are drafts and will be published.`);
  }
  if (elsewhere === 1) {
    parts.push('One more is ticked on another page — if it is a draft it goes live too.');
  } else if (elsewhere > 1) {
    parts.push(`${elsewhere} more are ticked on other pages — any drafts among them go live too.`);
  }
  return parts.length === 0 ? '' : ` ${parts.join(' ')}`;
}
