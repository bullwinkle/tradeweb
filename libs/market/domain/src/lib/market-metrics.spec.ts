import { emptySnapshot } from './market-metrics';

describe('emptySnapshot', () => {
  it('shows every instrument of the run with unavailable values and zero volume', () => {
    expect(emptySnapshot(2)).toEqual({
      totalUpdates: 0,
      updatesPerSecond: 0,
      instruments: [
        {
          symbol: 'ALFA',
          lastPriceCents: null,
          spreadCents: null,
          volume: 0,
          vwapCents: null,
          imbalance: null,
        },
        {
          symbol: 'BETA',
          lastPriceCents: null,
          spreadCents: null,
          volume: 0,
          vwapCents: null,
          imbalance: null,
        },
      ],
    });
  });
});
