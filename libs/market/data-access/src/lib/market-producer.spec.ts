import { TestBed } from '@angular/core/testing';
import {
  DEFAULT_SETTINGS,
  emptySnapshot,
  type MarketSnapshot,
  type ProducerSettings,
} from '@tradeweb/market-domain';
import {
  FAKE_SEED,
  type FakeProducerWorker,
  FakeProducerWorkers,
  provideFakeProducerWorkers,
} from '../testing';
import { MarketProducer, PRODUCER_SEED, PRODUCER_WORKER_FACTORY } from './market-producer';

const SETTINGS: ProducerSettings = { instrumentCount: 3, updatesPerBatch: 10, batchIntervalMs: 50 };

function snapshotAfter(totalUpdates: number): MarketSnapshot {
  return {
    totalUpdates,
    updatesPerSecond: 200,
    instruments: [
      {
        symbol: 'ALFA',
        lastPriceCents: 10_200,
        spreadCents: 4,
        volume: totalUpdates,
        vwapCents: 10_150,
        imbalance: 0.2,
      },
    ],
  };
}

describe('MarketProducer', () => {
  let workers: FakeProducerWorkers;

  function setup(): { producer: MarketProducer; worker: FakeProducerWorker } {
    TestBed.configureTestingModule({ providers: provideFakeProducerWorkers(workers) });
    const producer = TestBed.inject(MarketProducer);
    return { producer, worker: workers.latest };
  }

  /** Setup, plus the worker reporting that run 1 has started. */
  function setupRunning(): { producer: MarketProducer; worker: FakeProducerWorker } {
    const context = setup();
    context.worker.emit({ type: 'started', runId: 1 });
    return context;
  }

  beforeEach(() => {
    vi.useFakeTimers();
    workers = new FakeProducerWorkers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  describe('startup (R23)', () => {
    it('starts run 1 with the default settings in a single worker', () => {
      const { producer, worker } = setup();

      expect(workers.created).toHaveLength(1);
      expect(worker.commands).toEqual([
        { type: 'start', runId: 1, settings: DEFAULT_SETTINGS, seed: FAKE_SEED },
      ]);
      expect(producer.runId()).toBe(1);
      expect(producer.settings()).toEqual(DEFAULT_SETTINGS);
    });

    it('shows every default instrument with unavailable values and zero volume (R10)', () => {
      const { producer } = setup();

      expect(producer.snapshot()).toEqual(emptySnapshot(DEFAULT_SETTINGS.instrumentCount));
    });

    it('is initializing until the worker reports the run started, then running (R14)', () => {
      const { producer, worker } = setup();
      expect(producer.status()).toBe('initializing');

      worker.emit({ type: 'started', runId: 1 });

      expect(producer.status()).toBe('running');
    });
  });

  describe('snapshots (R36)', () => {
    it('renders a snapshot on the next animation frame', () => {
      const { producer, worker } = setupRunning();

      worker.emit({ type: 'snapshot', runId: 1, snapshot: snapshotAfter(10) });
      expect(producer.snapshot().totalUpdates).toBe(0);

      vi.advanceTimersToNextFrame();
      expect(producer.snapshot()).toEqual(snapshotAfter(10));
      expect(producer.updatesPerSecond()).toBe(200);
    });

    it('renders only the latest of several snapshots received within one frame', () => {
      const { producer, worker } = setupRunning();

      worker.emit({ type: 'snapshot', runId: 1, snapshot: snapshotAfter(10) });
      worker.emit({ type: 'snapshot', runId: 1, snapshot: snapshotAfter(20) });
      worker.emit({ type: 'snapshot', runId: 1, snapshot: snapshotAfter(30) });
      expect(vi.getTimerCount()).toBe(1);
      vi.advanceTimersToNextFrame();
      expect(producer.snapshot().totalUpdates).toBe(30);

      worker.emit({ type: 'snapshot', runId: 1, snapshot: snapshotAfter(40) });
      vi.advanceTimersToNextFrame();
      expect(producer.snapshot().totalUpdates).toBe(40);
    });
  });

  describe('pause and resume (R13, R15)', () => {
    it('pauses and resumes the active run', () => {
      const { producer, worker } = setupRunning();

      producer.pause();
      expect(producer.status()).toBe('paused');
      producer.resume();
      expect(producer.status()).toBe('running');

      expect(worker.commands.slice(1)).toEqual([
        { type: 'pause', runId: 1 },
        { type: 'resume', runId: 1 },
      ]);
    });

    it('sends nothing when the state does not change', () => {
      const { producer, worker } = setupRunning();

      producer.resume();
      producer.pause();
      producer.pause();

      expect(worker.commands.slice(1)).toEqual([{ type: 'pause', runId: 1 }]);
    });

    it('keeps values and totals while paused, and reports no generation rate', () => {
      const { producer, worker } = setupRunning();
      worker.emit({ type: 'snapshot', runId: 1, snapshot: snapshotAfter(10) });
      vi.advanceTimersToNextFrame();

      producer.pause();

      expect(producer.snapshot()).toEqual(snapshotAfter(10));
      expect(producer.updatesPerSecond()).toBe(0);
    });
  });

  describe('apply (R20–R22, R41)', () => {
    it('starts a new run with the new settings in the same worker', () => {
      const { producer, worker } = setupRunning();

      producer.apply(SETTINGS);

      expect(workers.created).toHaveLength(1);
      expect(worker.commands.at(-1)).toEqual({
        type: 'start',
        runId: 2,
        settings: SETTINGS,
        seed: FAKE_SEED,
      });
      expect(producer.runId()).toBe(2);
      expect(producer.settings()).toEqual(SETTINGS);
      expect(producer.status()).toBe('initializing');
    });

    it("clears the previous run's values and totals", () => {
      const { producer, worker } = setupRunning();
      worker.emit({ type: 'snapshot', runId: 1, snapshot: snapshotAfter(10) });
      vi.advanceTimersToNextFrame();

      producer.apply(SETTINGS);

      expect(producer.snapshot()).toEqual(emptySnapshot(SETTINGS.instrumentCount));
    });

    it('runs the new run even when the previous run was paused', () => {
      const { producer, worker } = setupRunning();
      producer.pause();

      producer.apply(SETTINGS);
      worker.emit({ type: 'started', runId: 2 });

      expect(producer.status()).toBe('running');
    });
  });

  describe('previous runs (R26, R42)', () => {
    it('drops a snapshot from the previous run that was waiting for a frame', () => {
      const { producer, worker } = setupRunning();
      worker.emit({ type: 'snapshot', runId: 1, snapshot: snapshotAfter(10) });

      producer.apply(SETTINGS);
      vi.advanceTimersToNextFrame();

      expect(producer.snapshot()).toEqual(emptySnapshot(SETTINGS.instrumentCount));
    });

    it('ignores every event from the previous run', () => {
      const { producer, worker } = setupRunning();
      producer.apply(SETTINGS);

      worker.emit({ type: 'started', runId: 1 });
      worker.emit({ type: 'snapshot', runId: 1, snapshot: snapshotAfter(10) });
      worker.emit({
        type: 'failed',
        runId: 1,
        error: { code: 'generator-failed', message: 'late' },
      });
      vi.advanceTimersToNextFrame();

      expect(producer.status()).toBe('initializing');
      expect(producer.error()).toBeNull();
      expect(producer.snapshot()).toEqual(emptySnapshot(SETTINGS.instrumentCount));
    });
  });

  describe('errors (R38, R39)', () => {
    it('reports a failed run and terminates its worker', () => {
      const { producer, worker } = setup();
      const error = { code: 'wasm-fetch', message: 'Could not download the generator.' } as const;

      worker.emit({ type: 'failed', runId: 1, error });

      expect(producer.status()).toBe('error');
      expect(producer.error()).toEqual(error);
      expect(worker.terminated).toBe(true);
      expect(worker.onmessage).toBeNull();
    });

    it('reports a crashed worker and handles the error event', () => {
      const { producer, worker } = setupRunning();

      const event = worker.crash('boom');

      expect(producer.error()).toEqual({
        code: 'worker-crashed',
        message: 'The producer worker stopped: boom',
      });
      expect(event.defaultPrevented).toBe(true);
      expect(worker.terminated).toBe(true);
    });

    it('reports a worker script that failed to load', () => {
      const { producer, worker } = setup();

      worker.crash('');

      expect(producer.error()?.message).toBe(
        'The producer worker stopped: its script failed to load',
      );
    });

    it('reports a message that could not be deserialized', () => {
      const { producer, worker } = setupRunning();

      worker.corruptMessage();

      expect(producer.error()?.code).toBe('message-corrupted');
      expect(worker.terminated).toBe(true);
    });

    it('reports a worker that cannot be created', () => {
      TestBed.configureTestingModule({
        providers: [
          {
            provide: PRODUCER_WORKER_FACTORY,
            useValue: () => {
              throw new DOMException('blocked by CSP', 'SecurityError');
            },
          },
        ],
      });

      const producer = TestBed.inject(MarketProducer);

      expect(producer.status()).toBe('error');
      expect(producer.error()).toEqual({
        code: 'worker-unavailable',
        message: 'The producer worker could not be started: blocked by CSP',
      });
    });

    it('drops the queued snapshot when the run fails', () => {
      const { producer, worker } = setupRunning();
      worker.emit({ type: 'snapshot', runId: 1, snapshot: snapshotAfter(10) });

      worker.corruptMessage();

      expect(vi.getTimerCount()).toBe(0);
      expect(producer.snapshot().totalUpdates).toBe(0);
    });

    it('ignores pause and resume after a failure', () => {
      const { producer, worker } = setupRunning();
      worker.corruptMessage();

      producer.pause();

      expect(producer.status()).toBe('error');
      expect(worker.commands).toHaveLength(1);
    });

    it.each([
      ['retry', (producer: MarketProducer) => producer.retry(), DEFAULT_SETTINGS],
      ['apply', (producer: MarketProducer) => producer.apply(SETTINGS), SETTINGS],
    ])('recovers with %s in a new worker', (_, recover, settings) => {
      const { producer, worker } = setupRunning();
      worker.corruptMessage();

      recover(producer);

      expect(workers.created).toHaveLength(2);
      expect(workers.latest.commands).toEqual([
        { type: 'start', runId: 2, settings, seed: FAKE_SEED },
      ]);
      expect(producer.status()).toBe('initializing');
      expect(producer.error()).toBeNull();
    });
  });

  it('draws a random 32-bit seed for each run by default', () => {
    const nextSeed = TestBed.inject(PRODUCER_SEED);

    const seeds = Array.from({ length: 4 }, nextSeed);

    expect(seeds.every((seed) => Number.isInteger(seed) && seed >= 0 && seed < 2 ** 32)).toBe(true);
    expect(new Set(seeds).size).toBeGreaterThan(1);
  });

  describe('cleanup (R39)', () => {
    it('terminates the worker and cancels the pending frame when the app is destroyed', () => {
      const { worker } = setupRunning();
      worker.emit({ type: 'snapshot', runId: 1, snapshot: snapshotAfter(10) });

      TestBed.resetTestingModule();

      expect(worker.terminated).toBe(true);
      expect(vi.getTimerCount()).toBe(0);
    });
  });
});
