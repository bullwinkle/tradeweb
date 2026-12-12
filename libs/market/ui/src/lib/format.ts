import { computed, inject } from '@angular/core';
import { Language } from '@tradeweb/shared-ui';

export function marketFormats(locale: string) {
  const usd = new Intl.NumberFormat(locale, { style: 'currency', currency: 'USD' });
  const count = new Intl.NumberFormat(locale, { maximumFractionDigits: 0 });
  const signedRatio = new Intl.NumberFormat(locale, {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
    signDisplay: 'exceptZero',
  });

  return {
    // US dollars from (possibly fractional) cents. Only round for display.
    formatCents: (cents: number) => usd.format(cents / 100),
    formatCount: (value: number) => count.format(value),
    formatImbalance: (value: number) => signedRatio.format(value),
  };
}

/** Reuse the same formatters across all snapshots until the locale changes. */
export function injectMarketFormats() {
  const language = inject(Language);
  return computed(() => marketFormats(language.locale()));
}
