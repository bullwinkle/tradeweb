import {
  computed,
  DestroyRef,
  type EnvironmentProviders,
  inject,
  Injectable,
  InjectionToken,
  provideAppInitializer,
  signal,
} from '@angular/core';
import {
  DEFAULT_SETTINGS,
  emptySnapshot,
  type MarketSnapshot,
  type ProducerError,
  type ProducerEvent,
  type ProducerSettings,
  type ProducerStatus,
} from '@tradeweb/market-domain';
import { createProducerWorker, type ProducerWorker } from '@tradeweb/market-producer';

/** Creates the producer worker. Tests provide a fake that records commands and emits events. */
export const PRODUCER_WORKER_FACTORY = new InjectionToken<() => ProducerWorker>(
  'PRODUCER_WORKER_FACTORY',
  { factory: () => createProducerWorker },
);

/** Returns the generator seed (u32) for a new run. Tests provide a fixed seed. */
export const PRODUCER_SEED = new InjectionToken<() => number>('PRODUCER_SEED', {
  factory: () => randomSeed,
});

/**
 * The app's single market producer: owns the worker, sends run commands and exposes the active
 * run as signals.
 *
 * - Every run has a new, increasing `runId`. Events from any other run are dropped, so results
 *   from a previous run can never overwrite the new run's state.
 * - Snapshots are cumulative, so only the latest one is rendered, at most once per animation frame.
 * - On any failure the worker is terminated; `retry()` and `apply()` start a fresh one.
 */
@Injectable({ providedIn: 'root' })
export class MarketProducer {
  readonly #createWorker = inject(PRODUCER_WORKER_FACTORY);
  readonly #nextSeed = inject(PRODUCER_SEED);

  #worker: ProducerWorker | null = null;
  /** The latest snapshot not rendered yet, and the animation frame that will render it. */
  #queued: { snapshot: MarketSnapshot; readonly frame: number } | null = null;

  readonly #runId = signal(0);
  readonly #settings = signal(DEFAULT_SETTINGS);
  readonly #snapshot = signal(emptySnapshot(DEFAULT_SETTINGS.instrumentCount));
  readonly #started = signal(false);
  readonly #paused = signal(false);
  readonly #error = signal<ProducerError | null>(null);

  /** Number of the active run, starting at 1. */
  readonly runId = this.#runId.asReadonly();
  /** Settings of the active run. */
  readonly settings = this.#settings.asReadonly();
  /** Cumulative metrics of the active run, as of the latest rendered batch. */
  readonly snapshot = this.#snapshot.asReadonly();
  readonly error = this.#error.asReadonly();
  readonly status = computed<ProducerStatus>(() => {
    if (this.#error() !== null) {
      return 'error';
    }
    if (!this.#started()) {
      return 'initializing';
    }
    return this.#paused() ? 'paused' : 'running';
  });
  /** Measured generation rate; 0 unless the producer is running. */
  readonly updatesPerSecond = computed(() =>
    this.status() === 'running' ? this.#snapshot().updatesPerSecond : 0,
  );

  constructor() {
    inject(DestroyRef).onDestroy(() => {
      this.#cancelQueued();
      this.#terminateWorker();
    });
    this.#startRun(DEFAULT_SETTINGS);
  }

  pause(): void {
    this.#setPaused(true);
  }

  resume(): void {
    this.#setPaused(false);
  }

  /** Starts a new run with `settings`: fresh values and totals, running even if paused before. */
  apply(settings: ProducerSettings): void {
    this.#startRun(settings);
  }

  /** Restarts the active settings in a new worker after a failure. */
  retry(): void {
    this.#startRun(this.#settings());
  }

  #setPaused(paused: boolean): void {
    const worker = this.#worker;
    if (worker === null || this.#paused() === paused) {
      return;
    }
    this.#paused.set(paused);
    worker.postMessage({ type: paused ? 'pause' : 'resume', runId: this.#runId() });
  }

  #startRun(settings: ProducerSettings): void {
    const runId = this.#runId() + 1;
    this.#runId.set(runId);
    this.#settings.set(settings);
    this.#snapshot.set(emptySnapshot(settings.instrumentCount));
    this.#started.set(false);
    this.#paused.set(false);
    this.#error.set(null);
    this.#cancelQueued();
    const worker = this.#worker ?? this.#spawnWorker();
    worker?.postMessage({ type: 'start', runId, settings, seed: this.#nextSeed() });
  }

  #spawnWorker(): ProducerWorker | null {
    let worker: ProducerWorker;
    try {
      worker = this.#createWorker();
    } catch (error) {
      const reason = error instanceof Error ? error.message : String(error);
      this.#fail({
        code: 'worker-unavailable',
        message: `The producer worker could not be started: ${reason}`,
      });
      return null;
    }
    worker.onmessage = ({ data }) => {
      this.#handle(data);
    };
    worker.onerror = (event) => {
      // Handled here and shown in the UI, so don't also report it as an uncaught error.
      event.preventDefault();
      // A worker script that fails to load fires a plain `Event` without a message.
      const reason = event.message || 'its script failed to load';
      this.#fail({ code: 'worker-crashed', message: `The producer worker stopped: ${reason}` });
    };
    worker.onmessageerror = () => {
      this.#fail({
        code: 'message-corrupted',
        message: 'A message from the producer worker could not be read.',
      });
    };
    this.#worker = worker;
    return worker;
  }

  #handle(event: ProducerEvent): void {
    if (event.runId !== this.#runId()) {
      return;
    }
    switch (event.type) {
      case 'started':
        this.#started.set(true);
        break;
      case 'snapshot':
        this.#queue(event.snapshot);
        break;
      case 'failed':
        this.#fail(event.error);
        break;
    }
  }

  /** Keeps only the latest snapshot and renders it on the next animation frame. */
  #queue(snapshot: MarketSnapshot): void {
    if (this.#queued !== null) {
      this.#queued.snapshot = snapshot;
      return;
    }
    const queued = {
      snapshot,
      frame: requestAnimationFrame(() => {
        this.#queued = null;
        this.#snapshot.set(queued.snapshot);
      }),
    };
    this.#queued = queued;
  }

  #cancelQueued(): void {
    if (this.#queued !== null) {
      cancelAnimationFrame(this.#queued.frame);
      this.#queued = null;
    }
  }

  #fail(error: ProducerError): void {
    this.#cancelQueued();
    this.#terminateWorker();
    this.#error.set(error);
  }

  #terminateWorker(): void {
    const worker = this.#worker;
    if (worker === null) {
      return;
    }
    // Detach first, so nothing from the old worker reaches the store after this point.
    worker.onmessage = null;
    worker.onerror = null;
    worker.onmessageerror = null;
    worker.terminate();
    this.#worker = null;
  }
}

/** Starts the producer at bootstrap, whichever route the app opens on. */
export function provideMarketProducer(): EnvironmentProviders {
  return provideAppInitializer(() => {
    inject(MarketProducer);
  });
}

function randomSeed(): number {
  return new DataView(crypto.getRandomValues(new Uint32Array(1)).buffer).getUint32(0);
}
