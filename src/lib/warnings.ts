/** Deterministic warnings from the investor's own holdings and balance history. */
import { formatPct, formatShare } from './format';
import { APP_SETTINGS, isAbove, weights, type Holding } from './portfolio';
import { dailyVolatility, drawdown, type Snapshot } from './history';

export type WarningKind = 'concentration' | 'volatility' | 'drawdown';

export interface Warning {
  kind: WarningKind;
  /** What triggered it, with the calculated figure. */
  title: string;
  /** The threshold, labelled as an app setting. */
  trigger: string;
  /** Why it matters, in one sentence. */
  why: string;
  next: { label: string; action: 'whatif' | 'chart' | 'ask' };
  /** Holding the What-if should start with (concentration). */
  holdingId?: string;
}

export function buildWarnings(holdings: readonly Holding[], snapshots: readonly Snapshot[]): Warning[] {
  const out: Warning[] = [];
  const w = weights(holdings);
  if (w && isAbove(w[0].weight, APP_SETTINGS.concentration)) {
    const top = w[0];
    const all = w.length === 1;
    out.push({
      kind: 'concentration',
      title: all ? `${top.name} is your whole portfolio` : `${top.name} is ${formatShare(top.weight, APP_SETTINGS.concentration)} of your portfolio`,
      trigger: `Above the ${formatPct(APP_SETTINGS.concentration)} app setting for one holding.`,
      why: all
        ? 'Any fall in it is a fall in your whole portfolio.'
        : 'A fall in this one holding moves your whole portfolio more than a spread-out mix would.',
      next: { label: `See the effect of a fall`, action: 'whatif' },
      holdingId: top.id,
    });
  }

  const vol = dailyVolatility(snapshots);
  if (vol.status === 'ok' && isAbove(vol.value, APP_SETTINGS.dailyVolatility)) {
    out.push({
      kind: 'volatility',
      title: `Daily swings are ${formatPct(vol.value, { decimals: 2 })}`,
      trigger: `Above the ${formatPct(APP_SETTINGS.dailyVolatility, { decimals: 2 })} app setting (last 20 returns, adjusted for cash flows).`,
      why: 'Bigger swings mean a wider range of short-term outcomes, up or down.',
      next: { label: 'Ask what volatility means', action: 'ask' },
    });
  }

  const dd = drawdown(snapshots);
  if (dd.status === 'ok' && isAbove(-dd.value.drawdown, APP_SETTINGS.drawdown)) {
    out.push({
      kind: 'drawdown',
      title: `Returns are ${formatPct(-dd.value.drawdown, { decimals: 2 })} below their peak`,
      trigger: `Above the ${formatPct(APP_SETTINGS.drawdown)} app setting (adjusted for deposits and withdrawals).`,
      why: 'Your investments are worth less than at their best point, even after allowing for money moved in or out.',
      next: { label: 'Inspect the chart', action: 'chart' },
    });
  }
  return out;
}
