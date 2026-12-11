import type { InstrumentMetrics } from './market-metrics';
import { recordView, UPDATE_RECORD_BYTES, UpdateField } from './market-update';

interface InstrumentState {
  readonly symbol: string;
  lastPriceCents: number | null;
  bidCents: number | null;
  askCents: number | null;
  bidQuantity: number;
  askQuantity: number;
  volume: number;
  /** Exact Σ(price × qty) folded out of `pendingNotional` before it could lose precision. */
  notional: bigint;
  /** Recent Σ(price × qty), kept as a float64 integer while it stays ≤ 2^53 − 1 (exact). */
  pendingNotional: number;
}

/**
 * Running metrics of one run, per instrument. Reads records straight from the generator's
 * buffer (no per-update objects) and keeps O(instruments) state, never the event history.
 *
 * Exactness (see docs/architecture.md § 9):
 * - Volume is a float64 integer, exact up to 2^53. At the maximum rate (20,000 updates/s ×
 *   500 units) that is about 28 years.
 * - Σ(price × qty) can pass 2^53 within minutes, so it accumulates in float64 only while the
 *   sum is provably exact and is folded into a BigInt otherwise. BigInt work is rare: about once
 *   per million trades, plus once per instrument per snapshot.
 * - VWAP divides the exact BigInt sum by the volume. Rounding happens only for display.
 */
export class MarketAccumulator {
  private readonly instruments: readonly InstrumentState[];
  private updates = 0;

  constructor(symbols: readonly string[]) {
    this.instruments = symbols.map((symbol) => ({
      symbol,
      lastPriceCents: null,
      bidCents: null,
      askCents: null,
      bidQuantity: 0,
      askQuantity: 0,
      volume: 0,
      notional: 0n,
      pendingNotional: 0,
    }));
  }

  get totalUpdates(): number {
    return this.updates;
  }

  /** Folds every record of the batch into the running totals. Each trade counts exactly once. */
  addBatch(records: Int32Array): void {
    const view = recordView(records);
    for (let base = 0; base < view.byteLength; base += UPDATE_RECORD_BYTES) {
      const index = view.getInt32(base + UpdateField.instrument, true);
      const state = this.instruments[index];
      if (state === undefined) {
        throw new RangeError(`Update for unknown instrument index ${index}.`);
      }
      const price = view.getInt32(base + UpdateField.priceCents, true);
      const quantity = view.getInt32(base + UpdateField.tradeQuantity, true);

      state.lastPriceCents = price;
      state.bidCents = view.getInt32(base + UpdateField.bidCents, true);
      state.askCents = view.getInt32(base + UpdateField.askCents, true);
      state.bidQuantity = view.getInt32(base + UpdateField.bidQuantity, true);
      state.askQuantity = view.getInt32(base + UpdateField.askQuantity, true);
      state.volume += quantity;
      addNotional(state, price, quantity);
    }
    this.updates += view.byteLength / UPDATE_RECORD_BYTES;
  }

  metrics(): InstrumentMetrics[] {
    return this.instruments.map((state) => ({
      symbol: state.symbol,
      lastPriceCents: state.lastPriceCents,
      spreadCents:
        state.bidCents === null || state.askCents === null ? null : state.askCents - state.bidCents,
      volume: state.volume,
      vwapCents: vwap(state),
      imbalance: imbalance(state),
    }));
  }
}

function addNotional(state: InstrumentState, price: number, quantity: number): void {
  const product = price * quantity;
  const pending = state.pendingNotional + product;
  if (Number.isSafeInteger(product) && Number.isSafeInteger(pending)) {
    state.pendingNotional = pending;
  } else {
    state.notional += BigInt(state.pendingNotional) + BigInt(price) * BigInt(quantity);
    state.pendingNotional = 0;
  }
}

function vwap(state: InstrumentState): number | null {
  if (state.volume === 0) {
    return null;
  }
  const notional = state.notional + BigInt(state.pendingNotional);
  const volume = BigInt(state.volume);
  // Whole cents and the remainder separately, so the result stays exact to float64 precision
  // even when the notional is far beyond 2^53.
  return Number(notional / volume) + Number(notional % volume) / state.volume;
}

function imbalance({ bidQuantity, askQuantity }: InstrumentState): number | null {
  const depth = bidQuantity + askQuantity;
  return depth === 0 ? null : (bidQuantity - askQuantity) / depth;
}
