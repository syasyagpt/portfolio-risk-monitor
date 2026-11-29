import { describe, expect, it } from 'vitest';
import { checkChange, impliedUnits, positionsAt, unitsToShares, usableTrades, validateLedger, type Stock, type Trade } from './ledger';
import { buildSeries, seriesDrawdown, seriesVolatility, type ValuePoint } from './valuation';
import { buildView, priceStatus } from './model';
import { buildWarnings } from './warnings';
import { whatIf } from './portfolio';
import { DEMO_STOCKS, DEMO_TRADES, demoProvider } from './demo';
import { noPrices, parsePriceCsv, previewImport, type PriceProvider } from './prices';
import { BACKUP_APP, parseBackup, serializeBackup } from './backup';
import { emptyData } from './storage';
import { formatPct } from './format';
import { formatRM } from './money';

const A: Stock = { id: 'a', name: 'Alpha', code: 'ALP', source: 'manual' };
const B: Stock = { id: 'b', name: 'Beta', code: 'BET', source: 'manual' };
const buy = (id: string, stockId: string, date: string, shares: string, price: string, feesSen = 0): Trade => ({ id, stockId, date, kind: 'buy', shares, price, feesSen });
const sell = (id: string, stockId: string, date: string, shares: string, price: string, feesSen = 0): Trade => ({ id, stockId, date, kind: 'sell', shares, price, feesSen });
const prices = (map: Record<string, Record<string, string>>): PriceProvider => ({
  mode: 'imported',
  label: 'test prices',
  closes: (s) => (map[s.id] ? new Map(Object.entries(map[s.id])) : undefined),
});

describe('regression: deleting a purchase that a later sale depends on', () => {
  const withoutPurchase = DEMO_TRADES.filter((t) => t.id !== 'demo-2'); // 12 May Lembah Foods purchase

  it('is refused, naming the stock and the sale date', () => {
    const r = checkChange(DEMO_TRADES, withoutPurchase, DEMO_STOCKS);
    expect(r.ok).toBe(false);
    expect(r.ok ? '' : r.message).toBe(
      'Lembah Foods (demo): the sale on 6 Oct 2026 would no longer be possible. Sells 400 shares on 6 Oct 2026 but only 0 were held then. Change or delete that sale first.',
    );
  });

  it('an invalid saved ledger is kept but the impossible sale is left out of every figure', () => {
    const v = buildView(DEMO_STOCKS, withoutPurchase, demoProvider);
    expect(v.ledgerProblems).toEqual([
      { tradeId: 'demo-6', stockName: 'Lembah Foods (demo)', date: '2026-10-06', message: 'Sells 400 shares on 6 Oct 2026 but only 0 were held then.' },
    ]);
    // No sale proceeds on 6 Oct, and no Lembah Foods holding.
    expect(v.series.points.find((p) => p.date === '2026-10-06')!.flowSen).toBe(0);
    expect(v.holdings.some((h) => h.stock.id === 'demo-lmbf')).toBe(false);
    expect(usableTrades(withoutPurchase).some((t) => t.id === 'demo-6')).toBe(false);
  });

  it('the invalid ledger can be repaired: deleting the orphaned sale is allowed', () => {
    const repaired = withoutPurchase.filter((t) => t.id !== 'demo-6');
    expect(checkChange(withoutPurchase, repaired, DEMO_STOCKS)).toEqual({ ok: true });
    expect(validateLedger(repaired)).toEqual([]);
  });
});

describe('valid deletes and undo', () => {
  const t1 = buy('1', 'a', '2026-01-02', '100', '2');
  const t2 = sell('2', 'a', '2026-02-02', '40', '3');
  it('deleting the sale is allowed and undo restores it', () => {
    const after = [t1];
    expect(checkChange([t1, t2], after, [A])).toEqual({ ok: true });
    expect(checkChange(after, [t1, t2], [A])).toEqual({ ok: true });
  });
  it('undoing a deleted purchase is refused if a later edit made it impossible? no: restoring a buy never invalidates', () => {
    expect(checkChange([], [t1], [A])).toEqual({ ok: true });
  });
  it('editing a purchase smaller than a later sale is refused', () => {
    const shrunk = { ...t1, shares: '30' };
    const r = checkChange([t1, t2], [shrunk, t2], [A]);
    expect(r.ok).toBe(false);
  });
  it('a split with no shares held is flagged', () => {
    const split: Trade = { id: 's', stockId: 'a', date: '2026-01-01', kind: 'split', ratioNew: 2, ratioOld: 1 };
    expect(validateLedger([split, t1])[0].message).toBe('Split on 1 Jan 2026 but no shares were held then.');
  });
});

describe('independently worked example: amount spent, fees, close, partial sale', () => {
  // RM1,234.56 spent at RM0.875, fees RM5.40 included: (1,234.56 − 5.40) ÷ 0.875 = 1,404.7542… shares.
  it('implied shares are shown exactly, not silently rounded', () => {
    const implied = impliedUnits(123_456 - 540, '0.875');
    expect(unitsToShares(implied.units)).toBe('1404.7542');
    expect(implied.exact).toBe(false);
  });

  // The contract note says 1,404 shares. Cost = 1,404 × 0.875 + 5.40 = RM1,233.90.
  const trades = [buy('w1', 'a', '2026-03-02', '1404', '0.875', 540), sell('w2', 'a', '2026-03-04', '404', '0.95', 300)];

  it('cost, value and gain on open holdings at a RM0.92 close', () => {
    const v = buildView([A], [trades[0]], prices({ a: { '2026-03-02': '0.92', '2026-03-03': '0.92' } }));
    expect(formatRM(v.totalCostSen)).toBe('RM1,233.90');
    // Value = 1,404 × 0.92 = RM1,291.68 (2 Mar–3 Mar closes, latest 3 Mar).
    expect(formatRM(v.totalValueSen!)).toBe('RM1,291.68');
    expect(formatRM(v.holdings[0].unrealisedSen!)).toBe('RM57.78');
    expect(formatPct(v.holdings[0].unrealisedPct!, { decimals: 2 })).toBe('4.68%');
  });

  it('partial sale of 404 at RM0.95 with RM3 fees realises RM25.75 (average cost)', () => {
    // Proceeds 404 × 0.95 − 3 = 380.80; cost removed = 1,233.90 × 404 ÷ 1,404 = 355.05.
    const pos = positionsAt(trades).positions.get('a')!;
    expect(formatRM(pos.realisedSen)).toBe('RM25.75');
    expect(formatRM(pos.costSen)).toBe('RM878.85');
    expect(unitsToShares(pos.units)).toBe('1000');
  });
});

describe('missing sessions', () => {
  it('a multi-session gap is flagged and daily volatility becomes unavailable', () => {
    const days = Array.from({ length: 30 }, (_, i) => `2026-01-${String(i + 1).padStart(2, '0')}`);
    const a = Object.fromEntries(days.map((d, i) => [d, (1 + (i % 3) * 0.02).toFixed(2)]));
    const b = Object.fromEntries(days.filter((d) => d !== '2026-01-25').map((d) => [d, '2']));
    const s = buildSeries([A, B], [buy('1', 'a', '2026-01-01', '100', '1'), buy('2', 'b', '2026-01-01', '100', '2')], prices({ a, b }));
    expect(s.missing.map((m) => m.date)).toEqual(['2026-01-25']);
    expect(s.points.find((p) => p.date === '2026-01-26')!.gapBefore).toBe(true);
    expect(seriesVolatility(s.points)).toEqual({ status: 'insufficient', reason: 'Some recent weekdays have no complete prices (missing data or a market holiday), so day-to-day swings cannot be measured.' });
    expect(seriesDrawdown(s.points).status).toBe('ok');
  });

  it('a weekday with no close for a single imported stock is a gap, not a one-day return', () => {
    // Mon 16 Feb and Thu 19 Feb priced; Tue 17 and Wed 18 have no row at all (holiday or missing: cannot tell).
    const s = buildSeries([A], [buy('1', 'a', '2026-02-13', '10', '1')], prices({ a: { '2026-02-13': '1', '2026-02-16': '1.1', '2026-02-19': '1.2', '2026-02-23': '1.3' } }));
    expect(s.missing.map((m) => m.date)).toEqual(['2026-02-17', '2026-02-18', '2026-02-20']);
    expect(s.points.map((p) => [p.date, !!p.gapBefore])).toEqual([['2026-02-13', false], ['2026-02-16', false], ['2026-02-19', true], ['2026-02-23', true]]);
  });

  it('no NaN or infinity for empty, fully sold or zero-history portfolios', () => {
    const empty = buildView([], [], noPrices);
    expect(empty.holdings).toEqual([]);
    expect(empty.totalCostSen).toBe(0);
    const sold = buildView([A], [buy('1', 'a', '2026-01-02', '10', '1'), sell('2', 'a', '2026-01-03', '10', '1.1')], prices({ a: { '2026-01-02': '1', '2026-01-03': '1.1' } }));
    expect(sold.holdings).toEqual([]);
    expect(sold.realisedSen).toBe(100);
    expect(buildWarnings(sold)).toEqual([]);
    const pts: ValuePoint[] = [];
    expect(seriesVolatility(pts).status).toBe('insufficient');
    expect(seriesDrawdown(pts).status).toBe('insufficient');
  });
});

describe('cost-only portfolio and price status', () => {
  it('uses share of money invested and says prices are needed', () => {
    const v = buildView([A, B], [buy('1', 'a', '2026-01-02', '100', '3'), buy('2', 'b', '2026-01-02', '100', '2')], noPrices);
    expect(v.basis).toBe('cost');
    expect(v.holdings.map((h) => h.weight)).toEqual([0.6, 0.4]);
    expect(priceStatus(v, [A, B]).summary).toBe('Stock search fills in the name and code. Add closing prices to see a daily chart.');
  });

  it('names stocks with no prices or older prices', () => {
    const v = buildView([A, B], [buy('1', 'a', '2026-01-02', '1', '1'), buy('2', 'b', '2026-01-02', '1', '1')], prices({ a: { '2026-01-02': '1', '2026-01-05': '1' }, b: { '2026-01-02': '1' } }));
    const st = priceStatus(v, [A, B]);
    expect(st.stale).toEqual([{ name: 'Beta', lastDate: '2026-01-02' }]);
    expect(st.summary).toContain('older prices for Beta (to 2 Jan 2026)');
  });
});

describe('scenario maths on the demo fixture', () => {
  it('Sinar Tech is 46.5% of value; a 20% fall loses RM1,638.00 (−9.29%) with other holdings unchanged', () => {
    const v = buildView(DEMO_STOCKS, DEMO_TRADES, demoProvider);
    const top = v.holdings[0];
    expect(top.stock.name).toBe('Sinar Tech (demo)');
    expect(formatPct(top.weight, { maxDecimals: 1 })).toBe('46.5%');
    const r = whatIf(top.valueSen!, v.totalValueSen!, -0.2)!;
    expect(formatRM(r.changeSen)).toBe('−RM1,638.00');
    expect(formatPct(r.changePct, { decimals: 2 })).toBe('−9.29%');
    expect(formatRM(r.resultSen)).toBe('RM15,992.00');
    const w = buildWarnings(v)[0];
    expect(w.source.publisher).toBe('FINRA');
    expect(w.trigger).toContain('review setting');
  });
});

describe('price import preview', () => {
  it('counts accepted, rejected, conflicting and unchanged rows', () => {
    const parsed = parsePriceCsv('date,ticker,close_myr\n2026-01-02,ALP,1.10\n2026-01-03,ALP,1.20\n2026-01-03,ALP,1.30\nbad,ALP,1\n', '2026-11-29');
    const pv = previewImport([{ key: 'alp', closes: [['2026-01-02', '1.1'], ['2026-01-03', '1.25']] }], parsed);
    expect(pv).toEqual({ tickers: ['ALP'], firstDate: '2026-01-02', lastDate: '2026-01-03', accepted: 2, rejected: 2, conflicts: 1, unchanged: 1 });
    expect(parsed.errors[0].message).toBe('ALP on 2026-01-03 appears twice in the file (kept the first)');
  });
});

describe('backup', () => {
  const data = { ...emptyData(), stocks: [A], trades: [buy('1', 'a', '2026-01-02', '100', '2')], prices: [{ key: 'ALP', closes: [['2026-01-02', '2.1']] as [string, string][] }] };

  it('round-trips with a summary for the preview', () => {
    const r = parseBackup(serializeBackup(data, new Date('2026-11-29T00:00:00Z')));
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.data).toEqual(data);
      expect(r.summary).toEqual({ exportedAt: '2026-11-29T00:00:00.000Z', stocks: 1, trades: 1, firstDate: '2026-01-02', lastDate: '2026-01-02', priceSeries: 1, legacyHoldings: 0, legacySnapshots: 0 });
    }
  });

  it('rejects malformed, foreign, unsupported, damaged and impossible files', () => {
    expect(parseBackup('{oops')).toEqual({ ok: false, message: 'The file is not readable JSON. Choose a backup downloaded from this app.' });
    expect(parseBackup(JSON.stringify({ app: 'other' })).ok).toBe(false);
    expect(parseBackup(JSON.stringify({ app: BACKUP_APP, backupVersion: 9, exportedAt: '2026-11-29', data })).ok).toBe(false);
    const damaged = JSON.parse(serializeBackup(data));
    damaged.data.trades[0].shares = '-5';
    expect(parseBackup(JSON.stringify(damaged))).toEqual({ ok: false, message: 'Some records in the backup are damaged or incomplete. Nothing was changed.' });
    const impossible = JSON.parse(serializeBackup({ ...data, trades: [sell('x', 'a', '2026-01-02', '5', '1')] }));
    const r = parseBackup(JSON.stringify(impossible));
    expect(r.ok).toBe(false);
    expect(r.ok ? '' : r.message).toContain('impossible transaction');
    expect(parseBackup('x'.repeat(5_000_001)).ok).toBe(false);
  });
});
