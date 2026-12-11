import type { ProducerCommand, ProducerEvent } from '@tradeweb/market-domain';

/** The part of `Worker` the main thread uses, so tests can substitute a fake. */
export interface ProducerWorker {
  onmessage: ((event: MessageEvent<ProducerEvent>) => void) | null;
  onerror: ((event: ErrorEvent) => void) | null;
  onmessageerror: ((event: MessageEvent) => void) | null;
  postMessage(command: ProducerCommand): void;
  terminate(): void;
}

/**
 * Starts a producer worker. The `new Worker(new URL('./…', import.meta.url))` expression must stay
 * literally next to the worker file: the Angular builder recognises this pattern and bundles the
 * worker as its own entry point.
 */
export function createProducerWorker(): ProducerWorker {
  return new Worker(new URL('./producer.worker', import.meta.url), {
    type: 'module',
    name: 'market-producer',
  });
}
