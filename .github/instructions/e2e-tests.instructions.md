---
applyTo: 'apps/*-e2e/**'
description: 'Playwright e2e conventions: fixtures, locators, a11y, real-time mocking'
---

# E2E tests (Playwright)

- **Always** `import { test, expect } from './support/fixtures'` (adjust the relative path), never
  from `@playwright/test`. The fixtures fail a test on any console error or uncaught exception and
  provide `makeAxeBuilder()` (WCAG 2.2 AA).
- Run: `npx nx e2e web-e2e` (Chromium, reuses the dev server) or `npm run e2e:all` (Chromium, Firefox,
  WebKit against the production build, as in CI). Filter with `npx nx e2e web-e2e -- -g "<title>"`.
- Locators: `getByRole` > `getByLabel` > `getByText` > `getByTestId`. No CSS/XPath selectors tied to
  structure.
- Web-first assertions only (`await expect(locator).toHaveText(...)`). **Never** `waitForTimeout`.
- One user journey per test; tests are independent and parallel-safe.
- Every new page/route gets an axe check:
  `expect((await makeAxeBuilder().analyze()).violations).toEqual([])`.
- Real-time data: mock the server with `page.routeWebSocket(url, ws => …)` and push deterministic
  messages. Control time with `page.clock` (`install`, `runFor`, `pauseAt`). `page.clock` does not
  reach Web Worker timers, so journeys that run the real producer worker assert what a user sees
  (values appear, move, freeze) and leave exact timing to unit tests with fake timers.
- `toHaveText(/regex/)` matches the raw `textContent`, including template whitespace: don't anchor
  with `^`/`$`.
- Run axe in both colour schemes (`page.emulateMedia({ colorScheme })`), including error states.
- HTTP: `page.route()` with fixtures from `src/support/`. No real backends. `page.route()` also
  intercepts fetches made by Web Workers (e.g. the `.wasm` module) in all three browsers.
- Canvas/charts: assert via accessible summaries, data attributes or exposed state. Use
  `toHaveScreenshot()` only for canvas, with masks and `animations: 'disabled'`.
- Performance smoke (optional): measure long tasks/INP via `page.evaluate` with `PerformanceObserver`
  for high-load scenarios.
