import AxeBuilder from '@axe-core/playwright';
import { readFileSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';
import { hydrated } from './support/journey';
import { LOCALES, localePath } from './support/locale';

/**
 * Accessibility gate for this brand's theme — #995, the storefront half.
 *
 * Brand A has had one since #140, where it exists because Lighthouse scored 1.00 on the PLP and the
 * PDP while the theme shipped a real WCAG AA failure: Stone on the `muted` surface at 4.36:1, in
 * the neutral `Badge` and the CMS hero eyebrow. Lighthouse audits two URLs; neither rendered those
 * components. A brand ships **its own theme, fonts and tokens**, so brand A passing says nothing
 * about this one — which is the whole reason the perf gate runs per storefront too.
 *
 * Two things differ from brand A's copy on purpose:
 *
 * - **Locale-generic.** Brand A hard-codes `/en-GB` and `/de-DE`. This brand routes its own locales
 *   (`SUPPORTED_LOCALES`, set in its `playwright.config.ts`), so the home page is scanned once per
 *   locale from `LOCALES` and every other path goes through `localePath()`. The same file then
 *   works in every brand, whatever its market.
 * - **The product page is discovered, not named.** Brand A scans `/products/classic-tee`. A handle
 *   that exists in one catalogue need not exist in another, and a 404 would turn the scan into a
 *   green test of an error page — so the first card on the listing decides.
 *
 * Content routes (`/legal/…`, `/pages/…`) are deliberately absent: this brand's CMS documents are
 * still `[[PLACEHOLDER]]` (see `ONBOARDING-GAPS.md` and the launch gate), and brand A added its own
 * only once it had real ones (#141). They come with the content.
 */

/** WCAG 2.1 AA, including 2.0 AA. Not `best-practice`: noisy, and not a standard. */
const WCAG_AA = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'];

/**
 * Suppressed rule ids, per page. **Empty — measured, not assumed.**
 *
 * Brand A's suite carries two (`dlitem`, `definition-list`) for a defect inherited from the
 * starter's home page, filed as REQUEST #286. That markup is fixed: brand A's home page and brand
 * B's both pass with nothing suppressed, in every locale they route — measured by emptying the list
 * and running them, not inferred — and this suite passed in CI with nothing suppressed too. So a
 * suppression here would be dead weight, pinned in place by its own test. Brand A's two are the
 * same and can go: reported rather than removed from here.
 *
 * If one is ever needed: per page and never global, naming the issue that removes it with a date
 * and the window that owns the defect, and `color-contrast` — the rule this suite exists for —
 * never suppressed anywhere.
 */
const SUPPRESSED: readonly string[] = [];

interface ScannedPage {
  name: string;
  path: string;
  /** Rule ids suppressed on this page only — see INHERITED_DL_DEFECT. */
  allow: readonly string[];
}

/** Reachable without a session. Account and checkout need one; they come with brand A's (#143). */
const PUBLIC_PAGES: ScannedPage[] = [
  ...LOCALES.map((locale) => ({
    name: `home (${locale})`,
    path: `/${locale}`,
    allow: SUPPRESSED,
  })),
  { name: 'product list', path: localePath('/products'), allow: [] },
  { name: 'cart (empty)', path: localePath('/cart'), allow: [] },
];

async function scan(page: Page, where: string, allow: readonly string[]): Promise<void> {
  const results = await new AxeBuilder({ page })
    .withTags(WCAG_AA)
    .disableRules([...allow])
    .analyze();

  // Name the offending nodes: "2 violations" sends the reader to the trace, a selector and a colour
  // pair send them to the token.
  const detail = results.violations
    .map(
      (violation) =>
        `${violation.id} (${violation.impact}): ${violation.help}\n` +
        violation.nodes
          .map((node) => `      ${node.target.join(' ')}\n      ${node.failureSummary}`)
          .join('\n'),
    )
    .join('\n\n');

  expect(detail, `axe violations on ${where}`).toBe('');
}

for (const page_ of PUBLIC_PAGES) {
  test(`${page_.name} has no WCAG A/AA violations`, async ({ page }) => {
    const response = await page.goto(page_.path);
    // A redirect or a 404 would make an empty scan pass, which is the failure mode this guards.
    expect(response?.status(), `${page_.path} should render`).toBeLessThan(400);
    await hydrated(page);
    await scan(page, page_.path, page_.allow);
  });
}

test('the first product page has no WCAG A/AA violations', async ({ page }) => {
  await page.goto(localePath('/products'));
  await hydrated(page);

  // Whatever this brand's catalogue holds: the first card's own link, not a handle guessed here.
  const card = page.locator(`a[href*="${localePath('/products/')}"]`).first();
  await expect(card, 'the listing should link to at least one product').toBeVisible();
  const href = await card.getAttribute('href');
  expect(href).not.toBeNull();

  const response = await page.goto(href!);
  expect(response?.status(), `${href} should render`).toBeLessThan(400);
  await hydrated(page);
  await scan(page, href!, []);
});

/**
 * The suppression list itself, pinned. Without this, a future red build could be made green by
 * quietly adding a rule id — which is how allowlists rot. Widening it takes editing this test and
 * saying why, in a diff somebody reviews.
 */
test('suppresses nothing, and cannot grow quietly', () => {
  expect([...SUPPRESSED]).toEqual([]);
  expect(PUBLIC_PAGES.flatMap((page_) => [...page_.allow])).toEqual([]);

  // Whatever the list ever holds, the rule this kind of suite exists for is not in it, and the
  // rules for adding one are written in this file where a reviewer will see them next to the entry.
  const source = readFileSync(new URL(import.meta.url), 'utf8');
  expect([...SUPPRESSED]).not.toContain('color-contrast');
  expect(source).toContain('naming the issue that removes it');
  expect(source).toContain('never suppressed anywhere');
});
