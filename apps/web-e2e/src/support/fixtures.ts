import AxeBuilder from '@axe-core/playwright';
import { test as base, expect } from '@playwright/test';

const WCAG_22_AA = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];

interface AppFixtures {
  /** Pre-configured axe-core builder (WCAG 2.2 AA). Scope with `.include()` / `.exclude()`. */
  makeAxeBuilder: () => AxeBuilder;
  /**
   * Console errors and uncaught page exceptions collected during the test.
   * Automatic: every test fails if any are recorded.
   */
  pageErrors: string[];
}

export const test = base.extend<AppFixtures>({
  makeAxeBuilder: async ({ page }, use) => {
    await use(() => new AxeBuilder({ page }).withTags(WCAG_22_AA));
  },
  pageErrors: [
    async ({ page }, use) => {
      const errors: string[] = [];
      page.on('console', (message) => {
        if (message.type() === 'error') errors.push(message.text());
      });
      page.on('pageerror', (error) => errors.push(error.message));

      await use(errors);

      expect(errors, 'console errors / uncaught exceptions').toEqual([]);
    },
    { auto: true },
  ],
});

export { expect };
