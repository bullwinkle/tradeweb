/// <reference types='vitest' />
import { defineConfig } from 'vite';
import angular from '@analogjs/vite-plugin-angular';

export default defineConfig(() => ({
  root: import.meta.dirname,
  cacheDir: '../../../node_modules/.vite/libs/market/feature-settings',
  resolve: {
    tsconfigPaths: true,
  },
  // Libraries only use Vite for Vitest, so compile with the spec tsconfig in every mode.
  plugins: [angular({ tsconfig: 'tsconfig.spec.json' })],
  test: {
    name: 'market-feature-settings',
    watch: false,
    globals: true,
    environment: 'jsdom',
    include: ['{src,tests}/**/*.{test,spec}.{js,mjs,cjs,ts,mts,cts,jsx,tsx}'],
    setupFiles: ['src/test-setup.ts'],
    reporters: ['default'],
    coverage: {
      reportsDirectory: '../../../coverage/libs/market/feature-settings',
      provider: 'v8' as const,
    },
  },
}));
