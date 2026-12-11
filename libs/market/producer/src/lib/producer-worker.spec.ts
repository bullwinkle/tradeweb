import { createProducerWorker } from './producer-worker';

describe('createProducerWorker', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('starts the producer script as a named module worker', () => {
    const WorkerMock = vi.fn<(url: URL, options: WorkerOptions) => void>();
    vi.stubGlobal('Worker', WorkerMock);

    createProducerWorker();

    expect(WorkerMock).toHaveBeenCalledOnce();
    const [url, options] = WorkerMock.mock.calls[0]!;
    expect(url.pathname).toContain('producer.worker');
    expect(options).toEqual({ type: 'module', name: 'market-producer' });
  });
});
