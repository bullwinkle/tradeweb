import { decodeUpdates, encodeUpdates, type MarketUpdate } from './market-update';

const example: MarketUpdate = {
  instrument: 0,
  priceCents: 10_200,
  tradeQuantity: 30,
  bidCents: 10_196,
  askCents: 10_200,
  bidQuantity: 600,
  askQuantity: 400,
};

describe('market update records', () => {
  it('packs fields in the order the Rust generator writes them', () => {
    expect(Array.from(encodeUpdates([example]))).toStrictEqual([
      0, 10_200, 30, 10_196, 10_200, 600, 400,
    ]);
  });

  it('stores each value as a little-endian i32, like Wasm memory', () => {
    const bytes = new Uint8Array(encodeUpdates([example]).buffer);

    // priceCents = 10_200 = 0x27D8, at byte offset 4
    expect(Array.from(bytes.subarray(4, 8))).toStrictEqual([0xd8, 0x27, 0, 0]);
  });

  it('round-trips updates', () => {
    const updates = [example, { ...example, instrument: 49, bidQuantity: 0, askQuantity: 2_000 }];

    expect(decodeUpdates(encodeUpdates(updates))).toStrictEqual(updates);
  });

  it('decodes records from a view into a larger buffer', () => {
    const records = encodeUpdates([example, { ...example, instrument: 1 }]);

    expect(decodeUpdates(records.subarray(7, 14))).toStrictEqual([{ ...example, instrument: 1 }]);
  });

  it('rejects partial records', () => {
    expect(() => decodeUpdates(new Int32Array(6))).toThrow(RangeError);
  });
});
