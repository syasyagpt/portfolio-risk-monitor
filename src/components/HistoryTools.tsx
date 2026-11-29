import { useEffect, useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import type { Snapshot } from '../lib/history';
import { formatRM, parseMoney, senToInput } from '../lib/money';
import { formatDate, isISODate, todayISO } from '../lib/format';
import { CSV_HEADER, parseBalanceCsv, type CsvResult } from '../lib/csv';

/* ---------- Add or edit one dated balance ---------- */

export function SnapshotForm({
  existing,
  snapshots,
  suggestedBalanceSen,
  onSave,
  onCancel,
}: {
  existing?: Snapshot;
  snapshots: readonly Snapshot[];
  /** Pre-fill from the holdings total when adding. */
  suggestedBalanceSen?: number;
  onSave: (s: Snapshot, replaceDate?: string) => void;
  onCancel: () => void;
}) {
  const today = todayISO();
  const [date, setDate] = useState(existing?.date ?? today);
  const [balance, setBalance] = useState(
    existing ? senToInput(existing.balanceSen) : suggestedBalanceSen ? senToInput(suggestedBalanceSen) : '',
  );
  const [flow, setFlow] = useState(existing && existing.flowSen !== null ? senToInput(existing.flowSen) : '');
  const [errors, setErrors] = useState<Partial<Record<'date' | 'balance' | 'flow', string>>>({});
  const first = useRef<HTMLInputElement>(null);
  useEffect(() => first.current?.focus(), []);

  const clash = date !== existing?.date && snapshots.some((s) => s.date === date);

  function submit(e: FormEvent) {
    e.preventDefault();
    const next: typeof errors = {};
    if (!isISODate(date)) next.date = 'Enter a valid date.';
    else if (date > today) next.date = 'Use today or an earlier date.';
    const b = parseMoney(balance);
    if (!b.ok) next.balance = b.message;
    const f = parseMoney(flow, { allowNegative: true, required: false });
    if (!f.ok) next.flow = f.message;
    setErrors(next);
    const bad = (['date', 'balance', 'flow'] as const).find((k) => next[k]);
    if (bad) return document.getElementById(`sf-${bad}`)?.focus();
    onSave({ date, balanceSen: (b as { value: number }).value, flowSen: (f as { value: number | null }).value }, existing?.date);
  }

  const msg = (k: keyof typeof errors, hint?: string) =>
    errors[k] ? (
      <p id={`sf-${k}-msg`} className="field__error">{errors[k]}</p>
    ) : hint ? (
      <p id={`sf-${k}-msg`} className="field__hint">{hint}</p>
    ) : null;

  return (
    <form className="subform" onSubmit={submit} noValidate aria-label={existing ? 'Edit balance' : 'Add a balance'}>
      <h3 className="subform__title">{existing ? `Edit ${formatDate(existing.date)}` : 'Add a balance'}</h3>
      <div className="field-row">
        <div className="field">
          <label htmlFor="sf-date">Date</label>
          <input id="sf-date" ref={first} type="date" max={today} value={date} onChange={(e) => setDate(e.target.value)} aria-describedby="sf-date-msg" aria-invalid={errors.date ? true : undefined} />
          {msg('date', clash ? `Replaces your entry for ${formatDate(date)}.` : undefined)}
        </div>
        <div className="field">
          <label htmlFor="sf-balance">Balance (RM)</label>
          <input id="sf-balance" inputMode="decimal" autoComplete="off" placeholder="e.g. 4000.00" value={balance} onChange={(e) => setBalance(e.target.value)} aria-describedby="sf-balance-msg" aria-invalid={errors.balance ? true : undefined} />
          {msg('balance')}
        </div>
      </div>
      <div className="field">
        <label htmlFor="sf-flow">Money added or taken out since your last entry (RM)</label>
        <input id="sf-flow" inputMode="decimal" autoComplete="off" placeholder="Blank if unknown" value={flow} onChange={(e) => setFlow(e.target.value)} aria-describedby="sf-flow-msg" aria-invalid={errors.flow ? true : undefined} />
        {msg('flow', 'Deposit: positive (500). Withdrawal: negative (−200). None: 0. Unknown: leave blank.')}
      </div>
      <div className="form-actions">
        <button type="submit" className="button button--primary button--small">
          {existing ? 'Save' : 'Add balance'}
        </button>
        <button type="button" className="button button--secondary button--small" onClick={onCancel}>
          Cancel
        </button>
      </div>
    </form>
  );
}

/* ---------- CSV import with validation before anything changes ---------- */

export function CsvImport({
  hasExisting,
  onImport,
  onCancel,
}: {
  hasExisting: boolean;
  onImport: (rows: Snapshot[], mode: 'replace' | 'merge') => void;
  onCancel: () => void;
}) {
  const [fileName, setFileName] = useState('');
  const [result, setResult] = useState<CsvResult | null>(null);
  const [readError, setReadError] = useState('');
  const [mode, setMode] = useState<'merge' | 'replace'>('merge');
  const inputRef = useRef<HTMLInputElement>(null);
  useEffect(() => inputRef.current?.focus(), []);

  async function onFile(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    setResult(null);
    setReadError('');
    if (!file) return;
    setFileName(file.name);
    try {
      setResult(parseBalanceCsv(await file.text()));
    } catch {
      setReadError('The file could not be read. Save it as a plain .csv file and try again.');
    }
  }

  const ok = result && result.errors.length === 0 && result.rows.length > 0;
  const flowsBlank = result ? result.rows.slice(1).filter((r) => r.flowSen === null).length : 0;

  return (
    <div className="subform" role="group" aria-labelledby="csv-title">
      <h3 id="csv-title" className="subform__title">Import balances (CSV)</h3>
      <p className="field__hint">
        Columns: <code>{CSV_HEADER}</code>. Dates as YYYY-MM-DD. Leave the cash flow blank if unknown; use 0 for none.{' '}
        <a href={`${import.meta.env.BASE_URL}example-balances.csv`} download>
          Download an example
        </a>
        .
      </p>
      <div className="field">
        <label htmlFor="csv-file">CSV file</label>
        <input id="csv-file" ref={inputRef} type="file" accept=".csv,text/csv" onChange={onFile} />
      </div>

      {readError && <p className="field__error" role="alert">{readError}</p>}

      {result && (
        <div className={ok ? 'csv-result csv-result--ok' : 'csv-result csv-result--bad'} role="status">
          {ok ? (
            <p>
              <strong>{result.rows.length} rows ready</strong> from {fileName}: {formatDate(result.rows[0].date)} to{' '}
              {formatDate(result.rows[result.rows.length - 1].date)}, latest {formatRM(result.rows[result.rows.length - 1].balanceSen)}.
              {flowsBlank > 0 && ` ${flowsBlank} cash flows are blank, so returns will show as unavailable for those ranges.`}
            </p>
          ) : (
            <>
              <p>
                <strong>
                  {result.errors.length} {result.errors.length === 1 ? 'problem' : 'problems'} found.
                </strong>{' '}
                Nothing was imported. Fix the file and choose it again.
              </p>
              <ul className="csv-errors">
                {result.errors.slice(0, 8).map((e) => (
                  <li key={`${e.line}-${e.message}`}>
                    {e.line > 0 ? `Line ${e.line}: ` : ''}
                    {e.message}
                  </li>
                ))}
                {result.errors.length > 8 && <li>…and {result.errors.length - 8} more.</li>}
              </ul>
            </>
          )}
        </div>
      )}

      {ok && hasExisting && (
        <fieldset className="radio-list">
          <legend className="field-legend">You already have balances</legend>
          <label>
            <input type="radio" name="csv-mode" checked={mode === 'merge'} onChange={() => setMode('merge')} /> Add to them (the file wins on the same date)
          </label>
          <label>
            <input type="radio" name="csv-mode" checked={mode === 'replace'} onChange={() => setMode('replace')} /> Replace them all
          </label>
        </fieldset>
      )}

      <div className="form-actions">
        <button type="button" className="button button--primary button--small" disabled={!ok} onClick={() => ok && onImport(result.rows, hasExisting ? mode : 'replace')}>
          {ok ? `Import ${result.rows.length} rows` : 'Import'}
        </button>
        <button type="button" className="button button--secondary button--small" onClick={onCancel}>
          Cancel
        </button>
      </div>
    </div>
  );
}
