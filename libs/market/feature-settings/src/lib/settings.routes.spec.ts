import { TestBed } from '@angular/core/testing';
import { Title } from '@angular/platform-browser';
import { provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { provideLanguage } from '@tradeweb/shared-ui';
import {
  FakeProducerWorkers,
  provideFakeProducerWorkers,
} from '@tradeweb/market-data-access/testing';
import { SETTINGS_ROUTES } from './settings.routes';

describe('SETTINGS_ROUTES', () => {
  it('shows the settings page with its own document title', async () => {
    TestBed.configureTestingModule({
      providers: [
        provideLanguage(),
        provideRouter(SETTINGS_ROUTES),
        provideFakeProducerWorkers(new FakeProducerWorkers()),
      ],
    });

    const harness = await RouterTestingHarness.create('/');

    expect(harness.routeNativeElement?.querySelector('h1')?.textContent).toBe('Producer settings');
    expect(TestBed.inject(Title).getTitle()).toBe('Producer settings · TradeWeb');
  });
});
