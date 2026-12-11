const usd = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' });
const count = new Intl.NumberFormat('en-US', { maximumFractionDigits: 0 });
const signedRatio = new Intl.NumberFormat('en-US', {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
  signDisplay: 'exceptZero',
});

/** US dollars from (possibly fractional) cents. This is the only place prices are rounded. */
export function formatCents(cents: number): string {
  return usd.format(cents / 100);
}

/** A whole quantity with grouping, e.g. `12,345`. */
export function formatCount(value: number): string {
  return count.format(value);
}

/** A ratio in [−1, 1] with an explicit sign, e.g. `+0.20`, `-0.35`, `0.00`. */
export function formatImbalance(ratio: number): string {
  return signedRatio.format(ratio);
}
