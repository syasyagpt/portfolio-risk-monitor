import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import {
  checkPrice,
  checkShares,
  impliedUnits,
  sharesToUnits,
  unitsHeldAt,
  unitsToShares,
  unitsValueSen,
  checkChange,
  withinLimit,
  type Stock,
  type Trade,
} from '../lib/ledger';
import { CATALOGUE_NOTE, searchCatalogue } from '../lib/catalogue';
import { formatDecimal, formatRM, parseMoney, senToInput } from '../lib/money';
import { formatDate, isISODate, todayISO } from '../lib/format';
import { newId } from '../state/usePortfolio';

type Kind = 'buy' | 'sell' | 'split';

interface Props {
  kind: Kind;
  stocks: readonly Stock[];
  trades: readonly Trade[];
  /** Trade being edited. */
  existing?: Trade;
  /** Pre-selected stock (e.g. "Buy more" from a holding). */
  stockId?: string;
  onSave: (trade: Trade, newStock?: Stock) => void;
  onCancel: () => void;
  onDelete?: () => void;
  /** Price coverage note shown beside the stock field. */
  priceNote?: string;
}

type Field = 'stock' | 'date' | 'shares' | 'price' | 'fees' | 'amount' | 'confirm' | 'ratio' | 'form';

const TITLES: Record<Kind, string> = { buy: 'Add a purchase', sell: 'Record a sale', split: 'Record a share split' };

export function TradeForm({ kind, stocks, trades, existing, stockId, onSave, onCancel, onDelete, priceNote }: Props) {
  const today = todayISO();
  const ex = existing && existing.kind !== 'split' ? existing : null;
  const exSplit = existing && existing.kind === 'split' ? existing : null;
  const [picked, setPicked] = useState<Stock | null>(() => stocks.find((s) => s.id === (existing?.stockId ?? stockId)) ?? null);
  const [query, setQuery] = useState('');
  const [manualCode, setManualCode] = useState('');
  const [date, setDate] = useState(existing?.date ?? today);
  const [mode, setMode] = useState<'shares' | 'amount'>('shares');
  const [shares, setShares] = useState(ex?.shares ?? '');
  const [price, setPrice] = useState(ex?.price ?? '');
  const [fees, setFees] = useState(ex && ex.feesSen ? senToInput(ex.feesSen) : '');
  const [showFees, setShowFees] = useState(Boolean(ex?.feesSen));
  const [amount, setAmount] = useState('');
  const [amountHasFees, setAmountHasFees] = useState(false);
  const [confirmed, setConfirmed] = useState(false);
  const [ratioNew, setRatioNew] = useState(String(exSplit?.ratioNew ?? 2));
  const [ratioOld, setRatioOld] = useState(String(exSplit?.ratioOld ?? 1));
  const [errors, setErrors] = useState<Partial<Record<Field, string>>>({});
  const firstRef = useRef<HTMLInputElement>(null);

  // Remember what opened the form so Cancel/Escape can hand focus back to it.
  const openerRef = useRef<Element | null>(typeof document !== 'undefined' ? document.activeElement : null);
  useEffect(() => firstRef.current?.focus(), []);
  const cancel = () => {
    const opener = openerRef.current;
    const label = opener?.textContent ?? '';
    onCancel();
    setTimeout(() => {
      // The opening button may have been re-rendered while the form was open: find it by its label.
      const again = opener instanceof HTMLElement && opener.isConnected ? opener : [...document.querySelectorAll('button')].find((b) => label && b.textContent === label);
      (again ?? document.getElementById('view-heading'))?.focus();
    }, 0);
  };

  const lockedStock = kind !== 'buy' || Boolean(existing);
  /** Choose a stock, then continue to the date. */
  const pick = (st: Stock) => {
    setPicked(st);
    setTimeout(() => document.getElementById('tf-date')?.focus(), 0);
  };
  const suggestions = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return { mine: [] as Stock[], list: [] as ReturnType<typeof searchCatalogue> };
    const mine = stocks.filter((s) => s.name.toLowerCase().includes(q) || s.code?.toLowerCase().includes(q)).slice(0, 4);
    const list = searchCatalogue(q).filter((c) => !stocks.some((s) => s.code === c.code));
    return { mine, list };
  }, [query, stocks]);

  // Live figures.
  const p = checkPrice(price);
  const f = parseMoney(fees, { required: false });
  const feesSen = f.ok ? f.value ?? 0 : 0;
  const a = parseMoney(amount, { required: false });
  const implied =
    mode === 'amount' && p.ok && a.ok && a.value
      ? impliedUnits(Math.max(0, a.value - (amountHasFees ? feesSen : 0)), p.value)
      : null;
  useEffect(() => {
    if (implied) {
      setShares(unitsToShares(implied.units));
      setConfirmed(false);
    }
  }, [implied?.units]); // eslint-disable-line react-hooks/exhaustive-deps
  const s = checkShares(shares);
  const gross = s.ok && p.ok ? unitsValueSen(sharesToUnits(s.value), p.value) : null;
  const total = gross === null ? null : kind === 'sell' ? gross - feesSen : gross + feesSen;
  const heldOnDate = picked && isISODate(date) ? unitsHeldAt(trades.filter((t) => t.id !== existing?.id), picked.id, date) : 0;

  function submit(e: FormEvent) {
    e.preventDefault();
    const next: typeof errors = {};
    let stock = picked;
    let newStock: Stock | undefined = picked && !stocks.some((x) => x.id === picked.id) ? picked : undefined;
    if (!stock) {
      const name = query.trim().replace(/\s+/g, ' ');
      if (!name) next.stock = 'Choose a stock or type its name.';
      else if (name.length > 60) next.stock = 'Use 60 characters or fewer.';
      else {
        const code = manualCode.trim().toUpperCase();
        newStock = { id: newId('s'), name, ...(code ? { code } : {}), source: 'manual' };
        stock = newStock;
      }
    }
    if (!isISODate(date)) next.date = 'Enter a valid date.';
    else if (date > today) next.date = 'Use today or an earlier date.';

    let trade: Trade | null = null;
    if (kind === 'split') {
      const rn = Number(ratioNew);
      const ro = Number(ratioOld);
      if (!Number.isInteger(rn) || !Number.isInteger(ro) || rn < 1 || ro < 1 || rn > 1000 || ro > 1000 || rn === ro)
        next.ratio = 'Use whole numbers, e.g. 2 new for every 1 old.';
      else if (stock) trade = { id: existing?.id ?? newId(), stockId: stock.id, date, kind: 'split', ratioNew: rn, ratioOld: ro };
    } else {
      if (!p.ok) next.price = p.message;
      if (!f.ok) next.fees = f.message;
      if (mode === 'amount') {
        if (!a.ok || !a.value) next.amount = a.ok ? 'Enter the amount you spent.' : a.message;
        else if (implied && implied.units === 0) next.amount = 'That amount buys less than 0.0001 share at this price.';
        if (!confirmed) next.confirm = 'Check the number of shares on your contract note, then tick to confirm.';
      }
      if (!s.ok) next.shares = s.message;
      if (stock && s.ok && p.ok && f.ok)
        trade = { id: existing?.id ?? newId(), stockId: stock.id, date, kind, shares: s.value, price: p.value, feesSen };
      if (trade && !withinLimit(trade)) next.shares = 'That total is above the app’s RM1 trillion limit.';
    }

    if (trade && !Object.keys(next).length) {
      const candidate = existing ? trades.map((t) => (t.id === existing.id ? trade! : t)) : [...trades, trade];
      const check = checkChange(trades, candidate, newStock ? [...stocks, newStock] : stocks);
      if (!check.ok) next.form = check.message;
    }
    setErrors(next);
    const bad = (['stock', 'date', 'amount', 'shares', 'price', 'fees', 'confirm', 'ratio'] as const).find((k) => next[k]);
    if (bad) document.getElementById(`tf-${bad}`)?.focus();
    if (Object.keys(next).length || !trade) return;
    onSave(trade, newStock);
  }

  const msg = (k: Field, hint?: string) =>
    errors[k] ? <p id={`tf-${k}-msg`} className="field__error">{errors[k]}</p> : hint ? <p id={`tf-${k}-msg`} className="field__hint">{hint}</p> : null;
  const aria = (k: Field) => ({ 'aria-invalid': errors[k] ? true : undefined, 'aria-describedby': `tf-${k}-msg` });

  return (
    <form
      className="card form-card"
      onSubmit={submit}
      noValidate
      aria-label={existing ? `Edit ${kind}` : TITLES[kind]}
      onKeyDown={(e) => {
        if (e.key === 'Escape') cancel();
      }}
    >
      <h2 className="card__title">{existing ? `Edit ${kind === 'buy' ? 'purchase' : kind === 'sell' ? 'sale' : 'split'}` : TITLES[kind]}</h2>

      {/* Stock */}
      {lockedStock || picked ? (
        <div className="field">
          <span className="field-label">Stock</span>
          <div className="picked">
            <span>
              <strong>{picked?.name}</strong>
              {picked?.code && <span className="muted"> · {picked.code}</span>}
            </span>
            {!lockedStock && (
              <button type="button" className="link-button" onClick={() => setPicked(null)}>
                Change
              </button>
            )}
          </div>
        </div>
      ) : (
        <div className="field">
          <label htmlFor="tf-stock">Stock</label>
          <input id="tf-stock" ref={firstRef} value={query} autoComplete="off" placeholder="Search name or code, e.g. Maybank" onChange={(e) => setQuery(e.target.value)} {...aria('stock')} />
          {msg('stock', CATALOGUE_NOTE)}
          {priceNote && <p className="field__hint">{priceNote}</p>}
          {(suggestions.mine.length > 0 || suggestions.list.length > 0) && (
            <ul className="suggest" aria-label="Matching stocks">
              {suggestions.mine.map((st) => (
                <li key={st.id}>
                  <button type="button" onClick={() => pick(st)}>
                    <strong>{st.name}</strong> <span className="muted">{st.code ?? ''} · in your holdings</span>
                  </button>
                </li>
              ))}
              {suggestions.list.map((c) => (
                <li key={c.code}>
                  <button type="button" onClick={() => pick({ id: `cat-${c.code}`, name: c.name, code: c.code, source: 'catalogue' })}>
                    <strong>{c.name}</strong> <span className="muted">{c.code}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
          {query.trim() && (
            <div className="field field--inline">
              <label htmlFor="tf-code">Stock code (optional, for your own stock)</label>
              <input id="tf-code" value={manualCode} maxLength={20} autoComplete="off" placeholder="e.g. 7277" onChange={(e) => setManualCode(e.target.value)} />
            </div>
          )}
        </div>
      )}

      <div className="field">
        <label htmlFor="tf-date">{kind === 'buy' ? 'Purchase date' : kind === 'sell' ? 'Sale date' : 'Split date (ex-date)'}</label>
        <input id="tf-date" ref={lockedStock || picked ? firstRef : undefined} type="date" max={today} value={date} onChange={(e) => setDate(e.target.value)} {...aria('date')} />
        {msg('date', kind === 'sell' && picked ? `You held ${formatDecimal(unitsToShares(heldOnDate))} shares at the close of ${formatDate(date)}.` : undefined)}
      </div>

      {kind === 'split' ? (
        <div className="field">
          <span className="field-label" id="tf-ratio-label">New shares for old shares</span>
          <div className="ratio" role="group" aria-labelledby="tf-ratio-label">
            <input id="tf-ratio" inputMode="numeric" aria-label="New shares" value={ratioNew} onChange={(e) => setRatioNew(e.target.value)} {...aria('ratio')} />
            <span>new for every</span>
            <input inputMode="numeric" aria-label="Old shares" value={ratioOld} onChange={(e) => setRatioOld(e.target.value)} />
            <span>old</span>
          </div>
          {msg('ratio', 'A 2-for-1 split doubles your shares; your total cost stays the same. Record bonus issues the same way.')}
        </div>
      ) : (
        <>
          {kind === 'buy' && (
            <fieldset className="segmented">
              <legend className="visually-hidden">How to enter the quantity</legend>
              <div className="segmented__options">
                <label className="segmented__option">
                  <input type="radio" name="tf-mode" checked={mode === 'shares'} onChange={() => setMode('shares')} />
                  <span>Number of shares</span>
                </label>
                <label className="segmented__option">
                  <input type="radio" name="tf-mode" checked={mode === 'amount'} onChange={() => setMode('amount')} />
                  <span>I know the amount I spent</span>
                </label>
              </div>
            </fieldset>
          )}

          <div className="field-row">
            {mode === 'amount' && kind === 'buy' ? (
              <div className="field">
                <label htmlFor="tf-amount">Amount spent (RM)</label>
                <input id="tf-amount" inputMode="decimal" autoComplete="off" placeholder="e.g. 1000.00" value={amount} onChange={(e) => setAmount(e.target.value)} {...aria('amount')} />
                {msg('amount')}
              </div>
            ) : (
              <div className="field">
                <label htmlFor="tf-shares">Number of shares</label>
                <input id="tf-shares" inputMode="decimal" autoComplete="off" placeholder="e.g. 100" value={shares} onChange={(e) => setShares(e.target.value)} {...aria('shares')} />
                {msg('shares')}
              </div>
            )}
            <div className="field">
              <label htmlFor="tf-price">Price per share (RM)</label>
              <input id="tf-price" inputMode="decimal" autoComplete="off" placeholder="e.g. 2.00" value={price} onChange={(e) => setPrice(e.target.value)} {...aria('price')} />
              {msg('price')}
            </div>
          </div>

          {showFees ? (
            <div className="field">
              <label htmlFor="tf-fees">Fees (RM, optional)</label>
              <input id="tf-fees" inputMode="decimal" autoComplete="off" placeholder="Brokerage, stamp duty, clearing" value={fees} onChange={(e) => setFees(e.target.value)} {...aria('fees')} />
              {msg('fees', kind === 'buy' ? 'Added to your cost.' : 'Taken from the sale proceeds.')}
            </div>
          ) : (
            <button type="button" className="link-button link-button--start" onClick={() => setShowFees(true)}>
              + Add fees (optional)
            </button>
          )}

          {mode === 'amount' && kind === 'buy' && (
            <div className="confirm-box">
              {showFees && (
                <label className="check-row">
                  <input type="checkbox" checked={amountHasFees} onChange={(e) => setAmountHasFees(e.target.checked)} /> The amount includes these fees
                </label>
              )}
              {implied ? (
                <>
                  <p>
                    That works out to <strong className="tabular">{formatDecimal(unitsToShares(implied.units))} shares</strong>
                    {!implied.exact && ' (not exact; rounded down to 0.0001 share)'}.
                    {!/^\d+$/.test(unitsToShares(implied.units)) && ' This is not a whole number of shares.'}
                  </p>
                  <div className="field">
                    <label htmlFor="tf-shares">Number of shares on your contract note</label>
                    <input id="tf-shares" inputMode="decimal" value={shares} onChange={(e) => { setShares(e.target.value); setConfirmed(false); }} {...aria('shares')} />
                    {msg('shares')}
                  </div>
                  <label className="check-row">
                    <input id="tf-confirm" type="checkbox" checked={confirmed} onChange={(e) => setConfirmed(e.target.checked)} {...aria('confirm')} /> I confirm I bought{' '}
                    {s.ok ? formatDecimal(s.value) : '…'} shares
                  </label>
                  {msg('confirm')}
                </>
              ) : (
                <p className="muted">Enter the amount and price to work out the number of shares.</p>
              )}
            </div>
          )}

          <p className="total tabular" aria-live="polite">
            {total !== null ? (
              <>
                {kind === 'sell' ? 'Proceeds' : 'Total cost'}: <strong>{formatRM(total)}</strong>
                {feesSen > 0 && <span className="muted"> ({formatRM(gross!)} {kind === 'sell' ? '−' : '+'} {formatRM(feesSen)} fees)</span>}
              </>
            ) : (
              <span className="muted">{kind === 'sell' ? 'Proceeds' : 'Total cost'} appears here.</span>
            )}
          </p>
        </>
      )}

      {errors.form && <p className="field__error" role="alert">{errors.form}</p>}

      <div className="form-actions">
        <button type="submit" className="button button--primary">
          {existing ? 'Save changes' : kind === 'buy' ? 'Save purchase' : kind === 'sell' ? 'Save sale' : 'Save split'}
        </button>
        <button type="button" className="button button--secondary" onClick={cancel}>Cancel</button>
        {onDelete && <button type="button" className="button button--danger" onClick={onDelete}>Delete</button>}
      </div>
    </form>
  );
}
