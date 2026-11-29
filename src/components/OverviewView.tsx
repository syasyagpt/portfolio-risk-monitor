import { useEffect, useState } from 'react';
import type { ViewProps } from '../App';
import { APP_SETTINGS, latestValuation, totalSen, weights } from '../lib/portfolio';
import { buildWarnings, type Warning } from '../lib/warnings';
import { formatRM } from '../lib/money';
import { formatDate, formatShare } from '../lib/format';
import { WarningCard } from './WarningCard';
import { HistoryCard } from './HistoryCard';
import { RiskChecks } from './RiskChecks';

export function OverviewView({ store, intent, clearIntent, go }: ViewProps) {
  const { holdings, snapshots } = store.data;
  const [chartFocus, setChartFocus] = useState(0);
  const [openImport, setOpenImport] = useState(false);

  useEffect(() => {
    if (!intent) return;
    if (intent.target === 'chart') setChartFocus((n) => n + 1);
    if (intent.target === 'importCsv') setOpenImport(true);
    clearIntent();
  }, [intent, clearIntent]);

  const w = weights(holdings);
  const total = totalSen(holdings);
  const latest = latestValuation(holdings);
  const warnings = buildWarnings(holdings, snapshots);

  const onNext = (warning: Warning) => {
    if (warning.next.action === 'whatif') go('risk', { target: 'whatif', holdingId: warning.holdingId });
    else if (warning.next.action === 'ask') go('risk', { target: 'ask', question: 'What does volatility mean?' });
    else setChartFocus((n) => n + 1);
  };

  return (
    <>
      <header className="page-head">
        <h1 id="view-heading" tabIndex={-1} className="balance-label">
          Your portfolio
        </h1>
        {holdings.length > 0 ? (
          <>
            <p className="page-value tabular">{formatRM(total)}</p>
            <p className="page-sub">
              User-entered values{latest ? `, latest ${formatDate(latest)}` : ''} · {holdings.length}{' '}
              {holdings.length === 1 ? 'holding' : 'holdings'}
            </p>
          </>
        ) : (
          <p className="page-value page-value--empty tabular">RM0.00</p>
        )}
      </header>

      {holdings.length === 0 && (
        <section className="hero" aria-labelledby="start-title">
          <h2 id="start-title" className="hero__title">Start with your holdings</h2>
          <p className="hero__text">Enter each holding and its value in RM to see your largest exposure. Everything stays in this browser.</p>
          <button type="button" className="button button--primary" onClick={() => go('holdings', { target: 'addHolding' })}>
            Add a holding
          </button>
        </section>
      )}

      <div className="overview-grid">
        {warnings.length > 0 && (
          <div className="overview-grid__alert">
            <WarningCard warning={warnings[0]} onNext={onNext} />
            {warnings.length > 1 && (
              <a className="text-link" href="#/risk">
                {warnings.length - 1} more {warnings.length === 2 ? 'check needs' : 'checks need'} a look →
              </a>
            )}
          </div>
        )}

        <div className="overview-grid__chart">
          <HistoryCard store={store} openImport={openImport} focusChart={chartFocus || undefined} />
        </div>

        {(holdings.length > 0 || snapshots.length > 1) && (
          <section className="card overview-grid__risk" aria-labelledby="summary-title">
            <div className="section-head">
              <h2 id="summary-title" className="card__title">Risk summary</h2>
              <a className="text-link" href="#/risk">
                Open Risk
              </a>
            </div>
            <RiskChecks holdings={holdings} snapshots={snapshots} />
          </section>
        )}

        {w && (
          <section className="overview-grid__holdings" aria-labelledby="hold-title">
            <div className="section-head">
              <h2 id="hold-title" className="section-title">Holdings</h2>
              <a className="text-link" href="#/holdings">
                Edit
              </a>
            </div>
            <ul className="list-card list-card--grid">
              {w.map((h) => {
                const over = h.weight > APP_SETTINGS.concentration;
                return (
                  <li key={h.id} className="row">
                    <span className="row__main">
                      <span className="row__title">{h.name}</span>
                      <span className="row__sub">{formatDate(h.valuedOn)}</span>
                    </span>
                    <span className={`row__bar${over ? ' row__bar--over' : ''}`} aria-hidden="true">
                      <span style={{ width: `${h.weight * 100}%` }} />
                      <i style={{ left: `${APP_SETTINGS.concentration * 100}%` }} />
                    </span>
                    <span className="row__figures tabular">
                      <span className="row__value">{formatRM(h.valueSen)}</span>
                      <span className={over ? 'row__sub warn-text' : 'row__sub'}>{formatShare(h.weight, APP_SETTINGS.concentration)}</span>
                    </span>
                  </li>
                );
              })}
            </ul>
          </section>
        )}
      </div>
    </>
  );
}
