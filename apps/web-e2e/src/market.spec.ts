import type AxeBuilder from '@axe-core/playwright';
import type { Locator, Page } from '@playwright/test';
import { expect, test } from './support/fixtures';

// These journeys run the real worker and the compiled Rust module in the browser.

const WASM = '**/wasm/market-producer.wasm';

function producerStatus(page: Page): Locator {
  return page.getByRole('status').filter({ hasText: 'Producer' });
}

function instrumentRow(page: Page, symbol: string): Locator {
  return page.getByRole('row', { name: new RegExp(`^${symbol}\\b`) });
}

/** The cell of `row` under the column header `column`. */
async function cell(page: Page, row: Locator, column: string): Promise<Locator> {
  const headers = await page.getByRole('columnheader').allTextContents();
  // The first column is the row header (`th`); the metric cells follow it.
  return row.getByRole('cell').nth(headers.indexOf(column) - 1);
}

/** Runs axe on the current state in both color schemes (the colors come from `light-dark()`). */
async function expectAccessibleInBothSchemes(
  page: Page,
  makeAxeBuilder: () => AxeBuilder,
): Promise<void> {
  for (const colorScheme of ['light', 'dark'] as const) {
    await page.emulateMedia({ colorScheme });
    expect((await makeAxeBuilder().analyze()).violations, colorScheme).toEqual([]);
  }
}

async function volume(page: Page, symbol: string): Promise<number> {
  const text = await (await cell(page, instrumentRow(page, symbol), 'Volume')).textContent();
  return Number(text?.replaceAll(',', ''));
}

function bounds(locator: Locator) {
  return locator.evaluate((element) => {
    const { top, left, right, bottom } = element.getBoundingClientRect();
    return { top, left, right, bottom };
  });
}

/** Text colours of the book chart's legend, as CSS resolves them for the active scheme. */
function legendColors(panel: Locator): Promise<string[]> {
  return Promise.all(
    ['+ Bid-heavy', '− Ask-heavy'].map((text) =>
      panel.getByText(text).evaluate((element) => getComputedStyle(element).color),
    ),
  );
}

/** Whether the canvas painted any opaque pixel in one of `colors` (CSS `rgb(r, g, b)` strings). */
function paintsAnyOf(canvas: Locator, colors: readonly string[]): Promise<boolean> {
  return canvas.evaluate((element: HTMLCanvasElement, wanted) => {
    const pixels = element.getContext('2d')?.getImageData(0, 0, element.width, element.height).data;
    const painted = new Set<string>();
    for (let index = 0; pixels !== undefined && index < pixels.length; index += 4) {
      if (pixels[index + 3] === 255) {
        painted.add(`rgb(${pixels[index]}, ${pixels[index + 1]}, ${pixels[index + 2]})`);
      }
    }
    return wanted.some((color) => painted.has(color));
  }, colors);
}

test.describe('market producer', () => {
  test('streams metrics computed from the Wasm generator (R4, R12, R28, R33)', async ({
    page,
    makeAxeBuilder,
  }) => {
    await page.goto('/dashboard');

    await expect(producerStatus(page)).toHaveText('Producer Running · run 1');
    await expect(page.getByRole('rowheader')).toHaveText(['ALFA', 'BETA', 'GAMA', 'DLTA', 'EPSI']);
    const alfa = instrumentRow(page, 'ALFA');
    await expect(alfa).not.toContainText('not available');
    await expect(await cell(page, alfa, 'Last price')).toHaveText(/^\s*\$\d[\d,]*\.\d\d\s*$/);
    await expect(await cell(page, alfa, 'Imbalance')).toHaveText(/^\s*([+-]\d\.\d\d|0\.00)\s*$/);

    await expectAccessibleInBothSchemes(page, makeAxeBuilder);
  });

  test('reflows every dashboard panel without hiding content or trapping page scroll (R37)', async ({
    page,
  }) => {
    await page.goto('/settings');
    await page.getByLabel('Instrument count').fill('50');
    await page.getByLabel('Updates per batch').fill('1000');
    await page.getByLabel('Batch interval (ms)').fill('50');
    await page.getByRole('button', { name: 'Apply', exact: true }).click();
    await page.getByRole('link', { name: 'Dashboard' }).click();
    await expect(page.getByRole('rowheader')).toHaveCount(50);
    const table = page.getByRole('region', { name: 'Instrument metrics since the run started' });
    const price = page.getByRole('region', { name: 'Price analysis' });
    const book = page.getByRole('region', { name: 'Order-book pressure' });
    const main = page.getByRole('main');

    for (const [width, height, layout, maxTableHeight] of [
      [1440, 900, 'sidebar', 900],
      [1280, 720, 'sidebar', 720],
      [1024, 768, 'row', 461],
      [768, 1024, 'row', 512],
      [390, 844, 'stack', 507],
      [320, 568, 'stack', 341],
      [844, 390, 'row', 288],
      [1440, 600, 'row', 360],
    ] as const) {
      await page.setViewportSize({ width, height });
      await expect
        .poll(
          async () => {
            const [p, b, t] = await Promise.all([bounds(price), bounds(book), bounds(table)]);
            if (
              t.right <= p.left &&
              Math.abs(t.bottom - b.bottom) <= 1 &&
              Math.abs(p.left - b.left) < 1 &&
              p.bottom <= b.top
            )
              return 'sidebar';
            if (
              p.right <= b.left &&
              Math.abs(p.top - b.top) < 1 &&
              Math.max(p.bottom, b.bottom) <= t.top
            )
              return 'row';
            if (Math.abs(p.left - b.left) < 1 && p.bottom <= b.top && b.bottom <= t.top)
              return 'stack';
            return 'overlap';
          },
          { message: `${width} x ${height}: ${layout} layout` },
        )
        .toBe(layout);

      for (const text of [
        'MARKET LAB · SIMULATED DATA',
        'MARKET OVERVIEW',
        'Live signals. Every trade accounted for.',
        'Instruments',
        'Batch',
        'Nominal rate',
        'Measured rate',
        'Total updates',
        'LIVE BOOK',
        'Recent sampled prices · horizontal axis: run updates',
        'Latest quote · not trading volume',
      ]) {
        await expect(page.getByText(text, { exact: true })).toBeVisible();
      }
      for (const panel of [price, book]) {
        await expect(panel.getByRole('img')).toBeVisible();
        await expect
          .poll(() =>
            panel.getByRole('img').evaluate((element) => {
              const parent = element.parentElement;
              return (
                parent !== null &&
                element.clientHeight >= 60 &&
                element.clientHeight <= parent.clientHeight + 1 &&
                element.clientWidth <= parent.clientWidth + 1
              );
            }),
          )
          .toBe(true);
      }
      await expect
        .poll(() => main.evaluate((element) => element.scrollHeight - element.clientHeight))
        .toBe(0);
      expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBe(0);

      expect(await page.evaluate(() => document.documentElement.scrollHeight > innerHeight)).toBe(
        layout !== 'sidebar',
      );
      expect(await table.evaluate((element) => element.scrollHeight > element.clientHeight)).toBe(
        true,
      );
      expect(
        await table.evaluate((element) => element.parentElement?.getBoundingClientRect().height),
      ).toBeLessThanOrEqual(maxTableHeight);
      await expect(page.getByRole('searchbox', { name: 'Filter instruments' })).toBeVisible();
    }

    await page.setViewportSize({ width: 1440, height: 900 });
    await table.press('End');
    await expect.poll(() => table.evaluate((element) => element.scrollTop)).toBeGreaterThan(0);
    expect(await main.evaluate((element) => element.scrollTop)).toBe(0);

    await page.setViewportSize({ width: 1024, height: 768 });
    await table.scrollIntoViewIfNeeded();
    await table.press('Home');
    await expect.poll(() => table.evaluate((element) => element.scrollTop)).toBe(0);
    const scrollBefore = await page.evaluate(() => scrollY);
    expect(scrollBefore).toBeGreaterThan(0);
    await table.hover();
    await page.mouse.wheel(0, -250);
    await expect.poll(() => page.evaluate(() => scrollY)).toBeLessThan(scrollBefore);
  });

  test('filters only the table while the active run and charts keep streaming (R37)', async ({
    page,
    makeAxeBuilder,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/dashboard');
    await expect.poll(() => volume(page, 'BETA')).toBeGreaterThan(0);
    const betaBefore = await volume(page, 'BETA');
    const filter = page.getByRole('searchbox', { name: 'Filter instruments' });
    const results = page.getByRole('status', { name: 'Filter results' });

    await filter.fill(' lF ');
    await expect(page.getByRole('rowheader')).toHaveText(['ALFA']);
    await expect(results).toHaveText('1 of 5 instruments');
    const alfaBefore = await volume(page, 'ALFA');
    await expect.poll(() => volume(page, 'ALFA')).toBeGreaterThan(alfaBefore);
    await expect(page.getByRole('combobox', { name: 'Chart instrument' })).toHaveValue('ALFA');
    await page.getByRole('combobox', { name: 'Chart instrument' }).selectOption('BETA');
    await expect(page.getByRole('img', { name: /Price history for BETA/ })).toHaveAccessibleName(
      /Last price \$[\d,.]+; run VWAP \$[\d,.]+/,
    );

    await filter.fill('unknown');
    await expect(results).toHaveText('0 of 5 instruments');
    await expect(page.getByRole('cell', { name: 'No matching instruments.' })).toBeVisible();
    await expectAccessibleInBothSchemes(page, makeAxeBuilder);

    await filter.fill('');
    await expect(page.getByRole('rowheader')).toHaveCount(5);
    await expect(results).toHaveText('5 of 5 instruments');
    await expect.poll(() => volume(page, 'BETA')).toBeGreaterThan(betaBefore);
    await expect(producerStatus(page)).toHaveText('Producer Running · run 1');
    await expectAccessibleInBothSchemes(page, makeAxeBuilder);
  });

  test('shows live price and book charts with an accessible instrument selector (R12, R37)', async ({
    page,
  }) => {
    await page.goto('/dashboard');
    const price = page.getByRole('img', { name: /Price history for ALFA/ });
    await expect(price).toHaveAccessibleName(/Last price \$[\d,.]+; run VWAP \$[\d,.]+/);
    await expect(page.getByRole('img', { name: /Latest order-book imbalance/ })).toBeVisible();

    await page.getByRole('combobox', { name: 'Chart instrument' }).selectOption('BETA');
    const selected = page.getByRole('img', { name: /Price history for BETA/ });
    await expect(selected).toHaveAccessibleName(/Last price \$[\d,.]+; run VWAP \$[\d,.]+/);
    await expect(selected).toBeVisible();
    const previous = await selected.getAttribute('aria-label');
    await expect(selected).not.toHaveAttribute('aria-label', previous ?? '');
  });

  test('repaints the chart canvas when the system or chosen colour scheme changes', async ({
    page,
  }) => {
    await page.emulateMedia({ colorScheme: 'dark' });
    await page.goto('/dashboard');
    const book = page.getByRole('region', { name: 'Order-book pressure' });
    const bars = book.getByRole('img');
    await expect(instrumentRow(page, 'ALFA')).not.toContainText('not available');
    await page.getByRole('button', { name: 'Pause' }).click();
    const dark = await legendColors(book);
    await expect.poll(() => paintsAnyOf(bars, dark)).toBe(true);

    await page.emulateMedia({ colorScheme: 'light' });

    const light = await legendColors(book);
    expect(light).not.toEqual(dark);
    await expect.poll(() => paintsAnyOf(bars, light)).toBe(true);
    expect(await paintsAnyOf(bars, dark)).toBe(false);

    await page.getByRole('radio', { name: 'Dark', exact: true }).check();

    await expect.poll(() => paintsAnyOf(bars, dark)).toBe(true);
    expect(await paintsAnyOf(bars, light)).toBe(false);
  });

  test('keeps a paused run and its totals across navigation, then resumes (R13, R15, R24) @contract', async ({
    page,
  }) => {
    await page.goto('/dashboard');
    await expect.poll(() => volume(page, 'ALFA')).toBeGreaterThan(0);

    await page.getByRole('button', { name: 'Pause' }).click();
    await expect(producerStatus(page)).toHaveText('Producer Paused · run 1');
    const paused = await volume(page, 'ALFA');

    await page.getByRole('link', { name: 'Settings' }).click();
    await expect(page.getByText(/Active run 1 \(paused\)/)).toBeVisible();
    await page.getByRole('link', { name: 'Dashboard' }).click();

    await expect(producerStatus(page)).toHaveText('Producer Paused · run 1');
    expect(await volume(page, 'ALFA')).toBe(paused);
    await page.getByRole('button', { name: 'Resume' }).click();
    await expect.poll(() => volume(page, 'ALFA')).toBeGreaterThan(paused);
  });

  test('applies new settings as a fresh run, even while paused (R20, R21, R22) @contract', async ({
    page,
  }) => {
    await page.goto('/dashboard');
    await expect.poll(() => volume(page, 'ALFA')).toBeGreaterThan(0);
    await page.getByRole('button', { name: 'Pause' }).click();

    await page.getByRole('link', { name: 'Settings' }).click();
    await page.getByLabel('Instrument count').fill('3');
    // A long interval keeps the new run's first batch away while the reset is checked.
    await page.getByLabel('Batch interval (ms)').fill('2000');
    await page.getByRole('button', { name: 'Apply' }).click();
    await expect(page.getByRole('status')).toHaveText(
      'Run 2 started: 3 instruments, 100 updates every 2000 ms.',
    );

    await page.getByRole('link', { name: 'Dashboard' }).click();
    await expect(producerStatus(page)).toHaveText('Producer Running · run 2');
    await expect(page.getByRole('rowheader')).toHaveText(['ALFA', 'BETA', 'GAMA']);
    expect(await volume(page, 'ALFA')).toBe(0);
    await expect(instrumentRow(page, 'ALFA')).not.toContainText('not available');
  });

  test('rejects invalid settings accessibly, without touching the producer (R17, R20) @contract', async ({
    page,
    makeAxeBuilder,
  }) => {
    await page.goto('/settings');
    const instruments = page.getByLabel('Instrument count');
    await instruments.fill('51');
    await page.getByRole('button', { name: 'Apply' }).click();

    await expect(instruments).toBeFocused();
    await expect(instruments).toHaveAttribute('aria-invalid', 'true');
    await expect(instruments).toHaveAccessibleDescription(/Enter 50 or less\./);
    await expect(page.getByText(/Active run 1 \(running\): 5 instruments/)).toBeVisible();
    await expectAccessibleInBothSchemes(page, makeAxeBuilder);
  });

  test('explains a broken Wasm module and recovers with Retry (R38)', async ({
    page,
    makeAxeBuilder,
  }) => {
    // What a static host's SPA fallback serves for a missing file: HTML with status 200.
    await page.route(WASM, (route) =>
      route.fulfill({ contentType: 'text/html', body: '<!doctype html><title>TradeWeb</title>' }),
    );
    await page.goto('/settings');

    await expect(page.getByRole('alert')).toContainText('is not a valid market data module');
    await expect(page.getByText(/Active run 1 \(error\)/)).toBeVisible();
    await expectAccessibleInBothSchemes(page, makeAxeBuilder);

    await page.getByRole('combobox', { name: 'Language' }).selectOption('he-IL');
    const alert = page.getByRole('alert');
    await expect(alert.getByText('מודול נתוני השוק שהורד אינו תקין.')).toBeVisible();
    await alert.getByText('פרטים טכניים').click();
    await expect(alert.getByText(/is not a valid market data module/)).toBeVisible();

    await page.unroute(WASM);
    await page.getByRole('button', { name: 'ניסיון חוזר' }).click();

    await expect(alert).toBeHidden();
    await expect(page.getByText(/הרצה נוכחית 2 \(פעיל\)/)).toBeVisible();
    await page.getByRole('combobox', { name: 'שפה' }).selectOption('en-US');
    await expect(page.getByText(/Active run 2 \(running\)/)).toBeVisible();
  });
});
