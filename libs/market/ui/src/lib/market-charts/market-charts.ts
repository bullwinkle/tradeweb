import {
  afterRenderEffect,
  Component,
  computed,
  DestroyRef,
  ElementRef,
  inject,
  InjectionToken,
  input,
  linkedSignal,
  viewChild,
} from '@angular/core';
import type { MarketSnapshot } from '@tradeweb/market-domain';
import {
  BarController,
  BarElement,
  CategoryScale,
  Chart,
  type ChartConfiguration,
  type ChartData,
  Filler,
  LineController,
  LineElement,
  LinearScale,
  type Point,
  PointElement,
  Tooltip,
} from 'chart.js';
import { formatCents } from '../format';

type PlotKind = 'line' | 'bar';
type PlotConfig = ChartConfiguration<PlotKind, Point[]>;

/** Canvas boundary: tests provide a recording chart without a browser's drawing context. */
export interface MarketChart {
  data: ChartData<PlotKind, Point[]>;
  update(mode: 'none'): void;
  destroy(): void;
}

export const MARKET_CHART_FACTORY = new InjectionToken<
  (canvas: HTMLCanvasElement, config: PlotConfig) => MarketChart
>('MARKET_CHART_FACTORY', {
  factory: () => (canvas, config) => {
    Chart.register(
      LineController,
      LineElement,
      PointElement,
      BarController,
      BarElement,
      CategoryScale,
      LinearScale,
      Filler,
      Tooltip,
    );
    return new Chart<PlotKind, Point[]>(canvas, config);
  },
});

const REFRESH_MS = 200;
const MAX_SAMPLES = 120;

interface PendingDraw {
  readonly snapshot: MarketSnapshot;
  readonly symbol: string;
}

@Component({
  selector: 'tw-market-charts',
  imports: [],
  templateUrl: './market-charts.html',
  styleUrl: './market-charts.css',
})
export class MarketCharts {
  readonly snapshot = input.required<MarketSnapshot>();
  readonly runId = input.required<number>();
  readonly #createChart = inject(MARKET_CHART_FACTORY);
  readonly #host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly priceCanvas = viewChild.required<ElementRef<HTMLCanvasElement>>('priceCanvas');
  private readonly bookCanvas = viewChild.required<ElementRef<HTMLCanvasElement>>('bookCanvas');

  protected readonly symbol = linkedSignal<MarketSnapshot['instruments'], string>({
    source: () => this.snapshot().instruments,
    computation: (rows, previous) =>
      rows.find((row) => row.symbol === previous?.value)?.symbol ?? rows[0]?.symbol ?? '',
  });
  protected readonly selected = computed(() =>
    this.snapshot().instruments.find((row) => row.symbol === this.symbol()),
  );
  protected readonly price = computed(() => {
    const cents = this.selected()?.lastPriceCents ?? null;
    return cents === null ? 'Not available' : formatCents(cents);
  });
  protected readonly vwap = computed(() => {
    const cents = this.selected()?.vwapCents ?? null;
    return cents === null ? 'Not available' : formatCents(cents);
  });
  protected readonly priceDescription = computed(
    () =>
      `Price history for ${this.symbol()}. Last price ${this.price()}; run VWAP ${this.vwap()}. Up to 120 sampled snapshots, not every trade.`,
  );

  #priceChart: MarketChart | null = null;
  #bookChart: MarketChart | null = null;
  #pending: PendingDraw | null = null;
  #timer: ReturnType<typeof setTimeout> | null = null;
  #drawnAt = -Infinity;
  #activeRun = 0;
  #activeSymbol = '';
  #lastUpdate = -1;
  readonly #prices: Point[] = [];
  readonly #vwaps: Point[] = [];
  #positive = '';
  #negative = '';

  constructor() {
    afterRenderEffect(() => {
      const snapshot = this.snapshot();
      const symbol = this.symbol();
      const runId = this.runId();
      if (this.#priceChart === null) {
        this.#initialize();
      }
      if (runId !== this.#activeRun || symbol !== this.#activeSymbol) {
        this.#cancel();
        this.#activeRun = runId;
        this.#activeSymbol = symbol;
        this.#prices.length = 0;
        this.#vwaps.length = 0;
        this.#lastUpdate = -1;
        this.#drawnAt = -Infinity;
      }
      this.#pending = { snapshot, symbol };
      if (this.#timer !== null) return;
      const delay = REFRESH_MS - (performance.now() - this.#drawnAt);
      if (delay <= 0) {
        this.#draw();
      } else {
        // A trailing draw keeps the final snapshot even if generation is paused in this window.
        this.#timer = setTimeout(() => {
          this.#timer = null;
          this.#draw();
        }, delay);
      }
    });
    inject(DestroyRef).onDestroy(() => {
      this.#cancel();
      this.#priceChart?.destroy();
      this.#bookChart?.destroy();
    });
  }

  #initialize(): void {
    const style = getComputedStyle(this.#host.nativeElement);
    const color = (token: string) => style.getPropertyValue(token).trim();
    this.#positive = color('--tw-chart-positive');
    this.#negative = color('--tw-chart-negative');
    const muted = color('--tw-chart-muted');
    const grid = color('--tw-chart-grid');
    const common: PlotConfig['options'] = {
      responsive: true,
      maintainAspectRatio: false,
      animation: false,
      parsing: false,
      normalized: true,
      color: muted,
      font: { family: style.fontFamily },
      interaction: { intersect: false, mode: 'nearest' },
      plugins: { legend: { display: false } },
    };
    this.#priceChart = this.#createChart(this.priceCanvas().nativeElement, {
      type: 'line',
      data: {
        datasets: [
          {
            label: 'Last price',
            data: this.#prices,
            borderColor: this.#positive,
            backgroundColor: color('--tw-chart-fill'),
            fill: true,
            pointRadius: 0,
            borderWidth: 2,
          },
          {
            label: 'Run VWAP',
            data: this.#vwaps,
            borderColor: color('--tw-chart-reference'),
            pointRadius: 0,
            borderWidth: 2,
            borderDash: [4, 4],
          },
        ],
      },
      options: {
        ...common,
        scales: {
          x: {
            type: 'linear',
            grid: { display: false },
            ticks: { color: muted, maxTicksLimit: 5, maxRotation: 0 },
          },
          y: {
            grid: { color: grid },
            ticks: {
              color: muted,
              maxTicksLimit: 4,
              callback: (value) => formatCents(Number(value)),
            },
          },
        },
        plugins: {
          tooltip: {
            callbacks: {
              label: (context) =>
                `${context.dataset.label}: ${context.parsed.y === null ? 'Not available' : formatCents(context.parsed.y)}`,
            },
          },
        },
      },
    });
    this.#bookChart = this.#createChart(this.bookCanvas().nativeElement, {
      type: 'bar',
      data: { labels: [], datasets: [{ label: 'Book imbalance', data: [], borderRadius: 3 }] },
      options: {
        ...common,
        scales: {
          x: {
            type: 'category',
            grid: { display: false },
            ticks: { color: muted, maxTicksLimit: 8, maxRotation: 0 },
          },
          y: { min: -1, max: 1, grid: { color: grid }, ticks: { color: muted, stepSize: 1 } },
        },
      },
    });
  }

  #draw(): void {
    const pending = this.#pending;
    if (pending === null || this.#priceChart === null || this.#bookChart === null) return;
    const { snapshot, symbol } = pending;
    this.#pending = null;
    this.#drawnAt = performance.now();
    const row = snapshot.instruments.find((instrument) => instrument.symbol === symbol);
    const price = row?.lastPriceCents ?? null;
    const vwap = row?.vwapCents ?? null;
    if (snapshot.totalUpdates !== this.#lastUpdate && price !== null && vwap !== null) {
      this.#prices.push({ x: snapshot.totalUpdates, y: price });
      this.#vwaps.push({ x: snapshot.totalUpdates, y: vwap });
      if (this.#prices.length > MAX_SAMPLES) {
        this.#prices.shift();
        this.#vwaps.shift();
      }
      this.#lastUpdate = snapshot.totalUpdates;
    }
    const book = snapshot.instruments.flatMap((instrument, index) =>
      instrument.imbalance === null ? [] : [{ x: index, y: instrument.imbalance }],
    );
    this.#bookChart.data.labels = snapshot.instruments.map((instrument) => instrument.symbol);
    this.#bookChart.data.datasets = [
      {
        label: 'Book imbalance',
        data: book,
        backgroundColor: book.map((point) => (point.y >= 0 ? this.#positive : this.#negative)),
        borderRadius: 3,
      },
    ];
    this.#priceChart.update('none');
    this.#bookChart.update('none');
  }

  #cancel(): void {
    if (this.#timer !== null) clearTimeout(this.#timer);
    this.#timer = null;
    this.#pending = null;
  }
}
