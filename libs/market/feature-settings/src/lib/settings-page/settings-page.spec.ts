import { TestBed } from '@angular/core/testing';
import {
  FakeProducerWorkers,
  provideFakeProducerWorkers,
} from '@tradeweb/market-data-access/testing';
import { SettingsPage } from './settings-page';

describe('SettingsPage', () => {
  it('shows the settings of the active run', async () => {
    TestBed.configureTestingModule({
      providers: provideFakeProducerWorkers(new FakeProducerWorkers()),
    });
    const fixture = TestBed.createComponent(SettingsPage);
    await fixture.whenStable();

    expect((fixture.nativeElement as HTMLElement).querySelector('p')?.textContent).toMatch(
      /Run 1: 5 instruments,\s+100 updates every\s+500 ms\./,
    );
  });
});
