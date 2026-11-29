import { useEffect, useRef, useState, type FormEvent } from 'react';
import type { Holding } from '../lib/portfolio';
import { formatRM, parseDecimal, parseMoney, quantityTimesPrice, senToInput } from '../lib/money';
import { isISODate, todayISO } from '../lib/format';
import { newId } from '../state/usePortfolio';

interface Props {
  existing?: Holding;
  /** Names already used by other holdings (lower case). */
  takenNames: string[];
  onSave: (h: Holding) => void;
  onCancel: () => void;
  onDelete?: () => void;
}

type Errors = Partial<Record<'name' | 'value' | 'quantity' | 'price' | 'date', string>>;

export function HoldingForm({ existing, takenNames, onSave, onCancel, onDelete }: Props) {
  const [name, setName] = useState(existing?.name ?? '');
  const [method, setMethod] = useState<Holding['method']>(existing?.method ?? 'value');
  const [value, setValue] = useState(existing && existing.method === 'value' ? senToInput(existing.valueSen) : '');
  const [quantity, setQuantity] = useState(existing?.quantity ?? '');
  const [price, setPrice] = useState(existing?.price ?? '');
  const [date, setDate] = useState(existing?.valuedOn ?? todayISO());
  const [errors, setErrors] = useState<Errors>({});
  const nameRef = useRef<HTMLInputElement>(null);
  const today = todayISO();

  useEffect(() => nameRef.current?.focus(), []);

  // Live value for quantity × price.
  const q = parseDecimal(quantity, 6, 'quantity');
  const p = parseDecimal(price, 6, 'unit price');
  const computed = method === 'quantity' && q.ok && p.ok ? quantityTimesPrice(q.value, p.value) : null;

  function submit(e: FormEvent) {
    e.preventDefault();
    const next: Errors = {};
    const trimmed = name.trim().replace(/\s+/g, ' ');
    if (!trimmed) next.name = 'Enter a name, for example "Maybank shares".';
    else if (trimmed.length > 60) next.name = 'Use 60 characters or fewer.';
    else if (takenNames.includes(trimmed.toLowerCase())) next.name = 'You already have a holding with this name.';
    if (!isISODate(date)) next.date = 'Enter a valid date.';
    else if (date > today) next.date = 'Use today or an earlier date.';

    let valueSen = 0;
    if (method === 'value') {
      const v = parseMoney(value);
      if (!v.ok) next.value = v.message;
      else valueSen = v.value as number;
    } else {
      if (!q.ok) next.quantity = q.message;
      if (!p.ok) next.price = p.message;
      if (q.ok && p.ok) {
        const r = quantityTimesPrice(q.value, p.value);
        if (!r.ok) next.quantity = r.message;
        else valueSen = r.value;
      }
    }
    setErrors(next);
    const firstBad = (['name', 'value', 'quantity', 'price', 'date'] as const).find((k) => next[k]);
    if (firstBad) {
      document.getElementById(`hf-${firstBad}`)?.focus();
      return;
    }
    onSave({
      id: existing?.id ?? newId(),
      name: trimmed,
      valueSen,
      valuedOn: date,
      method,
      ...(method === 'quantity' && q.ok && p.ok ? { quantity: q.value, price: p.value } : {}),
    });
  }

  const field = (id: keyof Errors, label: string, input: JSX.Element, hint?: string) => (
    <div className="field">
      <label htmlFor={`hf-${id}`}>{label}</label>
      {input}
      {errors[id] ? (
        <p id={`hf-${id}-msg`} className="field__error">
          {errors[id]}
        </p>
      ) : hint ? (
        <p id={`hf-${id}-msg`} className="field__hint">
          {hint}
        </p>
      ) : null}
    </div>
  );
  const describe = (id: keyof Errors) => ({
    'aria-invalid': errors[id] ? true : undefined,
    'aria-describedby': `hf-${id}-msg`,
  });

  return (
    <form className="card form-card" onSubmit={submit} noValidate aria-label={existing ? `Edit ${existing.name}` : 'Add a holding'}>
      <h2 className="card__title">{existing ? `Edit ${existing.name}` : 'Add a holding'}</h2>
      {field(
        'name',
        'Name',
        <input id="hf-name" ref={nameRef} value={name} maxLength={60} autoComplete="off" onChange={(e) => setName(e.target.value)} {...describe('name')} />,
      )}

      <fieldset className="segmented segmented--small">
        <legend className="field-legend">How do you want to enter it?</legend>
        <div className="segmented__options segmented__options--2">
          {(
            [
              ['value', 'Current value'],
              ['quantity', 'Quantity × price'],
            ] as const
          ).map(([m, label]) => (
            <label key={m} className="segmented__option">
              <input type="radio" name="hf-method" checked={method === m} onChange={() => setMethod(m)} />
              <span>{label}</span>
            </label>
          ))}
        </div>
      </fieldset>

      {method === 'value' ? (
        field(
          'value',
          'Current value (RM)',
          <input id="hf-value" inputMode="decimal" autoComplete="off" placeholder="e.g. 2400.00" value={value} onChange={(e) => setValue(e.target.value)} {...describe('value')} />,
          'Up to 2 decimal places.',
        )
      ) : (
        <div className="field-row">
          {field(
            'quantity',
            'Quantity',
            <input id="hf-quantity" inputMode="decimal" autoComplete="off" placeholder="e.g. 1000" value={quantity} onChange={(e) => setQuantity(e.target.value)} {...describe('quantity')} />,
          )}
          {field(
            'price',
            'Price per unit (RM)',
            <input id="hf-price" inputMode="decimal" autoComplete="off" placeholder="e.g. 1.24" value={price} onChange={(e) => setPrice(e.target.value)} {...describe('price')} />,
          )}
        </div>
      )}
      {method === 'quantity' && (
        <p className="field__preview tabular" aria-live="polite">
          {computed?.ok ? `Value: ${formatRM(computed.value)}` : ' '}
        </p>
      )}

      {field(
        'date',
        'Value as of',
        <input id="hf-date" type="date" max={today} value={date} onChange={(e) => setDate(e.target.value)} {...describe('date')} />,
        'The date this value applies to. You enter it; the app does not look up prices.',
      )}

      <div className="form-actions">
        <button type="submit" className="button button--primary">
          {existing ? 'Save changes' : 'Add holding'}
        </button>
        <button type="button" className="button button--secondary" onClick={onCancel}>
          Cancel
        </button>
        {onDelete && (
          <button type="button" className="button button--danger" onClick={onDelete}>
            Delete
          </button>
        )}
      </div>
    </form>
  );
}
