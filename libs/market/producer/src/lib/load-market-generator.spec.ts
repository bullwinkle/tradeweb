import { readFile } from 'node:fs/promises';
import { type FetchWasm, loadMarketGenerator } from './load-market-generator';

const WASM_FILE = new URL(
  '../../../../../dist/libs/market/producer-wasm/market-producer.wasm',
  import.meta.url,
);
const URL_UNDER_SUB_PATH = new URL('https://example.test/tradeweb/wasm/market-producer.wasm');

/** `(module (import "env" "f" (func)))`: valid, but cannot be instantiated without imports. */
const MODULE_WITH_IMPORT = new Uint8Array([
  0x00, 0x61, 0x73, 0x6d, 0x01, 0x00, 0x00, 0x00, 0x01, 0x04, 0x01, 0x60, 0x00, 0x00, 0x02, 0x09,
  0x01, 0x03, 0x65, 0x6e, 0x76, 0x01, 0x66, 0x00, 0x00,
]);
/** `(module)`: valid and instantiable, but exports nothing. */
const EMPTY_MODULE = new Uint8Array([0x00, 0x61, 0x73, 0x6d, 0x01, 0x00, 0x00, 0x00]);

let wasm: Uint8Array<ArrayBuffer>;

beforeAll(async () => {
  wasm = new Uint8Array(await readFile(WASM_FILE));
});

function serve(body: BodyInit, init: ResponseInit = {}): FetchWasm {
  return () =>
    Promise.resolve(
      new Response(body, { headers: { 'content-type': 'application/wasm' }, ...init }),
    );
}

function brokenBody(): ReadableStream<Uint8Array> {
  return new ReadableStream({
    start: (controller) => controller.error(new TypeError('connection reset')),
  });
}

describe('loadMarketGenerator', () => {
  it.each(['application/wasm', 'application/wasm; charset=binary', 'application/octet-stream'])(
    'loads the compiled generator served as %s',
    async (contentType) => {
      const fetchWasm = vi.fn(serve(wasm, { headers: { 'content-type': contentType } }));

      const generator = await loadMarketGenerator(URL_UNDER_SUB_PATH, fetchWasm);
      generator.reset(5, 1);

      expect(fetchWasm).toHaveBeenCalledWith(URL_UNDER_SUB_PATH);
      expect(generator.generate(10)).toHaveLength(70);
    },
  );

  it.each([
    {
      case: 'the request fails',
      fetchWasm: () => Promise.reject(new TypeError('Failed to fetch')),
      code: 'wasm-fetch',
      message:
        'The market data module could not be downloaded from /tradeweb/wasm/market-producer.wasm: Failed to fetch',
    },
    {
      case: 'the server answers 404',
      fetchWasm: serve('Not found', { status: 404 }),
      code: 'wasm-fetch',
      message:
        'The market data module could not be downloaded from /tradeweb/wasm/market-producer.wasm (HTTP 404).',
    },
    {
      case: 'the download breaks off',
      fetchWasm: serve(brokenBody(), { headers: { 'content-type': 'application/octet-stream' } }),
      code: 'wasm-fetch',
      message:
        'The market data module could not be downloaded from /tradeweb/wasm/market-producer.wasm: connection reset',
    },
    {
      case: 'the file is not WebAssembly',
      fetchWasm: serve('<!doctype html>'),
      code: 'wasm-compile',
      message: 'The file at /tradeweb/wasm/market-producer.wasm is not a valid market data module',
    },
    {
      case: 'the module needs imports',
      fetchWasm: serve(MODULE_WITH_IMPORT),
      code: 'wasm-instantiate',
      message: 'The market data module could not be started',
    },
    {
      case: 'the module has other exports',
      fetchWasm: serve(EMPTY_MODULE),
      code: 'wasm-abi',
      message: 'The market data module does not export the expected functions.',
    },
  ])('fails with $code when $case', async ({ fetchWasm, code, message }) => {
    const loading = loadMarketGenerator(URL_UNDER_SUB_PATH, fetchWasm);

    await expect(loading).rejects.toMatchObject({ code });
    await expect(loading).rejects.toThrow(message);
  });
});
