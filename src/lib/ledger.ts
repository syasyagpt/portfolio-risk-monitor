/**
 * Trade ledger: purchases, sales and share splits recorded once, with dates.
 *
 * Units:
 * - Shares are stored as normalised decimal strings with up to 4 decimal places and
 *   calculated as integer "units" of 1/10,000 share, so sums are exact.
 * - Prices are decimal strings in RM per share (up to 6 decimal places).
 * - Money is integer sen.
 *
 * Cost method: average cost. A sale removes cost in proportion to the shares sold
 * (rounded to the sen); realised gain = net sale proceeds − cost removed.
 * Trades take effect at the close of their date. A split on a date applies before that
 * date's trades (it multiplies shares; total cost basis is unchanged).
 */
import { formatDecimal, MAX_SEN } from './money';
import { formatDate } from './format';

export const UNITS_PER_SHARE = 10_000;
export const MAX_SHARES = 1_000_000_000;

export interface Stock {
  id: string;
  /** Display name, e.g. "Maybank" or a name the user typed. */
  name: string;
  /** Bursa stock code or ticker, when known (e.g. "1155"). */
  code?: string;
  source: 'catalogue' | 'manual' | 'demo';
}

export type Trade =
  | {
      id: string;
      stockId: string;
      date: string;
      kind: 'buy' | 'sell';
      /** Normalised decimal string, e.g. "100" or "12.5". */
      shares: string;
      /** RM per share, normalised decimal string, e.g. "2" or "0.995". */
      price: string;
      feesSen: number;
    }
  | {
      id: string;
      stockId: string;
      date: string;
      kind: 'split';
      /** New shares received for every `ratioOld` shares held, e.g. 2 for 1. */
      ratioNew: number;
      ratioOld: number;
    };

/* ---------- exact decimal helpers ---------- */

function toScaled(dec: string): { n: bigint; scale: number } {
  const [i, f = ''] = dec.split('.');
  return { n: BigInt(i + f), scale: f.length };
}

/** "12.5" → 125000 units. Throws if more than 4 decimal places. */
export function sharesToUnits(shares: string): number {
  const { n, scale } = toScaled(shares);
  if (scale > 4) throw new Error('too many decimals');
  return Number(n * 10n ** BigInt(4 - scale));
}

export function unitsToShares(units: number): string {
  const neg = units < 0 ? '-' : '';
  const abs = Math.abs(units);
  const whole = Math.floor(abs / UNITS_PER_SHARE);
  const frac = String(abs % UNITS_PER_SHARE).padStart(4, '0').replace(/0+$/, '');
  return `${neg}${whole}${frac ? `.${frac}` : ''}`;
}

/** Value in sen of `units` shares at `price` RM, rounded half up. */
export function unitsValueSen(units: number, price: string): number {
  const p = toScaled(price);
  const num = BigInt(units) * p.n * 100n; // units × price × 100, scaled by 10^4 × 10^p.scale
  const den = BigInt(UNITS_PER_SHARE) * 10n ** BigInt(p.scale);
  const sign = num < 0n ? -1n : 1n;
  const abs = num < 0n ? -num : num;
  return Number(sign * ((2n * abs + den) / (2n * den)));
}

/** Implied units from an amount (sen) and a price (RM), exact to 1/10,000 share, rounded down. */
export function impliedUnits(amountSen: number, price: string): { units: number; exact: boolean } {
  const p = toScaled(price);
  // units = amountSen / 100 / price × 10^4 = amountSen × 10^2 × 10^scale / p.n
  const num = BigInt(amountSen) * 100n * 10n ** BigInt(p.scale);
  return { units: Number(num / p.n), exact: num % p.n === 0n };
}

/** Cash for a buy (cost incl. fees, positive) or a sale (net proceeds, positive). */
export function tradeCashSen(t: Trade): number {
  if (t.kind === 'split') return 0;
  const gross = unitsValueSen(sharesToUnits(t.shares), t.price);
  return t.kind === 'buy' ? gross + t.feesSen : gross - t.feesSen;
}

/* ---------- positions ---------- */

export interface Position {
  stockId: string;
  units: number;
  /** Remaining cost basis of the shares still held (average cost), in sen. */
  costSen: number;
  /** Realised gain from sales, in sen. */
  realisedSen: number;
  /** Cumulative purchase cost and sale proceeds, in sen. */
  boughtSen: number;
  soldSen: number;
}

const KIND_ORDER = { split: 0, buy: 1, sell: 2 } as const;

/** Trades in the order they take effect. Same-day: splits first, then buys, then sales. */
export function orderTrades(trades: readonly Trade[]): Trade[] {
  return [...trades].sort((a, b) => a.date.localeCompare(b.date) || KIND_ORDER[a.kind] - KIND_ORDER[b.kind] || a.id.localeCompare(b.id));
}

export interface LedgerError {
  tradeId: string;
  message: string;
}

/**
 * Positions after every trade up to and including `date` (all trades if omitted).
 * Also reports trades that would sell more shares than were held at that point.
 */
export function positionsAt(trades: readonly Trade[], date?: string): { positions: Map<string, Position>; errors: LedgerError[] } {
  const positions = new Map<string, Position>();
  const errors: LedgerError[] = [];
  for (const t of orderTrades(trades)) {
    if (date !== undefined && t.date > date) break;
    const p = positions.get(t.stockId) ?? { stockId: t.stockId, units: 0, costSen: 0, realisedSen: 0, boughtSen: 0, soldSen: 0 };
    if (t.kind === 'split') {
      if (p.units <= 0) {
        errors.push({ tradeId: t.id, message: `Split on ${formatDate(t.date)} but no shares were held then.` });
        continue;
      }
      p.units = Math.floor((p.units * t.ratioNew) / t.ratioOld);
    } else if (t.kind === 'buy') {
      const cash = tradeCashSen(t);
      p.units += sharesToUnits(t.shares);
      p.costSen += cash;
      p.boughtSen += cash;
    } else {
      const units = sharesToUnits(t.shares);
      if (units > p.units) {
        errors.push({ tradeId: t.id, message: `Sells ${formatDecimal(t.shares)} shares on ${formatDate(t.date)} but only ${formatDecimal(unitsToShares(p.units))} were held then.` });
        continue;
      }
      const costOut = p.units === 0 ? 0 : Math.round((p.costSen * units) / p.units);
      const proceeds = tradeCashSen(t);
      p.units -= units;
      p.costSen -= costOut;
      p.realisedSen += proceeds - costOut;
      p.soldSen += proceeds;
    }
    positions.set(t.stockId, p);
  }
  return { positions, errors };
}

/** Problems that would make the ledger inconsistent (used before saving a new or edited trade). */
export function validateLedger(trades: readonly Trade[]): LedgerError[] {
  return positionsAt(trades).errors;
}

/** Ids of sales and splits that cannot be applied (they are left out of every figure). */
export const invalidTradeIds = (trades: readonly Trade[]) => new Set(validateLedger(trades).map((e) => e.tradeId));

/** The trades that can be used for positions, cash flows, returns, charts and warnings. */
export function usableTrades(trades: readonly Trade[]): Trade[] {
  const bad = invalidTradeIds(trades);
  return bad.size ? trades.filter((t) => !bad.has(t.id)) : [...trades];
}

export type ChangeCheck = { ok: true } | { ok: false; message: string };

/**
 * Guard for every state change (add, edit, delete, undo, restore): the change is allowed only
 * if it creates no new invalid sale or split. A ledger that was already invalid (e.g. old saved
 * data) can still be repaired, because fixes reduce the problems.
 */
export function checkChange(before: readonly Trade[], after: readonly Trade[], stocks: readonly Stock[]): ChangeCheck {
  const had = invalidTradeIds(before);
  const fresh = validateLedger(after).filter((e) => !had.has(e.tradeId));
  if (!fresh.length) return { ok: true };
  const t = after.find((x) => x.id === fresh[0].tradeId)!;
  const name = stocks.find((s) => s.id === t.stockId)?.name ?? 'This stock';
  const what = t.kind === 'split' ? 'split' : 'sale';
  return { ok: false, message: `${name}: the ${what} on ${formatDate(t.date)} would no longer be possible. ${fresh[0].message} Change or delete that ${what} first.` };
}

/** Shares held of one stock at the close of `date`. */
export const unitsHeldAt = (trades: readonly Trade[], stockId: string, date: string) =>
  positionsAt(trades.filter((t) => t.stockId === stockId), date).positions.get(stockId)?.units ?? 0;

/* ---------- input validation ---------- */

export type Check<T> = { ok: true; value: T } | { ok: false; message: string };

export function checkShares(input: string): Check<string> {
  const s = input.trim().replace(/[,\s]/g, '');
  if (!s) return { ok: false, message: 'Enter the number of shares.' };
  const m = /^(\d+)(?:\.(\d+))?$/.exec(s);
  if (!m) return { ok: false, message: 'Use numbers only, for example 100.' };
  if ((m[2] ?? '').length > 4) return { ok: false, message: 'Use at most 4 decimal places.' };
  const norm = `${m[1].replace(/^0+(?=\d)/, '')}${m[2] && /[1-9]/.test(m[2]) ? `.${m[2].replace(/0+$/, '')}` : ''}`;
  const units = sharesToUnits(norm);
  if (units <= 0) return { ok: false, message: 'Enter more than 0 shares.' };
  if (units > MAX_SHARES * UNITS_PER_SHARE) return { ok: false, message: 'That is more than 1,000,000,000 shares.' };
  return { ok: true, value: norm };
}

export function checkPrice(input: string): Check<string> {
  const s = input.trim().replace(/^rm\s*/i, '').replace(/[,\s]/g, '');
  if (!s) return { ok: false, message: 'Enter the price per share.' };
  const m = /^(\d+)(?:\.(\d+))?$/.exec(s);
  if (!m) return { ok: false, message: 'Use numbers only, for example 2.15.' };
  if ((m[2] ?? '').length > 6) return { ok: false, message: 'Use at most 6 decimal places.' };
  if (m[1].replace(/^0+/, '').length > 7) return { ok: false, message: 'That price is too large.' };
  const norm = `${m[1].replace(/^0+(?=\d)/, '')}${m[2] && /[1-9]/.test(m[2]) ? `.${m[2].replace(/0+$/, '')}` : ''}`;
  if (Number(norm) <= 0) return { ok: false, message: 'The price must be more than RM0.' };
  return { ok: true, value: norm };
}

/** True when a trade's cash amount stays within the app's money limit. */
export const withinLimit = (t: Trade) => t.kind === 'split' || Math.abs(tradeCashSen(t)) <= MAX_SEN;
