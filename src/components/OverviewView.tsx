import { useEffect, useState } from 'react';
import type { ViewProps } from '../App';
import { buildWarnings, type Warning } from '../lib/warnings';
import { formatRM } from '../lib/money';
import { formatDate, formatPct } from '../lib/format';
import { WarningCard } from './WarningCard';
import { ValueCard } from './ValueCard';
import { RiskChecks } from './RiskChecks';
import { HoldingRows } from './HoldingRows';
import { TradeForm } from './TradeForm';

export function OverviewView({ store, view, intent, clearIntent, go }: ViewProps) {
  const [adding, setAdding] = useState(false);
  const [chartFocus, setChartFocus] = useState(0);
  const [saved, setSaved] = useState('');

  useEffect(() => {
    if (!intent) return;
    if (intent.target === 'chart') setChartFocus((n) => n + 1);
    if (intent.target === 'addPurchase') setAdding(true);
    clearIntent();
  }, [intent, clearIntent]);

  const { trades, stocks, legacy } = store.data;
  const warnings = buildWarnings(view);
  const onNext = (w: Warning) => {
    if (w.next.action === 'whatif') go('risk', { target: 'whatif', holdingId: w.holdingId });
    else if (w.next.action === 'holdings') go('holdings');
    else setChartFocus((n) => n + 1);
  };

  const form = adding && (
    <TradeForm
      kind="buy"
      stocks={stocks}
      trades={trades}
      onCancel={() => setAdding(false)}
      onSave={(t, s) => {
        store.addTrade(t, s);
        setAdding(false);
        setSaved('Purchase saved.');
        setTimeout(() => document.getElementById('view-heading')?.focus(), 0);
      }}
    />
  );

  if (trades.length === 0) {
    return (
      <>
        <header className="page-head">
          <h1 id="view-heading" tabIndex={-1} className="balance-label">Your portfolio</h1>
          <p className="page-value page-value--empty tabular">RM0.00</p>
        </header>
        {form || (
          <section className="hero" aria-labelledby="start-title">
            <h2 id="start-title" className="hero__title">Track your shares in one place</h2>
            <p className="hero__text">Record each purchase once. See what you hold and where your risk sits. Everything stays in this browser.</p>
            <button type="button" className="button button--primary button--wide" onClick={() => setAdding(true)}>
              Add a purchase
            </button>
            <button type="button" className="text-link" onClick={store.enterDemo}>
              Try the demo
            </button>
          </section>
        )}
        {legacy && (
          <p className="note">
            Records from the earlier version of this app are kept under{' '}
            <a href="#/history">History</a>.
          </p>
        )}
      </>
    );
  }

  const valued = view.basis === 'value';
  const unrealised = valued ? view.totalValueSen! - view.totalCostSen : null;
  const showChart = view.provider.mode !== 'none' && view.series.points.length > 0;

  return (
    <>
      <header className="page-head page-head--row">
        <div>
          <h1 id="view-heading" tabIndex={-1} className="balance-label">
            {valued ? 'Holdings value' : 'Money invested'}
          </h1>
          <p className="page-value tabular">{formatRM(valued ? view.totalValueSen! : view.totalCostSen)}</p>
          {valued ? (
            <p className="page-sub tabular">
              {unrealised !== null && view.totalCostSen > 0 && (
                <span className={unrealised > 0 ? 'pos' : unrealised < 0 ? 'neg' : ''}>
                  {formatRM(unrealised, { signed: true })} ({formatPct(unrealised / view.totalCostSen, { signed: true, maxDecimals: 2 })}) unrealised
                </span>
              )}{' '}
              · as of {formatDate(view.valuationDate!)} · {view.provider.label}
            </p>
          ) : (
            <p className="page-sub">What you paid for the shares you hold. {view.costReason}</p>
          )}
        </div>
        {!adding && (
          <button type="button" className="button button--primary" onClick={() => setAdding(true)}>
            Add a purchase
          </button>
        )}
      </header>

      <p role="status" className={saved ? 'status-line' : 'visually-hidden'}>{saved}</p>
      {form}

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
          {showChart ? (
            <ValueCard series={view.series} provider={view.provider} focusToken={chartFocus || undefined} />
          ) : (
            <section className="card" aria-labelledby="prices-title">
              <h2 id="prices-title" className="card__title">Daily prices are unavailable</h2>
              <p className="card__sub">
                Values use the money you invested. This free app has no live Bursa Malaysia feed, because no free source allows public display.
                Have a file of closing prices? You can import it under <a href="#/history">History</a> (optional).
              </p>
            </section>
          )}
        </div>

        <section className="card overview-grid__risk" aria-labelledby="summary-title">
          <div className="section-head">
            <h2 id="summary-title" className="card__title">Risk summary</h2>
            <a className="text-link" href="#/risk">Open Risk</a>
          </div>
          <RiskChecks view={view} />
        </section>

        {view.holdings.length > 0 && (
          <section className="overview-grid__holdings" aria-labelledby="hold-title">
            <div className="section-head">
              <h2 id="hold-title" className="section-title">Holdings</h2>
              <a className="text-link" href="#/holdings">Details</a>
            </div>
            <HoldingRows view={view} />
          </section>
        )}
      </div>
    </>
  );
}
