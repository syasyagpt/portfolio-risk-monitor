import { useEffect, useState } from 'react';
import type { ViewProps } from '../App';
import { buildWarnings, type Warning } from '../lib/warnings';
import { priceStatus } from '../lib/model';
import { seriesDrawdown, seriesVolatility } from '../lib/valuation';
import { formatRM } from '../lib/money';
import { formatDate, formatPct } from '../lib/format';
import { WarningCard } from './WarningCard';
import { ValueCard } from './ValueCard';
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
  const status = priceStatus(view, stocks);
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
      priceNote={store.mode === 'personal' ? status.summary : undefined}
      onCancel={() => setAdding(false)}
      onSave={(t, s) => {
        if (!store.addTrade(t, s).ok) return;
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
            <p className="hero__text">Record each purchase once to see what you hold and where your risk sits. No account needed.</p>
            <button type="button" className="button button--primary button--wide" onClick={() => setAdding(true)}>Add a purchase</button>
            <button type="button" className="text-link" onClick={store.enterDemo}>Try the demo</button>
          </section>
        )}
        {legacy && (
          <p className="note">
            Records from the earlier version of this app are kept under <a href="#/history">History</a>.
          </p>
        )}
      </>
    );
  }

  const valued = view.basis === 'value';
  const open = valued ? view.totalValueSen! - view.totalCostSen : null;
  const showChart = view.provider.mode !== 'none' && view.series.points.length > 0;
  const vol = seriesVolatility(view.series.points);
  const dd = seriesDrawdown(view.series.points);
  const notAssessed = [vol, dd].filter((m) => m.status !== 'ok').length;

  return (
    <>
      <header className="page-head page-head--row">
        <div>
          <h1 id="view-heading" tabIndex={-1} className="balance-label">{valued ? 'Holdings value' : 'Remaining purchase cost'}</h1>
          <p className="page-value tabular">{formatRM(valued ? view.totalValueSen! : view.totalCostSen)}</p>
          <p className="page-sub tabular">
            {valued ? (
              <>
                {open !== null && view.totalCostSen > 0 && (
                  <span className={open > 0 ? 'pos' : open < 0 ? 'neg' : ''}>
                    {formatRM(open, { signed: true })} ({formatPct(open / view.totalCostSen, { signed: true, maxDecimals: 2 })}) on open holdings
                  </span>
                )}{' '}
                · {formatDate(view.valuationDate!)} · {view.provider.label}
              </>
            ) : view.holdings.length ? (
              <>What you paid for the shares you hold. {view.costReason}</>
            ) : view.ledgerProblems.length >= trades.length ? (
              <>Nothing can be counted until the transaction marked “Needs fixing” under History is changed or deleted.</>
            ) : (
              <>All shares sold. Realised {formatRM(view.realisedSen, { signed: true })}.</>
            )}
          </p>
        </div>
        {!adding && <button type="button" className="button button--primary" onClick={() => setAdding(true)}>Add a purchase</button>}
      </header>

      <p role="status" className={saved ? 'status-line' : 'visually-hidden'}>{saved}</p>
      {form}

      <div className="overview-grid">
        <div className="overview-grid__chart">
          {showChart ? (
            <ValueCard series={view.series} provider={view.provider} status={status.summary} focusToken={chartFocus || undefined} />
          ) : (
            <section className="card chart-placeholder" aria-labelledby="prices-title">
              <h2 id="prices-title" className="card__title">Daily chart</h2>
              <p className="card__sub">{status.summary}</p>
              <p className="note">
                This free app has no live Bursa Malaysia prices. If you have a file of closing prices, you can add it under <a href="#/history">History</a>.
              </p>
            </section>
          )}
        </div>

        <div className="overview-grid__side">
          {warnings.length > 0 ? <WarningCard warning={warnings[0]} onNext={onNext} /> : view.holdings.length > 0 && <p className="ok-note">No risk check is above its review setting.</p>}
          <nav className="link-list" aria-label="More detail">
            <a className="link-row" href="#/holdings">
              <span>
                <span className="link-row__title">Holdings</span>
                <span className="link-row__sub">
                  {view.holdings.length} {view.holdings.length === 1 ? 'stock' : 'stocks'} · {valued ? 'share of portfolio value' : 'share of money invested'}
                </span>
              </span>
              <span aria-hidden="true">›</span>
            </a>
            <a className="link-row" href="#/risk">
              <span>
                <span className="link-row__title">Risk checks and what-if</span>
                <span className="link-row__sub">
                  {warnings.length} above review settings{notAssessed ? ` · ${notAssessed} not assessable yet` : ''}
                </span>
              </span>
              <span aria-hidden="true">›</span>
            </a>
          </nav>
        </div>
      </div>
    </>
  );
}
