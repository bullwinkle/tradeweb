import { Component, computed, input } from '@angular/core';
import type { InstrumentMetrics } from '@tradeweb/market-domain';
import { formatCents, formatCount, formatImbalance } from '../format';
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
 * Live metrics, one row per instrument. At most 50 rows, so every row is rendered (no
 * virtualization); `track symbol` keeps each row's DOM across updates.
 */
@Component({
  selector: 'tw-market-table',
  imports: [NotAvailable],
  templateUrl: './market-table.html',
  styleUrl: './market-table.css',
})
export class MarketTable {
  readonly caption = input.required<string>();
  readonly instruments = input.required<readonly InstrumentMetrics[]>();

  protected readonly captionId = `tw-market-table-caption-${nextId++}`;
  protected readonly rows = computed(() => this.instruments().map(toRow));
}

function toRow(metrics: InstrumentMetrics): MarketRow {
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
