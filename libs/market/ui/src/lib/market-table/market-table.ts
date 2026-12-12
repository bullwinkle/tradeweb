import { Component, computed, input, signal } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import type { InstrumentMetrics } from '@tradeweb/market-domain';
import { injectMarketFormats, type marketFormats } from '../format';
import { NotAvailable } from '../not-available/not-available';

/** One table row, formatted for display. `null` renders as "not available". */
interface MarketRow {
  readonly symbol: string;
  readonly lastPrice: string | null;
  readonly spread: string | null;
  readonly volume: string;
  readonly vwap: string | null;
  readonly imbalance: string | null;
}

let nextId = 0;

/**
 * Live metrics, filtered locally by symbol. At most 50 rows, so no virtualization;
 * `track symbol` keeps each visible row's DOM across updates.
 */
@Component({
  selector: 'tw-market-table',
  imports: [NotAvailable, TranslatePipe],
  templateUrl: './market-table.html',
  styleUrl: './market-table.css',
})
export class MarketTable {
  readonly caption = input.required<string>();
  readonly instruments = input.required<readonly InstrumentMetrics[]>();
  readonly #formats = injectMarketFormats();

  protected readonly captionId = `tw-market-table-caption-${nextId++}`;
  protected readonly filterId = `${this.captionId}-filter`;
  protected readonly filter = signal('');
  protected readonly rows = computed(() => {
    const query = this.filter().trim().toUpperCase();
    const formats = this.#formats();
    return this.instruments()
      .filter((instrument) => instrument.symbol.toUpperCase().includes(query))
      .map((metrics) => toRow(metrics, formats));
  });

  protected updateFilter(value: string, viewport: HTMLElement): void {
    this.filter.set(value);
    viewport.scrollTop = 0;
  }

  /** The button disappears once the filter is empty, so focus returns to the input. */
  protected clearFilter(field: HTMLInputElement, viewport: HTMLElement): void {
    this.updateFilter('', viewport);
    field.focus();
  }
}

function toRow(
  metrics: InstrumentMetrics,
  { formatCents, formatCount, formatImbalance }: ReturnType<typeof marketFormats>,
): MarketRow {
  return {
    symbol: metrics.symbol,
    lastPrice: optional(metrics.lastPriceCents, formatCents),
    spread: optional(metrics.spreadCents, formatCents),
    volume: formatCount(metrics.volume),
    vwap: optional(metrics.vwapCents, formatCents),
    imbalance: optional(metrics.imbalance, formatImbalance),
  };
}

function optional(value: number | null, format: (value: number) => string): string | null {
  return value === null ? null : format(value);
}
