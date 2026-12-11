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
