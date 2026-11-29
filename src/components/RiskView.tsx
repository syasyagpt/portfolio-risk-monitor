import { useEffect, useState } from 'react';
import type { ViewProps } from '../App';
import { APP_SETTINGS } from '../lib/portfolio';
import { buildWarnings, type Warning } from '../lib/warnings';
import { formatPct } from '../lib/format';
import { WarningCard } from './WarningCard';
import { RiskChecks } from './RiskChecks';
import { WhatIf } from './WhatIf';
import { AskPanel } from './AskPanel';

export function RiskView({ store, view, intent, clearIntent, go }: ViewProps) {
  const warnings = buildWarnings(view);
  const [whatIfFocus, setWhatIfFocus] = useState<{ token: number; holdingId?: string }>({ token: 0 });
  const [askFocus, setAskFocus] = useState(0);

  useEffect(() => {
    if (!intent) return;
    if (intent.target === 'whatif') setWhatIfFocus((f) => ({ token: f.token + 1, holdingId: intent.holdingId }));
    if (intent.target === 'ask') setAskFocus((n) => n + 1);
    clearIntent();
  }, [intent, clearIntent]);

  const onNext = (w: Warning) => {
    if (w.next.action === 'whatif') setWhatIfFocus((f) => ({ token: f.token + 1, holdingId: w.holdingId }));
    else if (w.next.action === 'holdings') go('holdings');
    else go('overview', { target: 'chart' });
  };

  if (store.data.trades.length === 0) {
    return (
      <>
        <header className="page-head">
          <h1 id="view-heading" tabIndex={-1} className="page-title">Risk</h1>
        </header>
        <div className="empty">
          <h2 className="empty__title">Nothing to check yet</h2>
          <p className="empty__text">Add a purchase to see how concentrated your portfolio is.</p>
          <button type="button" className="button button--primary" onClick={() => go('overview', { target: 'addPurchase' })}>Add a purchase</button>
          <button type="button" className="text-link" onClick={store.enterDemo}>Try the demo</button>
        </div>
      </>
    );
  }

  return (
    <>
      <header className="page-head">
        <h1 id="view-heading" tabIndex={-1} className="page-title">Risk</h1>
        <p className="page-sub">Calculated from your records. Limits are app settings for learning, not rules.</p>
      </header>
      <div className="risk-grid">
        <div className="risk-grid__main">
          {warnings.length > 0 ? (
            warnings.map((w) => <WarningCard key={w.kind} warning={w} onNext={onNext} />)
          ) : (
            <p className="ok-note">No check is above its app limit.</p>
          )}
          <AskPanel kind={warnings[0]?.kind ?? null} focusNow={askFocus || undefined} onReview={() => go('holdings')} onTryDrop={() => setWhatIfFocus((f) => ({ token: f.token + 1, holdingId: view.holdings[0]?.stock.id }))} />
        </div>
        <div className="risk-grid__side">
          <section className="card" aria-labelledby="checks-title">
            <h2 id="checks-title" className="card__title">Checks</h2>
            <RiskChecks view={view} />
            <p className="note">
              App limits: one holding above {formatPct(APP_SETTINGS.concentration)}, daily volatility above {formatPct(APP_SETTINGS.dailyVolatility, { decimals: 2 })}, or
              more than {formatPct(APP_SETTINGS.drawdown)} below the peak. Example settings, not advice.
            </p>
          </section>
          {view.holdings.length > 0 && <WhatIf view={view} initialHoldingId={whatIfFocus.holdingId} focusNow={whatIfFocus.token || undefined} />}
        </div>
      </div>
    </>
  );
}
