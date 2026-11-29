import { useEffect, useRef, useState } from 'react';
import type { PortfolioView } from '../lib/model';
import { whatIf } from '../lib/portfolio';
import { formatRM } from '../lib/money';
import { formatDate, formatPct } from '../lib/format';

const PRESETS = [-30, -20, -10, 10] as const;

/** Pick a holding and a percentage change; every other holding stays the same. */
export function WhatIf({ view, initialHoldingId, focusNow }: { view: PortfolioView; initialHoldingId?: string; focusNow?: number }) {
  const holdings = view.holdings;
  const [holdingId, setHoldingId] = useState(initialHoldingId ?? holdings[0]?.stock.id);
  const [movePct, setMovePct] = useState('-20');
  const selectRef = useRef<HTMLSelectElement>(null);
  const sectionRef = useRef<HTMLElement>(null);

  useEffect(() => {
    if (initialHoldingId) setHoldingId(initialHoldingId);
  }, [initialHoldingId]);
  useEffect(() => {
    if (!focusNow) return;
    sectionRef.current?.scrollIntoView({ block: 'start' });
    selectRef.current?.focus({ preventScroll: true });
  }, [focusNow]);

  const h = holdings.find((x) => x.stock.id === holdingId) ?? holdings[0];
  if (!h) return null;
  const valued = view.basis === 'value';
  const amount = (x: (typeof holdings)[number]) => (valued ? x.valueSen! : x.costSen);
  const total = holdings.reduce((s, x) => s + amount(x), 0);
  const raw = movePct.trim().replace('−', '-');
  const parsed = /^[-+]?\d{1,4}(\.\d{1,2})?$/.test(raw) ? Number(raw) : NaN;
  const valid = Number.isFinite(parsed) && parsed >= -100 && parsed <= 1000;
  const result = valid ? whatIf(amount(h), total, parsed / 100) : null;

  return (
    <section ref={sectionRef} className="card whatif" aria-labelledby="whatif-title" id="whatif">
      <h2 id="whatif-title" className="card__title">What-if: a price change</h2>
      <p className="card__sub">
        Basis: {valued ? `holdings value on ${formatDate(view.valuationDate!)}` : 'money invested (no current prices)'}.
      </p>
      <div className="field-row">
        <div className="field">
          <label htmlFor="wi-holding">Holding</label>
          <select id="wi-holding" ref={selectRef} value={h.stock.id} onChange={(e) => setHoldingId(e.target.value)}>
            {holdings.map((x) => (
              <option key={x.stock.id} value={x.stock.id}>{x.stock.name} ({formatRM(amount(x), { whole: amount(x) >= 100_000 })})</option>
            ))}
          </select>
        </div>
        <div className="field">
          <label htmlFor="wi-move">Change (%)</label>
          <input id="wi-move" inputMode="decimal" value={movePct} onChange={(e) => setMovePct(e.target.value)} aria-describedby="wi-move-msg" aria-invalid={!valid ? true : undefined} />
          <p id="wi-move-msg" className={valid ? 'field__hint' : 'field__error'}>{valid ? 'Negative for a fall.' : 'Enter −100 to 1000.'}</p>
        </div>
      </div>
      <div className="pills" role="group" aria-label="Quick changes">
        {PRESETS.map((p) => (
          <button key={p} type="button" className="pill" aria-pressed={parsed === p} onClick={() => setMovePct(String(p))}>
            {p > 0 ? `+${p}%` : `−${Math.abs(p)}%`}
          </button>
        ))}
      </div>
      {result && (
        <dl className="result" aria-live="polite">
          <div className="result__row">
            <dt>What-if</dt>
            <dd className="tabular">{h.stock.name} {formatPct(result.move, { signed: true, maxDecimals: 2 })}</dd>
          </div>
          <div className="result__row">
            <dt>Portfolio change</dt>
            <dd className={`tabular ${result.changeSen < 0 ? 'neg' : result.changeSen > 0 ? 'pos' : ''}`} data-testid="whatif-change">
              {formatRM(result.changeSen, { signed: true })} ({formatPct(result.changePct, { signed: true, maxDecimals: 2 })})
            </dd>
          </div>
          <div className="result__row result__row--total">
            <dt>New total</dt>
            <dd className="tabular" data-testid="whatif-total">{formatRM(result.resultSen)}</dd>
          </div>
        </dl>
      )}
      <p className="note">Assumes only {h.stock.name} changes and every other holding stays the same. A simulation: it does not change your records, chart or performance, and is not a forecast.</p>
    </section>
  );
}
