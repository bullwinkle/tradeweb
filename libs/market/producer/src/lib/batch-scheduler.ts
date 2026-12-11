import type { Clock } from './clock';

/**
 * Calls `tick` every `intervalMs`, without drift: tick `k` is due at `start + k × interval`, no
 * matter how late the previous one ran. If the thread was busy past one or more due times (a slow
 * batch, background-tab throttling), the missed ticks are skipped, not queued, so an overrun
 * never turns into a burst.
 */
export class BatchScheduler {
  private cancel: (() => void) | null = null;
  private due = 0;

  constructor(
    private readonly clock: Clock,
    private readonly intervalMs: number,
    private readonly tick: () => void,
  ) {}

  get running(): boolean {
    return this.cancel !== null;
  }

  /**
   * Starts ticking, first one interval from now. Also used to resume: the schedule is re-based on
   * the current time, so a paused period produces no catch-up ticks.
   */
  start(): void {
    if (this.running) {
      return;
    }
    this.due = this.clock.now() + this.intervalMs;
    this.arm();
  }

  stop(): void {
    this.cancel?.();
    this.cancel = null;
  }

  private arm(): void {
    this.cancel = this.clock.schedule(() => this.fire(), Math.max(0, this.due - this.clock.now()));
  }

  private fire(): void {
    this.tick();
    if (!this.running) {
      // The tick stopped the scheduler (e.g. the generator failed).
      return;
    }
    // Next due time on the grid strictly after now: normally `due + interval`; after an overrun,
    // the slots that already passed are skipped.
    const missed = Math.max(0, Math.floor((this.clock.now() - this.due) / this.intervalMs));
    this.due += (missed + 1) * this.intervalMs;
    this.arm();
  }
}
