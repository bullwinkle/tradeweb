import { Component, computed, inject, linkedSignal, signal } from '@angular/core';
import { form, FormField, FormRoot } from '@angular/forms/signals';
import { MarketProducer } from '@tradeweb/market-data-access';
import {
  DEFAULT_SETTINGS,
  nominalUpdatesPerSecond,
  SETTING_NAMES,
  SETTING_RULES,
  type SettingName,
  type SettingsDraft,
  validateSettings,
} from '@tradeweb/market-domain';
import { formatCount, NotAvailable, ProducerErrorAlert } from '@tradeweb/market-ui';
import { PARSE_ERROR_MESSAGE, settingsSchema, toDraft } from '../settings-form';

const FIELD_TEXT: Readonly<Record<SettingName, { label: string; unit: string }>> = {
  instrumentCount: { label: 'Instrument count', unit: 'instruments' },
  updatesPerBatch: { label: 'Updates per batch', unit: 'updates, shared by all instruments' },
  batchIntervalMs: { label: 'Batch interval (ms)', unit: 'milliseconds between batches' },
};

/**
 * Producer settings: a local draft that only reaches the producer through Apply (R20).
 * Reads the app-wide producer; never creates one (R25).
 */
@Component({
  selector: 'tw-settings-page',
  imports: [FormField, FormRoot, NotAvailable, ProducerErrorAlert],
  templateUrl: './settings-page.html',
  styleUrl: './settings-page.css',
})
export class SettingsPage {
  readonly #producer = inject(MarketProducer);
  /** The run this page started, to confirm it until another run replaces it. */
  readonly #appliedRunId = signal<number | null>(null);
  /** Starts from the active run's settings and is re-seeded when a new run starts (A14). */
  readonly #draft = linkedSignal<SettingsDraft>(() => toDraft(this.#producer.settings()));

  protected readonly settingsForm = form(this.#draft, settingsSchema, {
    name: 'settings',
    submission: {
      action: () => {
        this.#apply();
        return Promise.resolve();
      },
      onInvalid: (tree) => tree().errorSummary()[0]?.fieldTree().focusBoundControl(),
    },
  });

  protected readonly parseErrorMessage = PARSE_ERROR_MESSAGE;
  protected readonly runId = this.#producer.runId;
  protected readonly status = this.#producer.status;
  protected readonly error = this.#producer.error;
  protected readonly active = this.#producer.settings;

  protected readonly fields = SETTING_NAMES.map((name) => {
    const { min, max, defaultValue } = SETTING_RULES[name];
    const { label, unit } = FIELD_TEXT[name];
    const id = `tw-setting-${name}`;
    return {
      name,
      id,
      label,
      hint: `${formatCount(min)}–${formatCount(max)} ${unit}. Default ${formatCount(defaultValue)}.`,
      hintId: `${id}-hint`,
      errorId: `${id}-error`,
      tree: this.settingsForm[name],
    };
  });

  /** What the draft would generate, e.g. 100 every 500 ms → 200 updates/s across all instruments. */
  protected readonly draftRate = computed(() => {
    const result = validateSettings(this.#draft());
    return result.valid ? formatCount(nominalUpdatesPerSecond(result.settings)) : null;
  });

  protected readonly appliedMessage = computed(() => {
    const runId = this.#producer.runId();
    const { instrumentCount, updatesPerBatch, batchIntervalMs } = this.#producer.settings();
    return this.#appliedRunId() === runId
      ? `Run ${runId} started: ${instrumentCount} instruments, ${updatesPerBatch} updates every ${batchIntervalMs} ms.`
      : '';
  });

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
