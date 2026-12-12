import { signal, type WritableSignal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { emptySnapshot, type MarketSnapshot } from '@tradeweb/market-domain';
import { ColorScheme, type ColorSchemeName, Language, provideLanguage } from '@tradeweb/shared-ui';
import { MARKET_CHART_FACTORY, type MarketChart, MarketCharts } from './market-charts';

function snapshot(totalUpdates: number): MarketSnapshot {
  return {
    totalUpdates,
    updatesPerSecond: 20_000,
    instruments: ['ALFA', 'BETA'].map((symbol, index) => ({
      symbol,
      lastPriceCents: 10_000 + totalUpdates + index,
      vwapCents: 10_000,
      volume: totalUpdates * 10,
      spreadCents: 2,
      imbalance: index === 0 ? -0.8 : 0.2,
    })),
  };
}

describe('MarketCharts', () => {
  const charts: (MarketChart & {
    update: ReturnType<typeof vi.fn>;
    destroy: ReturnType<typeof vi.fn>;
  })[] = [];
  let rendered: WritableSignal<ColorSchemeName>;

  function render() {
    TestBed.configureTestingModule({
      providers: [
        provideLanguage(),
        {
          provide: ColorScheme,
          useValue: { rendered: rendered.asReadonly() } satisfies Pick<ColorScheme, 'rendered'>,
        },
        {
          provide: MARKET_CHART_FACTORY,
          useValue: (_canvas: HTMLCanvasElement, config: { data: MarketChart['data'] }) => {
            const chart = { data: config.data, update: vi.fn(), destroy: vi.fn() };
            charts.push(chart);
            return chart;
          },
        },
      ],
    });
    const fixture = TestBed.createComponent(MarketCharts);
    fixture.componentRef.setInput('runId', 1);
    fixture.componentRef.setInput('snapshot', emptySnapshot(2));
    TestBed.tick();
    const update = (value: MarketSnapshot) => {
      fixture.componentRef.setInput('snapshot', value);
      TestBed.tick();
    };
    const host = fixture.nativeElement as HTMLElement;
    return { fixture, update, host };
  }

  beforeEach(() => {
    vi.useFakeTimers();
    charts.length = 0;
    rendered = signal('dark');
  });

  afterEach(() => {
    TestBed.resetTestingModule();
    localStorage.removeItem('tw-language');
    vi.useRealTimers();
  });

  it('shows unavailable prices and no invented history before data (R10)', () => {
    const { host } = render();

    expect(host.querySelector('canvas')?.getAttribute('aria-label')).toContain('Not available');
    expect(charts[0]!.data.datasets[0]!.data).toEqual([]);
    expect(charts[1]!.data.datasets[0]!.data).toEqual([]);
  });

  it('conflates chart updates to five draws per second but keeps the trailing snapshot (R37)', () => {
    const { update, host } = render();
    for (let count = 1; count <= 20; count++) update(snapshot(count));
    expect(charts[0]!.update).toHaveBeenCalledTimes(1);

    vi.advanceTimersByTime(200);

    expect(charts[0]!.update).toHaveBeenCalledTimes(2);
    expect(charts[0]!.data.datasets[0]!.data).toEqual([{ x: 20, y: 10_020 }]);
    expect(charts[0]!.data.datasets[1]!.data).toEqual([{ x: 20, y: 10_000 }]);
    expect(charts[1]!.data.datasets[0]!.data).toEqual([
      { x: 0, y: -0.8 },
      { x: 1, y: 0.2 },
    ]);
    expect(host.querySelector('canvas')?.getAttribute('aria-label')).toContain('$100.20');
  });

  it('keeps only the latest 120 sampled prices, not an unbounded event history (R35)', () => {
    const { update } = render();
    for (let count = 1; count <= 125; count++) {
      update(snapshot(count));
      vi.advanceTimersByTime(200);
    }

    const points = charts[0]!.data.datasets[0]!.data;
    expect(points).toHaveLength(120);
    expect(points[0]).toEqual({ x: 6, y: 10_006 });
    expect(points.at(-1)).toEqual({ x: 125, y: 10_125 });
  });

  it('clears history and queued old data when the run changes (R21, R26)', () => {
    const { fixture, update } = render();
    update(snapshot(1));
    vi.advanceTimersByTime(200);
    update(snapshot(2));

    fixture.componentRef.setInput('runId', 2);
    update(emptySnapshot(2));
    vi.advanceTimersByTime(200);

    expect(charts[0]!.data.datasets[0]!.data).toEqual([]);
    expect(charts[0]!.data.datasets[1]!.data).toEqual([]);
  });

  it('starts fresh for the selected instrument and falls back when it leaves the run', () => {
    const { update, host } = render();
    update(snapshot(1));
    vi.advanceTimersByTime(200);
    const select = host.querySelector('select')!;
    select.value = 'BETA';
    select.dispatchEvent(new Event('change'));
    TestBed.tick();

    expect(charts[0]!.data.datasets[0]!.data).toEqual([{ x: 1, y: 10_002 }]);
    expect(host.querySelector('canvas')?.getAttribute('aria-label')).toContain('for BETA');

    update(emptySnapshot(1));
    expect(select.value).toBe('ALFA');
    expect(charts[0]!.data.datasets[0]!.data).toEqual([]);
  });

  it('does not duplicate a sample when only the snapshot object identity changes', () => {
    const { update } = render();
    update(snapshot(1));
    vi.advanceTimersByTime(200);
    update(snapshot(1));
    vi.advanceTimersByTime(200);

    expect(charts[0]!.data.datasets[0]!.data).toHaveLength(1);
  });

  it('repaints both charts for a new colour scheme without losing the sampled history', () => {
    const { update } = render();
    update(snapshot(1));
    vi.advanceTimersByTime(200);
    update(snapshot(2));

    rendered.set('light');
    TestBed.tick();

    expect(charts).toHaveLength(4);
    expect(charts[0]!.destroy).toHaveBeenCalledExactlyOnceWith();
    expect(charts[1]!.destroy).toHaveBeenCalledExactlyOnceWith();
    expect(charts[2]!.data.datasets[0]!.data).toEqual([
      { x: 1, y: 10_001 },
      { x: 2, y: 10_002 },
    ]);
    expect(charts[3]!.data.datasets[0]!.data).toEqual([
      { x: 0, y: -0.8 },
      { x: 1, y: 0.2 },
    ]);
    expect(charts[3]!.update).toHaveBeenCalledExactlyOnceWith('none');

    vi.advanceTimersByTime(200);
    expect(charts[2]!.update).toHaveBeenCalledTimes(1);
  });

  it('relabels the plots and formats prices without resetting sampled history', () => {
    const { update, host } = render();
    update(snapshot(1));
    vi.advanceTimersByTime(200);
    update(snapshot(2));
    TestBed.inject(Language).select('ru-RU');
    TestBed.tick();
    expect(host.querySelector('canvas')?.getAttribute('aria-label')).toContain('История цен ALFA');
    expect(host.querySelector('canvas')?.getAttribute('aria-label')).toContain('100,02');
    expect(charts[2]!.data.datasets[0]!.label).toBe('Цена сделки');
    expect(charts[2]!.data.datasets[0]!.data).toHaveLength(2);
    expect(charts[3]!.data.datasets[0]!.label).toBe('Дисбаланс заявок');
  });

  it('destroys both charts and cancels a queued draw on navigation (R39)', () => {
    const { fixture, update } = render();
    update(snapshot(1));
    const draws = charts[0]!.update.mock.calls.length;

    fixture.destroy();
    vi.advanceTimersByTime(200);

    expect(charts[0]!.destroy).toHaveBeenCalledExactlyOnceWith();
    expect(charts[1]!.destroy).toHaveBeenCalledExactlyOnceWith();
    expect(charts[0]!.update).toHaveBeenCalledTimes(draws);
    rendered.set('light');
    TestBed.tick();
    expect(charts).toHaveLength(2);
  });
});
