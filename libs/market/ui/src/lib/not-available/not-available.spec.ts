import { TestBed } from '@angular/core/testing';
import { provideLanguage } from '@tradeweb/shared-ui';
import { NotAvailable } from './not-available';

describe('NotAvailable', () => {
  it('shows a dash and gives screen readers the words instead', async () => {
    TestBed.configureTestingModule({ providers: [provideLanguage()] });
    const fixture = TestBed.createComponent(NotAvailable);
    await fixture.whenStable();
    const host = fixture.nativeElement as HTMLElement;

    expect(host.textContent).toBe('—not available');
    expect(host.querySelector('[aria-hidden="true"]')?.textContent).toBe('—');
  });
});
