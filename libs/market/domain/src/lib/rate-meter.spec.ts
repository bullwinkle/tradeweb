import { RateMeter } from './rate-meter';

/** Feeds `batches` batches of `size` updates every `intervalMs` and returns the last rate. */
function steadyRate(meter: RateMeter, intervalMs: number, size: number, batches: number): number {
  let rate = 0;
  for (let index = 1; index <= batches; index++) {
    rate = meter.record(index * intervalMs, size);
  }
  return rate;
}

describe('RateMeter', () => {
  it('reports 0 until two samples define a time span', () => {
    const meter = new RateMeter();

    expect(meter.record(500, 100)).toBe(0);
  });

  it.each([
    { intervalMs: 500, size: 100, expected: 200 },
    { intervalMs: 50, size: 1000, expected: 20_000 },
    { intervalMs: 300, size: 100, expected: 1000 / 3 },
    { intervalMs: 2000, size: 100, expected: 50 },
  ])(
    'measures $expected updates/s for $size updates every $intervalMs ms',
    ({ intervalMs, size, expected }) => {
      expect(steadyRate(new RateMeter(), intervalMs, size, 20)).toBeCloseTo(expected, 6);
    },
  );

  it('follows a rate change within one window', () => {
    const meter = new RateMeter(1000);
    steadyRate(meter, 100, 10, 20);

    let rate = 0;
    for (let time = 2100; time <= 3100; time += 100) {
      rate = meter.record(time, 50);
    }

    expect(rate).toBe(500);
  });

  it('measures from the restart time, so a pause does not dilute the rate', () => {
    const meter = new RateMeter();
    steadyRate(meter, 500, 100, 4);

    meter.restart(60_000);

    expect(meter.record(60_500, 100)).toBe(200);
  });
});
