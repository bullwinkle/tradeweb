import { Component, inject, input, output } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import type { ProducerError } from '@tradeweb/market-domain';
import { Language } from '@tradeweb/shared-ui';

/** A producer failure and its Retry action. Inserted on failure, so `role="alert"` announces it. */
@Component({
  selector: 'tw-producer-error-alert',
  imports: [TranslatePipe],
  templateUrl: './producer-error-alert.html',
  styleUrl: './producer-error-alert.css',
  host: { role: 'alert' },
})
export class ProducerErrorAlert {
  protected readonly locale = inject(Language).locale;
  readonly error = input.required<ProducerError>();
  readonly retryRequested = output();
}
