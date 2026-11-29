import type { Holding } from '../lib/portfolio';
import { APP_SETTINGS, isAbove, weights } from '../lib/portfolio';
import { dailyVolatility, drawdown, type Snapshot } from '../lib/history';
import { formatPct, formatShare } from '../lib/format';

interface Row {
  label: string;
  setting: string;
  value: string;
  status: 'review' | 'ok' | 'na';
  note?: string;
}

/** The three checks, with insufficient-data states where a figure is not supported. */
export function RiskChecks({ holdings, snapshots }: { holdings: readonly Holding[]; snapshots: readonly Snapshot[] }) {
  const w = weights(holdings);
  const vol = dailyVolatility(snapshots);
  const dd = drawdown(snapshots);

  const rows: Row[] = [
    w
      ? {
          label: 'Largest holding',
          setting: formatPct(APP_SETTINGS.concentration),
          value: formatShare(w[0].weight, APP_SETTINGS.concentration),
          status: isAbove(w[0].weight, APP_SETTINGS.concentration) ? 'review' : 'ok',
          note: w[0].name,
        }
      : { label: 'Largest holding', setting: formatPct(APP_SETTINGS.concentration), value: 'No holdings', status: 'na', note: 'Add holdings to check.' },
    vol.status === 'ok'
      ? {
          label: 'Daily volatility',
          setting: formatPct(APP_SETTINGS.dailyVolatility, { decimals: 2 }),
          value: formatPct(vol.value, { decimals: 2 }),
          status: isAbove(vol.value, APP_SETTINGS.dailyVolatility) ? 'review' : 'ok',
          note: 'Last 20 returns, after cash flows',
        }
      : { label: 'Daily volatility', setting: formatPct(APP_SETTINGS.dailyVolatility, { decimals: 2 }), value: 'Not enough data', status: 'na', note: vol.reason },
    dd.status === 'ok'
      ? {
          label: 'Below peak',
          setting: formatPct(APP_SETTINGS.drawdown),
          value: formatPct(-dd.value.drawdown, { decimals: 2 }),
          status: isAbove(-dd.value.drawdown, APP_SETTINGS.drawdown) ? 'review' : 'ok',
          note: 'Returns after cash flows',
        }
      : { label: 'Below peak', setting: formatPct(APP_SETTINGS.drawdown), value: 'Not enough data', status: 'na', note: dd.reason },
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
              {r.status === 'review' ? `Above ${r.setting}` : r.status === 'ok' ? `Within ${r.setting}` : `App setting ${r.setting}`}
            </span>
          </div>
        </li>
      ))}
    </ul>
  );
}
