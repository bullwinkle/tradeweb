import type { ProducerCommand, ProducerEvent } from '@tradeweb/market-domain';
import { type Clock, systemClock } from './clock';
import type { MarketGenerator } from './market-generator';
import { ProducerEngine } from './producer-engine';

/** The part of `DedicatedWorkerGlobalScope` the producer uses. */
export interface ProducerScope {
  onmessage: ((event: MessageEvent<ProducerCommand>) => void) | null;
  postMessage(event: ProducerEvent): void;
}

/** Wires a `ProducerEngine` to the worker's message channel. */
export function connectProducer(
  scope: ProducerScope,
  generator: Promise<MarketGenerator>,
  clock: Clock = systemClock,
): ProducerEngine {
  const engine = new ProducerEngine(generator, clock, (event) => scope.postMessage(event));
  scope.onmessage = (event) => engine.handle(event.data);
  return engine;
}
