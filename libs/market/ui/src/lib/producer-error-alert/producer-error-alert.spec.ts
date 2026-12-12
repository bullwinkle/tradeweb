import { TestBed } from '@angular/core/testing';
import type { ProducerError } from '@tradeweb/market-domain';
import { provideLanguage } from '@tradeweb/shared-ui';
import { ProducerErrorAlert } from './producer-error-alert';

describe('ProducerErrorAlert', () => {
  it('announces the failure and requests a retry (R38)', () => {
    TestBed.configureTestingModule({ providers: [provideLanguage()] });
    const fixture = TestBed.createComponent(ProducerErrorAlert);
    const error: ProducerError = {
      code: 'wasm-fetch',
      message: 'The market data module could not be downloaded (HTTP 404).',
    };
    fixture.componentRef.setInput('error', error);
    const retry = vi.fn();
    fixture.componentInstance.retryRequested.subscribe(retry);
    TestBed.tick();
    const host = fixture.nativeElement as HTMLElement;

    host.querySelector('button')?.click();

    expect(host.getAttribute('role')).toBe('alert');
    expect(host.querySelector('p')?.textContent).toBe(error.message);
    expect(retry).toHaveBeenCalledOnce();
  });
});
