import AxeBuilder from '@axe-core/playwright';
import { readFileSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';
import { BRAND_A, signIn } from './staff';

/**
 * Accessibility gate for the admin — #995, the e2e half.
 *
 * `apps/storefronts/brand-a/e2e/a11y.spec.ts` (#140) is the pattern this follows, down to the rule
 * tags and the failure message: it exists because Lighthouse scored 1.00 while the theme shipped a
 * real WCAG AA failure on components those two audited URLs never rendered. The admin had **no**
 * axe check at all, across eleven journeys.
 *
 * What is different here, and why: a storefront's accessibility lives in its **pages**, so brand A
 * scans nine of them. The admin's lives in its **states** — a table is accessible at rest and then
 * grows a selection bar with a live region; a form is accessible until it shows errors; a screen
 * that refuses still has to be read by somebody. Six pages of one shape would prove less than six
 * shapes, so this scans six states:
 *
 * | # | state | why it is its own shape |
 * | - | ----- | ---------------------- |
 * | 1 | a list at rest | the shared table: sortable headers, a page-size control, a caption |
 * | 2 | the same list with rows ticked | a `role="status"` bar that only exists after interaction |
 * | 3 | an order's detail | panels, money, status pills |
 * | 4 | a confirm dialog | focus, labelling, the accessible name of a destructive button |
 * | 5 | a refusal panel | every state panel is supposed to carry a heading and a next action |
 * | 6 | a form showing validation errors | the message's tie to the field it belongs to |
 *
 * **One sign-in for all six.** A Keycloak round trip is the expensive thing in this suite; an
 * `analyze()` is a second or two. So the states are reached in one walk, as steps, and each one is
 * scanned where the existing journeys already go.
 *
 * Against Prism (the default, and what CI runs) `/admin/me` is always the store-admin example, so
 * every state here is one a store admin can reach — including the refusal, which is what HQ › Roles
 * gives them.
 */

/** WCAG 2.1 AA, including 2.0 AA. Not `best-practice`: noisy, and not a standard. */
const WCAG_AA = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'];

/**
 * Rule ids suppressed, per state. **Empty, and meant to stay that way.**
 *
 * The rules for ever adding one, taken from brand A's file and tightened by the manager:
 * per state and never globally, every entry naming the issue that removes it, a date and the
 * window that owns the defect, `color-contrast` never suppressible, and the list itself pinned by
 * the test below so a red build cannot be made green by quietly adding an id.
 *
 * A state with *many* real violations does not belong here either: that is a finding to report, and
 * the state comes back in a later PR once they are fixed.
 */
const ALLOW: Record<string, readonly string[]> = {};

/** Every state this suite claims to cover. A state that never ran is a green test that checked nothing. */
const STATES = [
  'catalog list at rest',
  'catalog list with rows selected',
  'order detail',
  'refund confirm dialog',
  'HQ refusal panel',
  'promotion form with validation errors',
] as const;

async function scan(page: Page, state: (typeof STATES)[number]): Promise<string> {
  const results = await new AxeBuilder({ page })
    .withTags(WCAG_AA)
    .disableRules([...(ALLOW[state] ?? [])])
    .analyze();

  // Name the offending nodes: "2 violations" sends the reader to the trace, a selector and a
  // failure summary send them to the component.
  const detail = results.violations
    .map(
      (violation) =>
        `${violation.id} (${violation.impact}): ${violation.help}\n` +
        violation.nodes
          .map((node) => `      ${node.target.join(' ')}\n      ${node.failureSummary}`)
          .join('\n'),
    )
    .join('\n\n');

  return detail;
}

test('the admin has no WCAG A/AA violations in six states', async ({ page }) => {
  /*
   * Collect, then assert at the end. A scan that threw where it stood would report the first bad
   * state and hide the other five, and the first thing anybody wants from a new gate is the whole
   * inventory — not one violation at a time, six runs deep.
   */
  const scanned: string[] = [];
  const found = new Map<string, string>();
  const check = async (state: (typeof STATES)[number]) => {
    const detail = await scan(page, state);
    scanned.push(state);
    if (detail !== '') found.set(state, detail);
  };

  await test.step('1. a list at rest', async () => {
    await signIn(page, `/${BRAND_A}/catalog`);
    await page.waitForURL(new RegExp(`/${BRAND_A}/catalog`));
    await expect(page.getByRole('table', { name: 'Products' })).toBeVisible();
    await check('catalog list at rest');
  });

  await test.step('2. the same list with rows ticked', async () => {
    const row = page.getByRole('checkbox', { name: /^Select row / }).first();
    await row.check();
    // The selection bar is a live region that exists only now; "Clear" is its own control.
    await expect(page.getByRole('button', { name: 'Clear', exact: true })).toBeVisible();
    await check('catalog list with rows selected');
  });

  await test.step('3. an order detail', async () => {
    await page.goto(`/${BRAND_A}/orders`);
    const orders = page.getByRole('table', { name: 'Orders' });
    await expect(orders).toBeVisible();
    await orders.getByRole('link', { name: '#1000' }).click();
    await page.waitForURL(new RegExp(`/${BRAND_A}/orders/[0-9a-f-]{36}$`));
    await check('order detail');
  });

  await test.step('4. a confirm dialog', async () => {
    // Asked, never answered: this scan opens the question and leaves it. `store-admin.spec.ts`
    // covers the answer; a refund is not something an accessibility scan should perform.
    await page.getByRole('button', { name: 'Refund', exact: true }).click();
    await expect(page.getByText(/can still be refunded/)).toBeVisible();
    await expect(page.getByRole('button', { name: /Yes, refund/ })).toBeVisible();
    await check('refund confirm dialog');
  });

  await test.step('5. a refusal panel', async () => {
    await page.goto('/roles');
    await page.waitForURL(/\/roles$/);
    await expect(page.getByRole('heading', { name: /do not have access/i })).toBeVisible();
    await check('HQ refusal panel');
  });

  await test.step('6. a form showing validation errors', async () => {
    await page.goto(`/${BRAND_A}/promotions/new`);
    await page.getByLabel(/^Name/).fill('Axe scan');
    await page.getByLabel(/^Code/).fill('axescan');
    // A percentage promotion with no percentage: refused client-side, the message under the field.
    await page.getByRole('button', { name: 'Create promotion' }).click();
    await expect(page.getByText('Enter a percentage')).toBeVisible();
    await check('promotion form with validation errors');
  });

  // The guard brand A's file teaches: a redirect, a 404 or a state that quietly failed to render
  // would make an empty scan pass. This fails instead.
  expect(scanned, 'every state this suite claims to cover was reached and scanned').toEqual([
    ...STATES,
  ]);

  const report = [...found.entries()]
    .map(([state, detail]) => `### ${state}\n${detail}`)
    .join('\n\n');
  expect(report, 'axe violations, by state').toBe('');
});

/**
 * The suppression list itself, pinned — the part of brand A's file worth copying most.
 *
 * Without this, a future red build can be made green by adding a rule id, which is how allowlists
 * rot. Widening it takes editing this test and saying why, in a diff somebody reviews.
 */
test('suppresses nothing, and cannot grow quietly', () => {
  expect(ALLOW).toEqual({});

  const source = readFileSync(new URL(import.meta.url), 'utf8');
  // Every entry must name its state, an issue, a date and the window that owns the defect; the rule
  // is written here so that a reviewer reading a future diff sees it next to the entry.
  expect(source).toContain('naming the issue that removes it');
  expect(source).toContain('`color-contrast` never suppressible');

  // Whatever the list holds, the rule this kind of suite exists for is never in it.
  expect(Object.values(ALLOW).flat()).not.toContain('color-contrast');
  // A suppression can only ever be scoped to a state this suite actually scans.
  expect(Object.keys(ALLOW).every((state) => (STATES as readonly string[]).includes(state))).toBe(
    true,
  );
});
