import { useEffect, useRef, useState } from 'react';
import type { ViewProps } from '../App';
import { APP_SETTINGS, latestValuation, totalSen, weights, type Holding } from '../lib/portfolio';
import { formatDecimal, formatPrice, formatRM } from '../lib/money';
import { formatDate, formatShare } from '../lib/format';
import { HoldingForm } from './HoldingForm';

export function HoldingsView({ store, intent, clearIntent }: ViewProps) {
  const { holdings } = store.data;
  const [mode, setMode] = useState<{ kind: 'none' } | { kind: 'add' } | { kind: 'edit'; id: string }>({ kind: 'none' });
  const [message, setMessage] = useState('');
  const focusAfter = useRef<string | null>(null);

  useEffect(() => {
    if (intent?.target === 'addHolding') {
      setMode({ kind: 'add' });
      clearIntent();
    }
  }, [intent, clearIntent]);

  useEffect(() => {
    if (!focusAfter.current) return;
    document.getElementById(focusAfter.current)?.focus();
    focusAfter.current = null;
  });

  const w = weights(holdings);
  const total = totalSen(holdings);
  const latest = latestValuation(holdings);
  const names = (exceptId?: string) => holdings.filter((h) => h.id !== exceptId).map((h) => h.name.toLowerCase());

  function describeTop(next: Holding[]) {
    const nw = weights(next);
    return nw ? ` Largest: ${nw[0].name}, ${formatShare(nw[0].weight, APP_SETTINGS.concentration)}.` : '';
  }

  return (
    <div className="narrow">
      <header className="page-head page-head--row">
        <div>
          <h1 id="view-heading" tabIndex={-1} className="page-title">
            Holdings
          </h1>
          {holdings.length > 0 && (
            <p className="page-sub tabular">
              {formatRM(total)} · {holdings.length} {holdings.length === 1 ? 'holding' : 'holdings'}
              {latest ? ` · user-entered, latest ${formatDate(latest)}` : ''}
            </p>
          )}
        </div>
        {mode.kind === 'none' && holdings.length > 0 && (
          <button id="add-holding" type="button" className="button button--primary" onClick={() => setMode({ kind: 'add' })}>
            + Add
          </button>
        )}
      </header>

      <p role="status" className={message ? 'status-line' : 'visually-hidden'}>
        {message}
      </p>

      {mode.kind === 'add' && (
        <HoldingForm
          takenNames={names()}
          onCancel={() => {
            setMode({ kind: 'none' });
            focusAfter.current = holdings.length ? 'add-holding' : 'add-first';
          }}
          onSave={(h) => {
            store.addHolding(h);
            setMode({ kind: 'none' });
            setMessage(`Added ${h.name}, ${formatRM(h.valueSen)}.${describeTop([...holdings, h])}`);
            focusAfter.current = 'add-holding';
          }}
        />
      )}

      {holdings.length === 0 && mode.kind !== 'add' && (
        <div className="empty">
          <h2 className="empty__title">No holdings yet</h2>
          <p className="empty__text">Add each holding with its current value. It stays in this browser.</p>
          <button id="add-first" type="button" className="button button--primary" onClick={() => setMode({ kind: 'add' })}>
            Add a holding
          </button>
        </div>
      )}

      {w && (
        <ul className="list-card" aria-label="Holdings, largest first">
          {w.map((h) =>
            mode.kind === 'edit' && mode.id === h.id ? (
              <li key={h.id} className="list-card__form">
                <HoldingForm
                  existing={h}
                  takenNames={names(h.id)}
                  onCancel={() => {
                    setMode({ kind: 'none' });
                    focusAfter.current = `edit-${h.id}`;
                  }}
                  onSave={(next) => {
                    store.updateHolding(next);
                    setMode({ kind: 'none' });
                    setMessage(`Saved ${next.name}, ${formatRM(next.valueSen)}.${describeTop(holdings.map((x) => (x.id === next.id ? next : x)))}`);
                    focusAfter.current = `edit-${h.id}`;
                  }}
                  onDelete={() => {
                    store.removeHolding(h.id);
                    setMode({ kind: 'none' });
                    setMessage('');
                    focusAfter.current = holdings.length > 1 ? 'add-holding' : 'add-first';
                  }}
                />
              </li>
            ) : (
              <li key={h.id}>
                <button
                  id={`edit-${h.id}`}
                  type="button"
                  className="row row--button"
                  aria-label={`${h.name}, ${formatRM(h.valueSen)}, ${formatShare(h.weight, APP_SETTINGS.concentration)}. Edit`}
                  onClick={() => setMode({ kind: 'edit', id: h.id })}
                >
                  <span className="row__main">
                    <span className="row__title">{h.name}</span>
                    <span className="row__sub">
                      {h.method === 'quantity' && h.quantity && h.price
                        ? `${formatDecimal(h.quantity)} × ${formatPrice(h.price)} · `
                        : 'User-entered · '}
                      {formatDate(h.valuedOn)}
                    </span>
                  </span>
                  <span className="row__figures tabular">
                    <span className="row__value">{formatRM(h.valueSen)}</span>
                    <span className={h.weight > APP_SETTINGS.concentration ? 'row__sub warn-text' : 'row__sub'}>
                      {formatShare(h.weight, APP_SETTINGS.concentration)}
                    </span>
                  </span>
                  <span className="row__chevron" aria-hidden="true">›</span>
                </button>
              </li>
            ),
          )}
        </ul>
      )}
      {holdings.length > 0 && total === 0 && <p className="note">Weights need a total above RM0.</p>}

      <section className="data-note" aria-labelledby="data-title">
        <h2 id="data-title" className="data-note__title">
          Your data
        </h2>
        <p>
          Stored only in this browser on this device. No account, no server. Clearing your browser data removes it.
        </p>
        {(holdings.length > 0 || store.data.snapshots.length > 0) && (
          <button
            type="button"
            className="button button--small button--danger-quiet"
            onClick={() => {
              if (window.confirm('Delete all holdings and balance history stored in this browser? This cannot be undone.')) {
                store.clearAll();
                setMode({ kind: 'none' });
                setMessage('All data in this browser was deleted.');
              }
            }}
          >
            Delete all data
          </button>
        )}
      </section>
    </div>
  );
}
