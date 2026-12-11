export interface ProducerSettings {
  /** Number of instruments to generate data for. */
  readonly instrumentCount: number;
  /** Total updates per batch, across all instruments. */
  readonly updatesPerBatch: number;
  /** Requested time between batches, in milliseconds. */
  readonly batchIntervalMs: number;
}

export type SettingName = keyof ProducerSettings;

/** A settings value as edited: `null` when the field is empty. */
export type SettingsDraft = Readonly<Record<SettingName, number | null>>;

export interface SettingRule {
  readonly min: number;
  readonly max: number;
  readonly defaultValue: number;
}

export const SETTING_RULES = {
  instrumentCount: { min: 1, max: 50, defaultValue: 5 },
  updatesPerBatch: { min: 1, max: 1_000, defaultValue: 100 },
  batchIntervalMs: { min: 50, max: 2_000, defaultValue: 500 },
} as const satisfies Record<SettingName, SettingRule>;

export const SETTING_NAMES = [
  'instrumentCount',
  'updatesPerBatch',
  'batchIntervalMs',
] as const satisfies readonly SettingName[];

export const DEFAULT_SETTINGS: ProducerSettings = {
  instrumentCount: SETTING_RULES.instrumentCount.defaultValue,
  updatesPerBatch: SETTING_RULES.updatesPerBatch.defaultValue,
  batchIntervalMs: SETTING_RULES.batchIntervalMs.defaultValue,
};

export type SettingIssue =
  | { readonly kind: 'required' }
  | { readonly kind: 'integer' }
  | { readonly kind: 'min'; readonly min: number }
  | { readonly kind: 'max'; readonly max: number };

export type SettingsValidation =
  | { readonly valid: true; readonly settings: ProducerSettings }
  | {
      readonly valid: false;
      readonly issues: Readonly<Partial<Record<SettingName, SettingIssue>>>;
    };

/**
 * Validates one value against its rule. Used by the settings form (per field) and, through
 * `validateSettings`, by the worker as defense in depth. `unknown` because values that crossed
 * `postMessage` are not type-checked.
 */
export function validateSetting(name: SettingName, value: unknown): SettingIssue | null {
  if (value === null || value === undefined || value === '') {
    return { kind: 'required' };
  }
  if (typeof value !== 'number' || !Number.isInteger(value)) {
    return { kind: 'integer' };
  }
  const { min, max } = SETTING_RULES[name];
  if (value < min) {
    return { kind: 'min', min };
  }
  if (value > max) {
    return { kind: 'max', max };
  }
  return null;
}

export function validateSettings(draft: SettingsDraft): SettingsValidation {
  const issues: Partial<Record<SettingName, SettingIssue>> = {};
  for (const name of SETTING_NAMES) {
    const issue = validateSetting(name, draft[name]);
    if (issue) {
      issues[name] = issue;
    }
  }
  const { instrumentCount, updatesPerBatch, batchIntervalMs } = draft;
  return instrumentCount !== null &&
    updatesPerBatch !== null &&
    batchIntervalMs !== null &&
    Object.keys(issues).length === 0
    ? { valid: true, settings: { instrumentCount, updatesPerBatch, batchIntervalMs } }
    : { valid: false, issues };
}

/** Nominal generation rate across all instruments, e.g. 100 per 500 ms → 200 updates/s. */
export function nominalUpdatesPerSecond(settings: ProducerSettings): number {
  return (settings.updatesPerBatch * 1_000) / settings.batchIntervalMs;
}
