import AxeBuilder from '@axe-core/playwright';
import { readFileSync } from 'node:fs';
import { expect, test, type APIRequestContext, type Page } from '@playwright/test';
import { AGAINST_CORE, stamped } from './api-mode';
import { placeCoreOrder } from './core-order';
import { signInAsOwner } from './owner';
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
 * `/admin/me` is the store-admin example against Prism and the seeded store admin against the core,
 * so every state here is one a store admin can reach — including the refusal, which is what HQ ›
 * Roles gives them.
 *
 * ## Both runs, and what each can reach
 *
 * CI runs these specs **twice**: once against Prism ("live auth + end-to-end") and once against the
 * real core ("admin e2e against the core"). The first version of this file assumed Prism, and the
 * core run failed on an Orders table that was not there — the core's seed holds no orders, and
 * relying on rows a shared database happens to hold is what #285 removed from these journeys.
 *
 * So, as `store-admin.spec.ts` does: **the core run places its own order first** (`placeCoreOrder`,
 * stamped so reruns never collide), and the order states are reached from that. One state is still
 * out of reach there and is skipped **by name**, never silently: the refund confirm needs a captured
 * payment, and the only provider a seeded core can complete a cart with is `manual`, which
 * authorises and never captures (capture is Stripe-only) — the same reason `store-admin.spec.ts`
 * skips its own refund test in core mode. The assertion at the end expects exactly the list that run
 * could reach, so a skip can never pass as coverage.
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
  'cancel dialog with a reason and a note',
  'settings confirmation, refund limit',
  'HQ refusal panel',
  'promotion form with validation errors',
] as const;

/**
 * The HQ states, which only an **owner** can reach — and only against the core, because Prism
 * answers `/admin/me` with the store-admin example whatever token is sent (the reason
 * `hq-roles.spec.ts`, `finance.spec.ts` and `bi/bi.spec.ts` all skip their owner halves there).
 * A store admin gets the refusal panel instead, which the walk above already scans once.
 */
const OWNER_STATES = ['HQ BI', 'HQ Finance payouts with its totals', 'HQ audit log'] as const;

/**
 * What this run can actually reach. The core cannot produce a refundable order (see above), so that
 * state is named here rather than quietly dropped — and the Prism run must still confirm all six.
 */
const UNREACHABLE_AGAINST_CORE = ['refund confirm dialog'] as const;
const EXPECTED_STATES: readonly string[] = AGAINST_CORE
  ? STATES.filter((state) => !(UNREACHABLE_AGAINST_CORE as readonly string[]).includes(state))
  : STATES;

type State = (typeof STATES)[number] | (typeof OWNER_STATES)[number];

async function scan(page: Page, state: State): Promise<string> {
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

/**
 * The order number the order states should open, or null when the run reads Prism's example.
 *
 * Against the core this places a real order through the Store API, exactly as
 * `store-admin.spec.ts` does, because the core's seed holds none and a journey that depends on rows
 * a shared database happens to hold is what #285 removed.
 */
async function placedOrder(request: APIRequestContext): Promise<number | null> {
  if (!AGAINST_CORE) return null;
  const order = await placeCoreOrder(
    request,
    process.env.CORE_URL ?? 'http://localhost:9000',
    stamped('order'),
  );
  return order.display_id;
}

// The name says "reachable" rather than "six" because the core run reaches five of them and
// says which one it cannot (see UNREACHABLE_AGAINST_CORE); the Prism run must confirm all six.
test('the admin has no WCAG A/AA violations in the states this run can reach', async ({
  page,
  request,
}) => {
  /*
   * Collect, then assert at the end. A scan that threw where it stood would report the first bad
   * state and hide the other five, and the first thing anybody wants from a new gate is the whole
   * inventory — not one violation at a time, six runs deep.
   */
  const scanned: string[] = [];
  const found = new Map<string, string>();
  const check = async (state: State) => {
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
    // The core's seed has no orders, so this run places one; Prism answers its own example (#1000).
    const placed = await placedOrder(request);
    await page.goto(`/${BRAND_A}/orders`);
    const orders = page.getByRole('table', { name: 'Orders' });
    await expect(orders).toBeVisible();
    await orders.getByRole('link', { name: placed === null ? '#1000' : `#${placed}` }).click();
    await page.waitForURL(new RegExp(`/${BRAND_A}/orders/[0-9a-f-]{36}$`));
    await check('order detail');
  });

  await test.step('4. a confirm dialog', async () => {
    // Skipped by name against the core: no run there can produce a refundable order.
    if (AGAINST_CORE) return;
    // Asked, never answered: this scan opens the question and leaves it. `store-admin.spec.ts`
    // covers the answer; a refund is not something an accessibility scan should perform.
    await page.getByRole('button', { name: 'Refund', exact: true }).click();
    await expect(page.getByText(/can still be refunded/)).toBeVisible();
    await expect(page.getByRole('button', { name: /Yes, refund/ })).toBeVisible();
    await check('refund confirm dialog');
  });

  await test.step('5. the cancel dialog, with a reason and a note', async () => {
    /*
     * A second dialog, and deliberately a different one: the refund confirm is a question with two
     * buttons, this is a FORM inside a dialog — a required select, an optional note, and an error
     * that can appear under either. Opened and left unanswered; `orders-core.spec.ts` covers what
     * cancelling does.
     */
    await page.getByRole('button', { name: 'Cancel order' }).click();
    const form = page.getByRole('form', { name: 'Cancel order' });
    await expect(form).toBeVisible();
    await form.getByLabel('Reason').selectOption('customer_request');
    await form.getByLabel('Note (optional)').fill('Scanned by the accessibility gate.');
    await check('cancel dialog with a reason and a note');
  });

  await test.step('6. a settings card with its confirmation open', async () => {
    /*
     * The confirmation names what it is confirming (`settings-card-form.tsx`), so it is a region
     * with its own label and content built from the change — a shape no other state here has. The
     * refund limit is the card that always needs one: it is money support may hand back.
     */
    await page.goto(`/${BRAND_A}/settings`);
    const card = page.getByRole('form', { name: 'Refunds settings' });
    await expect(card).toBeVisible();
    const limit = card.getByRole('spinbutton').first();
    await limit.fill('1000');
    await card.getByRole('button', { name: /^Save/ }).click();
    await expect(page.getByRole('region', { name: /^Confirm the refunds change/ })).toBeVisible();
    await check('settings confirmation, refund limit');
  });

  await test.step('7. a refusal panel', async () => {
    await page.goto('/roles');
    await page.waitForURL(/\/roles$/);
    await expect(page.getByRole('heading', { name: /do not have access/i })).toBeVisible();
    await check('HQ refusal panel');
  });

  await test.step('8. a form showing validation errors', async () => {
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
  expect(scanned, 'every state this run could reach was reached and scanned').toEqual([
    ...EXPECTED_STATES,
  ]);

  const report = [...found.entries()]
    .map(([state, detail]) => `### ${state}\n${detail}`)
    .join('\n\n');
  expect(report, 'axe violations, by state').toBe('');
});

/**
 * The HQ screens, as the owner who can open them.
 *
 * Separate from the walk above because it needs a different principal and a different sign-in
 * (password + TOTP), and because Prism cannot answer as an owner at all — the whole test skips
 * there rather than pretending. Three screens that look nothing like each other: BI's figure tiles
 * and charts, Finance's payout table under its per-currency totals, and the audit log's own
 * filters.
 */
test('the admin has no WCAG A/AA violations in the HQ states an owner reaches', async ({
  page,
}) => {
  test.skip(!AGAINST_CORE, "core mode only: Prism's /admin/me is always the store-admin example");

  const scanned: string[] = [];
  const found = new Map<string, string>();
  const check = async (state: State) => {
    const detail = await scan(page, state);
    scanned.push(state);
    if (detail !== '') found.set(state, detail);
  };

  await test.step('HQ BI', async () => {
    await signInAsOwner(page, '/bi');
    await page.waitForURL(/\/bi$/);
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    await check('HQ BI');
  });

  await test.step('HQ Finance, payouts with their totals', async () => {
    await page.goto('/finance?tab=payouts');
    await page.waitForURL(/tab=payouts/);
    // The summary only renders when the entity has payouts; the table is the state either way.
    await expect(
      page.getByRole('table', { name: 'Payouts' }).or(page.getByRole('status')),
    ).toBeVisible();
    await check('HQ Finance payouts with its totals');
  });

  await test.step('HQ audit log', async () => {
    await page.goto('/audit');
    await page.waitForURL(/\/audit$/);
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    await check('HQ audit log');
  });

  expect(scanned, 'every HQ state was reached and scanned').toEqual([...OWNER_STATES]);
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
  const everyState = [...STATES, ...OWNER_STATES] as readonly string[];
  expect(Object.keys(ALLOW).every((state) => everyState.includes(state))).toBe(true);
});
