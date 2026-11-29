import { useEffect, useRef, useState } from 'react';
import { totalSen, whatIf, type Weighted } from '../lib/portfolio';
import { formatRM } from '../lib/money';
import { formatPct } from '../lib/format';

const PRESETS = [-30, -20, -10, 10] as const;

/** Optional tool: one holding moves by a chosen percentage, everything else unchanged. */
export function WhatIf({ holdings, initialHoldingId, focusNow }: { holdings: Weighted[]; initialHoldingId?: string; focusNow?: number }) {
  const [holdingId, setHoldingId] = useState(initialHoldingId ?? holdings[0]?.id);
  const [movePct, setMovePct] = useState('-20');
  const [announce, setAnnounce] = useState('');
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

  const holding = holdings.find((h) => h.id === holdingId) ?? holdings[0];
  const total = totalSen(holdings);
  const parsed = /^[-+−]?\d{1,4}(\.\d{1,2})?$/.test(movePct.trim()) ? Number(movePct.trim().replace('−', '-')) : NaN;
  const valid = Number.isFinite(parsed) && parsed >= -100 && parsed <= 1000;
  const result = holding && valid ? whatIf(holding.valueSen, total, parsed / 100) : null;

  useEffect(() => {
    if (result && holding)
      setAnnounce(`${holding.name} ${formatPct(result.move, { signed: true, maxDecimals: 2 })}: portfolio ${formatRM(result.changeSen, { signed: true })}, ${formatPct(result.changePct, { signed: true, maxDecimals: 2 })}, new total ${formatRM(result.resultSen)}.`);
  }, [result?.changeSen, holding?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!holding) return null;

  return (
    <section ref={sectionRef} className="card whatif" aria-labelledby="whatif-title" id="whatif">
      <h2 id="whatif-title" className="card__title">What-if</h2>
      <p className="card__sub">Move one holding and see the effect on your portfolio.</p>

      <div className="field-row">
        <div className="field">
          <label htmlFor="wi-holding">Holding</label>
          <select id="wi-holding" ref={selectRef} value={holding.id} onChange={(e) => setHoldingId(e.target.value)}>
            {holdings.map((h) => (
              <option key={h.id} value={h.id}>
                {h.name} ({formatRM(h.valueSen, { whole: h.valueSen >= 100_000 })})
              </option>
            ))}
          </select>
        </div>
        <div className="field">
          <label htmlFor="wi-move">Move (%)</label>
          <input
            id="wi-move"
            inputMode="decimal"
            value={movePct}
            onChange={(e) => setMovePct(e.target.value)}
            aria-describedby="wi-move-msg"
            aria-invalid={!valid ? true : undefined}
          />
          <p id="wi-move-msg" className={valid ? 'field__hint' : 'field__error'}>
            {valid ? 'Negative for a fall, e.g. −20.' : 'Enter a number from −100 to 1000.'}
          </p>
        </div>
      </div>
      <div className="pills" role="group" aria-label="Quick moves">
        {PRESETS.map((p) => (
          <button key={p} type="button" className="pill" aria-pressed={parsed === p} onClick={() => setMovePct(String(p))}>
            {p > 0 ? `+${p}%` : `−${Math.abs(p)}%`}
          </button>
        ))}
      </div>

      {result && (
        <dl className="result">
          <div className="result__row">
            <dt>Portfolio change</dt>
            <dd className={`tabular ${result.changeSen < 0 ? 'neg' : result.changeSen > 0 ? 'pos' : ''}`} data-testid="whatif-change">
              {formatRM(result.changeSen, { signed: true })} ({formatPct(result.changePct, { signed: true, maxDecimals: 2 })})
            </dd>
          </div>
          <div className="result__row result__row--total">
            <dt>New portfolio total</dt>
            <dd className="tabular" data-testid="whatif-total">{formatRM(result.resultSen)}</dd>
          </div>
        </dl>
      )}
      <p className="note">
        Assumes {holding.name} moves by this much and every other holding stays the same. It shows exposure, not a forecast.
      </p>
      <div role="status" aria-live="polite" className="visually-hidden">
        {announce}
      </div>
    </section>
  );
}
