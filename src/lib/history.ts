/**
 * Balance history: dated snapshots of the recorded portfolio balance plus the net external
 * cash flow since the previous snapshot (deposits positive, withdrawals negative).
 *
 * flowSen === null means "unknown"; 0 means "confirmed no deposit or withdrawal".
 * Flows are assumed to happen at the END of each interval, so
 *   interval return = (ending balance − net flow) / starting balance − 1.
 * Interval returns are compounded (time-weighted). Returns are only reported when every
 * interval in the range has a confirmed flow; otherwise only the balance change is shown.
 */
import { daysBetween, monthsBefore } from './format';

export interface Snapshot {
  date: string;
  balanceSen: number;
  flowSen: number | null;
}

export const sortSnapshots = (s: readonly Snapshot[]) => [...s].sort((a, b) => a.date.localeCompare(b.date));

/** Return of each interval i (from snapshot i−1 to i), or null when unsupported. */
export function intervalReturns(snaps: readonly Snapshot[]): (number | null)[] {
  const out: (number | null)[] = [];
  for (let i = 1; i < snaps.length; i++) {
    const prev = snaps[i - 1];
    const cur = snaps[i];
    out.push(cur.flowSen === null || prev.balanceSen <= 0 ? null : (cur.balanceSen - cur.flowSen) / prev.balanceSen - 1);
  }
  return out;
}

export interface PeriodSummary {
  startDate: string;
  endDate: string;
  startSen: number;
  endSen: number;
  /** Recorded balance change, flows included. */
  balanceChangeSen: number;
  /** Balance change as a fraction of the starting balance (null if it was RM0). */
  balanceChangePct: number | null;
  /** True when every interval in the period has a confirmed cash flow. */
  flowsKnown: boolean;
  netFlowSen: number | null;
  /** Balance change less net external flows (needs flowsKnown). */
  gainSen: number | null;
  /** Compounded interval returns, an estimate (needs flowsKnown and positive balances). */
  estimatedReturn: number | null;
}

/** Summary from the first to the last snapshot given (both inclusive). */
export function summarize(snaps: readonly Snapshot[]): PeriodSummary | null {
  if (snaps.length < 2) return null;
  const first = snaps[0];
  const last = snaps[snaps.length - 1];
  const later = snaps.slice(1);
  const flowsKnown = later.every((s) => s.flowSen !== null);
  const netFlowSen = flowsKnown ? later.reduce((t, s) => t + (s.flowSen ?? 0), 0) : null;
  const balanceChangeSen = last.balanceSen - first.balanceSen;
  const rets = intervalReturns(snaps);
  const estimatedReturn =
    flowsKnown && rets.every((r) => r !== null) ? rets.reduce<number>((acc, r) => acc * (1 + (r as number)), 1) - 1 : null;
  return {
    startDate: first.date,
    endDate: last.date,
    startSen: first.balanceSen,
    endSen: last.balanceSen,
    balanceChangeSen,
    balanceChangePct: first.balanceSen > 0 ? balanceChangeSen / first.balanceSen : null,
    flowsKnown,
    netFlowSen,
    gainSen: netFlowSen === null ? null : balanceChangeSen - netFlowSen,
    estimatedReturn,
  };
}

export type RangeKey = '1M' | '3M' | '6M' | '1Y' | 'ALL';
const RANGE_MONTHS: Record<Exclude<RangeKey, 'ALL'>, number> = { '1M': 1, '3M': 3, '6M': 6, '1Y': 12 };
export const RANGE_LABELS: Record<RangeKey, string> = { '1M': '1M', '3M': '3M', '6M': '6M', '1Y': '1Y', ALL: 'All' };

/** Snapshots inside a range, measured back from the latest snapshot. */
export function filterRange<T extends { date: string }>(snaps: readonly T[], range: RangeKey): T[] {
  if (range === 'ALL' || snaps.length === 0) return [...snaps];
  const start = monthsBefore(snaps[snaps.length - 1].date, RANGE_MONTHS[range]);
  return snaps.filter((s) => s.date >= start);
}

/**
 * Ranges that actually work: at least 2 snapshots inside, and (except All) older data
 * outside it, so each option shows something different.
 */
export function availableRanges(snaps: readonly { date: string }[]): RangeKey[] {
  if (snaps.length < 2) return [];
  const out: RangeKey[] = [];
  for (const key of ['1M', '3M', '6M', '1Y'] as const) {
    const inside = filterRange(snaps, key);
    if (inside.length >= 2 && inside.length < snaps.length) out.push(key);
  }
  out.push('ALL');
  return out;
}

export type Metric<T> = { status: 'ok'; value: T } | { status: 'insufficient'; reason: string };

/** Cash-flow-adjusted return index (starts at 1), or a reason it cannot be built. */
export function returnIndex(snaps: readonly Snapshot[]): Metric<number[]> {
  if (snaps.length < 2) return { status: 'insufficient', reason: 'Needs at least 2 balance snapshots.' };
  const rets = intervalReturns(snaps);
  if (snaps.slice(1).some((s) => s.flowSen === null))
    return { status: 'insufficient', reason: 'Needs a cash flow (or 0) for every snapshot after the first.' };
  if (rets.some((r) => r === null)) return { status: 'insufficient', reason: 'Needs balances above RM0.' };
  const idx = [1];
  rets.forEach((r) => idx.push(idx[idx.length - 1] * (1 + (r as number))));
  return { status: 'ok', value: idx };
}

export const VOL_WINDOW = 20;

export function sampleStdDev(xs: readonly number[]): number {
  const mean = xs.reduce((s, x) => s + x, 0) / xs.length;
  return Math.sqrt(xs.reduce((s, x) => s + (x - mean) ** 2, 0) / (xs.length - 1));
}

/**
 * Daily volatility: sample standard deviation (n − 1) of the last 20 cash-flow-adjusted
 * interval returns. Needs 21 roughly daily snapshots (median gap of 4 calendar days or less,
 * which allows for weekends and holidays).
 */
export function dailyVolatility(snaps: readonly Snapshot[]): Metric<number> {
  if (snaps.length < VOL_WINDOW + 1)
    return { status: 'insufficient', reason: `Needs ${VOL_WINDOW + 1} daily snapshots; you have ${snaps.length}.` };
  const recent = snaps.slice(-(VOL_WINDOW + 1));
  const gaps = recent.slice(1).map((s, i) => daysBetween(recent[i].date, s.date)).sort((a, b) => a - b);
  if (gaps[Math.floor(gaps.length / 2)] > 4)
    return { status: 'insufficient', reason: 'Needs roughly daily snapshots for a daily figure.' };
  const idx = returnIndex(recent);
  if (idx.status !== 'ok') return idx;
  const rets = intervalReturns(recent) as number[];
  return { status: 'ok', value: sampleStdDev(rets) };
}

export interface DrawdownValue {
  /** Signed: latest index / peak index − 1 (zero or negative). */
  drawdown: number;
  peakDate: string;
}

/** Fall of the cash-flow-adjusted return index below its highest point. */
export function drawdown(snaps: readonly Snapshot[]): Metric<DrawdownValue> {
  const idx = returnIndex(snaps);
  if (idx.status !== 'ok') return idx;
  let peak = 0;
  idx.value.forEach((v, i) => {
    if (v > idx.value[peak]) peak = i;
  });
  return { status: 'ok', value: { drawdown: idx.value[idx.value.length - 1] / idx.value[peak] - 1, peakDate: snaps[peak].date } };
}

