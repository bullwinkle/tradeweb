import type { Provider } from '@angular/core';
import type { ProducerCommand, ProducerEvent } from '@tradeweb/market-domain';
import type { ProducerWorker } from '@tradeweb/market-producer';
import { PRODUCER_SEED, PRODUCER_WORKER_FACTORY } from '../market-producer';

export const FAKE_SEED = 42;

/** Stands in for the producer worker: records commands and lets a test emit worker events. */
export class FakeProducerWorker implements ProducerWorker {
  onmessage: ProducerWorker['onmessage'] = null;
  onerror: ProducerWorker['onerror'] = null;
  onmessageerror: ProducerWorker['onmessageerror'] = null;
  readonly commands: ProducerCommand[] = [];
  terminated = false;

  postMessage(command: ProducerCommand): void {
    this.commands.push(command);
  }

  terminate(): void {
    this.terminated = true;
  }

  emit(event: ProducerEvent): void {
    this.onmessage?.(new MessageEvent('message', { data: event }));
  }

  /** Fires `error` like an uncaught exception in the worker, and returns the event. */
  crash(message: string): ErrorEvent {
    const event = new ErrorEvent('error', { message, cancelable: true });
    this.onerror?.(event);
    return event;
  }

  corruptMessage(): void {
    this.onmessageerror?.(new MessageEvent('messageerror'));
  }
}

/** Every fake worker the app created, in order. More than one means a producer was duplicated. */
export class FakeProducerWorkers {
  readonly created: FakeProducerWorker[] = [];

  get latest(): FakeProducerWorker {
    const worker = this.created.at(-1);
    if (worker === undefined) {
      throw new Error('No producer worker has been created.');
    }
    return worker;
  }

  create(): FakeProducerWorker {
    const worker = new FakeProducerWorker();
    this.created.push(worker);
    return worker;
  }
}

/** Replaces the real worker with fakes collected in `workers`, and uses `FAKE_SEED`. */
export function provideFakeProducerWorkers(workers: FakeProducerWorkers): Provider[] {
  return [
    { provide: PRODUCER_WORKER_FACTORY, useValue: () => workers.create() },
    { provide: PRODUCER_SEED, useValue: () => FAKE_SEED },
  ];
}
