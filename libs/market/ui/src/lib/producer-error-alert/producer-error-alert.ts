import { Component, input, output } from '@angular/core';
import type { ProducerError } from '@tradeweb/market-domain';

/** A producer failure and its Retry action. Inserted on failure, so `role="alert"` announces it. */
@Component({
  selector: 'tw-producer-error-alert',
  templateUrl: './producer-error-alert.html',
  styleUrl: './producer-error-alert.css',
  host: { role: 'alert' },
})
export class ProducerErrorAlert {
  readonly error = input.required<ProducerError>();
  readonly retryRequested = output();
}
