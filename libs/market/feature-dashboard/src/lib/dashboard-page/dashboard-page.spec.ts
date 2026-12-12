import { TestBed } from '@angular/core/testing';
import {
  FakeProducerWorkers,
  provideFakeProducerWorkers,
} from '@tradeweb/market-data-access/testing';
import type { MarketSnapshot } from '@tradeweb/market-domain';
import { MARKET_CHART_FACTORY, type MarketChart } from '@tradeweb/market-ui';
import { provideLanguage } from '@tradeweb/shared-ui';
import { DashboardPage } from './dashboard-page';

const SNAPSHOT: MarketSnapshot = {
  totalUpdates: 2,
  updatesPerSecond: 4,
  instruments: [
    {
      symbol: 'ALFA',
      lastPriceCents: 10_200,
      spreadCents: 4,
      volume: 40,
      vwapCents: 10_150,
      imbalance: 0.2,
    },
  ],
};

describe('DashboardPage', () => {
  let workers: FakeProducerWorkers;

  function render() {
    TestBed.configureTestingModule({
      providers: [
        provideLanguage(),
        ...provideFakeProducerWorkers(workers),
        {
          provide: MARKET_CHART_FACTORY,
          useValue: (_canvas: HTMLCanvasElement, { data }: { data: MarketChart['data'] }) => ({
            data,
            update: vi.fn(),
            destroy: vi.fn(),
          }),
        },
      ],
    });
    const fixture = TestBed.createComponent(DashboardPage);
    TestBed.tick();
    const host = fixture.nativeElement as HTMLElement;
    const button = (name: string) =>
      [...host.querySelectorAll('button')].find((b) => b.textContent.trim() === name);
    const status = () => host.querySelector('[role="status"]')?.textContent.trim();
    const rows = () => [...host.querySelectorAll('tbody tr')];
    return { host, button, status, rows, worker: workers.latest };
  }

  beforeEach(() => {
    vi.useFakeTimers();
    workers = new FakeProducerWorkers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('shows one row per default instrument, without values, while initializing (R10, R23)', () => {
    const { rows, status } = render();

    expect(status()).toBe('Producer Initializing · run 1');
    expect(rows().map((row) => row.querySelector('th')?.textContent)).toEqual([
      'ALFA',
      'BETA',
      'GAMA',
      'DLTA',
      'EPSI',
    ]);
    expect(rows()[0]?.querySelectorAll('tw-not-available')).toHaveLength(4);
  });

  it('renders the latest snapshot of the active run (R11, R36)', () => {
    const { rows, status, host, worker } = render();

    worker.emit({ type: 'started', runId: 1 });
    worker.emit({ type: 'snapshot', runId: 1, snapshot: SNAPSHOT });
    vi.advanceTimersToNextFrame();
    TestBed.tick();

    expect(status()).toBe('Producer Running · run 1');
    expect(rows()).toHaveLength(1);
    expect(rows()[0]?.textContent).toContain('$101.50');
    expect(host.textContent).toContain('Measured rate4 updates/s');
  });

  it('pauses and resumes the producer from the panel (R13)', () => {
    const { button, status, worker } = render();
    worker.emit({ type: 'started', runId: 1 });
    TestBed.tick();

    button('Pause')?.click();
    TestBed.tick();
    expect(status()).toBe('Producer Paused · run 1');

    button('Resume')?.click();
    TestBed.tick();
    expect(status()).toBe('Producer Running · run 1');
    expect(worker.commands.slice(1)).toEqual([
      { type: 'pause', runId: 1 },
      { type: 'resume', runId: 1 },
    ]);
  });

  it('retries in a new worker after an initialization error (R38)', () => {
    const { host, button, worker } = render();

    worker.emit({
      type: 'failed',
      runId: 1,
      error: { code: 'wasm-fetch', message: 'The generator could not be downloaded.' },
    });
    TestBed.tick();
    expect(host.querySelector('[role="alert"]')?.textContent).toContain(
      'The generator could not be downloaded.',
    );

    button('Retry')?.click();
    TestBed.tick();

    expect(workers.created).toHaveLength(2);
    expect(host.querySelector('[role="alert"]')).toBeNull();
  });
});
