import { useEffect, useState } from 'react';
import type { ViewProps } from '../App';
import { APP_SETTINGS, weights } from '../lib/portfolio';
import { buildWarnings, type Warning } from '../lib/warnings';
import { formatPct } from '../lib/format';
import { WarningCard } from './WarningCard';
import { RiskChecks } from './RiskChecks';
import { WhatIf } from './WhatIf';
import { AskPanel } from './AskPanel';

export function RiskView({ store, intent, clearIntent, go }: ViewProps) {
  const { holdings, snapshots } = store.data;
  const warnings = buildWarnings(holdings, snapshots);
  const w = weights(holdings);
  const [whatIfFocus, setWhatIfFocus] = useState<{ token: number; holdingId?: string }>({ token: 0 });
  const [askFocus, setAskFocus] = useState<{ token: number; question?: string }>({ token: 0 });

  useEffect(() => {
    if (!intent) return;
    if (intent.target === 'whatif') setWhatIfFocus((f) => ({ token: f.token + 1, holdingId: intent.holdingId }));
    if (intent.target === 'ask') setAskFocus((f) => ({ token: f.token + 1, question: intent.question }));
    clearIntent();
  }, [intent, clearIntent]);

  const onNext = (warning: Warning) => {
    if (warning.next.action === 'whatif') setWhatIfFocus((f) => ({ token: f.token + 1, holdingId: warning.holdingId }));
    else if (warning.next.action === 'ask') setAskFocus((f) => ({ token: f.token + 1, question: 'What does volatility mean?' }));
    else go('overview', { target: 'chart' });
  };

  if (holdings.length === 0 && snapshots.length === 0) {
    return (
      <>
        <header className="page-head">
          <h1 id="view-heading" tabIndex={-1} className="page-title">
            Risk
          </h1>
        </header>
        <div className="empty">
          <h2 className="empty__title">Nothing to check yet</h2>
          <p className="empty__text">Add your holdings to see how concentrated your portfolio is.</p>
          <button type="button" className="button button--primary" onClick={() => go('holdings', { target: 'addHolding' })}>
            Add a holding
          </button>
        </div>
      </>
    );
  }

  return (
    <>
      <header className="page-head">
        <h1 id="view-heading" tabIndex={-1} className="page-title">
          Risk
        </h1>
        <p className="page-sub">Calculated from your entries. Limits are app settings, not rules.</p>
      </header>

      <div className="risk-grid">
        <div className="risk-grid__main">
          {warnings.length > 0 ? (
            warnings.map((wn) => <WarningCard key={wn.kind} warning={wn} onNext={onNext} />)
          ) : (
            <p className="ok-note">{holdings.length ? 'No check is above its app setting.' : 'Add holdings to check concentration.'}</p>
          )}
          <AskPanel kind={warnings[0]?.kind ?? null} initialQuestion={askFocus.question} focusNow={askFocus.token || undefined} />
        </div>

        <div className="risk-grid__side">
          <section className="card" aria-labelledby="checks-title">
            <h2 id="checks-title" className="card__title">Checks</h2>
            <RiskChecks holdings={holdings} snapshots={snapshots} />
            <p className="note">
              App settings: one holding above {formatPct(APP_SETTINGS.concentration)}, daily volatility above{' '}
              {formatPct(APP_SETTINGS.dailyVolatility, { decimals: 2 })}, or more than {formatPct(APP_SETTINGS.drawdown)} below the
              peak. Starter values for learning.
            </p>
          </section>

          {w ? (
            <WhatIf holdings={w} initialHoldingId={whatIfFocus.holdingId} focusNow={whatIfFocus.token || undefined} />
          ) : (
            <section className="card">
              <h2 className="card__title">What-if</h2>
              <p className="card__sub">Add holdings to try a move in one of them.</p>
            </section>
          )}
        </div>
      </div>
    </>
  );
}
