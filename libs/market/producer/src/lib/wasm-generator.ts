import { UPDATE_RECORD_LENGTH } from '@tradeweb/market-domain';
import type { MarketGenerator } from './market-generator';
import { describeError, ProducerFailure } from './producer-failure';

/** ABI of `libs/market/producer-wasm/src/lib.rs` that this adapter speaks. */
export const SUPPORTED_ABI_VERSION = 1;

const INIT_OK = 0;

type WasmFunction = (...args: number[]) => number;

function isWasmFunction(value: unknown): value is WasmFunction {
  return typeof value === 'function';
}

/** Wraps an instance of the Rust generator. Throws `wasm-abi` if its exports don't match. */
export function createWasmGenerator(instance: WebAssembly.Instance): MarketGenerator {
  const { memory, abi_version, init, generate, buffer_ptr } = instance.exports;
  if (
    !(memory instanceof WebAssembly.Memory) ||
    !isWasmFunction(abi_version) ||
    !isWasmFunction(init) ||
    !isWasmFunction(generate) ||
    !isWasmFunction(buffer_ptr)
  ) {
    throw new ProducerFailure(
      'wasm-abi',
      'The market data module does not export the expected functions.',
    );
  }
  const version = abi_version();
  if (version !== SUPPORTED_ABI_VERSION) {
    throw new ProducerFailure(
      'wasm-abi',
      `The market data module uses ABI version ${version}, but version ${SUPPORTED_ABI_VERSION} is required.`,
    );
  }

  return {
    reset(instrumentCount, seed) {
      if (init(instrumentCount, seed) !== INIT_OK) {
        throw new ProducerFailure(
          'invalid-settings',
          `The generator rejected an instrument count of ${instrumentCount}.`,
        );
      }
    },
    generate(batchSize) {
      let count: number;
      try {
        count = generate(batchSize);
      } catch (error) {
        // A Rust panic surfaces as a WebAssembly.RuntimeError ("unreachable").
        throw new ProducerFailure('generator-failed', describeError(error), { cause: error });
      }
      if (count !== batchSize) {
        throw new ProducerFailure(
          'generator-failed',
          `The generator produced ${count} updates instead of ${batchSize}.`,
        );
      }
      // A new view per batch: if the memory ever grows, `memory.buffer` is replaced and old views
      // are detached. `>>> 0` reads the pointer as the u32 it is.
      return new Int32Array(memory.buffer, buffer_ptr() >>> 0, count * UPDATE_RECORD_LENGTH);
    },
  };
}
