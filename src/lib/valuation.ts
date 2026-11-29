/**
 * Daily holdings value from dated trades and closing prices.
 *
 * For each trading day (a date with a close for at least one held stock):
 *   shares held at that day's close (rebuilt from the trades) × that day's close, summed.
 * A day where any held stock has no close is incomplete: it is not drawn and never valued
 * with a zero or guessed price. "Holdings value" excludes uninvested cash.
 *
 * Net trade cash on a day = purchase cost (incl. fees) − net sale proceeds for trades dated
 * after the previous valued day up to that day. Market gain removes it, so buying or selling
 * shares is never counted as a gain or loss.
 *
 * Daily return r_t = (V_t − F_t) / V_(t−1) − 1 (trade cash assumed at the close).
 * On the first valued day of a holding period (V_(t−1) = 0) it is V_t / F_t − 1.
 * Returns are compounded (time-weighted), so trades do not distort the percentage.
 *
 * Sessions: no verified Bursa Malaysia calendar is bundled, so a session is any date on which
 * the price source has a close for at least one traded stock. A weekday between two such dates
 * with no close at all may be a holiday or missing data; it cannot be told apart, so it is
 * treated as a missing session (left blank) rather than assumed to be a holiday. A return that spans skipped
 * sessions (gapBefore) is a multi-session return: it is used for period returns and drawdown
 * but never counted as one daily return in volatility.
 */
import { orderTrades, positionsAt, tradeCashSen, unitsValueSen, type Stock, type Trade } from './ledger';
import type { PriceProvider } from './prices';
import { daysBetween } from './format';
import { sampleStdDev, VOL_WINDOW, type Metric } from './history';

export interface ValuePoint {
  date: string;
  /** True when one or more sessions before this point had no complete valuation. */
  gapBefore?: boolean;
  /** Holdings value at the close, in sen. */
  valueSen: number;
  /** Net trade cash since the previous point (buys positive, sales negative), in sen. */
  flowSen: number;
}

export interface ValuationSeries {
  points: ValuePoint[];
  /** Trading days skipped because a held stock had no close. */
  missing: { date: string; stockNames: string[] }[];
  /** Held stocks with no prices at all from this provider. */
  unpriced: string[];
}

/** Monday–Friday dates strictly between two ISO dates. */
export function weekdaysBetween(from: string, to: string): string[] {
  const out: string[] = [];
  const d = new Date(`${from}T00:00:00Z`);
  const end = new Date(`${to}T00:00:00Z`).getTime();
  for (d.setUTCDate(d.getUTCDate() + 1); d.getTime() < end && out.length < 400; d.setUTCDate(d.getUTCDate() + 1)) {
    const w = d.getUTCDay();
    if (w > 0 && w < 6) out.push(d.toISOString().slice(0, 10));
  }
  return out;
}

export function buildSeries(stocks: readonly Stock[], trades: readonly Trade[], provider: PriceProvider): ValuationSeries {
  const ordered = orderTrades(trades);
  if (ordered.length === 0) return { points: [], missing: [], unpriced: [] };
  const byId = new Map(stocks.map((s) => [s.id, s]));
  const closes = new Map<string, ReadonlyMap<string, string>>();
  const traded = [...new Set(ordered.map((t) => t.stockId))];
  const unpriced: string[] = [];
  for (const id of traded) {
    const s = byId.get(id);
    const c = s ? provider.closes(s) : undefined;
    if (c && c.size) closes.set(id, c);
    else unpriced.push(s?.name ?? id);
  }

  const firstDate = ordered[0].date;
  const dates = new Set<string>();
  closes.forEach((m) => m.forEach((_, d) => d >= firstDate && dates.add(d)));
  const days = [...dates].sort();

  const points: ValuePoint[] = [];
  const missing: ValuationSeries['missing'] = [];
  let tradeIdx = 0;
  let pendingFlow = 0;
  let skipped = false;
  let prevDay: string | null = null;
  for (const day of days) {
    if (prevDay) {
      for (const w of weekdaysBetween(prevDay, day)) {
        const held: string[] = [];
        positionsAt(ordered, w).positions.forEach((p, id) => p.units > 0 && held.push(byId.get(id)?.name ?? id));
        if (!held.length) continue;
        missing.push({ date: w, stockNames: held });
        skipped = points.length > 0;
      }
    }
    prevDay = day;
    while (tradeIdx < ordered.length && ordered[tradeIdx].date <= day) {
      const t = ordered[tradeIdx++];
      pendingFlow += t.kind === 'buy' ? tradeCashSen(t) : t.kind === 'sell' ? -tradeCashSen(t) : 0;
    }
    const { positions } = positionsAt(ordered, day);
    let value = 0;
    const lacking: string[] = [];
    positions.forEach((p, id) => {
      if (p.units <= 0) return;
      const price = closes.get(id)?.get(day);
      if (price === undefined) lacking.push(byId.get(id)?.name ?? id);
      else value += unitsValueSen(p.units, price);
    });
    if (lacking.length) {
      missing.push({ date: day, stockNames: lacking });
      skipped = points.length > 0;
      continue; // flows carry to the next complete day
    }
    points.push(skipped ? { date: day, valueSen: value, flowSen: pendingFlow, gapBefore: true } : { date: day, valueSen: value, flowSen: pendingFlow });
    pendingFlow = 0;
    skipped = false;
  }
  return { points, missing, unpriced };
}

/** Daily returns aligned with points (index 0 is null). Null where unsupported. */
export function dailyReturns(points: readonly ValuePoint[]): (number | null)[] {
  return points.map((p, i) => {
    const prev = i === 0 ? 0 : points[i - 1].valueSen;
    if (prev > 0) return (p.valueSen - p.flowSen) / prev - 1;
    if (p.flowSen > 0) return p.valueSen / p.flowSen - 1; // first day of a holding period
    return null;
  });
}

export interface RangeSummary {
  startDate: string;
  endDate: string;
  endSen: number;
  /** Market gain or loss in the range: value change less net trade cash, in sen. */
  gainSen: number;
  /** Time-weighted return over the range (null when not supported). */
  twr: number | null;
}

/**
 * Gain from the close of `points[0]` to `points[last]`. When `fromStart` is true the range
 * starts before the first trade (value 0), so the first day's purchases count as trade cash.
 */
export function summarizeRange(points: readonly ValuePoint[], fromStart: boolean): RangeSummary | null {
  if (points.length === 0 || (!fromStart && points.length < 2)) return null;
  const first = points[0];
  const last = points[points.length - 1];
  const included = fromStart ? points : points.slice(1);
  const flows = included.reduce((s, p) => s + p.flowSen, 0);
  const startValue = fromStart ? 0 : first.valueSen;
  const rets = dailyReturns(points);
  const relevant = fromStart ? rets : rets.slice(1);
  const twr = relevant.every((r) => r !== null) && relevant.length > 0 ? relevant.reduce<number>((a, r) => a * (1 + (r as number)), 1) - 1 : null;
  return { startDate: first.date, endDate: last.date, endSen: last.valueSen, gainSen: last.valueSen - startValue - flows, twr };
}

/** Daily volatility of the time-weighted daily returns (last 20), needing roughly daily data. */
export function seriesVolatility(points: readonly ValuePoint[]): Metric<number> {
  if (points.length < VOL_WINDOW + 1)
    return { status: 'insufficient', reason: `Needs ${VOL_WINDOW + 1} valued trading days; you have ${points.length}.` };
  const recent = points.slice(-(VOL_WINDOW + 1));
  const gaps = recent.slice(1).map((p, i) => daysBetween(recent[i].date, p.date)).sort((a, b) => a - b);
  if (gaps[Math.floor(gaps.length / 2)] > 4) return { status: 'insufficient', reason: 'Needs roughly daily prices for a daily figure.' };
  if (recent.slice(1).some((p) => p.gapBefore))
    return { status: 'insufficient', reason: 'Some recent weekdays have no complete prices (missing data or a market holiday), so day-to-day swings cannot be measured.' };
  const rets = dailyReturns(recent).slice(1);
  if (rets.some((r) => r === null)) return { status: 'insufficient', reason: 'Some days have no holdings to measure.' };
  return { status: 'ok', value: sampleStdDev(rets as number[]) };
}

/** Fall of the time-weighted return index below its peak. */
export function seriesDrawdown(points: readonly ValuePoint[]): Metric<{ drawdown: number; peakDate: string }> {
  if (points.length < 2) return { status: 'insufficient', reason: 'Needs at least 2 valued trading days.' };
  const rets = dailyReturns(points);
  let idx = 1;
  let peak = 1;
  let peakDate = points[0].date;
  for (let i = 0; i < points.length; i++) {
    const r = rets[i];
    if (r === null) {
      if (i === 0) continue;
      return { status: 'insufficient', reason: 'Some days have no holdings to measure.' };
    }
    idx *= 1 + r;
    if (idx > peak) {
      peak = idx;
      peakDate = points[i].date;
    }
  }
  return { status: 'ok', value: { drawdown: idx / peak - 1, peakDate } };
}
