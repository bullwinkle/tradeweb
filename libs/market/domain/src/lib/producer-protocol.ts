import type { MarketSnapshot } from './market-metrics';
import type { ProducerSettings } from './producer-settings';

/**
 * Main thread → worker. Every command carries the run it belongs to. `runId`s increase
 * monotonically; the worker ignores commands for any run other than the latest one.
 */
export type ProducerCommand =
  /** Starts run `runId` from fresh generator state and totals, replacing any current run. */
  | {
      readonly type: 'start';
      readonly runId: number;
      readonly settings: ProducerSettings;
      /** Generator seed (u32). Random in production, fixed in tests. */
      readonly seed: number;
    }
  | { readonly type: 'pause'; readonly runId: number }
  | { readonly type: 'resume'; readonly runId: number };

/**
 * Worker → main thread. The main thread drops events whose `runId` is not the active run, so a
 * late result from a previous run can never overwrite the new run's state.
 */
export type ProducerEvent =
  /** The generator is ready and the run is producing. */
  | { readonly type: 'started'; readonly runId: number }
  /** Cumulative metrics after a batch. */
  | { readonly type: 'snapshot'; readonly runId: number; readonly snapshot: MarketSnapshot }
  | { readonly type: 'failed'; readonly runId: number; readonly error: ProducerError };

export type ProducerErrorCode =
  /** `new Worker()` threw (unsupported, blocked by CSP, …). */
  | 'worker-unavailable'
  /** The worker script failed to load or threw an uncaught error. */
  | 'worker-crashed'
  /** A message could not be deserialized. */
  | 'message-corrupted'
  /** The .wasm file could not be downloaded. */
  | 'wasm-fetch'
  /** The download is not a valid WebAssembly module. */
  | 'wasm-compile'
  /** The module could not be instantiated (missing imports, out of memory). */
  | 'wasm-instantiate'
  /** The module does not expose the expected exports or ABI version. */
  | 'wasm-abi'
  /** The worker received settings that fail validation. */
  | 'invalid-settings'
  /** The generator threw while producing a batch. */
  | 'generator-failed';

export interface ProducerError {
  readonly code: ProducerErrorCode;
  readonly message: string;
}

/** The producer's state as shown to the user. */
export type ProducerStatus = 'initializing' | 'running' | 'paused' | 'error';
