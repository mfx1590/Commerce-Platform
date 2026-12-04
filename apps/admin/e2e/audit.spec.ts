import { expect, test } from '@playwright/test';
import { AGAINST_CORE } from './api-mode';
import { signInAsOwner } from './owner';
import { signIn } from './staff';

/**
 * HQ · Audit (#870, follow-ups to #896). Read-only: the log is only read and filtered.
 *
 * Against Prism `/admin/me` is always the store-admin example, so the screen can only be refused there.
 * Against the core the seeded owner signs in, once for the file: each sign-in spends a TOTP code.
 */
test.describe('audit', () => {
  test('a store admin is refused the audit log', async ({ page }) => {
    await signIn(page, '/audit');
    await page.waitForURL(/\/audit$/);
    await expect(page.getByRole('heading', { name: /do not have access/i })).toBeVisible();
    await expect(page.getByRole('form', { name: 'Audit filters' })).toHaveCount(0);
  });

  test('the owner reads the log in a zone, searches by action, and is told how far it looked', async ({
    page,
  }) => {
    test.skip(!AGAINST_CORE, "core mode only: Prism's /admin/me is always the store-admin example");
    await signInAsOwner(page, '/audit');

    // The browser's zone goes into the address on a first visit.
    await page.waitForURL(/\/audit\?.*tz=/);
    const filters = page.getByRole('form', { name: 'Audit filters' });
    await expect(filters).toBeVisible();

    await filters.getByLabel('Time zone').selectOption('UTC');
    await filters.getByLabel('Action', { exact: true }).selectOption('product.update');
    await filters.getByRole('button', { name: 'Apply' }).click();
    await page.waitForURL(/action=product\.update/);
    // Whatever the database holds, the search says what it covered.
    await expect(page.getByRole('status').filter({ hasText: /^Looked at / })).toBeVisible();

    // The export: a file, or the sentence that says why not (a database with more than 5,000 entries).
    await page.getByRole('button', { name: 'Export CSV' }).click();
    await expect(
      page.getByText(/^Downloaded audit-filtered-|^These filters cover [0-9,]+ entries/),
    ).toBeVisible();

    // An id that is not one is said, and nothing is listed in its place.
    await filters.getByLabel('Entity id').fill('not-an-id');
    await filters.getByRole('button', { name: 'Apply' }).click();
    await expect(page.getByText(/^Nothing was read: the entity id/)).toBeVisible();
    await expect(page.getByRole('table', { name: 'Audit entries' })).toHaveCount(0);

    await page.getByRole('link', { name: 'Clear filters' }).click();
    await expect(page.getByText(/^Nothing was read/)).toHaveCount(0);
    await expect(filters.getByLabel('Time zone')).toHaveValue('UTC');
  });
});
