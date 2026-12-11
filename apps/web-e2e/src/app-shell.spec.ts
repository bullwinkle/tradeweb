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

  test('pins a light or dark theme across reloads and saves nothing for the system theme', async ({
    page,
  }) => {
    await page.emulateMedia({ colorScheme: 'light' });
    await page.goto('/settings');
    const theme = page.getByRole('group', { name: 'Theme' });
    const saved = () => page.evaluate(() => localStorage.getItem('tw-color-scheme'));
    const background = () =>
      page.locator('body').evaluate((body) => getComputedStyle(body).backgroundColor);
    await expect(theme.getByRole('radio', { name: 'System (currently light)' })).toBeChecked();
    const light = await background();

    await theme.getByRole('radio', { name: 'Dark', exact: true }).check();

    await expect.poll(background).not.toBe(light);
    expect(await saved()).toBe('dark');

    await page.reload();

    await expect(theme.getByRole('radio', { name: 'Dark', exact: true })).toBeChecked();
    await expect.poll(background).not.toBe(light);

    await theme.getByRole('radio', { name: /^System/ }).check();

    await expect.poll(background).toBe(light);
    expect(await saved()).toBeNull();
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
