/** Everything the views show, derived from stocks, trades and a price provider. */
import { orderTrades, positionsAt, unitsValueSen, type Stock, type Trade } from './ledger';
import type { PriceProvider } from './prices';
import { buildSeries, type ValuationSeries } from './valuation';
import { formatDate } from './format';

export interface HoldingView {
  stock: Stock;
  units: number;
  /** Remaining cost of the shares held (average cost), sen. */
  costSen: number;
  realisedSen: number;
  /** Value at the latest complete valuation, or null when not valued. */
  valueSen: number | null;
  close: string | null;
  unrealisedSen: number | null;
  unrealisedPct: number | null;
  /** Share of the basis total (value or money invested). */
  weight: number;
}

export interface PortfolioView {
  holdings: HoldingView[];
  /** 'value' when every open holding is valued at the latest complete close on or after the last trade. */
  basis: 'value' | 'cost';
  valuationDate: string | null;
  totalValueSen: number | null;
  /** Money invested in the shares still held (average cost), sen. */
  totalCostSen: number;
  realisedSen: number;
  series: ValuationSeries;
  provider: PriceProvider;
  /** Why values fall back to the money invested, if they do. */
  costReason: string | null;
  lastTradeDate: string | null;
}

export function buildView(stocks: readonly Stock[], trades: readonly Trade[], provider: PriceProvider): PortfolioView {
  const { positions } = positionsAt(trades);
  const byId = new Map(stocks.map((s) => [s.id, s]));
  const series = buildSeries(stocks, trades, provider);
  const last = series.points[series.points.length - 1] ?? null;
  const ordered = orderTrades(trades);
  const lastTradeDate = ordered.length ? ordered[ordered.length - 1].date : null;

  const open = [...positions.values()].filter((p) => p.units > 0);
  let costReason: string | null = null;
  if (provider.mode === 'none') costReason = 'Daily prices are unavailable.';
  else if (open.length && !last) costReason = 'No complete daily prices for your holdings yet.';
  else if (last && lastTradeDate && lastTradeDate > last.date) costReason = `Latest complete prices are from ${formatDate(last.date)}, before your trade on ${formatDate(lastTradeDate)}.`;
  const basis: PortfolioView['basis'] = open.length > 0 && !costReason ? 'value' : 'cost';

  const rows = open.map((p) => {
    const stock = byId.get(p.stockId) ?? { id: p.stockId, name: p.stockId, source: 'manual' as const };
    const close = basis === 'value' && last ? provider.closes(stock)?.get(last.date) ?? null : null;
    const valueSen = close !== null ? unitsValueSen(p.units, close) : null;
    return {
      stock,
      units: p.units,
      costSen: p.costSen,
      realisedSen: p.realisedSen,
      valueSen,
      close,
      unrealisedSen: valueSen !== null ? valueSen - p.costSen : null,
      unrealisedPct: valueSen !== null && p.costSen > 0 ? (valueSen - p.costSen) / p.costSen : null,
      weight: 0,
    };
  });
  const totalCostSen = rows.reduce((s, r) => s + r.costSen, 0);
  const totalValueSen = basis === 'value' ? rows.reduce((s, r) => s + (r.valueSen ?? 0), 0) : null;
  const denom = basis === 'value' ? totalValueSen! : totalCostSen;
  rows.forEach((r) => (r.weight = denom > 0 ? (basis === 'value' ? r.valueSen! : r.costSen) / denom : 0));
  rows.sort((a, b) => b.weight - a.weight || a.stock.name.localeCompare(b.stock.name));

  return {
    holdings: rows,
    basis,
    valuationDate: basis === 'value' && last ? last.date : null,
    totalValueSen,
    totalCostSen,
    realisedSen: [...positions.values()].reduce((s, p) => s + p.realisedSen, 0),
    series,
    provider,
    costReason,
    lastTradeDate,
  };
}

export const basisLabel = (v: PortfolioView) => (v.basis === 'value' ? 'Share of portfolio value' : 'Share of money invested');
