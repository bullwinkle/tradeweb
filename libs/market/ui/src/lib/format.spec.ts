import { marketFormats } from './format';

const { formatCents, formatCount, formatImbalance } = marketFormats('en-US');

describe('formatCents (R12, R34)', () => {
  it.each([
    [10_200, '$102.00'],
    [10_150, '$101.50'],
    [4, '$0.04'],
    [10_150.5, '$101.51'],
    [10.5, '$0.11'],
    [10_150.333_333, '$101.50'],
    [123_456_789, '$1,234,567.89'],
  ])('formats %d cents as %s', (cents, expected) => {
    expect(formatCents(cents)).toBe(expected);
  });
});

describe('formatCount', () => {
  it.each([
    [0, '0'],
    [40, '40'],
    [1_234_567, '1,234,567'],
  ])('formats %d as %s', (value, expected) => {
    expect(formatCount(value)).toBe(expected);
  });
});

describe('formatImbalance (R12)', () => {
  it.each([
    [0.2, '+0.20'],
    [-0.2, '-0.20'],
    [1, '+1.00'],
    [-1, '-1.00'],
    [0, '0.00'],
    [-0.001, '0.00'],
  ])('formats %d as %s', (ratio, expected) => {
    expect(formatImbalance(ratio)).toBe(expected);
  });
});
