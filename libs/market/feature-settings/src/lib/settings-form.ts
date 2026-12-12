import { inject } from '@angular/core';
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
  type SettingsDraft,
  validateSetting,
} from '@tradeweb/market-domain';
import { injectMarketFormats } from '@tradeweb/market-ui';
import { Language } from '@tradeweb/shared-ui';

export function toDraft(settings: ProducerSettings): SettingsDraft {
  return { ...settings };
}

/**
 * The settings form's schema. The rules live in the domain (`validateSetting`), which the worker
 * also runs on every `start` command, so the form and the producer cannot disagree. The metadata
 * only exposes the limits to the native inputs (`required`, `min`, `max`).
 */
export function createSettingsSchema() {
  const language = inject(Language);
  const formats = injectMarketFormats();
  return schema<SettingsDraft>((path) => {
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
        if (!issue) return null;
        const { formatCount } = formats();
        return {
          kind: issue.kind,
          message: language.text(`settings.${issue.kind}`, {
            min: formatCount(min),
            max: formatCount(max),
          }),
        };
      });
    }
  });
}
