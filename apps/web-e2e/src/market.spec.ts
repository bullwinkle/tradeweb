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

  test('fits the dashboard to the viewport with only the table scrolling (R37)', async ({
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
    const main = page.getByRole('main');

    for (const [width, height] of [
      [1440, 900],
      [1280, 720],
      [768, 600],
      [390, 844],
      [844, 390],
    ] as const) {
      await page.setViewportSize({ width, height });
      await expect
        .poll(() =>
          main.evaluate((element) => ({
            documentOverflow: document.documentElement.scrollHeight - window.innerHeight,
            documentWidthOverflow: document.documentElement.scrollWidth - window.innerWidth,
            mainOverflow: element.scrollHeight - element.clientHeight,
          })),
        )
        .toEqual({ documentOverflow: 0, documentWidthOverflow: 0, mainOverflow: 0 });
      await expect
        .poll(() =>
          table.evaluate(
            (element) => element.clientHeight > 80 && element.scrollHeight > element.clientHeight,
          ),
        )
        .toBe(true);
    }

    await table.press('End');
    await expect.poll(() => table.evaluate((element) => element.scrollTop)).toBeGreaterThan(0);
    expect(await main.evaluate((element) => element.scrollTop)).toBe(0);
    await expect(page.getByRole('button', { name: 'Pause', exact: true })).toBeVisible();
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

  test('keeps a paused run and its totals across navigation, then resumes (R13, R15, R24)', async ({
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

  test('applies new settings as a fresh run, even while paused (R20, R21, R22)', async ({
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

  test('rejects invalid settings accessibly, without touching the producer (R17, R20)', async ({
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

    await page.unroute(WASM);
    await page.getByRole('button', { name: 'Retry' }).click();

    await expect(page.getByRole('alert')).toBeHidden();
    await expect(page.getByText(/Active run 2 \(running\)/)).toBeVisible();
  });
});
