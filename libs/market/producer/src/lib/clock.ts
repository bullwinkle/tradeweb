/** Time source of the scheduler. Injectable so tests run on fake timers, never on real time. */
export interface Clock {
  /** Monotonic time in milliseconds. */
  readonly now: () => number;
  /** Calls `callback` once after `delayMs`. Returns a function that cancels the call. */
  readonly schedule: (callback: () => void, delayMs: number) => () => void;
}

export const systemClock: Clock = {
  now: () => performance.now(),
  schedule: (callback, delayMs) => {
    const handle = setTimeout(callback, delayMs);
    return () => clearTimeout(handle);
  },
};
