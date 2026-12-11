import { expect, test } from './support/fixtures';

test.describe('app shell', () => {
  test('opens the dashboard by default', async ({ page }) => {
    await page.goto('/');

    await expect(page).toHaveURL(/\/dashboard$/);
    await expect(page).toHaveTitle('Market dashboard · TradeWeb');
    await expect(page.getByRole('link', { name: 'Dashboard' })).toHaveAttribute(
      'aria-current',
      'page',
    );
  });

  for (const colorScheme of ['light', 'dark'] as const) {
    for (const { path, heading } of [
      { path: '/dashboard', heading: 'Market dashboard' },
      { path: '/settings', heading: 'Producer settings' },
    ]) {
      test(`${path} has no WCAG 2.2 AA violations (${colorScheme})`, async ({
        page,
        makeAxeBuilder,
      }) => {
        await page.emulateMedia({ colorScheme });
        await page.goto(path);
        await expect(page.getByRole('heading', { level: 1, name: heading })).toBeVisible();

        const { violations } = await makeAxeBuilder().analyze();

        expect(violations).toEqual([]);
      });
    }
  }
});
