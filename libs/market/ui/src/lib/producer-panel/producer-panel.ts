import { Component, computed, input, output } from '@angular/core';
import {
  nominalUpdatesPerSecond,
  type ProducerError,
  type ProducerSettings,
  type ProducerStatus,
} from '@tradeweb/market-domain';
import { formatCount } from '../format';
import { ProducerErrorAlert } from '../producer-error-alert/producer-error-alert';

const STATUS_LABELS: Readonly<Record<ProducerStatus, string>> = {
  initializing: 'Initializing',
  running: 'Running',
  paused: 'Paused',
  error: 'Error',
};

/**
 * Producer status, run statistics and the Pause/Resume control. Only the status line is a live
 * region: it changes on state transitions, not on every batch.
 */
@Component({
  selector: 'tw-producer-panel',
  imports: [ProducerErrorAlert],
  templateUrl: './producer-panel.html',
  styleUrl: './producer-panel.css',
})
export class ProducerPanel {
  readonly status = input.required<ProducerStatus>();
  readonly runId = input.required<number>();
  readonly settings = input.required<ProducerSettings>();
  readonly totalUpdates = input.required<number>();
  readonly updatesPerSecond = input.required<number>();
  readonly error = input.required<ProducerError | null>();

  readonly pauseRequested = output();
  readonly resumeRequested = output();
  readonly retryRequested = output();

  protected readonly statusLabel = computed(() => STATUS_LABELS[this.status()]);
  protected readonly nominalRate = computed(() =>
    formatCount(nominalUpdatesPerSecond(this.settings())),
  );
  protected readonly measuredRate = computed(() => formatCount(this.updatesPerSecond()));
  protected readonly total = computed(() => formatCount(this.totalUpdates()));

  protected togglePause(): void {
    if (this.status() === 'paused') {
      this.resumeRequested.emit();
    } else {
      this.pauseRequested.emit();
    }
  }
}
