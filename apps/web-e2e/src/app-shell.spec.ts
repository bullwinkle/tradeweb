import { expect, test } from './support/fixtures';

test.describe('app shell', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/');
  });

  test('boots with document title and main landmark', async ({ page }) => {
    await expect(page).toHaveTitle('TradeWeb');
    await expect(page.getByRole('main')).toBeAttached();
  });

  test('has no WCAG 2.2 AA violations', async ({ page, makeAxeBuilder }) => {
    await expect(page.getByRole('main')).toBeAttached();

    const { violations } = await makeAxeBuilder().analyze();

    expect(violations).toEqual([]);
  });
});
