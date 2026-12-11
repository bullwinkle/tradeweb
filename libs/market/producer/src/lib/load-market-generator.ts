import type { MarketGenerator } from './market-generator';
import { describeError, ProducerFailure } from './producer-failure';
import { createWasmGenerator } from './wasm-generator';

export type FetchWasm = (url: URL) => Promise<Response>;

/**
 * Downloads, compiles and instantiates the Rust generator. Each failure is reported with its own
 * error code: `wasm-fetch`, `wasm-compile`, `wasm-instantiate` or `wasm-abi`.
 *
 * The module's URL is not content-hashed, so the default fetch revalidates it (`no-cache`, a 304
 * when unchanged): after a deploy, new worker code never runs against a stale cached module.
 */
export async function loadMarketGenerator(
  url: URL,
  fetchWasm: FetchWasm = (input) => fetch(input, { cache: 'no-cache' }),
): Promise<MarketGenerator> {
  const module = await compile(url, fetchWasm);
  let instance: WebAssembly.Instance;
  try {
    // The module is self-contained: it imports nothing.
    instance = await WebAssembly.instantiate(module, {});
  } catch (error) {
    throw new ProducerFailure(
      'wasm-instantiate',
      `The market data module could not be started: ${describeError(error)}`,
      { cause: error },
    );
  }
  return createWasmGenerator(instance);
}

async function compile(url: URL, fetchWasm: FetchWasm): Promise<WebAssembly.Module> {
  const unavailable = `The market data module could not be downloaded from ${url.pathname}`;
  let response: Response;
  try {
    response = await fetchWasm(url);
  } catch (error) {
    throw new ProducerFailure('wasm-fetch', `${unavailable}: ${describeError(error)}`, {
      cause: error,
    });
  }
  if (!response.ok) {
    throw new ProducerFailure('wasm-fetch', `${unavailable} (HTTP ${response.status}).`);
  }
  try {
    // Streaming compilation overlaps download and compilation, but requires the
    // `application/wasm` MIME type, which not every static host sends.
    return isWasm(response)
      ? await WebAssembly.compileStreaming(response)
      : await WebAssembly.compile(await response.arrayBuffer());
  } catch (error) {
    if (error instanceof WebAssembly.CompileError) {
      throw new ProducerFailure(
        'wasm-compile',
        `The file at ${url.pathname} is not a valid market data module: ${error.message}`,
        { cause: error },
      );
    }
    throw new ProducerFailure('wasm-fetch', `${unavailable}: ${describeError(error)}`, {
      cause: error,
    });
  }
}

/** Exact match: runtimes differ on whether `compileStreaming` accepts MIME type parameters. */
function isWasm(response: Response): boolean {
  return response.headers.get('content-type') === 'application/wasm';
}
