/**
 * Personal records are saved in this browser's localStorage only. Nothing goes in the URL or
 * to a server, so a shared link opens the recipient's own (usually empty) portfolio.
 *
 * Version 2 stores purchases and sales. Records from version 1 (user-entered holding values
 * and balance snapshots) are copied unchanged into `legacy`, keeping their meaning and dates.
 * The version 1 key itself is never modified or deleted by the migration.
 */
import { isISODate } from './format';
import { MAX_SEN } from './money';
import type { Holding } from './portfolio';
import { sortSnapshots, type Snapshot } from './history';
import type { Stock, Trade } from './ledger';
import { checkPrice, checkShares } from './ledger';
import type { ImportedSeries } from './prices';

export const STORAGE_KEY_V1 = 'portfolio-risk-monitor:v1';
export const STORAGE_KEY = 'portfolio-risk-monitor:v2';

export interface LegacyData {
  holdings: Holding[];
  snapshots: Snapshot[];
}

export interface AppData {
  version: 2;
  stocks: Stock[];
  trades: Trade[];
  prices: ImportedSeries[];
  legacy: LegacyData | null;
}

export const emptyData = (): AppData => ({ version: 2, stocks: [], trades: [], prices: [], legacy: null });

const isSen = (n: unknown, allowNegative = false): n is number =>
  typeof n === 'number' && Number.isSafeInteger(n) && Math.abs(n) <= MAX_SEN && (allowNegative || n >= 0);
const isDecimal = (s: unknown) => typeof s === 'string' && /^\d+(\.\d+)?$/.test(s);
const isStr = (s: unknown, max = 120): s is string => typeof s === 'string' && s.trim() !== '' && s.length <= max;

/* ---------- version 1 (legacy) ---------- */

function validHolding(h: unknown): h is Holding {
  if (!h || typeof h !== 'object') return false;
  const x = h as Record<string, unknown>;
  if (!isStr(x.id) || !isStr(x.name, 80) || !isSen(x.valueSen) || typeof x.valuedOn !== 'string' || !isISODate(x.valuedOn)) return false;
  return x.method === 'value' || (x.method === 'quantity' && isDecimal(x.quantity) && isDecimal(x.price));
}

function validSnapshot(s: unknown): s is Snapshot {
  if (!s || typeof s !== 'object') return false;
  const x = s as Record<string, unknown>;
  return typeof x.date === 'string' && isISODate(x.date) && isSen(x.balanceSen) && (x.flowSen === null || isSen(x.flowSen, true));
}

export function parseV1(raw: string): LegacyData | null {
  try {
    const o = JSON.parse(raw) as { version?: unknown; holdings?: unknown[]; snapshots?: unknown[] };
    if (o.version !== 1 || !Array.isArray(o.holdings) || !Array.isArray(o.snapshots)) return null;
    if (!o.holdings.every(validHolding) || !o.snapshots.every(validSnapshot)) return null;
    return { holdings: o.holdings as Holding[], snapshots: sortSnapshots(o.snapshots as Snapshot[]) };
  } catch {
    return null;
  }
}

/* ---------- version 2 ---------- */

function validStock(s: unknown): s is Stock {
  if (!s || typeof s !== 'object') return false;
  const x = s as Record<string, unknown>;
  return isStr(x.id) && isStr(x.name, 80) && (x.code === undefined || isStr(x.code, 20)) && (x.source === 'catalogue' || x.source === 'manual');
}

function validTrade(t: unknown, stockIds: Set<string>): t is Trade {
  if (!t || typeof t !== 'object') return false;
  const x = t as Record<string, unknown>;
  if (!isStr(x.id) || typeof x.stockId !== 'string' || !stockIds.has(x.stockId) || typeof x.date !== 'string' || !isISODate(x.date)) return false;
  if (x.kind === 'split') return Number.isInteger(x.ratioNew) && Number.isInteger(x.ratioOld) && (x.ratioNew as number) > 0 && (x.ratioOld as number) > 0;
  if (x.kind !== 'buy' && x.kind !== 'sell') return false;
  return typeof x.shares === 'string' && checkShares(x.shares).ok && typeof x.price === 'string' && checkPrice(x.price).ok && isSen(x.feesSen);
}

function validSeries(s: unknown): s is ImportedSeries {
  if (!s || typeof s !== 'object') return false;
  const x = s as Record<string, unknown>;
  return isStr(x.key, 40) && Array.isArray(x.closes) && x.closes.every((c) => Array.isArray(c) && isISODate(String(c[0])) && isDecimal(c[1]));
}

export type LoadStatus = 'empty' | 'loaded' | 'migrated' | 'corrupt' | 'unavailable';

export interface LoadResult {
  status: LoadStatus;
  data: AppData;
}

export function parseStored(rawV2: string | null, rawV1: string | null): LoadResult {
  if (rawV2 !== null) {
    try {
      const o = JSON.parse(rawV2) as Partial<AppData>;
      if (o.version !== 2 || !Array.isArray(o.stocks) || !Array.isArray(o.trades) || !Array.isArray(o.prices)) throw new Error('shape');
      if (!o.stocks.every(validStock)) throw new Error('stocks');
      const ids = new Set(o.stocks.map((s) => s.id));
      if (!o.trades.every((t) => validTrade(t, ids)) || !o.prices.every(validSeries)) throw new Error('entries');
      const legacy = o.legacy ? (o.legacy.holdings.every(validHolding) && o.legacy.snapshots.every(validSnapshot) ? o.legacy : null) : null;
      if (o.legacy && !legacy) throw new Error('legacy');
      return { status: 'loaded', data: { version: 2, stocks: o.stocks, trades: o.trades, prices: o.prices, legacy } };
    } catch {
      return { status: 'corrupt', data: emptyData() };
    }
  }
  if (rawV1 !== null) {
    const legacy = parseV1(rawV1);
    if (!legacy) return { status: 'corrupt', data: emptyData() };
    return { status: 'migrated', data: { ...emptyData(), legacy } };
  }
  return { status: 'empty', data: emptyData() };
}

export function loadData(storage: Storage | undefined = safeStorage()): LoadResult {
  if (!storage) return { status: 'unavailable', data: emptyData() };
  try {
    return parseStored(storage.getItem(STORAGE_KEY), storage.getItem(STORAGE_KEY_V1));
  } catch {
    return { status: 'unavailable', data: emptyData() };
  }
}

const isEmpty = (d: AppData) => !d.stocks.length && !d.trades.length && !d.prices.length && !d.legacy;

/** Returns false when the browser refuses to save (private mode, storage full). */
export function saveData(data: AppData, storage: Storage | undefined = safeStorage()): boolean {
  if (!storage) return false;
  try {
    if (isEmpty(data)) storage.removeItem(STORAGE_KEY);
    else storage.setItem(STORAGE_KEY, JSON.stringify(data));
    return true;
  } catch {
    return false;
  }
}

/** Delete every record this app keeps in this browser (both versions). */
export function clearAllStored(storage: Storage | undefined = safeStorage()): void {
  try {
    storage?.removeItem(STORAGE_KEY);
    storage?.removeItem(STORAGE_KEY_V1);
  } catch {
    /* storage unavailable */
  }
}

function safeStorage(): Storage | undefined {
  try {
    return typeof window !== 'undefined' ? window.localStorage : undefined;
  } catch {
    return undefined;
  }
}
