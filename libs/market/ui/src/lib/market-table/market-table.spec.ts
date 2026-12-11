import { TestBed } from '@angular/core/testing';
import { emptyMetrics, type InstrumentMetrics } from '@tradeweb/market-domain';
import { MarketTable } from './market-table';

/** The worked example from the task: 10 @ $100 and 30 @ $102, bid $101.96 / ask $102, 600 / 400. */
const WORKED_EXAMPLE: InstrumentMetrics = {
  symbol: 'ALFA',
  lastPriceCents: 10_200,
  spreadCents: 4,
  volume: 40,
  vwapCents: 10_150,
  imbalance: 0.2,
};

async function render(instruments: readonly InstrumentMetrics[]) {
  const fixture = TestBed.createComponent(MarketTable);
  fixture.componentRef.setInput('caption', 'Live metrics');
  fixture.componentRef.setInput('instruments', instruments);
  await fixture.whenStable();
  const host = fixture.nativeElement as HTMLElement;
  const cells = (row: number) =>
    [...host.querySelectorAll(`tbody tr:nth-child(${row}) > *`)].map((cell) =>
      cell.textContent.trim(),
    );
  return { fixture, host, cells };
}

describe('MarketTable', () => {
  it('is a captioned table with column and row headers', async () => {
    const { host } = await render([WORKED_EXAMPLE]);

    const region = host.querySelector('[role="region"]');
    const caption = host.querySelector('caption');
    expect(caption?.textContent.trim()).toBe('Live metrics');
    expect(region?.getAttribute('aria-labelledby')).toBe(caption?.id);
    expect([...host.querySelectorAll('th[scope="col"]')].map((th) => th.textContent)).toEqual([
      'Instrument',
      'Last price',
      'Spread',
      'Volume',
      'VWAP',
      'Imbalance',
    ]);
    expect(host.querySelector('tbody th[scope="row"]')?.textContent).toBe('ALFA');
  });

  it('formats the worked example (R12, R16)', async () => {
    const { cells } = await render([WORKED_EXAMPLE]);

    expect(cells(1)).toEqual(['ALFA', '$102.00', '$0.04', '40', '$101.50', '+0.20']);
  });

  it('shows unavailable values and zero volume before any data (R10)', async () => {
    const { cells } = await render([emptyMetrics('BETA')]);

    expect(cells(1)).toEqual([
      'BETA',
      '—not available',
      '—not available',
      '0',
      '—not available',
      '—not available',
    ]);
  });

  it('keeps each row element when its values change', async () => {
    const { fixture, host } = await render([WORKED_EXAMPLE, emptyMetrics('BETA')]);
    const rowsBefore = [...host.querySelectorAll('tbody tr')];

    fixture.componentRef.setInput('instruments', [
      { ...WORKED_EXAMPLE, volume: 50 },
      { ...emptyMetrics('BETA'), volume: 5 },
    ]);
    await fixture.whenStable();

    expect([...host.querySelectorAll('tbody tr')]).toEqual(rowsBefore);
    expect(rowsBefore[0]?.children[3]?.textContent).toBe('50');
  });
});
