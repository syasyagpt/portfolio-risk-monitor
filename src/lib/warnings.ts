/** Deterministic warnings from the portfolio view. The calculator supplies every figure. */
import { formatPct, formatShare } from './format';
import { APP_SETTINGS, isAbove } from './portfolio';
import type { PortfolioView } from './model';
import { seriesDrawdown, seriesVolatility } from './valuation';

export type WarningKind = 'concentration' | 'volatility' | 'drawdown';

export interface Warning {
  kind: WarningKind;
  title: string;
  /** Threshold, labelled as an app setting, and the basis of the figure. */
  trigger: string;
  /** Why it matters, two short sentences. */
  why: string;
  next: { label: string; action: 'whatif' | 'holdings' | 'chart' };
  holdingId?: string;
}

export function buildWarnings(view: PortfolioView): Warning[] {
  const out: Warning[] = [];
  const top = view.holdings[0];
  if (top && isAbove(top.weight, APP_SETTINGS.concentration)) {
    const share = formatShare(top.weight, APP_SETTINGS.concentration);
    const basis = view.basis === 'value' ? 'of your portfolio value' : 'of the money you invested';
    out.push({
      kind: 'concentration',
      title: view.holdings.length === 1 ? `${top.stock.name} is your only holding` : `${top.stock.name} is ${share} ${basis}`,
      trigger: `Above the app’s ${formatPct(APP_SETTINGS.concentration)} example limit for one holding${view.basis === 'cost' ? ' (based on money invested)' : ''}.`,
      why: 'When one stock is this large, its ups and downs move your whole portfolio. A fall in it would hurt more than the same fall in a smaller holding.',
      next: { label: 'Try a price drop', action: 'whatif' },
      holdingId: top.stock.id,
    });
  }

  const vol = seriesVolatility(view.series.points);
  if (vol.status === 'ok' && isAbove(vol.value, APP_SETTINGS.dailyVolatility)) {
    out.push({
      kind: 'volatility',
      title: `Daily swings are ${formatPct(vol.value, { decimals: 2 })}`,
      trigger: `Above the app’s ${formatPct(APP_SETTINGS.dailyVolatility, { decimals: 2 })} example limit (last 20 trading days, trades excluded).`,
      why: 'Your holdings value has been moving a lot from day to day. Bigger swings mean a wider range of short-term outcomes, up or down.',
      next: { label: 'Review holdings', action: 'holdings' },
    });
  }

  const dd = seriesDrawdown(view.series.points);
  if (dd.status === 'ok' && isAbove(-dd.value.drawdown, APP_SETTINGS.drawdown)) {
    out.push({
      kind: 'drawdown',
      title: `Returns are ${formatPct(-dd.value.drawdown, { decimals: 2 })} below their peak`,
      trigger: `Above the app’s ${formatPct(APP_SETTINGS.drawdown)} example limit (trades excluded).`,
      why: 'Your investments are worth less than at their best point, even after allowing for shares bought or sold. Check whether one holding is driving the fall.',
      next: { label: 'Inspect the chart', action: 'chart' },
    });
  }
  return out;
}
