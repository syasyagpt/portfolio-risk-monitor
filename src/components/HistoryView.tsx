import { useState, type ChangeEvent } from 'react';
import type { ViewProps } from '../App';
import type { Trade } from '../lib/ledger';
import { normKey, parsePriceCsv, previewImport, type PriceCsvResult } from '../lib/prices';
import { downloadBackup, parseBackup, type BackupResult } from '../lib/backup';
import { formatRM } from '../lib/money';
import { formatDate } from '../lib/format';
import { TradeList } from './TradeList';
import { TradeForm } from './TradeForm';

export function HistoryView({ store, view }: ViewProps) {
  const { stocks, trades, prices, legacy } = store.data;
  const demo = store.mode === 'demo';
  const [editing, setEditing] = useState<Trade | null>(null);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [csv, setCsv] = useState<(PriceCsvResult & { file: string }) | null>(null);
  const [csvKey, setCsvKey] = useState(0);
  const [readError, setReadError] = useState('');
  const [backup, setBackup] = useState<(BackupResult & { file: string }) | null>(null);
  const [backupKey, setBackupKey] = useState(0);

  async function onPriceFile(e: ChangeEvent<HTMLInputElement>) {
    setCsv(null);
    setReadError('');
    const file = e.target.files?.[0];
    if (!file) return;
    if (!/\.csv$/i.test(file.name) && file.type !== 'text/csv') return setReadError('Choose a .csv file. Spreadsheets need to be saved as CSV first.');
    try {
      setCsv({ ...parsePriceCsv(await file.text()), file: file.name });
    } catch {
      setReadError('The file could not be read. Save it as a plain .csv file and try again.');
    }
  }
  async function onBackupFile(e: ChangeEvent<HTMLInputElement>) {
    setBackup(null);
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      setBackup({ ...parseBackup(await file.text()), file: file.name });
    } catch {
      setBackup({ ok: false, message: 'The file could not be read.', file: file.name });
    }
  }

  const myKeys = new Set(stocks.flatMap((s) => [normKey(s.name), ...(s.code ? [normKey(s.code)] : [])]));
  const preview = csv ? previewImport(prices, csv) : null;
  const cancelCsv = () => {
    setCsv(null);
    setCsvKey((k) => k + 1);
  };
  const cancelBackup = () => {
    setBackup(null);
    setBackupKey((k) => k + 1);
  };
  const hasPersonal = trades.length > 0 || prices.length > 0 || Boolean(legacy);

  return (
    <div className="narrow">
      <header className="page-head">
        <h1 id="view-heading" tabIndex={-1} className="page-title">History</h1>
      </header>
      <p role="status" className={message ? 'status-line' : 'visually-hidden'}>{message}</p>
      {error && <p role="alert" className="error-line">{error}</p>}

      {view.ledgerProblems.length > 0 && (
        <div className="error-line" role="alert">
          {view.ledgerProblems.length === 1 ? 'One saved transaction' : `${view.ledgerProblems.length} saved transactions`} can’t be applied and{' '}
          {view.ledgerProblems.length === 1 ? 'is' : 'are'} left out of every figure: {view.ledgerProblems.map((p) => `${p.stockName} on ${formatDate(p.date)}`).join(', ')}. Tap it below
          (marked “Needs fixing”) to correct or delete it.
        </div>
      )}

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
              const r = store.updateTrade(t, s);
              if (!r.ok) return setError(r.message);
              setError('');
              setEditing(null);
              setMessage('Saved. Values from that date onward were recalculated.');
            }}
            onDelete={() => {
              const r = store.removeTrade(editing.id, 'transaction');
              if (!r.ok) return setError(r.message);
              setError('');
              setEditing(null);
              setMessage('');
            }}
          />
        )}
        <TradeList stocks={stocks} trades={trades} onEdit={(t) => { setError(''); setEditing(t); }} />
      </section>

      <section className="section" aria-labelledby="prices-title">
        <h2 id="prices-title" className="section-title">Closing prices (optional)</h2>
        {demo ? (
          <p className="note">The demo has its own fictional prices. Exit the demo to add prices for your records.</p>
        ) : (
          <div className="card">
            <p className="card__sub">
              Stock search fills in the name and code. Add closing prices to see a daily chart. Use a CSV with <code>date,ticker,close_myr</code>, one row per stock per
              day, for example <code>2026-11-27,1155,10.20</code>. The ticker must match a stock’s code or name.{' '}
              <a href={`${import.meta.env.BASE_URL}price-template.csv`} download>Download the template</a>.
            </p>
            <div className="field">
              <label htmlFor="price-file">Price file (.csv)</label>
              <input key={csvKey} id="price-file" type="file" accept=".csv,text/csv" onChange={onPriceFile} />
            </div>
            {readError && <p className="field__error" role="alert">{readError}</p>}
            {csv && preview && (
              <div className={preview.accepted ? 'csv-result csv-result--ok' : 'csv-result csv-result--bad'} role="status">
                {preview.accepted ? (
                  <dl className="preview">
                    <div><dt>Dates</dt><dd>{formatDate(preview.firstDate!)} – {formatDate(preview.lastDate!)}</dd></div>
                    <div><dt>Tickers</dt><dd>{preview.tickers.join(', ')}</dd></div>
                    <div><dt>Accepted rows</dt><dd>{preview.accepted}</dd></div>
                    <div><dt>Rejected rows</dt><dd>{preview.rejected}</dd></div>
                    {preview.conflicts > 0 && <div><dt>Replace earlier prices</dt><dd>{preview.conflicts} (same ticker and date, different price)</dd></div>}
                    {preview.unchanged > 0 && <div><dt>Already imported</dt><dd>{preview.unchanged}</dd></div>}
                  </dl>
                ) : (
                  <p><strong>No rows can be imported.</strong></p>
                )}
                {csv.series.some((s) => !myKeys.has(normKey(s.key))) && preview.accepted > 0 && (
                  <p>Some tickers match none of your stocks yet; their prices are kept for later.</p>
                )}
                {csv.errors.length > 0 && (
                  <ul className="csv-errors">
                    {csv.errors.slice(0, 6).map((e) => <li key={`${e.line}-${e.message}`}>{e.line ? `Line ${e.line}: ` : ''}{e.message}</li>)}
                    {csv.errors.length > 6 && <li>…and {csv.errors.length - 6} more.</li>}
                  </ul>
                )}
              </div>
            )}
            <div className="toolbar">
              {csv && (
                <>
                  <button
                    type="button"
                    className="button button--small button--primary"
                    disabled={!preview?.accepted}
                    onClick={() => {
                      store.importPrices(csv.series);
                      setMessage(`Imported ${csv.rows} ${csv.rows === 1 ? 'price' : 'prices'}${csv.errors.length ? `; ${csv.errors.length} rejected rows were skipped` : ''}.`);
                      cancelCsv();
                    }}
                  >
                    Import {preview?.accepted ?? 0} accepted {preview?.accepted === 1 ? 'row' : 'rows'}
                  </button>
                  <button type="button" className="button button--small button--secondary" onClick={cancelCsv}>Cancel</button>
                </>
              )}
              {!csv && prices.length > 0 && (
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
          <p className="note">Saved by the previous version of this app and kept as they were: user-entered values with their dates.</p>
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
        <section className="section" aria-labelledby="data-title">
          <h2 id="data-title" className="section-title">Your data</h2>
          <div className="card">
            <p className="card__sub">
              Your records are saved in this browser on this device only. There is no account or server, and sharing the site link opens the other person’s own,
              separate portfolio. Download a backup to move your records to another browser or keep a copy.
            </p>
            <div className="toolbar">
              <button
                type="button"
                className="button button--small button--secondary"
                disabled={!hasPersonal}
                onClick={() => {
                  downloadBackup(store.personal);
                  setMessage('Backup downloaded.');
                }}
              >
                Download backup
              </button>
            </div>
            <div className="field">
              <label htmlFor="backup-file">Restore a backup (.json)</label>
              <input key={backupKey} id="backup-file" type="file" accept=".json,application/json" onChange={onBackupFile} />
            </div>
            {backup && !backup.ok && <p className="field__error" role="alert">{backup.message}</p>}
            {backup && backup.ok && (
              <div className="csv-result csv-result--ok" role="status">
                <dl className="preview">
                  <div><dt>Backup from</dt><dd>{formatDate(backup.summary.exportedAt.slice(0, 10))}</dd></div>
                  <div>
                    <dt>Transactions</dt>
                    <dd>
                      {backup.summary.trades}
                      {backup.summary.firstDate ? ` (${formatDate(backup.summary.firstDate)} – ${formatDate(backup.summary.lastDate!)})` : ''}
                    </dd>
                  </div>
                  <div><dt>Stocks</dt><dd>{backup.summary.stocks}</dd></div>
                  <div><dt>Price series</dt><dd>{backup.summary.priceSeries}</dd></div>
                  {(backup.summary.legacyHoldings > 0 || backup.summary.legacySnapshots > 0) && (
                    <div><dt>Earlier records</dt><dd>{backup.summary.legacyHoldings} values, {backup.summary.legacySnapshots} balances</dd></div>
                  )}
                </dl>
                <p>
                  {hasPersonal
                    ? `Restoring replaces everything saved here now (${trades.length} transactions). Download a backup of the current records first if you need them.`
                    : 'Nothing is saved here yet, so nothing will be overwritten.'}
                </p>
                <div className="toolbar">
                  <button
                    type="button"
                    className="button button--small button--primary"
                    onClick={() => {
                      if (hasPersonal && !window.confirm('Replace all records in this browser with the backup?')) return;
                      const r = store.restoreBackup(backup.data);
                      if (!r.ok) return setError(r.message);
                      setMessage(`Backup restored: ${backup.summary.trades} transactions.`);
                      cancelBackup();
                    }}
                  >
                    {hasPersonal ? 'Replace my records' : 'Restore backup'}
                  </button>
                  <button type="button" className="button button--small button--secondary" onClick={cancelBackup}>Cancel</button>
                </div>
              </div>
            )}
            {hasPersonal && (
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
          </div>
        </section>
      )}
    </div>
  );
}
