import { getReadyUrl, workspaceRoot } from '@nx/devkit';
import { nxE2EPreset } from '@nx/playwright/preset';
import { defineConfig, devices } from '@playwright/test';
import { mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const isCI = !!process.env['CI'];
const allBrowsers = isCI || !!process.env['E2E_ALL_BROWSERS'];
const baseURL = process.env['BASE_URL'] ?? getReadyUrl('http://localhost:4200');

/**
 * On macOS, app-data protection stops Playwright's Firefox build from creating
 * `~/Library/Application Support/Firefox`, so it fails with "Could not find profile folder"
 * on machines where system Firefox has never been launched. An isolated home makes runs
 * independent of the local Firefox install. It lives in the OS temp dir because macOS
 * locks the folders Firefox creates.
 */
function firefoxLaunchOptions() {
  if (process.platform !== 'darwin') return {};
  const home = join(tmpdir(), 'playwright-firefox-home');
  mkdirSync(home, { recursive: true });
  return { env: { ...process.env, CFFIXED_USER_HOME: home } };
}

/**
 * Locally: Chromium against the dev server (reused if already running).
 * CI (or E2E_ALL_BROWSERS=1): Chromium + Firefox + WebKit against the production build.
 */
export default defineConfig({
  ...nxE2EPreset(import.meta.dirname, {
    testDir: './src',
    openHtmlReport: 'never',
  }),
  expect: { timeout: 5_000 },
  use: {
    baseURL,
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    video: 'retain-on-failure',
  },
  webServer: process.env['BASE_URL']
    ? undefined
    : {
        command: allBrowsers ? 'npx nx run web:serve-static' : 'npx nx run web:serve',
        url: baseURL,
        reuseExistingServer: !allBrowsers,
        cwd: workspaceRoot,
        timeout: 120_000,
      },
  projects: [
    { name: 'chromium', use: { ...devices['Desktop Chrome'] } },
    ...(allBrowsers
      ? [
          {
            name: 'firefox',
            use: {
              ...devices['Desktop Firefox'],
              launchOptions: firefoxLaunchOptions(),
            },
          },
          { name: 'webkit', use: { ...devices['Desktop Safari'] } },
        ]
      : []),
  ],
});
