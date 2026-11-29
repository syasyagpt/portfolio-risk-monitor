import type { PortfolioView } from '../lib/model';
import { APP_SETTINGS, isAbove } from '../lib/portfolio';
import { seriesDrawdown, seriesVolatility } from '../lib/valuation';
import { formatPct, formatShare } from '../lib/format';

interface Row {
  label: string;
  setting: string;
  value: string;
  status: 'review' | 'ok' | 'na';
  note: string;
}

/** The three checks, with insufficient-data states where a figure is not supported. */
export function RiskChecks({ view }: { view: PortfolioView }) {
  const top = view.holdings[0];
  const vol = seriesVolatility(view.series.points);
  const dd = seriesDrawdown(view.series.points);
  const noPrices = view.provider.mode === 'none';

  const rows: Row[] = [
    top
      ? {
          label: 'Largest holding',
          setting: formatPct(APP_SETTINGS.concentration),
          value: formatShare(top.weight, APP_SETTINGS.concentration),
          status: isAbove(top.weight, APP_SETTINGS.concentration) ? 'review' : 'ok',
          note: `${top.stock.name} · ${view.basis === 'value' ? 'by value' : 'by money invested'}`,
        }
      : { label: 'Largest holding', setting: formatPct(APP_SETTINGS.concentration), value: 'No holdings', status: 'na', note: 'Add a purchase to check.' },
    vol.status === 'ok'
      ? {
          label: 'Daily volatility',
          setting: formatPct(APP_SETTINGS.dailyVolatility, { decimals: 2 }),
          value: formatPct(vol.value, { decimals: 2 }),
          status: isAbove(vol.value, APP_SETTINGS.dailyVolatility) ? 'review' : 'ok',
          note: 'Last 20 trading days, trades excluded',
        }
      : { label: 'Daily volatility', setting: formatPct(APP_SETTINGS.dailyVolatility, { decimals: 2 }), value: 'Not enough data', status: 'na', note: noPrices ? 'Needs daily prices.' : vol.reason },
    dd.status === 'ok'
      ? {
          label: 'Below peak',
          setting: formatPct(APP_SETTINGS.drawdown),
          value: formatPct(-dd.value.drawdown, { decimals: 2 }),
          status: isAbove(-dd.value.drawdown, APP_SETTINGS.drawdown) ? 'review' : 'ok',
          note: 'Market returns, trades excluded',
        }
      : { label: 'Below peak', setting: formatPct(APP_SETTINGS.drawdown), value: 'Not enough data', status: 'na', note: noPrices ? 'Needs daily prices.' : dd.reason },
  ];

  return (
    <ul className="checks">
      {rows.map((r) => (
        <li key={r.label} className="check">
          <div className="check__main">
            <span className="check__label">{r.label}</span>
            <span className="check__note">{r.note}</span>
          </div>
          <div className="check__result">
            <span className={`check__value tabular${r.status === 'na' ? ' check__value--na' : ''}`}>{r.value}</span>
            <span className={`check__status check__status--${r.status}`}>
              {r.status === 'review' ? `Above ${r.setting}` : r.status === 'ok' ? `Within ${r.setting}` : `App limit ${r.setting}`}
            </span>
          </div>
        </li>
      ))}
    </ul>
  );
}
