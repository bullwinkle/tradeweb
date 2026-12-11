interface Sample {
  readonly time: number;
  readonly count: number;
}

/**
 * Measured generation rate in updates per second over a trailing window.
 *
 * The rate is `updates after the oldest sample / time since the oldest sample`, so it is exact
 * for any batch interval (a fixed "count per window" would alias, e.g. 3 or 4 batches of a 300 ms
 * schedule per second). At least two samples are kept, so intervals longer than the window
 * still measure.
 */
export class RateMeter {
  private readonly samples: Sample[] = [];
  private counted = 0;

  constructor(private readonly windowMs = 1000) {}

  /** Records `count` updates produced at `time` (ms) and returns the current rate. */
  record(time: number, count: number): number {
    this.samples.push({ time, count });
    this.counted += count;
    // The oldest sample is the anchor: drop it while the next one can anchor a full window.
    for (;;) {
      const [oldest, next] = this.samples;
      if (oldest === undefined || next === undefined || next.time > time - this.windowMs) {
        break;
      }
      this.samples.shift();
      this.counted -= oldest.count;
    }
    return this.rate(time);
  }

  /**
   * Starts measuring afresh at `time` (run start, resume): paused time never dilutes the rate,
   * and the first batch after `time` is already measured against it.
   */
  restart(time: number): void {
    this.samples.length = 0;
    this.samples.push({ time, count: 0 });
    this.counted = 0;
  }

  private rate(time: number): number {
    const oldest = this.samples[0];
    if (oldest === undefined || this.samples.length < 2 || time <= oldest.time) {
      return 0;
    }
    return ((this.counted - oldest.count) * 1000) / (time - oldest.time);
  }
}
