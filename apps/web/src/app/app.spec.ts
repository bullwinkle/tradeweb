import { TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';
import { MarketProducer } from '@tradeweb/market-data-access';
import {
  FakeProducerWorkers,
  provideFakeProducerWorkers,
} from '@tradeweb/market-data-access/testing';
import { App } from './app';
import { appConfig } from './app.config';
import { MARKET_CHART_FACTORY, type MarketChart } from '@tradeweb/market-ui';

describe('App', () => {
  let workers: FakeProducerWorkers;

  async function bootstrap(url: string) {
    TestBed.configureTestingModule({
      providers: [
        ...appConfig.providers,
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
    const fixture = TestBed.createComponent(App);
    const router = TestBed.inject(Router);
    const host = fixture.nativeElement as HTMLElement;
    const navigate = async (target: string) => {
      await router.navigateByUrl(target);
      await fixture.whenStable();
    };
    await navigate(url);
    return { host, router, navigate, producer: TestBed.inject(MarketProducer) };
  }

  beforeEach(() => {
    workers = new FakeProducerWorkers();
  });

  it('opens the dashboard by default', async () => {
    const { host, router } = await bootstrap('/');

    expect(router.url).toBe('/dashboard');
    expect(host.querySelector('main h1')?.textContent).toBe('Market dashboard');
    expect(host.querySelector('a[aria-current="page"]')?.textContent).toBe('Dashboard');
  });

  it('starts the producer on a deep link to the settings page (R23)', async () => {
    const { host } = await bootstrap('/settings');

    expect(host.querySelector('main h1')?.textContent).toBe('Producer settings');
    expect(host.querySelector('a[aria-current="page"]')?.textContent).toBe('Settings');
    expect(workers.created).toHaveLength(1);
    expect(workers.latest.commands).toEqual([expect.objectContaining({ type: 'start', runId: 1 })]);
  });

  it('keeps one producer and its paused run across navigation (R24, R25)', async () => {
    const { navigate, producer } = await bootstrap('/dashboard');
    workers.latest.emit({ type: 'started', runId: 1 });
    producer.pause();

    await navigate('/settings');
    await navigate('/dashboard');
    await navigate('/settings');

    expect(workers.created).toHaveLength(1);
    expect(workers.latest.terminated).toBe(false);
    expect(producer.runId()).toBe(1);
    expect(producer.status()).toBe('paused');
  });

  it('redirects unknown URLs to the dashboard', async () => {
    const { router } = await bootstrap('/nowhere');

    expect(router.url).toBe('/dashboard');
  });
});
