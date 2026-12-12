import { TestBed } from '@angular/core/testing';
import { Title } from '@angular/platform-browser';
import { provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { provideLanguage } from '@tradeweb/shared-ui';
import {
  FakeProducerWorkers,
  provideFakeProducerWorkers,
} from '@tradeweb/market-data-access/testing';
import { DASHBOARD_ROUTES } from './dashboard.routes';
import { MARKET_CHART_FACTORY, type MarketChart } from '@tradeweb/market-ui';

describe('DASHBOARD_ROUTES', () => {
  it('shows the dashboard page with its own document title', async () => {
    TestBed.configureTestingModule({
      providers: [
        provideLanguage(),
        {
          provide: MARKET_CHART_FACTORY,
          useValue: (_canvas: HTMLCanvasElement, { data }: { data: MarketChart['data'] }) => ({
            data,
            update: vi.fn(),
            destroy: vi.fn(),
          }),
        },
        provideRouter(DASHBOARD_ROUTES),
        provideFakeProducerWorkers(new FakeProducerWorkers()),
      ],
    });

    const harness = await RouterTestingHarness.create('/');

    expect(harness.routeNativeElement?.querySelector('h1')?.textContent).toBe('Market dashboard');
    expect(TestBed.inject(Title).getTitle()).toBe('Market dashboard · TradeWeb');
  });
});
