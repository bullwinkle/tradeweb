/** The update generator as the engine sees it: the Wasm module in production, a fake in tests. */
export interface MarketGenerator {
  /** Discards all state and starts generating for `instrumentCount` instruments from `seed`. */
  reset(instrumentCount: number, seed: number): void;
  /**
   * Generates exactly `batchSize` updates in the record layout of `market-domain`. The returned
   * view is only valid until the next call.
   */
  generate(batchSize: number): Int32Array;
}
