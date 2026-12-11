import {
  DEFAULT_SETTINGS,
  nominalUpdatesPerSecond,
  type SettingIssue,
  type SettingName,
  validateSetting,
  validateSettings,
} from './producer-settings';

const VALID = null;

describe('producer settings', () => {
  it('defaults to 5 instruments, 100 updates per batch, every 500 ms', () => {
    expect(DEFAULT_SETTINGS).toStrictEqual({
      instrumentCount: 5,
      updatesPerBatch: 100,
      batchIntervalMs: 500,
    });
    expect(validateSettings(DEFAULT_SETTINGS)).toStrictEqual({
      valid: true,
      settings: DEFAULT_SETTINGS,
    });
  });

  it.each<[SettingName, number, SettingIssue | null]>([
    ['instrumentCount', 0, { kind: 'min', min: 1 }],
    ['instrumentCount', 1, VALID],
    ['instrumentCount', 50, VALID],
    ['instrumentCount', 51, { kind: 'max', max: 50 }],
    ['updatesPerBatch', 0, { kind: 'min', min: 1 }],
    ['updatesPerBatch', 1, VALID],
    ['updatesPerBatch', 1_000, VALID],
    ['updatesPerBatch', 1_001, { kind: 'max', max: 1_000 }],
    ['batchIntervalMs', 49, { kind: 'min', min: 50 }],
    ['batchIntervalMs', 50, VALID],
    ['batchIntervalMs', 2_000, VALID],
    ['batchIntervalMs', 2_001, { kind: 'max', max: 2_000 }],
  ])('validates %s = %d at the range boundary', (name, value, issue) => {
    expect(validateSetting(name, value)).toStrictEqual(issue);
  });

  it.each<[string, unknown, SettingIssue]>([
    ['empty', null, { kind: 'required' }],
    ['undefined', undefined, { kind: 'required' }],
    ['an empty string', '', { kind: 'required' }],
    ['fractional', 2.5, { kind: 'integer' }],
    ['NaN', Number.NaN, { kind: 'integer' }],
    ['Infinity', Number.POSITIVE_INFINITY, { kind: 'integer' }],
    ['a numeric string', '5', { kind: 'integer' }],
  ])('rejects a value that is %s', (_, value, issue) => {
    expect(validateSetting('instrumentCount', value)).toStrictEqual(issue);
  });

  it('reports an issue for every invalid field', () => {
    expect(
      validateSettings({ instrumentCount: null, updatesPerBatch: 1.5, batchIntervalMs: 500 }),
    ).toStrictEqual({
      valid: false,
      issues: { instrumentCount: { kind: 'required' }, updatesPerBatch: { kind: 'integer' } },
    });
  });

  it('returns typed settings for a valid draft', () => {
    const draft = { instrumentCount: 50, updatesPerBatch: 1_000, batchIntervalMs: 50 };

    expect(validateSettings(draft)).toStrictEqual({ valid: true, settings: draft });
  });

  it.each([
    [{ ...DEFAULT_SETTINGS }, 200],
    [{ instrumentCount: 50, updatesPerBatch: 1_000, batchIntervalMs: 50 }, 20_000],
    [{ instrumentCount: 1, updatesPerBatch: 1, batchIntervalMs: 2_000 }, 0.5],
  ])('computes the nominal rate across all instruments for %o', (settings, rate) => {
    expect(nominalUpdatesPerSecond(settings)).toBe(rate);
  });
});
