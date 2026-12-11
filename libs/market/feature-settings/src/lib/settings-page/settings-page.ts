import { Component, inject } from '@angular/core';
import { MarketProducer } from '@tradeweb/market-data-access';

/** Producer settings. Reads the app-wide producer; never creates one. */
@Component({
  selector: 'tw-settings-page',
  templateUrl: './settings-page.html',
  styleUrl: './settings-page.css',
})
export class SettingsPage {
  protected readonly producer = inject(MarketProducer);
}
