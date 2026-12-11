import {
  instrumentSymbols,
  MarketAccumulator,
  type ProducerCommand,
  type ProducerError,
  type ProducerEvent,
  type ProducerSettings,
  RateMeter,
  type SettingsValidation,
  validateSettings,
} from '@tradeweb/market-domain';
import { BatchScheduler } from './batch-scheduler';
import type { Clock } from './clock';
import type { MarketGenerator } from './market-generator';
import { toProducerError } from './producer-failure';

type StartCommand = Extract<ProducerCommand, { type: 'start' }>;

interface Run {
  readonly id: number;
  readonly settings: ProducerSettings;
  readonly seed: number;
  readonly accumulator: MarketAccumulator;
  readonly meter: RateMeter;
  paused: boolean;
  /** Created when the generator is ready and the run has been initialised. */
  scheduler: BatchScheduler | null;
}

/**
 * The producer inside the worker: run lifecycle, batch generation and aggregation. Free of worker
 * globals, so tests drive it with a fake generator and fake timers.
 *
 * - `start` replaces the current run (new generator state, new totals), even a paused one.
 * - `pause`/`resume` only affect the run they name. Commands for an older run are ignored, and
 *   so is a `start` that is not newer than the latest one.
 * - Each batch is folded into the accumulator straight from the generator's buffer, then one
 *   cumulative snapshot is emitted.
 */
export class ProducerEngine {
  private generator: MarketGenerator | null = null;
  private loadError: ProducerError | null = null;
  private run: Run | null = null;
  private latestRunId = 0;

  constructor(
    generator: Promise<MarketGenerator>,
    private readonly clock: Clock,
    private readonly emit: (event: ProducerEvent) => void,
  ) {
    // Commands that arrive while the module loads are kept and replayed by `begin`.
    generator.then(
      (ready) => {
        this.generator = ready;
        this.begin();
      },
      (error: unknown) => {
        this.loadError = toProducerError(error, 'wasm-instantiate');
        this.begin();
      },
    );
  }

  handle(command: ProducerCommand): void {
    if (command.type === 'start') {
      this.start(command);
      return;
    }
    const run = this.run;
    if (run?.id !== command.runId) {
      return;
    }
    if (command.type === 'pause') {
      run.paused = true;
      run.scheduler?.stop();
    } else {
      run.paused = false;
      this.resume(run);
    }
  }

  private start({ runId, settings, seed }: StartCommand): void {
    if (runId <= this.latestRunId) {
      return;
    }
    this.latestRunId = runId;
    this.run?.scheduler?.stop();
    this.run = null;

    // Defense in depth: the settings form validates too, but this is the trust boundary.
    const validation = validateSettings(settings);
    if (!validation.valid) {
      this.emit({ type: 'failed', runId, error: invalidSettings(validation) });
      return;
    }
    this.run = {
      id: runId,
      settings: validation.settings,
      seed,
      accumulator: new MarketAccumulator(instrumentSymbols(validation.settings.instrumentCount)),
      meter: new RateMeter(),
      paused: false,
      scheduler: null,
    };
    this.begin();
  }

  /** Initialises the current run once the generator has loaded, or reports why it can't. */
  private begin(): void {
    const run = this.run;
    // No run, or it has already begun.
    if (run?.scheduler !== null) {
      return;
    }
    if (this.loadError !== null) {
      this.fail(run, this.loadError);
      return;
    }
    const generator = this.generator;
    if (generator === null) {
      return;
    }
    try {
      generator.reset(run.settings.instrumentCount, run.seed);
    } catch (error) {
      this.fail(run, toProducerError(error, 'generator-failed'));
      return;
    }
    run.scheduler = new BatchScheduler(this.clock, run.settings.batchIntervalMs, () =>
      this.produce(run, generator),
    );
    this.emit({ type: 'started', runId: run.id });
    this.resume(run);
  }

  private resume(run: Run): void {
    if (run.paused || run.scheduler === null || run.scheduler.running) {
      return;
    }
    run.meter.restart(this.clock.now());
    run.scheduler.start();
  }

  private produce(run: Run, generator: MarketGenerator): void {
    const { updatesPerBatch } = run.settings;
    try {
      run.accumulator.addBatch(generator.generate(updatesPerBatch));
    } catch (error) {
      this.fail(run, toProducerError(error, 'generator-failed'));
      return;
    }
    this.emit({
      type: 'snapshot',
      runId: run.id,
      snapshot: {
        totalUpdates: run.accumulator.totalUpdates,
        updatesPerSecond: run.meter.record(this.clock.now(), updatesPerBatch),
        instruments: run.accumulator.metrics(),
      },
    });
  }

  /** Ends the run: it produces nothing more and ignores pause/resume. */
  private fail(run: Run, error: ProducerError): void {
    run.scheduler?.stop();
    this.run = null;
    this.emit({ type: 'failed', runId: run.id, error });
  }
}

function invalidSettings(validation: Extract<SettingsValidation, { valid: false }>): ProducerError {
  const fields = Object.keys(validation.issues).join(', ');
  return {
    code: 'invalid-settings',
    message: `The producer rejected invalid settings: ${fields}.`,
  };
}
