/** Holdings entered by the investor, weights, concentration and the What-if tool. */

export interface Holding {
  id: string;
  name: string;
  /** User-entered (or quantity × price) value in sen. */
  valueSen: number;
  /** Date the value applies to (YYYY-MM-DD). */
  valuedOn: string;
  method: 'value' | 'quantity';
  /** Normalised decimal strings, kept so the inputs redisplay exactly. */
  quantity?: string;
  price?: string;
}

/** Starter thresholds. These are app settings for learning, not rules or advice. */
export const APP_SETTINGS = {
  /** Largest single holding as a share of the portfolio. */
  concentration: 0.4,
  /** Daily volatility of cash-flow-adjusted returns. */
  dailyVolatility: 0.015,
  /** Fall of the cash-flow-adjusted return index below its peak. */
  drawdown: 0.05,
} as const;

export const totalSen = (holdings: readonly Holding[]) => holdings.reduce((s, h) => s + h.valueSen, 0);

export type Weighted = Holding & { weight: number };

/** Weights from the entered values, largest first. Null when the total is RM0. */
export function weights(holdings: readonly Holding[]): Weighted[] | null {
  const total = totalSen(holdings);
  if (holdings.length === 0 || total <= 0) return null;
  return holdings
    .map((h) => ({ ...h, weight: h.valueSen / total }))
    .sort((a, b) => b.weight - a.weight || a.name.localeCompare(b.name));
}

/** Review only when the unrounded value is strictly above the threshold. */
export const isAbove = (value: number, threshold: number) => value > threshold;

export interface WhatIfResult {
  /** Move as a fraction, e.g. −0.2. */
  move: number;
  changeSen: number;
  /** Change as a fraction of the portfolio. */
  changePct: number;
  resultSen: number;
}

/** One holding moves by `move`; every other holding is unchanged. */
export function whatIf(holdingSen: number, portfolioSen: number, move: number): WhatIfResult | null {
  if (!Number.isFinite(move) || move < -1 || move > 10) return null;
  if (portfolioSen <= 0 || holdingSen < 0 || holdingSen > portfolioSen) return null;
  const changeSen = Math.round(holdingSen * move);
  return { move, changeSen, changePct: changeSen / portfolioSen, resultSen: portfolioSen + changeSen };
}

/** Latest valuation date among the holdings. */
export const latestValuation = (holdings: readonly Holding[]) =>
  holdings.reduce<string | null>((d, h) => (d === null || h.valuedOn > d ? h.valuedOn : d), null);
