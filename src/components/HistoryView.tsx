import { useState, type ChangeEvent } from 'react';
import type { ViewProps } from '../App';
import type { Trade } from '../lib/ledger';
import { normKey, parsePriceCsv, type PriceCsvResult } from '../lib/prices';
import { formatRM } from '../lib/money';
import { formatDate } from '../lib/format';
import { TradeList } from './TradeList';
import { TradeForm } from './TradeForm';

export function HistoryView({ store }: ViewProps) {
  const { stocks, trades, prices, legacy } = store.data;
  const demo = store.mode === 'demo';
  const [editing, setEditing] = useState<Trade | null>(null);
  const [message, setMessage] = useState('');
  const [csv, setCsv] = useState<(PriceCsvResult & { file: string }) | null>(null);
  const [readError, setReadError] = useState('');

  async function onFile(e: ChangeEvent<HTMLInputElement>) {
    setCsv(null);
    setReadError('');
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      setCsv({ ...parsePriceCsv(await file.text()), file: file.name });
    } catch {
      setReadError('The file could not be read. Save it as a plain .csv file and try again.');
    }
  }
  const myKeys = new Set(stocks.flatMap((s) => [normKey(s.name), ...(s.code ? [normKey(s.code)] : [])]));
  const csvOk = csv && csv.errors.length === 0 && csv.rows > 0;

  return (
    <div className="narrow">
      <header className="page-head">
        <h1 id="view-heading" tabIndex={-1} className="page-title">History</h1>
        <p className="page-sub">Every transaction, optional price files and older records.</p>
      </header>
      <p role="status" className={message ? 'status-line' : 'visually-hidden'}>{message}</p>

      <section className="section" aria-labelledby="tx-title">
        <h2 id="tx-title" className="section-title">Transactions</h2>
        {editing && (
          <TradeForm
            kind={editing.kind}
            existing={editing}
            stocks={stocks}
            trades={trades}
            onCancel={() => setEditing(null)}
            onSave={(t, s) => {
              store.updateTrade(t, s);
              setEditing(null);
              setMessage('Changes saved. Values from that date onward were recalculated.');
            }}
            onDelete={() => {
              store.removeTrade(editing.id, 'transaction');
              setEditing(null);
              setMessage('');
            }}
          />
        )}
        <TradeList stocks={stocks} trades={trades} onEdit={(t) => setEditing(t)} />
      </section>

      <section className="section" aria-labelledby="prices-title">
        <h2 id="prices-title" className="section-title">Daily prices (optional)</h2>
        {demo ? (
          <p className="note">The demo uses its own fictional prices. Exit the demo to import prices for your records.</p>
        ) : (
          <div className="card">
            <p className="card__sub">
              Only if you already have a file of closing prices. Columns: <code>date,ticker,close_myr</code>. The ticker must match a stock’s code or
              name in your records. Imported prices are labelled as imported and are never shown as live quotes.
            </p>
            <div className="field">
              <label htmlFor="price-file">Price file (.csv)</label>
              <input id="price-file" type="file" accept=".csv,text/csv" onChange={onFile} />
            </div>
            {readError && <p className="field__error" role="alert">{readError}</p>}
            {csv && (
              <div className={csvOk ? 'csv-result csv-result--ok' : 'csv-result csv-result--bad'} role="status">
                {csvOk ? (
                  <p>
                    <strong>{csv.rows} {csv.rows === 1 ? 'price' : 'prices'} ready</strong> for {csv.series.map((s) => s.key).join(', ')}.
                    {csv.series.some((s) => !myKeys.has(normKey(s.key))) && ' Some tickers match none of your stocks yet; they are kept for later.'}
                  </p>
                ) : (
                  <>
                    <p><strong>{csv.errors.length} {csv.errors.length === 1 ? 'problem' : 'problems'} found.</strong> Nothing was imported.</p>
                    <ul className="csv-errors">
                      {csv.errors.slice(0, 8).map((e) => <li key={`${e.line}-${e.message}`}>{e.line ? `Line ${e.line}: ` : ''}{e.message}</li>)}
                      {csv.errors.length > 8 && <li>…and {csv.errors.length - 8} more.</li>}
                    </ul>
                  </>
                )}
              </div>
            )}
            <div className="toolbar">
              <button
                type="button"
                className="button button--small button--primary"
                disabled={!csvOk}
                onClick={() => {
                  if (!csvOk) return;
                  store.importPrices(csv.series);
                  setMessage(`Imported ${csv.rows} closing prices.`);
                  setCsv(null);
                }}
              >
                {csvOk ? `Import ${csv.rows} ${csv.rows === 1 ? 'price' : 'prices'}` : 'Import'}
              </button>
              {prices.length > 0 && (
                <button
                  type="button"
                  className="button button--small button--danger-quiet"
                  onClick={() => {
                    if (window.confirm('Remove all imported prices? Your purchases and sales stay.')) {
                      store.clearPrices();
                      setMessage('Imported prices removed.');
                    }
                  }}
                >
                  Remove imported prices
                </button>
              )}
            </div>
            {prices.length > 0 && (
              <ul className="plain-list">
                {prices.map((s) => (
                  <li key={s.key}>
                    <strong>{s.key}</strong>: {s.closes.length} days, {formatDate(s.closes[0][0])} – {formatDate(s.closes[s.closes.length - 1][0])}
                    {!myKeys.has(normKey(s.key)) && <span className="muted"> (no matching stock)</span>}
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}
      </section>

      {!demo && legacy && (
        <section className="section" aria-labelledby="legacy-title">
          <h2 id="legacy-title" className="section-title">Earlier records</h2>
          <p className="note">Saved by the previous version of this app. Kept as they were: user-entered values with their dates.</p>
          {legacy.holdings.length > 0 && (
            <div className="table-wrap">
              <table className="data-table">
                <caption className="visually-hidden">Holding values entered earlier</caption>
                <thead><tr><th scope="col">Holding</th><th scope="col">Valued on</th><th scope="col" className="num">User-entered value</th></tr></thead>
                <tbody>
                  {legacy.holdings.map((h) => (
                    <tr key={h.id}><th scope="row">{h.name}</th><td>{formatDate(h.valuedOn)}</td><td className="num tabular">{formatRM(h.valueSen)}</td></tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          {legacy.snapshots.length > 0 && (
            <div className="table-wrap">
              <table className="data-table">
                <caption className="visually-hidden">Balance history entered earlier</caption>
                <thead><tr><th scope="col">Date</th><th scope="col" className="num">Recorded balance</th><th scope="col" className="num">Net deposit / withdrawal</th></tr></thead>
                <tbody>
                  {legacy.snapshots.map((s) => (
                    <tr key={s.date}>
                      <th scope="row">{formatDate(s.date)}</th>
                      <td className="num tabular">{formatRM(s.balanceSen)}</td>
                      <td className="num tabular">{s.flowSen === null ? 'Unknown' : formatRM(s.flowSen, { signed: true })}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}

      {!demo && (
        <section className="data-note" aria-labelledby="data-title">
          <h2 id="data-title" className="data-note__title">Your data</h2>
          <p>Stored only in this browser. No account, no server. Clearing your browser data removes it.</p>
          {(trades.length > 0 || prices.length > 0 || legacy) && (
            <button
              type="button"
              className="button button--small button--danger-quiet"
              onClick={() => {
                if (window.confirm('Delete all your purchases, sales, imported prices and earlier records in this browser? This cannot be undone.')) {
                  store.clearAll();
                  setMessage('All your data in this browser was deleted.');
                }
              }}
            >
              Delete all my data
            </button>
          )}
        </section>
      )}
    </div>
  );
}
