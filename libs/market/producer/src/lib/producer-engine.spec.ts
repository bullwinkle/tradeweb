import {
  DEFAULT_SETTINGS,
  encodeUpdates,
  type ProducerCommand,
  type ProducerEvent,
  type ProducerSettings,
} from '@tradeweb/market-domain';
import { systemClock } from './clock';
import type { MarketGenerator } from './market-generator';
import { ProducerEngine } from './producer-engine';
import { ProducerFailure } from './producer-failure';

/** Every update trades 2 units at $100.00; instruments are used round-robin. */
class FakeGenerator implements MarketGenerator {
  readonly resets: { instrumentCount: number; seed: number }[] = [];
  generated = 0;
  failOn: 'reset' | 'generate' | null = null;
  private instrumentCount = 0;

  reset(instrumentCount: number, seed: number): void {
    if (this.failOn === 'reset') {
      throw new ProducerFailure('invalid-settings', 'reset failed');
    }
    this.resets.push({ instrumentCount, seed });
    this.instrumentCount = instrumentCount;
  }

  generate(batchSize: number): Int32Array {
    if (this.failOn === 'generate') {
      throw new Error('unreachable executed');
    }
    this.generated += batchSize;
    return encodeUpdates(
      Array.from({ length: batchSize }, (_, index) => ({
        instrument: index % this.instrumentCount,
        priceCents: 10_000,
        tradeQuantity: 2,
        bidCents: 9_999,
        askCents: 10_000,
        bidQuantity: 600,
        askQuantity: 400,
      })),
    );
  }
}

const start = (
  runId: number,
  settings: ProducerSettings = DEFAULT_SETTINGS,
  seed = 42,
): ProducerCommand => ({ type: 'start', runId, settings, seed });
const pause = (runId: number): ProducerCommand => ({ type: 'pause', runId });
const resume = (runId: number): ProducerCommand => ({ type: 'resume', runId });

/** Lets the engine observe a settled generator promise. */
const settle = () => vi.advanceTimersByTimeAsync(0);

function setup(generator: Promise<MarketGenerator>) {
  const events: ProducerEvent[] = [];
  const engine = new ProducerEngine(generator, systemClock, (event) => events.push(event));
  const snapshots = () => events.flatMap((event) => (event.type === 'snapshot' ? [event] : []));
  return { engine, events, snapshots };
}

function deferred<T>() {
  let resolve: (value: T) => void = () => undefined;
  let reject: (reason: unknown) => void = () => undefined;
  const promise = new Promise<T>((onResolve, onReject) => {
    resolve = onResolve;
    reject = onReject;
  });
  return { promise, resolve, reject };
}

describe('ProducerEngine', () => {
  let generator: FakeGenerator;

  beforeEach(() => {
    vi.useFakeTimers();
    generator = new FakeGenerator();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('starts a run and emits one cumulative snapshot per batch', async () => {
    const { engine, events, snapshots } = setup(Promise.resolve(generator));

    engine.handle(start(1));
    await settle();
    expect(events).toEqual([{ type: 'started', runId: 1 }]);
    expect(generator.resets).toEqual([{ instrumentCount: 5, seed: 42 }]);

    vi.advanceTimersByTime(1000);

    expect(snapshots()).toHaveLength(2);
    const { runId, snapshot } = snapshots()[1]!;
    expect(runId).toBe(1);
    expect(snapshot.totalUpdates).toBe(200);
    expect(snapshot.updatesPerSecond).toBe(200);
    expect(snapshot.instruments.map((row) => row.symbol)).toEqual([
      'ALFA',
      'BETA',
      'GAMA',
      'DLTA',
      'EPSI',
    ]);
    expect(snapshot.instruments[0]).toEqual({
      symbol: 'ALFA',
      lastPriceCents: 10_000,
      spreadCents: 1,
      volume: 80,
      vwapCents: 10_000,
      imbalance: 0.2,
    });
  });

  it('pauses without losing totals and generates nothing for the paused interval', async () => {
    const { engine, snapshots } = setup(Promise.resolve(generator));
    engine.handle(start(1));
    await settle();
    vi.advanceTimersByTime(1000);

    engine.handle(pause(1));
    vi.advanceTimersByTime(60_000);
    expect(generator.generated).toBe(200);
    expect(snapshots()).toHaveLength(2);

    engine.handle(resume(1));
    vi.advanceTimersByTime(499);
    expect(snapshots()).toHaveLength(2);
    vi.advanceTimersByTime(1);

    const { snapshot } = snapshots()[2]!;
    expect(snapshot.totalUpdates).toBe(300);
    expect(snapshot.instruments[0]!.volume).toBe(120);
    // Measured from the resume, so the pause does not dilute the rate.
    expect(snapshot.updatesPerSecond).toBe(200);
  });

  it('replaces a paused run with fresh generator state and totals on start', async () => {
    const { engine, events, snapshots } = setup(Promise.resolve(generator));
    engine.handle(start(1));
    await settle();
    vi.advanceTimersByTime(500);
    engine.handle(pause(1));

    const settings = { instrumentCount: 3, updatesPerBatch: 30, batchIntervalMs: 100 };
    engine.handle(start(2, settings, 7));
    vi.advanceTimersByTime(100);

    expect(generator.resets).toEqual([
      { instrumentCount: 5, seed: 42 },
      { instrumentCount: 3, seed: 7 },
    ]);
    expect(events.at(-2)).toEqual({ type: 'started', runId: 2 });
    const latest = snapshots().at(-1);
    expect(latest?.runId).toBe(2);
    expect(latest?.snapshot.totalUpdates).toBe(30);
    expect(latest?.snapshot.instruments.map((row) => [row.symbol, row.volume])).toEqual([
      ['ALFA', 20],
      ['BETA', 20],
      ['GAMA', 20],
    ]);
  });

  it('ignores pause and resume for a previous run', async () => {
    const { engine, snapshots } = setup(Promise.resolve(generator));
    engine.handle(start(1));
    engine.handle(start(2));
    await settle();

    engine.handle(pause(1));
    vi.advanceTimersByTime(500);

    expect(snapshots().map(({ runId }) => runId)).toEqual([2]);
  });

  it('ignores a start that is not newer than the latest one', async () => {
    const { engine, events } = setup(Promise.resolve(generator));

    engine.handle(start(2));
    engine.handle(start(1));
    engine.handle(start(2));
    await settle();

    expect(events).toEqual([{ type: 'started', runId: 2 }]);
    expect(generator.resets).toHaveLength(1);
  });

  it('applies commands received while the generator loads once it is ready', async () => {
    const loading = deferred<MarketGenerator>();
    const { engine, events, snapshots } = setup(loading.promise);

    engine.handle(start(1));
    engine.handle(start(2));
    engine.handle(pause(2));
    loading.resolve(generator);
    await settle();
    vi.advanceTimersByTime(5000);

    expect(events).toEqual([{ type: 'started', runId: 2 }]);
    expect(generator.resets).toHaveLength(1);

    engine.handle(resume(2));
    vi.advanceTimersByTime(500);
    expect(snapshots()).toHaveLength(1);
  });

  it.each([
    { order: 'before', startFirst: true },
    { order: 'after', startFirst: false },
  ])('reports a load failure to a run started $order it', async ({ startFirst }) => {
    const loading = deferred<MarketGenerator>();
    const { engine, events } = setup(loading.promise);
    const failure = new ProducerFailure('wasm-fetch', 'HTTP 404');

    if (startFirst) {
      engine.handle(start(1));
    }
    loading.reject(failure);
    await settle();
    if (!startFirst) {
      engine.handle(start(1));
    }

    expect(events).toEqual([
      { type: 'failed', runId: 1, error: { code: 'wasm-fetch', message: 'HTTP 404' } },
    ]);
  });

  it('rejects invalid settings without touching the generator', async () => {
    const { engine, events } = setup(Promise.resolve(generator));

    engine.handle(start(1, { instrumentCount: 51, updatesPerBatch: 1.5, batchIntervalMs: 500 }));
    await settle();

    expect(events).toEqual([
      {
        type: 'failed',
        runId: 1,
        error: {
          code: 'invalid-settings',
          message: 'The producer rejected invalid settings: instrumentCount, updatesPerBatch.',
        },
      },
    ]);
    expect(generator.resets).toEqual([]);
  });

  it.each([
    { failOn: 'reset' as const, code: 'invalid-settings', message: 'reset failed' },
    { failOn: 'generate' as const, code: 'generator-failed', message: 'unreachable executed' },
  ])('ends the run when the generator fails in $failOn', async ({ failOn, code, message }) => {
    const { engine, events } = setup(Promise.resolve(generator));
    generator.failOn = failOn;

    engine.handle(start(1));
    await settle();
    vi.advanceTimersByTime(500);
    engine.handle(resume(1));
    vi.advanceTimersByTime(5000);

    expect(events.filter((event) => event.type !== 'started')).toEqual([
      { type: 'failed', runId: 1, error: { code, message } },
    ]);
  });
});
