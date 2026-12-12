import { TestBed } from '@angular/core/testing';
import { MarketProducer } from '@tradeweb/market-data-access';
import {
  FAKE_SEED,
  FakeProducerWorkers,
  provideFakeProducerWorkers,
} from '@tradeweb/market-data-access/testing';
import { DEFAULT_SETTINGS, type MarketSnapshot } from '@tradeweb/market-domain';
import { provideLanguage } from '@tradeweb/shared-ui';
import { SettingsPage } from './settings-page';

const RUN_1_SNAPSHOT: MarketSnapshot = {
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

describe('SettingsPage', () => {
  let workers: FakeProducerWorkers;

  function render() {
    TestBed.configureTestingModule({
      providers: [provideLanguage(), provideFakeProducerWorkers(workers)],
    });
    const fixture = TestBed.createComponent(SettingsPage);
    TestBed.tick();
    const host = fixture.nativeElement as HTMLElement;
    const producer = TestBed.inject(MarketProducer);
    const input = (label: string) => {
      const id = [...host.querySelectorAll('label')]
        .find((l) => l.textContent.trim() === label)
        ?.getAttribute('for');
      const element = id === undefined ? null : host.querySelector<HTMLInputElement>(`#${id}`);
      if (element === null) {
        throw new Error(`No input labelled "${label}"`);
      }
      return element;
    };
    const type = (label: string, value: string) => {
      const element = input(label);
      element.value = value;
      element.dispatchEvent(new Event('input'));
      element.dispatchEvent(new Event('blur'));
      TestBed.tick();
    };
    const click = (name: string) => {
      [...host.querySelectorAll('button')].find((b) => b.textContent.trim() === name)?.click();
      TestBed.tick();
    };
    const text = (selector: string) =>
      host.querySelector(selector)?.textContent.replaceAll(/\s+/g, ' ').trim();
    const errors = () =>
      [...host.querySelectorAll('.error')]
        .map((error) => error.textContent.trim())
        .filter((message) => message !== '');
    return { host, producer, input, type, click, text, errors, worker: workers.latest };
  }

  beforeEach(() => {
    vi.useFakeTimers();
    workers = new FakeProducerWorkers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('starts from the active run with the domain limits on each input (R17, R19, R23)', () => {
    const { input, text } = render();

    expect(text('.active')).toBe(
      'Active run 1 (initializing): 5 instruments, 100 updates every 500 ms.',
    );
    expect(
      ['Instrument count', 'Updates per batch', 'Batch interval (ms)'].map((label) => {
        const element = input(label);
        return [element.value, element.min, element.max, element.required];
      }),
    ).toEqual([
      ['5', '1', '50', true],
      ['100', '1', '1000', true],
      ['500', '50', '2000', true],
    ]);
    expect(text('.rate')).toBe('Nominal rate: 200 updates/s across all instruments');
  });

  it('does not touch the producer while editing (R20)', () => {
    const { type, worker, text, producer } = render();

    type('Instrument count', '3');
    type('Batch interval (ms)', '1000');

    expect(worker.commands.map((command) => command.type)).toEqual(['start']);
    expect(producer.settings().instrumentCount).toBe(5);
    expect(text('.rate')).toBe('Nominal rate: 100 updates/s across all instruments');
  });

  it('shows an accessible inline error once a field is left (R17)', () => {
    const { host, input, type, errors, text } = render();
    const field = input('Updates per batch');

    field.value = '1001';
    field.dispatchEvent(new Event('input'));
    TestBed.tick();
    expect(errors()).toEqual([]);

    type('Updates per batch', '1001');

    const errorId = field.getAttribute('aria-describedby')?.split(' ')[1] ?? '';
    expect(field.getAttribute('aria-invalid')).toBe('true');
    expect(errors()).toEqual(['Error: Enter 1,000 or less.']);
    expect(text(`#${errorId}`)).toBe('Error: Enter 1,000 or less.');
    expect(host.querySelector('.rate tw-not-available')).not.toBeNull();
  });

  it('explains an empty value (R18)', () => {
    const { type, errors } = render();

    type('Instrument count', '');

    expect(errors()).toEqual(['Error: Enter a whole number from 1 to 50.']);
  });

  it('refuses to apply an invalid form and focuses the first invalid field (R17, R20)', () => {
    const { input, type, click, errors, worker } = render();
    type('Batch interval (ms)', '20.5');
    type('Instrument count', '0');

    click('Apply');

    expect(worker.commands.map((command) => command.type)).toEqual(['start']);
    expect(errors()).toEqual([
      'Error: Enter 1 or more.',
      'Error: Enter a whole number, without decimals.',
    ]);
    expect(document.activeElement).toBe(input('Instrument count'));
  });

  it('applies a new run that resets values and totals and resumes a paused producer (R21, R22)', () => {
    const { type, click, worker, producer, text, input } = render();
    worker.emit({ type: 'started', runId: 1 });
    worker.emit({ type: 'snapshot', runId: 1, snapshot: RUN_1_SNAPSHOT });
    vi.advanceTimersToNextFrame();
    producer.pause();
    type('Instrument count', '3');

    click('Apply');

    expect(worker.commands.at(-1)).toEqual({
      type: 'start',
      runId: 2,
      settings: { instrumentCount: 3, updatesPerBatch: 100, batchIntervalMs: 500 },
      seed: FAKE_SEED,
    });
    expect(producer.snapshot().totalUpdates).toBe(0);
    expect(producer.snapshot().instruments.map((row) => row.volume)).toEqual([0, 0, 0]);
    worker.emit({ type: 'started', runId: 2 });
    expect(producer.status()).toBe('running');
    expect(text('[role="status"]')).toBe('Run 2 started: 3 instruments, 100 updates every 500 ms.');
    expect(input('Instrument count').getAttribute('aria-invalid')).toBe('false');
  });

  it('rejects late results from the replaced run (R26)', () => {
    const { type, click, worker, producer } = render();
    type('Instrument count', '3');
    click('Apply');

    worker.emit({ type: 'snapshot', runId: 1, snapshot: RUN_1_SNAPSHOT });
    vi.advanceTimersToNextFrame();

    expect(producer.snapshot().totalUpdates).toBe(0);
  });

  it('shows a producer failure with a Retry that keeps the draft (R38)', () => {
    const { host, type, click, text, input, worker } = render();
    type('Instrument count', '9');

    worker.crash('out of memory');
    TestBed.tick();

    expect(text('.active')).toMatch(/^Active run 1 \(error\)/);
    expect(text('[role="alert"] p')).toBe('The producer worker stopped: out of memory');
    click('Retry');
    expect(workers.created).toHaveLength(2);
    expect(workers.latest.commands).toEqual([
      { type: 'start', runId: 2, settings: DEFAULT_SETTINGS, seed: FAKE_SEED },
    ]);
    expect(host.querySelector('[role="alert"]')).toBeNull();
    expect(input('Instrument count').value).toBe('9');
  });

  it('discards edits or restores the defaults without applying (R17, R20)', () => {
    const { producer, input, type, click, worker, errors } = render();
    producer.apply({ instrumentCount: 7, updatesPerBatch: 10, batchIntervalMs: 50 });
    TestBed.tick();
    expect(input('Instrument count').value).toBe('7');

    type('Instrument count', '99');
    click('Discard changes');
    expect([input('Instrument count').value, errors()]).toEqual(['7', []]);

    click('Restore defaults');
    expect(
      ['Instrument count', 'Updates per batch', 'Batch interval (ms)'].map(
        (label) => input(label).value,
      ),
    ).toEqual(['5', '100', '500']);
    expect(worker.commands.map((command) => command.type)).toEqual(['start', 'start']);
  });
});
