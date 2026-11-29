/**
 * Money is stored as integer sen (RM0.01) so sums and comparisons are exact.
 * The largest accepted amount is RM1 trillion (1e14 sen), well inside Number.MAX_SAFE_INTEGER.
 */
export const MAX_SEN = 100_000_000_000_000;
export const MAX_RM_LABEL = 'RM1,000,000,000,000';

export type Parsed<T> = { ok: true; value: T } | { ok: false; message: string };

const MINUS = '−';

function clean(input: string): string {
  return input
    .trim()
    .replace(/^rm\s*/i, '')
    .replace(/[\s,]/g, '')
    .replace(/−/g, '-');
}

/** Parse an RM amount with up to 2 decimals ("1,234.5", "RM 1.24", "-500"). */
export function parseMoney(input: string, { allowNegative = false, required = true } = {}): Parsed<number | null> {
  const s = clean(input);
  if (s === '') return required ? { ok: false, message: 'Enter an amount in RM.' } : { ok: true, value: null };
  const m = /^(-)?(\d+)(?:\.(\d{1,2}))?$/.exec(s);
  if (!m) {
    if (/^-?\d+\.\d{3,}$/.test(s)) return { ok: false, message: 'Use at most 2 decimal places (sen).' };
    return { ok: false, message: 'Use numbers only, for example 1250.50.' };
  }
  if (m[1] && !allowNegative) return { ok: false, message: 'Enter an amount of RM0 or more.' };
  const intPart = m[2].replace(/^0+(?=\d)/, '');
  if (intPart.length > 13) return { ok: false, message: `Enter ${MAX_RM_LABEL} or less.` };
  const sen = Number(intPart) * 100 + Number((m[3] ?? '').padEnd(2, '0'));
  if (sen > MAX_SEN) return { ok: false, message: `Enter ${MAX_RM_LABEL} or less.` };
  return { ok: true, value: m[1] ? -sen : sen };
}

/** A positive decimal as a normalised string (for quantity and unit price). */
export function parseDecimal(input: string, maxDecimals: number, label: string): Parsed<string> {
  const s = clean(input);
  if (s === '') return { ok: false, message: `Enter the ${label}.` };
  const m = /^(\d+)(?:\.(\d+))?$/.exec(s);
  if (!m) return { ok: false, message: `Use numbers only for the ${label}.` };
  if ((m[2] ?? '').length > maxDecimals) return { ok: false, message: `Use at most ${maxDecimals} decimal places for the ${label}.` };
  const intPart = m[1].replace(/^0+(?=\d)/, '');
  if (intPart.length > 12) return { ok: false, message: `The ${label} is too large.` };
  const frac = (m[2] ?? '').replace(/0+$/, '');
  const norm = frac ? `${intPart}.${frac}` : intPart;
  if (Number(norm) <= 0) return { ok: false, message: `The ${label} must be more than 0.` };
  return { ok: true, value: norm };
}

/** Exact quantity × price in sen (half-up rounding), via BigInt decimal arithmetic. */
export function quantityTimesPrice(quantity: string, price: string): Parsed<number> {
  const split = (d: string) => {
    const [i, f = ''] = d.split('.');
    return { digits: BigInt(i + f), scale: f.length };
  };
  const q = split(quantity);
  const p = split(price);
  const scale = 10n ** BigInt(q.scale + p.scale);
  const numerator = q.digits * p.digits * 100n;
  const sen = (2n * numerator + scale) / (2n * scale);
  if (sen > BigInt(MAX_SEN)) return { ok: false, message: `The value is above ${MAX_RM_LABEL}.` };
  return { ok: true, value: Number(sen) };
}

const nf2 = new Intl.NumberFormat('en-MY', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const nf0 = new Intl.NumberFormat('en-MY', { maximumFractionDigits: 0 });

/** "RM1,234.56", "−RM480.00"; `signed` adds "+" to positive amounts. */
export function formatRM(sen: number, { signed = false, whole = false } = {}): string {
  const rm = Math.abs(sen) / 100;
  const body = `RM${whole ? nf0.format(Math.round(rm)) : nf2.format(rm)}`;
  if (sen < 0 && (whole ? Math.round(rm) !== 0 : true)) return `${MINUS}${body}`;
  if (signed && sen > 0) return `+${body}`;
  return body;
}

/** Plain number with thousands separators, keeping the decimals the user typed ("1,500", "0.005"). */
export function formatDecimal(norm: string): string {
  const [i, f] = norm.split('.');
  return `${nf0.format(Number(i))}${f ? `.${f}` : ''}`;
}

/** Unit price in RM with at least 2 decimals ("RM1.24", "RM0.005"). */
export function formatPrice(norm: string): string {
  const [i, f = ''] = norm.split('.');
  return `RM${nf0.format(Number(i))}.${f.padEnd(2, '0')}`;
}

/** Amount in sen as an editable string ("1234.50"). */
export function senToInput(sen: number): string {
  const neg = sen < 0 ? '-' : '';
  const abs = Math.abs(sen);
  return `${neg}${Math.floor(abs / 100)}.${String(abs % 100).padStart(2, '0')}`;
}
