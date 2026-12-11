import { TestBed } from '@angular/core/testing';
import { Title } from '@angular/platform-browser';
import { provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import {
  FakeProducerWorkers,
  provideFakeProducerWorkers,
} from '@tradeweb/market-data-access/testing';
import { DASHBOARD_ROUTES } from './dashboard.routes';

describe('DASHBOARD_ROUTES', () => {
  it('shows the dashboard page with its own document title', async () => {
    TestBed.configureTestingModule({
      providers: [
        provideRouter(DASHBOARD_ROUTES),
        provideFakeProducerWorkers(new FakeProducerWorkers()),
      ],
    });

    const harness = await RouterTestingHarness.create('/');

    expect(harness.routeNativeElement?.querySelector('h1')?.textContent).toBe('Market dashboard');
    expect(TestBed.inject(Title).getTitle()).toBe('Market dashboard · TradeWeb');
  });
});
