import { describe, expect, it } from 'vitest';
import { formatDecimal, formatPrice, formatRM, MAX_SEN, parseDecimal, parseMoney, quantityTimesPrice, senToInput } from './money';
import { formatPct, formatShare, isISODate, monthsBefore } from './format';
import { APP_SETTINGS, totalSen, weights, whatIf, type Holding } from './portfolio';
import { availableRanges, dailyVolatility, drawdown, filterRange, intervalReturns, returnIndex, summarize, type Snapshot } from './history';
import { mergeSnapshots, parseBalanceCsv } from './csv';
import { parseStored, saveData, STORAGE_KEY, loadData } from './storage';
import { buildWarnings } from './warnings';

const h = (name: string, valueSen: number, extra: Partial<Holding> = {}): Holding => ({
  id: name,
  name,
  valueSen,
  valuedOn: '2026-11-29',
  method: 'value',
  ...extra,
});
const snap = (date: string, rm: number, flow: number | null = 0): Snapshot => ({
  date,
  balanceSen: Math.round(rm * 100),
  flowSen: flow === null ? null : Math.round(flow * 100),
});

describe('required verification cases', () => {
  it('RM2,400 + RM1,600: largest weight 60%; −20% on the larger loses RM480 → RM3,520', () => {
    const holdings = [h('Alpha', 240_000), h('Beta', 160_000)];
    const w = weights(holdings)!;
    expect(w[0].name).toBe('Alpha');
    expect(w[0].weight).toBeCloseTo(0.6, 12);
    expect(formatPct(w[0].weight)).toBe('60%');
    const r = whatIf(w[0].valueSen, totalSen(holdings), -0.2)!;
    expect(formatRM(r.changeSen)).toBe('−RM480.00');
    expect(formatRM(r.resultSen)).toBe('RM3,520.00');
    expect(formatPct(r.changePct)).toBe('−12%');
  });

  it('RM2,500 → RM3,000 caused only by a RM500 deposit is a 0% investment return', () => {
    const s = summarize([snap('2026-11-01', 2500, null), snap('2026-11-29', 3000, 500)])!;
    expect(s.balanceChangeSen).toBe(50_000);
    expect(s.gainSen).toBe(0);
    expect(s.estimatedReturn).toBe(0);
    expect(formatPct(s.estimatedReturn!)).toBe('0%');
  });

  it('a quoted holding of RM1.24 displays as RM1.24', () => {
    expect(parseMoney('1.24')).toEqual({ ok: true, value: 124 });
    expect(formatRM(124)).toBe('RM1.24');
    const q = quantityTimesPrice('1', '1.24');
    expect(q).toEqual({ ok: true, value: 124 });
    expect(formatPrice('1.24')).toBe('RM1.24');
  });
});

describe('money', () => {
  it('parses RM amounts with cents, commas and prefixes', () => {
    expect(parseMoney('RM 1,234.5')).toEqual({ ok: true, value: 123_450 });
    expect(parseMoney('0')).toEqual({ ok: true, value: 0 });
    expect(parseMoney('-500', { allowNegative: true })).toEqual({ ok: true, value: -50_000 });
    expect(parseMoney('−500', { allowNegative: true })).toEqual({ ok: true, value: -50_000 });
    expect(parseMoney('', { required: false })).toEqual({ ok: true, value: null });
  });

  it('rejects bad amounts with a reason', () => {
    expect(parseMoney('').ok).toBe(false);
    expect(parseMoney('-1').ok).toBe(false);
    expect(parseMoney('1.234')).toEqual({ ok: false, message: 'Use at most 2 decimal places (sen).' });
    expect(parseMoney('abc').ok).toBe(false);
    expect(parseMoney('1e5').ok).toBe(false);
    expect(parseMoney('1000000000000.01').ok).toBe(false);
    expect(parseMoney('1000000000000')).toEqual({ ok: true, value: MAX_SEN });
  });

  it('quantity × price is exact and rounds half up to the sen', () => {
    expect(quantityTimesPrice('1500', '6.00')).toEqual({ ok: true, value: 900_000 });
    expect(quantityTimesPrice('3', '0.005')).toEqual({ ok: true, value: 2 }); // RM0.015 → RM0.02
    expect(quantityTimesPrice('0.1', '0.2')).toEqual({ ok: true, value: 2 });
    expect(quantityTimesPrice('333', '4.52')).toEqual({ ok: true, value: 150_516 });
    expect(quantityTimesPrice('999999999999', '999999').ok).toBe(false);
  });

  it('decimal inputs normalise and display', () => {
    expect(parseDecimal('1,500.50', 6, 'quantity')).toEqual({ ok: true, value: '1500.5' });
    expect(parseDecimal('0', 6, 'quantity').ok).toBe(false);
    expect(parseDecimal('1.1234567', 6, 'quantity').ok).toBe(false);
    expect(formatDecimal('1500.5')).toBe('1,500.5');
    expect(formatPrice('0.005')).toBe('RM0.005');
    expect(senToInput(123_450)).toBe('1234.50');
    expect(senToInput(-5)).toBe('-0.05');
  });
});

describe('weights and thresholds', () => {
  it('compares unrounded values; display never looks equal to the limit when it is not', () => {
    const w = weights([h('A', 4_000_001), h('B', 5_999_999)])!;
    expect(w[0].name).toBe('B');
    const flagged = weights([h('A', 400_001), h('B', 599_999)])!;
    expect(flagged[1].weight).toBeGreaterThan(0.4);
    expect(formatShare(0.400001, 0.4)).toBe('40.0001%');
    expect(formatShare(0.4, 0.4)).toBe('40%');
    expect(formatShare(0.3999, 0.4)).toBe('39.99%');
  });

  it('concentration warning only when strictly above 40%', () => {
    expect(buildWarnings([h('A', 40_000), h('B', 60_000)], [])[0].title).toBe('B is 60% of your portfolio');
    expect(buildWarnings([h('A', 40_000), h('B', 30_000), h('C', 30_000)], [])).toEqual([]);
    expect(buildWarnings([h('A', 100)], [])[0].title).toBe('A is your whole portfolio');
    expect(buildWarnings([], [])).toEqual([]);
    expect(buildWarnings([h('A', 0)], [])).toEqual([]);
  });

  it('what-if rejects impossible inputs', () => {
    expect(whatIf(100, 0, -0.1)).toBeNull();
    expect(whatIf(100, 50, -0.1)).toBeNull();
    expect(whatIf(100, 100, Number.NaN)).toBeNull();
    expect(whatIf(100, 100, -1.5)).toBeNull();
    expect(whatIf(100, 100, 0.25)).toEqual({ move: 0.25, changeSen: 25, changePct: 0.25, resultSen: 125 });
  });
});

describe('returns from balances and cash flows', () => {
  it('interval return = (end − flow) / start − 1, compounded', () => {
    const s = [snap('2026-01-01', 1000, null), snap('2026-02-01', 1100, 0), snap('2026-03-01', 1210, 0)];
    expect(intervalReturns(s)[0]).toBeCloseTo(0.1, 12);
    expect(summarize(s)!.estimatedReturn).toBeCloseTo(0.21, 12);
  });

  it('withdrawals count as negative flows', () => {
    const s = summarize([snap('2026-01-01', 1000, null), snap('2026-02-01', 800, -300)])!;
    expect(s.estimatedReturn).toBeCloseTo(0.1, 12); // (800 + 300) / 1000 − 1
    expect(s.gainSen).toBe(10_000);
  });

  it('missing cash flow: balance change only, no investment return', () => {
    const s = summarize([snap('2026-01-01', 1000, null), snap('2026-02-01', 1200, null), snap('2026-03-01', 1300, 0)])!;
    expect(s.flowsKnown).toBe(false);
    expect(s.gainSen).toBeNull();
    expect(s.estimatedReturn).toBeNull();
    expect(s.balanceChangeSen).toBe(30_000);
    expect(s.balanceChangePct).toBeCloseTo(0.3, 12);
  });

  it('zero starting balance gives no return', () => {
    const s = summarize([snap('2026-01-01', 0, null), snap('2026-02-01', 500, 500)])!;
    expect(s.estimatedReturn).toBeNull();
    expect(s.balanceChangePct).toBeNull();
    expect(s.gainSen).toBe(0);
  });

  it('fewer than 2 snapshots: nothing to summarise', () => {
    expect(summarize([snap('2026-01-01', 1)])).toBeNull();
    expect(availableRanges([snap('2026-01-01', 1)])).toEqual([]);
  });
});

describe('ranges', () => {
  it('offers only ranges with data inside and older data outside', () => {
    const s = [snap('2025-10-01', 1), snap('2026-06-01', 1), snap('2026-10-15', 1), snap('2026-11-20', 1), snap('2026-11-29', 1)];
    expect(availableRanges(s)).toEqual(['1M', '3M', '6M', '1Y', 'ALL']);
    expect(filterRange(s, '1M').map((x) => x.date)).toEqual(['2026-11-20', '2026-11-29']);
    const short = [snap('2026-11-01', 1), snap('2026-11-29', 1)];
    expect(availableRanges(short)).toEqual(['ALL']);
    expect(monthsBefore('2026-03-31', 1)).toBe('2026-02-28');
  });
});

describe('volatility and drawdown on cash-flow-adjusted returns', () => {
  // The original verified 30-day series, all with confirmed zero flows.
  const values = [9880, 9950, 9915, 10060, 10010, 10080, 10035, 10135, 10070, 10205, 10120, 10310, 10260, 10480, 10340, 10630, 10510, 10800, 10635, 10720, 10580, 10445, 10590, 10310, 10430, 10155, 10220, 10080, 10120, 10000];
  const start = Date.UTC(2026, 9, 19);
  const series = values.map((v, i) => snap(new Date(start + i * 86_400_000).toISOString().slice(0, 10), v, i === 0 ? null : 0));

  it('daily volatility 1.70% over the last 20 returns', () => {
    const v = dailyVolatility(series);
    expect(v.status).toBe('ok');
    expect(formatPct((v as { value: number }).value, { decimals: 2 })).toBe('1.70%');
  });

  it('drawdown 7.41% below the peak', () => {
    const d = drawdown(series);
    expect(d.status).toBe('ok');
    expect(formatPct(-(d as { value: { drawdown: number } }).value.drawdown, { decimals: 2 })).toBe('7.41%');
  });

  it('a deposit does not count as a return in the adjusted series', () => {
    const s = [snap('2026-11-01', 2500, null), snap('2026-11-02', 3000, 500), snap('2026-11-03', 2850, 0)];
    const idx = returnIndex(s);
    expect(idx.status).toBe('ok');
    expect((idx as { value: number[] }).value[1]).toBe(1);
    expect(formatPct(-(drawdown(s) as { value: { drawdown: number } }).value.drawdown)).toBe('5%');
  });

  it('insufficient-data states', () => {
    expect(dailyVolatility(series.slice(-20))).toMatchObject({ status: 'insufficient' });
    const monthly = Array.from({ length: 22 }, (_, i) => snap(`20${24 + Math.floor(i / 12)}-${String((i % 12) + 1).padStart(2, '0')}-01`, 1000 + i, i ? 0 : null));
    expect(dailyVolatility(monthly)).toEqual({ status: 'insufficient', reason: 'Needs roughly daily snapshots for a daily figure.' });
    const gap = series.map((x, i) => (i === 10 ? { ...x, flowSen: null } : x));
    expect(drawdown(gap)).toMatchObject({ status: 'insufficient' });
    expect(dailyVolatility(gap)).toMatchObject({ status: 'insufficient' });
    expect(drawdown([series[0]])).toMatchObject({ status: 'insufficient' });
  });

  it('warnings use the adjusted figures and app settings', () => {
    const kinds = buildWarnings([h('A', 100), h('B', 100), h('C', 100)], series).map((w) => w.kind);
    expect(kinds).toEqual(['volatility', 'drawdown']);
    expect(APP_SETTINGS).toEqual({ concentration: 0.4, dailyVolatility: 0.015, drawdown: 0.05 });
  });
});

describe('CSV import', () => {
  const today = '2026-11-29';
  it('parses the example format; blank flow = unknown, 0 = none', () => {
    const r = parseBalanceCsv('﻿date,balance_myr,net_external_flow_myr\r\n2026-11-02,"2,500.00",\r\n2026-11-01,2400,0\n2026-11-03,3000,-150.25\n', today);
    expect(r.errors).toEqual([]);
    expect(r.rows).toEqual([
      { date: '2026-11-01', balanceSen: 240_000, flowSen: 0 },
      { date: '2026-11-02', balanceSen: 250_000, flowSen: null },
      { date: '2026-11-03', balanceSen: 300_000, flowSen: -15_025 },
    ]);
  });

  it('reports every bad row with its line number', () => {
    const r = parseBalanceCsv(
      ['date,balance_myr,net_external_flow_myr', '2026-02-30,100,0', '2026-11-01,-5,0', '2026-11-01,100,abc', '2026-12-25,100,0', '2026-11-05,100,0', '2026-11-05,200,0'].join('\n'),
      today,
    );
    expect(r.errors.map((e) => e.line)).toEqual([2, 3, 4, 5, 7]);
    expect(r.errors[0].message).toContain('not a real date');
    expect(r.errors[3].message).toContain('in the future');
    expect(r.errors[4].message).toContain('repeats line 6');
    expect(r.rows).toHaveLength(1);
  });

  it('requires the header and data', () => {
    expect(parseBalanceCsv('', today).errors[0].message).toBe('The file is empty.');
    expect(parseBalanceCsv('when,amount\n2026-01-01,1', today).errors[0].message).toContain('header');
    expect(parseBalanceCsv('date,balance_myr,net_external_flow_myr\n', today).errors[0].message).toBe('No data rows below the header.');
  });

  it('merges (import wins on the same date) or replaces', () => {
    const a = [snap('2026-01-01', 1), snap('2026-02-01', 2)];
    const b = [snap('2026-02-01', 5), snap('2026-03-01', 6)];
    expect(mergeSnapshots(a, b, 'merge').map((s) => s.balanceSen)).toEqual([100, 500, 600]);
    expect(mergeSnapshots(a, b, 'replace')).toHaveLength(2);
  });
});

describe('storage (this browser only)', () => {
  const mem = () => {
    const m = new Map<string, string>();
    return {
      getItem: (k: string) => m.get(k) ?? null,
      setItem: (k: string, v: string) => void m.set(k, v),
      removeItem: (k: string) => void m.delete(k),
      raw: m,
    } as unknown as Storage & { raw: Map<string, string> };
  };

  it('a fresh visitor starts empty', () => {
    expect(loadData(mem())).toEqual({ status: 'empty', data: { version: 1, holdings: [], snapshots: [] } });
  });

  it('round-trips holdings and snapshots', () => {
    const s = mem();
    const data = { version: 1 as const, holdings: [h('A', 124), h('B', 5, { method: 'quantity', quantity: '1', price: '0.05' })], snapshots: [snap('2026-11-01', 10, null)] };
    expect(saveData(data, s)).toBe(true);
    expect(loadData(s)).toEqual({ status: 'loaded', data });
    expect(saveData({ version: 1, holdings: [], snapshots: [] }, s)).toBe(true);
    expect(s.raw.has(STORAGE_KEY)).toBe(false);
  });

  it('flags unreadable data instead of silently discarding it', () => {
    expect(parseStored('{nope').status).toBe('corrupt');
    expect(parseStored(JSON.stringify({ version: 1, holdings: [{ id: 'x' }], snapshots: [] })).status).toBe('corrupt');
    expect(loadData(undefined).status).toBe('unavailable');
  });

  it('dates are validated', () => {
    expect(isISODate('2026-02-29')).toBe(false);
    expect(isISODate('2028-02-29')).toBe(true);
  });
});
