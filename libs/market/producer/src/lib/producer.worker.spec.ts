import { DEFAULT_SETTINGS, type ProducerEvent } from '@tradeweb/market-domain';
import { readFile } from 'node:fs/promises';
import type { ProducerScope } from './connect-producer';

const WASM_FILE = new URL(
  '../../../../../dist/libs/market/producer-wasm/market-producer.wasm',
  import.meta.url,
);

describe('producer.worker', () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('streams snapshots from the compiled generator, revalidating it next to the worker script', async () => {
    const wasm = new Uint8Array(await readFile(WASM_FILE));
    const fetchWasm = vi.fn((url: URL) =>
      Promise.resolve(
        new Response(url.pathname.endsWith('.wasm') ? wasm : null, {
          headers: { 'content-type': 'application/wasm' },
        }),
      ),
    );
    const events: ProducerEvent[] = [];
    let onStarted: () => void = () => undefined;
    const started = new Promise<void>((resolve) => {
      onStarted = resolve;
    });
    const scope: ProducerScope & { location: { href: string } } = {
      location: { href: 'https://example.test/tradeweb/worker-ABC123.js' },
      onmessage: null,
      postMessage: (event) => {
        events.push(event);
        if (event.type === 'started') {
          onStarted();
        }
      },
    };
    vi.stubGlobal('self', scope);
    vi.stubGlobal('fetch', fetchWasm);
    vi.useFakeTimers();

    await import('./producer.worker');
    scope.onmessage?.(
      new MessageEvent('message', {
        data: { type: 'start', runId: 1, settings: DEFAULT_SETTINGS, seed: 42 },
      }),
    );
    await started;
    vi.advanceTimersByTime(1000);

    expect(fetchWasm).toHaveBeenCalledWith(
      new URL('https://example.test/tradeweb/wasm/market-producer.wasm'),
      { cache: 'no-cache' },
    );
    const snapshots = events.flatMap((event) => (event.type === 'snapshot' ? [event] : []));
    expect(snapshots).toHaveLength(2);
    const { runId, snapshot } = snapshots[1]!;
    expect(runId).toBe(1);
    expect(snapshot.totalUpdates).toBe(200);
    expect(snapshot.instruments).toHaveLength(5);
    for (const row of snapshot.instruments) {
      expect(row.volume).toBeGreaterThan(0);
      expect(row.spreadCents).toBeGreaterThan(0);
      expect(row.vwapCents).toBeGreaterThan(0);
    }
  });
});
