import { MarketAccumulator } from './market-accumulator';
import { encodeUpdates, type MarketUpdate } from './market-update';

const ALFA = 0;
const BETA = 1;

function update(overrides: Partial<MarketUpdate> = {}): MarketUpdate {
  return {
    instrument: ALFA,
    priceCents: 10_000,
    tradeQuantity: 1,
    bidCents: 9_999,
    askCents: 10_000,
    bidQuantity: 100,
    askQuantity: 100,
    ...overrides,
  };
}

function metricsOf(accumulator: MarketAccumulator, symbol: string) {
  const metrics = accumulator.metrics().find((row) => row.symbol === symbol);
  if (!metrics) {
    throw new Error(`No row for ${symbol}`);
  }
  return metrics;
}

describe('MarketAccumulator', () => {
  it('reproduces the worked example from the specification', () => {
    const accumulator = new MarketAccumulator(['ALFA']);

    accumulator.addBatch(
      encodeUpdates([
        update({ priceCents: 10_000, tradeQuantity: 10 }),
        update({
          priceCents: 10_200,
          tradeQuantity: 30,
          bidCents: 10_196,
          askCents: 10_200,
          bidQuantity: 600,
          askQuantity: 400,
        }),
      ]),
    );

    expect(metricsOf(accumulator, 'ALFA')).toStrictEqual({
      symbol: 'ALFA',
      lastPriceCents: 10_200,
      spreadCents: 4,
      volume: 40,
      vwapCents: 10_150,
      imbalance: 0.2,
    });
  });

  it('shows unavailable values and zero volume before any data', () => {
    const accumulator = new MarketAccumulator(['ALFA', 'BETA']);

    expect(accumulator.totalUpdates).toBe(0);
    expect(accumulator.metrics()).toStrictEqual(
      ['ALFA', 'BETA'].map((symbol) => ({
        symbol,
        lastPriceCents: null,
        spreadCents: null,
        volume: 0,
        vwapCents: null,
        imbalance: null,
      })),
    );
  });

  it('reports no imbalance when both book quantities are zero', () => {
    const accumulator = new MarketAccumulator(['ALFA']);

    accumulator.addBatch(encodeUpdates([update({ bidQuantity: 0, askQuantity: 0 })]));

    expect(metricsOf(accumulator, 'ALFA').imbalance).toBeNull();
    expect(metricsOf(accumulator, 'ALFA').spreadCents).toBe(1);
  });

  it('reports no VWAP while the traded volume is zero', () => {
    const accumulator = new MarketAccumulator(['ALFA']);

    accumulator.addBatch(encodeUpdates([update({ priceCents: 10_000, tradeQuantity: 0 })]));

    expect(metricsOf(accumulator, 'ALFA')).toMatchObject({
      lastPriceCents: 10_000,
      volume: 0,
      vwapCents: null,
    });
  });

  it.each([
    { bidQuantity: 2_000, askQuantity: 0, imbalance: 1 },
    { bidQuantity: 0, askQuantity: 2_000, imbalance: -1 },
    { bidQuantity: 500, askQuantity: 500, imbalance: 0 },
  ])(
    'computes imbalance $imbalance for bid $bidQuantity / ask $askQuantity',
    ({ bidQuantity, askQuantity, imbalance }) => {
      const accumulator = new MarketAccumulator(['ALFA']);

      accumulator.addBatch(encodeUpdates([update({ bidQuantity, askQuantity })]));

      expect(metricsOf(accumulator, 'ALFA').imbalance).toBe(imbalance);
    },
  );

  it('keeps instruments isolated from each other', () => {
    const accumulator = new MarketAccumulator(['ALFA', 'BETA', 'GAMA']);

    accumulator.addBatch(
      encodeUpdates([
        update({ instrument: ALFA, priceCents: 10_000, tradeQuantity: 10 }),
        update({
          instrument: BETA,
          priceCents: 500,
          tradeQuantity: 3,
          bidCents: 498,
          askCents: 500,
        }),
        update({ instrument: ALFA, priceCents: 10_100, tradeQuantity: 10 }),
      ]),
    );

    expect(metricsOf(accumulator, 'ALFA')).toMatchObject({
      lastPriceCents: 10_100,
      volume: 20,
      vwapCents: 10_050,
    });
    expect(metricsOf(accumulator, 'BETA')).toMatchObject({
      lastPriceCents: 500,
      spreadCents: 2,
      volume: 3,
      vwapCents: 500,
    });
    expect(metricsOf(accumulator, 'GAMA')).toMatchObject({ lastPriceCents: null, volume: 0 });
  });

  it('counts every trade of an instrument repeated within a batch and keeps its latest quote', () => {
    const accumulator = new MarketAccumulator(['ALFA']);

    accumulator.addBatch(
      encodeUpdates([
        update({ priceCents: 100, tradeQuantity: 1, bidQuantity: 10, askQuantity: 0 }),
        update({ priceCents: 200, tradeQuantity: 2, bidQuantity: 0, askQuantity: 10 }),
        update({ priceCents: 300, tradeQuantity: 3, bidCents: 296, askCents: 300 }),
      ]),
    );

    expect(metricsOf(accumulator, 'ALFA')).toStrictEqual({
      symbol: 'ALFA',
      lastPriceCents: 300,
      spreadCents: 4,
      volume: 6,
      vwapCents: (100 * 1 + 200 * 2 + 300 * 3) / 6,
      imbalance: 0,
    });
    expect(accumulator.totalUpdates).toBe(3);
  });

  it('accumulates volume and VWAP across batches', () => {
    const accumulator = new MarketAccumulator(['ALFA']);

    accumulator.addBatch(encodeUpdates([update({ priceCents: 10_000, tradeQuantity: 10 })]));
    accumulator.addBatch(encodeUpdates([update({ priceCents: 10_200, tradeQuantity: 30 })]));

    expect(metricsOf(accumulator, 'ALFA')).toMatchObject({ volume: 40, vwapCents: 10_150 });
    expect(accumulator.totalUpdates).toBe(2);
  });

  it('accepts an empty batch', () => {
    const accumulator = new MarketAccumulator(['ALFA']);

    accumulator.addBatch(new Int32Array(0));

    expect(accumulator.totalUpdates).toBe(0);
  });

  it.each([-1, 1, 50])('rejects an update for unknown instrument index %i', (instrument) => {
    const accumulator = new MarketAccumulator(['ALFA']);

    expect(() => accumulator.addBatch(encodeUpdates([update({ instrument })]))).toThrow(RangeError);
  });

  it('rejects a batch that does not hold whole records', () => {
    const accumulator = new MarketAccumulator(['ALFA']);

    expect(() => accumulator.addBatch(new Int32Array(8))).toThrow(RangeError);
  });

  it('keeps VWAP exact when a single trade notional exceeds 2^53', () => {
    const accumulator = new MarketAccumulator(['ALFA']);
    const max = 2 ** 31 - 1;

    accumulator.addBatch(
      encodeUpdates([
        update({ priceCents: max, tradeQuantity: max }),
        update({ priceCents: max - 1, tradeQuantity: max }),
      ]),
    );

    expect(metricsOf(accumulator, 'ALFA')).toMatchObject({
      volume: 2 * max,
      vwapCents: max - 0.5,
    });
  });

  it('keeps VWAP exact after the cumulative notional passes 2^53', () => {
    const accumulator = new MarketAccumulator(['ALFA']);
    const batch = encodeUpdates(
      Array.from({ length: 10_000 }, (_, index) =>
        update({ priceCents: 9_999_999 - (index % 2), tradeQuantity: 500 }),
      ),
    );

    for (let repeat = 0; repeat < 200; repeat++) {
      accumulator.addBatch(batch);
    }

    const totalNotional = 2_000_000 * 500 * 9_999_998.5;
    expect(totalNotional).toBeGreaterThan(Number.MAX_SAFE_INTEGER);
    expect(accumulator.totalUpdates).toBe(2_000_000);
    expect(metricsOf(accumulator, 'ALFA')).toMatchObject({
      volume: 1_000_000_000,
      vwapCents: 9_999_998.5,
    });
  });
});
