import { describe, expect, it } from 'vitest';
import {
  checkPrice,
  checkShares,
  impliedUnits,
  positionsAt,
  sharesToUnits,
  tradeCashSen,
  unitsHeldAt,
  unitsToShares,
  unitsValueSen,
  validateLedger,
  type Stock,
  type Trade,
} from './ledger';
import { importedProvider, mergeSeries, noPrices, parsePriceCsv, type PriceProvider } from './prices';
import { buildSeries, dailyReturns, seriesDrawdown, seriesVolatility, summarizeRange } from './valuation';
import { basisLabel, buildView } from './model';
import { buildWarnings } from './warnings';
import { DEMO_END, DEMO_STOCKS, DEMO_TRADES, demoProvider } from './demo';
import { clearAllStored, loadData, parseStored, saveData, STORAGE_KEY, STORAGE_KEY_V1, emptyData } from './storage';
import { searchCatalogue } from './catalogue';
import { formatPct } from './format';
import { formatRM } from './money';

const A: Stock = { id: 'a', name: 'Alpha', code: 'ALP', source: 'manual' };
const B: Stock = { id: 'b', name: 'Beta', code: 'BET', source: 'manual' };
let n = 0;
const buy = (stockId: string, date: string, shares: string, price: string, feesSen = 0): Trade => ({ id: `t${n++}`, stockId, date, kind: 'buy', shares, price, feesSen });
const sell = (stockId: string, date: string, shares: string, price: string, feesSen = 0): Trade => ({ id: `t${n++}`, stockId, date, kind: 'sell', shares, price, feesSen });
const prices = (map: Record<string, Record<string, string>>): PriceProvider => ({
  mode: 'imported',
  label: 'test prices',
  closes: (s) => (map[s.id] ? new Map(Object.entries(map[s.id])) : undefined),
});

describe('required verification cases', () => {
  it('100 shares at RM2.00 cost RM200; at a RM2.10 close: value RM210, unrealised +RM10 (+5%)', () => {
    const trades = [buy('a', '2026-11-02', '100', '2.00')];
    expect(formatRM(tradeCashSen(trades[0]))).toBe('RM200.00');
    const v = buildView([A], trades, prices({ a: { '2026-11-02': '2.10' } }));
    expect(v.basis).toBe('value');
    expect(formatRM(v.totalValueSen!)).toBe('RM210.00');
    expect(v.holdings[0].unrealisedSen).toBe(1000);
    expect(formatPct(v.holdings[0].unrealisedPct!)).toBe('5%');
    const s = summarizeRange(v.series.points, true)!;
    expect(s.gainSen).toBe(1000);
    expect(s.twr).toBeCloseTo(0.05, 12);
  });

  it('a purchase that doubles the shares at an unchanged price doubles value with no market gain', () => {
    const trades = [buy('a', '2026-11-02', '100', '2.00'), buy('a', '2026-11-03', '100', '2.00')];
    const { points } = buildSeries([A], trades, prices({ a: { '2026-11-02': '2.00', '2026-11-03': '2.00' } }));
    expect(points.map((p) => p.valueSen)).toEqual([20_000, 40_000]);
    expect(points[1].flowSen).toBe(20_000);
    expect(dailyReturns(points)[1]).toBe(0);
    const s = summarizeRange(points, false)!;
    expect(s.gainSen).toBe(0);
    expect(s.twr).toBe(0);
  });

  it('a stock contributes zero before its purchase date', () => {
    const trades = [buy('a', '2026-11-02', '10', '1'), buy('b', '2026-11-04', '10', '5')];
    const p = prices({ a: { '2026-11-02': '1', '2026-11-03': '1', '2026-11-04': '1' }, b: { '2026-11-03': '5', '2026-11-04': '5' } });
    const { points } = buildSeries([A, B], trades, p);
    expect(points.map((x) => [x.date, x.valueSen])).toEqual([
      ['2026-11-02', 1000],
      ['2026-11-03', 1000],
      ['2026-11-04', 6000],
    ]);
  });

  it('editing a purchase date moves the value to the new date; a sale updates later days only', () => {
    const p = prices({ a: { '2026-11-02': '1', '2026-11-03': '1', '2026-11-04': '1' } });
    const t = buy('a', '2026-11-02', '10', '1');
    const moved = { ...t, date: '2026-11-03' };
    expect(buildSeries([A], [moved], p).points.map((x) => x.date)).toEqual(['2026-11-03', '2026-11-04']);
    const withSale = [t, sell('a', '2026-11-03', '4', '1')];
    expect(buildSeries([A], withSale, p).points.map((x) => x.valueSen)).toEqual([1000, 600, 600]);
  });
});

describe('ledger', () => {
  it('average cost: partial sale removes proportional cost and realises the rest', () => {
    const trades = [buy('a', '2026-01-02', '100', '2.00', 500), buy('a', '2026-02-02', '100', '3.00', 500), sell('a', '2026-03-02', '50', '4.00', 300)];
    const p = positionsAt(trades).positions.get('a')!;
    // cost 205 + 305 = 510 for 200 shares; selling 50 removes 127.50
    expect(p.units).toBe(sharesToUnits('150'));
    expect(p.costSen).toBe(38_250);
    expect(p.realisedSen).toBe(20_000 - 300 - 12_750);
    expect(p.boughtSen).toBe(51_000);
    expect(p.soldSen).toBe(19_700);
  });

  it('cannot sell more than held at that date, including after an edit', () => {
    const b1 = buy('a', '2026-01-10', '100', '1');
    expect(validateLedger([b1, sell('a', '2026-01-09', '10', '1')])[0].message).toBe('Sells 10 shares on 9 Jan 2026 but only 0 were held then.');
    expect(validateLedger([b1, sell('a', '2026-01-11', '100', '1')])).toEqual([]);
    expect(validateLedger([b1, sell('a', '2026-01-11', '100.0001', '1')])).toHaveLength(1);
    expect(unitsHeldAt([b1], 'a', '2026-01-10')).toBe(sharesToUnits('100'));
  });

  it('splits keep value consistent: 2-for-1 doubles shares, cost basis unchanged', () => {
    const trades: Trade[] = [buy('a', '2026-01-02', '100', '4.00'), { id: 'sp', stockId: 'a', date: '2026-01-05', kind: 'split', ratioNew: 2, ratioOld: 1 }];
    const pos = positionsAt(trades).positions.get('a')!;
    expect(unitsToShares(pos.units)).toBe('200');
    expect(pos.costSen).toBe(40_000);
    const { points } = buildSeries([A], trades, prices({ a: { '2026-01-02': '4.00', '2026-01-05': '2.00' } }));
    expect(points.map((p) => p.valueSen)).toEqual([40_000, 40_000]);
    expect(dailyReturns(points)[1]).toBe(0);
  });

  it('exact share and money arithmetic', () => {
    expect(unitsValueSen(sharesToUnits('3'), '0.005')).toBe(2);
    expect(unitsValueSen(sharesToUnits('1500'), '6')).toBe(900_000);
    expect(impliedUnits(20_000, '2')).toEqual({ units: sharesToUnits('100'), exact: true });
    expect(impliedUnits(100_000, '3')).toEqual({ units: 3_333_333, exact: false });
    expect(unitsToShares(3_333_333)).toBe('333.3333');
  });

  it('validates shares and prices', () => {
    expect(checkShares('1,000')).toEqual({ ok: true, value: '1000' });
    expect(checkShares('12.50')).toEqual({ ok: true, value: '12.5' });
    expect(checkShares('0').ok).toBe(false);
    expect(checkShares('1.23456').ok).toBe(false);
    expect(checkShares('abc').ok).toBe(false);
    expect(checkPrice('RM 1.24')).toEqual({ ok: true, value: '1.24' });
    expect(checkPrice('0.005')).toEqual({ ok: true, value: '0.005' });
    expect(checkPrice('0').ok).toBe(false);
    expect(checkPrice('-1').ok).toBe(false);
  });
});

describe('missing prices are shown honestly', () => {
  it('a day missing a held stock is skipped, never valued at zero; trade cash carries over', () => {
    const trades = [buy('a', '2026-11-02', '10', '1'), buy('b', '2026-11-03', '10', '1')];
    const p = prices({ a: { '2026-11-02': '1', '2026-11-03': '1', '2026-11-04': '1' }, b: { '2026-11-04': '1.1' } });
    const s = buildSeries([A, B], trades, p);
    expect(s.points.map((x) => x.date)).toEqual(['2026-11-02', '2026-11-04']);
    expect(s.missing).toEqual([{ date: '2026-11-03', stockNames: ['Beta'] }]);
    expect(s.points[1]).toEqual({ date: '2026-11-04', valueSen: 2100, flowSen: 1000, gapBefore: true });
  });

  it('without prices the view uses money invested and says so', () => {
    const v = buildView([A, B], [buy('a', '2026-11-02', '30', '2'), buy('b', '2026-11-02', '10', '4')], noPrices);
    expect(v.basis).toBe('cost');
    expect(v.costReason).toBe('Daily prices are unavailable.');
    expect(basisLabel(v)).toBe('Share of money invested');
    expect(v.holdings.map((h) => [h.stock.name, h.weight])).toEqual([
      ['Alpha', 0.6],
      ['Beta', 0.4],
    ]);
    expect(v.totalValueSen).toBeNull();
    expect(buildWarnings(v)[0].title).toBe('Alpha is 60% of the money you invested');
    expect(buildWarnings(v)[0].trigger).toContain('based on money invested');
  });

  it('a trade after the latest prices falls back to money invested', () => {
    const v = buildView([A], [buy('a', '2026-11-02', '10', '1'), buy('a', '2026-11-05', '10', '1')], prices({ a: { '2026-11-02': '1' } }));
    expect(v.basis).toBe('cost');
    expect(v.costReason).toContain('before your trade on 5 Nov 2026');
  });
});

describe('demo portfolio', () => {
  const v = buildView(DEMO_STOCKS, DEMO_TRADES, demoProvider);
  it('is valued daily to the end date with a concentration warning', () => {
    expect(v.basis).toBe('value');
    expect(v.valuationDate).toBe(DEMO_END);
    expect(v.series.points.length).toBeGreaterThan(100);
    expect(v.series.missing).toEqual([]);
    const w = buildWarnings(v);
    expect(w[0].kind).toBe('concentration');
    expect(w[0].title).toMatch(/^Sinar Tech \(demo\) is \d+(\.\d)?% of your portfolio value$/);
    expect(basisLabel(v)).toBe('Share of portfolio value');
  });

  it('is deterministic and labelled fictional', () => {
    expect(demoProvider.label).toBe('Fictional demo prices');
    expect(DEMO_STOCKS.every((s) => s.name.endsWith('(demo)'))).toBe(true);
    expect(buildView(DEMO_STOCKS, DEMO_TRADES, demoProvider).totalValueSen).toBe(v.totalValueSen);
  });

  it('supports volatility and drawdown', () => {
    expect(seriesVolatility(v.series.points).status).toBe('ok');
    expect(seriesDrawdown(v.series.points).status).toBe('ok');
  });
});

describe('imported prices', () => {
  it('parses date,ticker,close_myr and reports bad rows', () => {
    const r = parsePriceCsv('date,ticker,close_myr\n2026-11-02,ALP,2.10\n2026-11-03,alp,2.20\n2026-13-01,ALP,1\n2026-11-02,ALP,2.3\n2026-11-04,BET,0\n', '2026-11-29');
    expect(r.rows).toBe(2);
    expect(r.errors.map((e) => e.line)).toEqual([4, 5, 6]);
    expect(r.series).toEqual([{ key: 'ALP', closes: [['2026-11-02', '2.1'], ['2026-11-03', '2.2']] }]);
  });

  it('matches stocks by code or name, and merges new files', () => {
    const p = importedProvider([{ key: 'alp', closes: [['2026-11-02', '2']] }, { key: 'Beta', closes: [['2026-11-02', '3']] }]);
    expect(p.closes(A)?.get('2026-11-02')).toBe('2');
    expect(p.closes({ ...B, code: undefined })?.get('2026-11-02')).toBe('3');
    const merged = mergeSeries([{ key: 'ALP', closes: [['2026-11-02', '2']] }], [{ key: 'alp', closes: [['2026-11-02', '2.5'], ['2026-11-03', '2.6']] }]);
    expect(merged).toEqual([{ key: 'ALP', closes: [['2026-11-02', '2.5'], ['2026-11-03', '2.6']] }]);
  });

  it('requires the header', () => {
    expect(parsePriceCsv('a,b\n1,2', '2026-11-29').errors[0].message).toContain('date,ticker,close_myr');
  });
});

describe('storage', () => {
  const mem = () => {
    const m = new Map<string, string>();
    return Object.assign(
      { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), removeItem: (k: string) => void m.delete(k) },
      { raw: m },
    ) as unknown as Storage & { raw: Map<string, string> };
  };

  it('a fresh visitor starts empty', () => {
    expect(loadData(mem())).toEqual({ status: 'empty', data: emptyData() });
  });

  it('round-trips purchases and imported prices', () => {
    const s = mem();
    const data = { ...emptyData(), stocks: [A], trades: [buy('a', '2026-11-02', '100', '2')], prices: [{ key: 'ALP', closes: [['2026-11-02', '2.1']] as [string, string][] }] };
    expect(saveData(data, s)).toBe(true);
    expect(loadData(s)).toEqual({ status: 'loaded', data });
  });

  it('migrates version 1 records unchanged into legacy and leaves the version 1 key alone', () => {
    const v1 = JSON.stringify({
      version: 1,
      holdings: [{ id: 'x', name: 'Old fund', valueSen: 124, valuedOn: '2026-10-01', method: 'value' }],
      snapshots: [{ date: '2026-10-01', balanceSen: 250_000, flowSen: null }],
    });
    const s = mem();
    s.setItem(STORAGE_KEY_V1, v1);
    const r = loadData(s);
    expect(r.status).toBe('migrated');
    expect(r.data.legacy).toEqual({ holdings: JSON.parse(v1).holdings, snapshots: JSON.parse(v1).snapshots });
    saveData(r.data, s);
    expect(s.getItem(STORAGE_KEY_V1)).toBe(v1);
    expect(loadData(s).data.legacy).toEqual(r.data.legacy);
    clearAllStored(s);
    expect(s.raw.size).toBe(0);
  });

  it('flags unreadable data', () => {
    expect(parseStored('{nope', null).status).toBe('corrupt');
    expect(parseStored(JSON.stringify({ ...emptyData(), trades: [{ id: 'x' }] }), null).status).toBe('corrupt');
    expect(parseStored(null, '{"version":9}').status).toBe('corrupt');
    expect(loadData(undefined).status).toBe('unavailable');
    expect(STORAGE_KEY).toBe('portfolio-risk-monitor:v2');
  });
});

describe('stock search', () => {
  it('finds by name or code and says it is partial', () => {
    expect(searchCatalogue('may')[0].code).toBe('1155');
    expect(searchCatalogue('5347')[0].name).toBe('Tenaga Nasional');
    expect(searchCatalogue('zzz')).toEqual([]);
  });
});
