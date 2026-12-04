/**
 * What a reader is told about a promotion that is active and still discounts nothing.
 *
 * `Promotion.status` is `active | draft | disabled` — there is no `expired` in the contract — so a
 * promotion whose window has passed reads "active" and applies to nothing. Reporting "Enabled." and
 * leaving it there is how an afternoon disappears, so the window is part of the per-row result of
 * the bulk enable (#870 item 2, the manager's decision 12-04).
 *
 * It lives in this pure module and **not** in `app/actions/bulk-promotions.ts`, because every
 * export of a `'use server'` file must be an async function: a synchronous helper exported from
 * there type-checks, passes every unit test, and then fails `next build` with "Server Actions must
 * be async functions". Same boundary as #968's `cardValues` and #977's `carrierCanMatch` — the
 * third shape of one rule: a pure helper belongs in a pure module.
 *
 * Pure: no `next/*`, no React, no I/O.
 */
export function windowNote(promotion: {
  starts_at?: string | null;
  ends_at?: string | null;
}): string {
  // The stored instant is ISO-8601 in UTC and the date is taken from it unchanged, so the day
  // shown is the UTC one — said out loud, because "it ended on the 31st" is a different sentence
  // in Auckland (#999 review).
  const day = (iso: string): string => `${iso.slice(0, 10)} (UTC)`;
  const ends = promotion.ends_at ?? null;
  const starts = promotion.starts_at ?? null;
  const now = Date.now();
  if (ends !== null && Date.parse(ends) < now) {
    return ` It ended on ${day(ends)}, so it discounts nothing until that date is changed.`;
  }
  if (starts !== null && Date.parse(starts) > now) {
    return ` It starts on ${day(starts)}, so it discounts nothing before then.`;
  }
  return '';
}
