import {
  MAX,
  MAX_NUMBER,
  metadata,
  MIN,
  MIN_NUMBER,
  REQUIRED,
  schema,
  validate,
} from '@angular/forms/signals';
import {
  type ProducerSettings,
  SETTING_NAMES,
  SETTING_RULES,
  type SettingIssue,
  type SettingName,
  type SettingsDraft,
  validateSetting,
} from '@tradeweb/market-domain';
import { formatCount } from '@tradeweb/market-ui';

/** Shown when the browser cannot parse what was typed (Signal Forms reports `kind: 'parse'`). */
export const PARSE_ERROR_MESSAGE = 'Enter a number using digits only.';

export function toDraft(settings: ProducerSettings): SettingsDraft {
  return { ...settings };
}

export function settingIssueMessage(name: SettingName, issue: SettingIssue): string {
  switch (issue.kind) {
    case 'required': {
      const { min, max } = SETTING_RULES[name];
      return `Enter a whole number from ${formatCount(min)} to ${formatCount(max)}.`;
    }
    case 'integer':
      return 'Enter a whole number, without decimals.';
    case 'min':
      return `Enter ${formatCount(issue.min)} or more.`;
    case 'max':
      return `Enter ${formatCount(issue.max)} or less.`;
  }
}

/**
 * The settings form's schema. The rules live in the domain (`validateSetting`), which the worker
 * also runs on every `start` command, so the form and the producer cannot disagree. The metadata
 * only exposes the limits to the native inputs (`required`, `min`, `max`).
 */
export const settingsSchema = schema<SettingsDraft>((path) => {
  for (const name of SETTING_NAMES) {
    const field = path[name];
    const { min, max } = SETTING_RULES[name];
    metadata(field, REQUIRED, () => true);
    metadata(field, MIN_NUMBER, () => min);
    metadata(field, MIN, () => MIN_NUMBER);
    metadata(field, MAX_NUMBER, () => max);
    metadata(field, MAX, () => MAX_NUMBER);
    validate(field, ({ value }) => {
      const issue = validateSetting(name, value());
      return issue && { kind: issue.kind, message: settingIssueMessage(name, issue) };
    });
  }
});
