import { Component, computed, inject, linkedSignal, signal } from '@angular/core';
import { form, FormField, FormRoot } from '@angular/forms/signals';
import { TranslatePipe } from '@ngx-translate/core';
import { MarketProducer } from '@tradeweb/market-data-access';
import {
  DEFAULT_SETTINGS,
  nominalUpdatesPerSecond,
  SETTING_NAMES,
  SETTING_RULES,
  type SettingsDraft,
  validateSettings,
} from '@tradeweb/market-domain';
import { injectMarketFormats, NotAvailable, ProducerErrorAlert } from '@tradeweb/market-ui';
import { Language } from '@tradeweb/shared-ui';
import { createSettingsSchema, toDraft } from '../settings-form';

/**
 * Producer settings: a local draft that only reaches the producer through Apply (R20).
 * Reads the app-wide producer; never creates one (R25).
 */
@Component({
  selector: 'tw-settings-page',
  imports: [FormField, FormRoot, NotAvailable, ProducerErrorAlert, TranslatePipe],
  templateUrl: './settings-page.html',
  styleUrl: './settings-page.css',
})
export class SettingsPage {
  readonly #producer = inject(MarketProducer);
  readonly #language = inject(Language);
  readonly #formats = injectMarketFormats();
  /** The run this page started, to confirm it until another run replaces it. */
  readonly #appliedRunId = signal<number | null>(null);
  /** Starts from the active run's settings and is re-seeded when a new run starts (A14). */
  readonly #draft = linkedSignal<SettingsDraft>(() => toDraft(this.#producer.settings()));

  protected readonly settingsForm = form(this.#draft, createSettingsSchema(), {
    name: 'settings',
    submission: {
      action: () => {
        this.#apply();
        return Promise.resolve();
      },
      onInvalid: (tree) => tree().errorSummary()[0]?.fieldTree().focusBoundControl(),
    },
  });

  protected readonly error = this.#producer.error;
  protected readonly run = computed(() => {
    const settings = this.#producer.settings();
    return {
      run: this.#producer.runId(),
      status: this.#language.text(`status.${this.#producer.status()}`),
      instruments: settings.instrumentCount,
      updates: settings.updatesPerBatch,
      interval: settings.batchIntervalMs,
    };
  });

  protected readonly fields = SETTING_NAMES.map((name) => {
    const { min, max, defaultValue } = SETTING_RULES[name];
    const id = `tw-setting-${name}`;
    return {
      name,
      id,
      hint: computed(() => {
        const { formatCount } = this.#formats();
        return this.#language.text(`settings.${name}Hint`, {
          min: formatCount(min),
          max: formatCount(max),
          defaultValue: formatCount(defaultValue),
        });
      }),
      hintId: `${id}-hint`,
      errorId: `${id}-error`,
      tree: this.settingsForm[name],
    };
  });

  /** What the draft would generate, e.g. 100 every 500 ms → 200 updates/s across all instruments. */
  protected readonly draftRate = computed(() => {
    const result = validateSettings(this.#draft());
    return result.valid
      ? this.#formats().formatCount(nominalUpdatesPerSecond(result.settings))
      : null;
  });

  protected readonly applied = computed(() => this.#appliedRunId() === this.#producer.runId());

  protected discardChanges(): void {
    this.settingsForm().reset(toDraft(this.#producer.settings()));
  }

  protected restoreDefaults(): void {
    this.settingsForm().value.set(toDraft(DEFAULT_SETTINGS));
  }

  /** Restarts the active settings; the draft is kept. */
  protected retry(): void {
    this.#producer.retry();
  }

  /** Runs only for a valid form; the domain check turns the draft into typed settings. */
  #apply(): void {
    const result = validateSettings(this.#draft());
    if (result.valid) {
      this.#producer.apply(result.settings);
      this.#appliedRunId.set(this.#producer.runId());
      this.settingsForm().reset();
    }
  }
}
