import { TestBed } from '@angular/core/testing';
import { DEFAULT_SETTINGS, type ProducerError, type ProducerStatus } from '@tradeweb/market-domain';
import { provideLanguage } from '@tradeweb/shared-ui';
import { ProducerPanel } from './producer-panel';

async function render(status: ProducerStatus, error: ProducerError | null = null) {
  TestBed.configureTestingModule({ providers: [provideLanguage()] });
  const fixture = TestBed.createComponent(ProducerPanel);
  const ref = fixture.componentRef;
  ref.setInput('status', status);
  ref.setInput('runId', 3);
  ref.setInput('settings', DEFAULT_SETTINGS);
  ref.setInput('totalUpdates', 12_345);
  ref.setInput('updatesPerSecond', 198);
  ref.setInput('error', error);
  await fixture.whenStable();
  const host = fixture.nativeElement as HTMLElement;
  const outputs = { pause: vi.fn(), resume: vi.fn(), retry: vi.fn() };
  fixture.componentInstance.pauseRequested.subscribe(outputs.pause);
  fixture.componentInstance.resumeRequested.subscribe(outputs.resume);
  fixture.componentInstance.retryRequested.subscribe(outputs.retry);
  const button = (name: string) =>
    [...host.querySelectorAll('button')].find((b) => b.textContent.trim() === name);
  return { host, outputs, button };
}

describe('ProducerPanel', () => {
  it.each([
    ['initializing', 'Producer Initializing · run 3'],
    ['running', 'Producer Running · run 3'],
    ['paused', 'Producer Paused · run 3'],
    ['error', 'Producer Error · run 3'],
  ] as const)('announces the %s status (R14)', async (status, text) => {
    const { host } = await render(status);

    expect(host.querySelector('[role="status"]')?.textContent.trim()).toBe(text);
  });

  it('shows the run settings and statistics', async () => {
    const { host } = await render('running');

    const stats = [...host.querySelectorAll('dl > div')].map((item) => [
      item.querySelector('dt')?.textContent,
      item.querySelector('dd')?.textContent,
    ]);
    expect(stats).toEqual([
      ['Instruments', '5'],
      ['Batch', '100 updates every 500 ms'],
      ['Nominal rate', '200 updates/s'],
      ['Measured rate', '198 updates/s'],
      ['Total updates', '12,345'],
    ]);
  });

  it('requests a pause while running (R13)', async () => {
    const { outputs, button } = await render('running');

    button('Pause')?.click();

    expect(outputs.pause).toHaveBeenCalledOnce();
    expect(outputs.resume).not.toHaveBeenCalled();
  });

  it('requests a resume while paused (R13)', async () => {
    const { outputs, button } = await render('paused');

    button('Resume')?.click();

    expect(outputs.resume).toHaveBeenCalledOnce();
    expect(outputs.pause).not.toHaveBeenCalled();
  });

  it('disables Pause until the producer has started', async () => {
    const { button } = await render('initializing');

    expect(button('Pause')?.disabled).toBe(true);
  });

  it('shows an error with a Retry action instead of Pause (R38)', async () => {
    const { host, outputs, button } = await render('error', {
      code: 'wasm-fetch',
      message: 'The generator could not be downloaded.',
    });

    expect(host.querySelector('[role="alert"] p')?.textContent).toBe(
      'The generator could not be downloaded.',
    );
    expect(button('Pause')).toBeUndefined();
    button('Retry')?.click();
    expect(outputs.retry).toHaveBeenCalledOnce();
  });
});
