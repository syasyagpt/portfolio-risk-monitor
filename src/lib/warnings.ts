/** Deterministic warnings from the portfolio view. The calculator supplies every figure. */
import { formatDate, formatPct, formatShare } from './format';
import { APP_SETTINGS, isAbove } from './portfolio';
import type { PortfolioView } from './model';
import { seriesDrawdown, seriesVolatility } from './valuation';
import { SOURCES, type Source } from './notes';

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
  /** Source that supports the concept in `why` (the threshold itself is an app setting). */
  source: Source;
}

export function buildWarnings(view: PortfolioView): Warning[] {
  const out: Warning[] = [];
  const top = view.holdings[0];
  if (top && isAbove(top.weight, APP_SETTINGS.concentration)) {
    const share = formatShare(top.weight, APP_SETTINGS.concentration);
    const basis = view.basis === 'value' ? 'of your portfolio value' : 'of the money you invested';
    out.push({
      kind: 'concentration',
      title: `${top.stock.name} is ${share} ${basis}`,
      trigger: `Above the app’s ${formatPct(APP_SETTINGS.concentration)} review setting for one holding${view.basis === 'cost' ? ' (based on money invested)' : ''}.`,
      why: 'Its price moves drive your whole portfolio. FINRA calls this concentration risk: bigger losses when much of your money sits in one investment.',
      next: { label: 'Try a price drop', action: 'whatif' },
      holdingId: top.stock.id,
      source: SOURCES.finra,
    });
  }

  const vol = seriesVolatility(view.series.points);
  if (vol.status === 'ok' && isAbove(vol.value, APP_SETTINGS.dailyVolatility)) {
    out.push({
      kind: 'volatility',
      title: `Daily swings are ${formatPct(vol.value, { decimals: 2 })}`,
      trigger: `Above the app’s ${formatPct(APP_SETTINGS.dailyVolatility, { decimals: 2 })} review setting (last 20 sessions, trades excluded).`,
      why: 'Your holdings value has swung widely from session to session. Portfolio theory uses this spread of returns as a measure of risk.',
      next: { label: 'Review holdings', action: 'holdings' },
      source: SOURCES.cfa,
    });
  }

  const dd = seriesDrawdown(view.series.points);
  if (dd.status === 'ok' && isAbove(-dd.value.drawdown, APP_SETTINGS.drawdown)) {
    out.push({
      kind: 'drawdown',
      title: `Returns are ${formatPct(-dd.value.drawdown, { decimals: 2 })} below their peak`,
      trigger: `Above the app’s ${formatPct(APP_SETTINGS.drawdown)} review setting (peak on ${formatDate(dd.value.peakDate)}, trades excluded).`,
      why: 'Your investments are worth less than at their best point, after allowing for trades. Investment risk is the chance of an outcome you did not want.',
      next: { label: 'Inspect the chart', action: 'chart' },
      source: SOURCES.sc,
    });
  }
  return out;
}
