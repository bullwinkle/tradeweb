/**
 * One generated market update: a trade plus the instrument's top of book at that moment.
 * Prices are integer cents.
 */
export interface MarketUpdate {
  /** Index into the run's instrument symbols. */
  readonly instrument: number;
  readonly priceCents: number;
  readonly tradeQuantity: number;
  readonly bidCents: number;
  readonly askCents: number;
  readonly bidQuantity: number;
  readonly askQuantity: number;
}

/**
 * Transport layout shared with the Rust generator (ABI v1): each update is a record of 7
 * consecutive little-endian i32 values in this order. Values are byte offsets within a record.
 */
export const UpdateField = {
  instrument: 0,
  priceCents: 4,
  tradeQuantity: 8,
  bidCents: 12,
  askCents: 16,
  bidQuantity: 20,
  askQuantity: 24,
} as const satisfies Record<keyof MarketUpdate, number>;

export const UPDATE_RECORD_LENGTH = 7;
export const UPDATE_RECORD_BYTES = UPDATE_RECORD_LENGTH * Int32Array.BYTES_PER_ELEMENT;

/**
 * Wraps a batch of records in a `DataView`. Wasm memory is little-endian on every host, and a
 * `DataView` read is bounds-checked and returns a plain `number`.
 */
export function recordView(records: Int32Array): DataView {
  if (records.length % UPDATE_RECORD_LENGTH !== 0) {
    throw new RangeError(
      `A batch must hold whole records of ${UPDATE_RECORD_LENGTH} values, got ${records.length}.`,
    );
  }
  return new DataView(records.buffer, records.byteOffset, records.byteLength);
}

/** Packs updates into the transport layout. For tests and fakes; the generator writes records itself. */
export function encodeUpdates(updates: readonly MarketUpdate[]): Int32Array {
  const records = new Int32Array(updates.length * UPDATE_RECORD_LENGTH);
  const view = recordView(records);
  updates.forEach((update, index) => {
    const base = index * UPDATE_RECORD_BYTES;
    view.setInt32(base + UpdateField.instrument, update.instrument, true);
    view.setInt32(base + UpdateField.priceCents, update.priceCents, true);
    view.setInt32(base + UpdateField.tradeQuantity, update.tradeQuantity, true);
    view.setInt32(base + UpdateField.bidCents, update.bidCents, true);
    view.setInt32(base + UpdateField.askCents, update.askCents, true);
    view.setInt32(base + UpdateField.bidQuantity, update.bidQuantity, true);
    view.setInt32(base + UpdateField.askQuantity, update.askQuantity, true);
  });
  return records;
}

/** Unpacks records into objects. For tests and debugging; hot paths read the view directly. */
export function decodeUpdates(records: Int32Array): MarketUpdate[] {
  const view = recordView(records);
  return Array.from({ length: records.length / UPDATE_RECORD_LENGTH }, (_, index) => {
    const at = (field: keyof MarketUpdate) =>
      view.getInt32(index * UPDATE_RECORD_BYTES + UpdateField[field], true);
    return {
      instrument: at('instrument'),
      priceCents: at('priceCents'),
      tradeQuantity: at('tradeQuantity'),
      bidCents: at('bidCents'),
      askCents: at('askCents'),
      bidQuantity: at('bidQuantity'),
      askQuantity: at('askQuantity'),
    };
  });
}
