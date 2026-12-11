import type { ProducerError, ProducerErrorCode } from '@tradeweb/market-domain';

/** An error that already knows which `ProducerErrorCode` the UI should report. */
export class ProducerFailure extends Error {
  constructor(
    readonly code: ProducerErrorCode,
    message: string,
    options?: ErrorOptions,
  ) {
    super(message, options);
    this.name = 'ProducerFailure';
  }
}

/** Converts anything thrown into a serializable `ProducerError`, using `fallback` for unknown errors. */
export function toProducerError(error: unknown, fallback: ProducerErrorCode): ProducerError {
  return error instanceof ProducerFailure
    ? { code: error.code, message: error.message }
    : { code: fallback, message: describeError(error) };
}

export function describeError(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
