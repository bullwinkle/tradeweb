import { INSTRUMENT_SYMBOLS, instrumentSymbols } from './instruments';
import { SETTING_RULES } from './producer-settings';

describe('instruments', () => {
  it('has a unique four-letter symbol for every allowed instrument', () => {
    expect(INSTRUMENT_SYMBOLS).toHaveLength(SETTING_RULES.instrumentCount.max);
    expect(new Set(INSTRUMENT_SYMBOLS).size).toBe(INSTRUMENT_SYMBOLS.length);
    expect(INSTRUMENT_SYMBOLS.every((symbol) => /^[A-Z]{4}$/.test(symbol))).toBe(true);
  });

  it('maps a run with n instruments to the first n symbols', () => {
    expect(instrumentSymbols(3)).toStrictEqual(['ALFA', 'BETA', 'GAMA']);
  });
});
