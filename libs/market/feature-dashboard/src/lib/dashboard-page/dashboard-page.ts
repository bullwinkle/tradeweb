import { Component, inject } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { MarketProducer } from '@tradeweb/market-data-access';
import { MarketCharts, MarketTable, ProducerPanel } from '@tradeweb/market-ui';

/** Live metrics of the active run. Reads the app-wide producer; never creates one. */
@Component({
  selector: 'tw-dashboard-page',
  imports: [MarketCharts, MarketTable, ProducerPanel, TranslatePipe],
  templateUrl: './dashboard-page.html',
  styleUrl: './dashboard-page.css',
})
export class DashboardPage {
  protected readonly producer = inject(MarketProducer);
}
