import { decodeUpdates, type MarketUpdate } from '@tradeweb/market-domain';
import { readFile } from 'node:fs/promises';
import { createWasmGenerator } from './wasm-generator';

// Built by `market-producer-wasm:build`, which the `test` target depends on.
const WASM_FILE = new URL(
  '../../../../../dist/libs/market/producer-wasm/market-producer.wasm',
  import.meta.url,
);

let module: WebAssembly.Module;

beforeAll(async () => {
  module = await WebAssembly.compile(await readFile(WASM_FILE));
});

function wasmGenerator(instrumentCount: number, seed: number) {
  const generator = createWasmGenerator(new WebAssembly.Instance(module, {}));
  generator.reset(instrumentCount, seed);
  return generator;
}

function fakeInstance(exports: WebAssembly.Exports): WebAssembly.Instance {
  return { exports };
}

/** Well-formed exports, with `overrides` applied and the export named `without` removed. */
function fakeExports(overrides: WebAssembly.Exports = {}, without?: string): WebAssembly.Exports {
  const exports: WebAssembly.Exports = {
    memory: new WebAssembly.Memory({ initial: 1 }),
    abi_version: () => 1,
    init: () => 0,
    generate: (size: number) => size,
    buffer_ptr: () => 0,
    ...overrides,
  };
  return Object.fromEntries(Object.entries(exports).filter(([name]) => name !== without));
}

function violations(updates: readonly MarketUpdate[], instrumentCount: number): MarketUpdate[] {
  return updates.filter(
    (update) =>
      !(
        update.instrument >= 0 &&
        update.instrument < instrumentCount &&
        update.bidCents > 0 &&
        update.bidCents < update.askCents &&
        (update.priceCents === update.bidCents || update.priceCents === update.askCents) &&
        update.tradeQuantity >= 1 &&
        update.bidQuantity >= 0 &&
        update.askQuantity >= 0
      ),
  );
}

describe('createWasmGenerator with the compiled Rust module', () => {
  it.each([1, 100, 1000])('returns exactly %i updates per batch', (size) => {
    const generator = wasmGenerator(5, 1);

    expect(decodeUpdates(generator.generate(size))).toHaveLength(size);
  });

  it.each([1, 5, 50])(
    'keeps every update valid over many seeded batches (%i instruments)',
    (instrumentCount) => {
      for (const seed of [1, 42, 0xffff_ffff]) {
        const generator = wasmGenerator(instrumentCount, seed);
        for (let batch = 0; batch < 20; batch++) {
          const updates = decodeUpdates(generator.generate(1000));

          expect(violations(updates, instrumentCount)).toEqual([]);
        }
      }
    },
  );

  it('picks instruments per update, with repeats within a batch', () => {
    const instruments = decodeUpdates(wasmGenerator(5, 7).generate(100)).map(
      (update) => update.instrument,
    );

    expect(new Set(instruments).size).toBe(5);
    expect(instruments.length).toBeGreaterThan(new Set(instruments).size);
  });

  it('evolves each bid from its previous value in steps of at most 0.1 % (min 1 cent)', () => {
    const generator = wasmGenerator(3, 9);
    const previous = new Map<number, number>();
    const jumps: string[] = [];

    for (let batch = 0; batch < 50; batch++) {
      for (const { instrument, bidCents } of decodeUpdates(generator.generate(1000))) {
        const last = previous.get(instrument);
        if (
          last !== undefined &&
          Math.abs(bidCents - last) > Math.max(1, Math.trunc(last / 1000))
        ) {
          jumps.push(`${instrument}: ${last} → ${bidCents}`);
        }
        previous.set(instrument, bidCents);
      }
    }

    expect(jumps).toEqual([]);
  });

  it('keeps state between calls: two batches continue one sequence', () => {
    const split = wasmGenerator(4, 3);
    const whole = wasmGenerator(4, 3);

    const first = Array.from(split.generate(50));
    const second = Array.from(split.generate(50));

    expect([...first, ...second]).toEqual(Array.from(whole.generate(100)));
  });

  it('is deterministic per seed and differs across seeds', () => {
    const batch = (seed: number) => Array.from(wasmGenerator(5, seed).generate(100));

    expect(batch(11)).toEqual(batch(11));
    expect(batch(11)).not.toEqual(batch(12));
  });

  it('restarts the sequence on reset', () => {
    const generator = wasmGenerator(3, 5);
    const first = Array.from(generator.generate(50));
    generator.generate(500);

    generator.reset(3, 5);

    expect(Array.from(generator.generate(50))).toEqual(first);
  });

  it.each([0, 51])('rejects an instrument count of %i', (instrumentCount) => {
    const generator = createWasmGenerator(new WebAssembly.Instance(module, {}));

    expect(() => generator.reset(instrumentCount, 1)).toThrow(
      expect.objectContaining({ code: 'invalid-settings' }),
    );
  });

  it.each([
    { case: 'before reset', reset: false, size: 10 },
    { case: 'above the 1,000 batch limit', reset: true, size: 1001 },
  ])('fails when asked for updates $case', ({ reset, size }) => {
    const generator = createWasmGenerator(new WebAssembly.Instance(module, {}));
    if (reset) {
      generator.reset(5, 1);
    }

    expect(() => generator.generate(size)).toThrow(
      expect.objectContaining({ code: 'generator-failed' }),
    );
  });
});

describe('createWasmGenerator ABI checks', () => {
  it.each([
    { case: 'a missing export', exports: fakeExports({}, 'generate') },
    { case: 'memory that is not a Memory', exports: fakeExports({ memory: () => 0 }) },
    { case: 'another ABI version', exports: fakeExports({ abi_version: () => 2 }) },
  ])('rejects a module with $case', ({ exports }) => {
    expect(() => createWasmGenerator(fakeInstance(exports))).toThrow(
      expect.objectContaining({ code: 'wasm-abi' }),
    );
  });

  it('reports a trap inside generate as a generator failure', () => {
    const trap = new WebAssembly.RuntimeError('unreachable');
    const generator = createWasmGenerator(
      fakeInstance(
        fakeExports({
          generate: () => {
            throw trap;
          },
        }),
      ),
    );

    expect(() => generator.generate(10)).toThrow(
      expect.objectContaining({ code: 'generator-failed', cause: trap }),
    );
  });
});
