import { BatchScheduler } from './batch-scheduler';
import { type Clock, systemClock } from './clock';

/** The system clock (on fake timers), plus `busy(ms)` to simulate a tick that blocks the thread. */
function busyClock() {
  let lag = 0;
  const clock: Clock = { now: () => performance.now() + lag, schedule: systemClock.schedule };
  return { clock, busy: (ms: number) => (lag += ms) };
}

describe('BatchScheduler', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('ticks once per interval, the first one interval after start', () => {
    const tick = vi.fn();
    const scheduler = new BatchScheduler(systemClock, 500, tick);

    scheduler.start();
    vi.advanceTimersByTime(499);
    expect(tick).not.toHaveBeenCalled();

    vi.advanceTimersByTime(1);
    expect(tick).toHaveBeenCalledTimes(1);

    vi.advanceTimersByTime(2000);
    expect(tick).toHaveBeenCalledTimes(5);
  });

  it('keeps ticks on the original grid when a tick takes time (no drift)', () => {
    const { clock, busy } = busyClock();
    const tickTimes: number[] = [];
    const scheduler = new BatchScheduler(clock, 100, () => {
      tickTimes.push(clock.now());
      busy(30);
    });

    scheduler.start();
    vi.advanceTimersByTime(1000);

    expect(tickTimes.slice(0, 5)).toEqual([100, 200, 300, 400, 500]);
  });

  it('skips the slots missed by an overrun instead of queueing them', () => {
    const { clock, busy } = busyClock();
    const tickTimes: number[] = [];
    const scheduler = new BatchScheduler(clock, 100, () => {
      tickTimes.push(clock.now());
      if (tickTimes.length === 1) {
        busy(250);
      }
    });

    scheduler.start();
    vi.advanceTimersByTime(500);

    // The first tick ran from 100 to 350; slots 200 and 300 are skipped, the grid is kept.
    expect(tickTimes).toEqual([100, 400, 500, 600, 700]);
  });

  it('stops ticking when stopped, also from inside a tick', () => {
    const scheduler: BatchScheduler = new BatchScheduler(systemClock, 100, () => scheduler.stop());
    const spy = vi.spyOn(systemClock, 'schedule');

    scheduler.start();
    vi.advanceTimersByTime(1000);

    expect(spy).toHaveBeenCalledTimes(1);
    expect(scheduler.running).toBe(false);
  });

  it('resumes one interval after start, without catching up on the stopped period', () => {
    const tick = vi.fn();
    const scheduler = new BatchScheduler(systemClock, 500, tick);
    scheduler.start();
    vi.advanceTimersByTime(500);

    scheduler.stop();
    vi.advanceTimersByTime(10_000);
    expect(tick).toHaveBeenCalledTimes(1);

    scheduler.start();
    vi.advanceTimersByTime(499);
    expect(tick).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(1);
    expect(tick).toHaveBeenCalledTimes(2);
  });

  it('ignores start while already running', () => {
    const tick = vi.fn();
    const scheduler = new BatchScheduler(systemClock, 500, tick);

    scheduler.start();
    vi.advanceTimersByTime(300);
    scheduler.start();
    vi.advanceTimersByTime(200);

    expect(tick).toHaveBeenCalledTimes(1);
  });
});
