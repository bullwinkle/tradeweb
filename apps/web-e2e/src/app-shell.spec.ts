import { expect, test } from './support/fixtures';

test.describe('system language', () => {
  test.use({ locale: 'he-IL' });

  test('starts in Hebrew, remembers an override and returns to the system language', async ({
    page,
  }) => {
    await page.goto('/settings');
    const root = page.locator('html');
    await expect(page).toHaveTitle('הגדרות מחולל הנתונים · TradeWeb');
    await expect(root).toHaveAttribute('dir', 'rtl');
    const count = page.getByRole('spinbutton', { name: 'מספר ניירות ערך' });
    await count.fill('51');
    await count.blur();
    await expect(count).toHaveAccessibleDescription(/יש להזין 50 ומטה/);

    await page.getByRole('combobox', { name: 'שפה' }).selectOption({ label: 'Українська' });
    await expect(root).toHaveAttribute('lang', 'uk-UA');
    await expect(root).toHaveAttribute('dir', 'ltr');
    await expect(page).toHaveTitle('Налаштування генератора · TradeWeb');
    const ukrainianCount = page.getByRole('spinbutton', { name: 'Кількість інструментів' });
    await expect(ukrainianCount).toHaveValue('51');
    await expect(ukrainianCount).toHaveAccessibleDescription(/Введіть число не більше ніж 50/);

    await page.getByRole('combobox', { name: 'Мова' }).selectOption('ru-RU');
    await expect(root).toHaveAttribute('lang', 'ru-RU');
    await expect(root).toHaveAttribute('dir', 'ltr');
    await expect(page).toHaveTitle('Настройки генератора · TradeWeb');
    const translatedCount = page.getByRole('spinbutton', { name: 'Количество инструментов' });
    await expect(translatedCount).toHaveValue('51');
    await expect(translatedCount).toHaveAccessibleDescription(/Введите число не больше 50/);

    await page.reload();
    await page.getByRole('combobox', { name: 'Язык' }).selectOption('system');
    await expect(root).toHaveAttribute('lang', 'he-IL');
    await expect(root).toHaveAttribute('dir', 'rtl');
  });
});

test.describe('app shell', () => {
  test('animates route content only when motion is allowed', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await page.goto('/dashboard');
    const main = page.getByRole('main');
    await expect(main.getByRole('heading', { level: 1, name: 'Market dashboard' })).toBeVisible();
    const animations = await page.evaluateHandle(() => {
      const names: string[] = [];
      document.addEventListener('animationstart', (event) => names.push(event.animationName));
      return names;
    });
    await page.getByRole('link', { name: 'Settings' }).click();
    await expect(page).toHaveTitle('Producer settings · TradeWeb');
    await expect(main).toBeFocused();
    await expect.poll(() => animations.jsonValue()).toContain('tw-page-in');
    await expect.poll(() => animations.jsonValue()).toContain('tw-page-out');

    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.getByRole('link', { name: 'Dashboard' }).click();
    await expect(page).toHaveTitle('Market dashboard · TradeWeb');
    await expect(main).toBeFocused();
    await expect(main).toHaveCSS('view-transition-name', 'none');
    await expect(page.locator('html')).toHaveCSS('view-transition-name', 'none');
  });

  test('mirrors the live dashboard without losing a paused run, selection or filter (R12, R24)', async ({
    page,
    makeAxeBuilder,
  }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/dashboard');
    await expect(page.getByRole('img', { name: /Last price \$/ })).toBeVisible();
    await page.getByRole('button', { name: 'Pause' }).click();
    await page.getByRole('combobox', { name: 'Chart instrument' }).selectOption('BETA');
    await page.getByRole('searchbox').fill('alfa');
    const price = page.getByRole('cell').first();
    const original = await price.innerText();

    await page.getByRole('combobox', { name: 'Language' }).selectOption('he-IL');
    await expect(page).toHaveTitle('לוח נתוני שוק · TradeWeb');
    await expect(page.getByRole('button', { name: 'המשך' })).toBeVisible();
    await expect(page.getByRole('searchbox')).toHaveValue('alfa');
    await expect(page.getByRole('img', { name: /היסטוריית מחירים של BETA/ })).toBeVisible();
    const table = page.getByRole('table');
    const chart = page.getByRole('region', { name: 'ניתוח מחיר' });
    await expect(table).toHaveCSS('direction', 'rtl');
    expect((await table.boundingBox())!.x).toBeGreaterThan((await chart.boundingBox())!.x);
    expect((await makeAxeBuilder().analyze()).violations).toEqual([]);

    await page.getByRole('combobox', { name: 'שפה' }).selectOption('ru-RU');
    await expect(table).toHaveCSS('direction', 'ltr');
    await expect(price).toHaveText(/\d+,\d\d\s*\$/);
    await page.setViewportSize({ width: 1280, height: 704 });
    const book = page.getByRole('img', { name: /Последний дисбаланс заявок/ });
    await expect
      .poll(() => book.evaluate((canvas) => canvas.clientHeight))
      .toBeGreaterThanOrEqual(60);
    const viewport = page.getByRole('region', { name: /Показатели инструментов/ });
    await expect
      .poll(() => viewport.evaluate((element) => element.scrollWidth - element.clientWidth))
      .toBe(0);
    await page.getByRole('combobox', { name: 'Язык' }).selectOption('en-US');
    await expect(page.locator('html')).toHaveAttribute('lang', 'en-US');
    await expect(price).toHaveText(original);
    await expect(page.getByRole('button', { name: 'Resume' })).toBeVisible();
  });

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
