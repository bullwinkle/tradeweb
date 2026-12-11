import { instrumentSymbols } from './instruments';

/** Dashboard metrics for one instrument. `null` means "not available" (no data or zero denominator). */
export interface InstrumentMetrics {
  readonly symbol: string;
  /** Price of the latest trade, in cents. */
  readonly lastPriceCents: number | null;
  /** `ask − bid` of the latest quote, in cents. */
  readonly spreadCents: number | null;
  /** Sum of all trade quantities since the run started. */
  readonly volume: number;
  /** `Σ(price × quantity) / Σ(quantity)` since the run started, in (fractional) cents. */
  readonly vwapCents: number | null;
  /** `(bidQty − askQty) / (bidQty + askQty)` of the latest quote, in [−1, 1]. */
  readonly imbalance: number | null;
}

/**
 * Cumulative state of a run after a batch. Snapshots are cumulative, so a consumer may drop all
 * but the latest without losing any trade from volume or VWAP.
 */
export interface MarketSnapshot {
  readonly totalUpdates: number;
  /** Measured generation rate over the last second. */
  readonly updatesPerSecond: number;
  readonly instruments: readonly InstrumentMetrics[];
}

export function emptyMetrics(symbol: string): InstrumentMetrics {
  return {
    symbol,
    lastPriceCents: null,
    spreadCents: null,
    volume: 0,
    vwapCents: null,
    imbalance: null,
  };
}

/** State of a run before its first batch: every instrument shown, no data yet. */
export function emptySnapshot(instrumentCount: number): MarketSnapshot {
  return {
    totalUpdates: 0,
    updatesPerSecond: 0,
    instruments: instrumentSymbols(instrumentCount).map(emptyMetrics),
  };
}
