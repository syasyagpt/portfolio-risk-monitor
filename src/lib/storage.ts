/**
 * Everything is saved in this browser's localStorage only. Nothing goes in the URL or to a
 * server, so a shared link opens the recipient's own (usually empty) portfolio.
 */
import { isISODate } from './format';
import { MAX_SEN } from './money';
import type { Holding } from './portfolio';
import { sortSnapshots, type Snapshot } from './history';

export const STORAGE_KEY = 'portfolio-risk-monitor:v1';

export interface AppData {
  version: 1;
  holdings: Holding[];
  snapshots: Snapshot[];
}

export const emptyData = (): AppData => ({ version: 1, holdings: [], snapshots: [] });

const isSen = (n: unknown, allowNegative = false): n is number =>
  typeof n === 'number' && Number.isSafeInteger(n) && Math.abs(n) <= MAX_SEN && (allowNegative || n >= 0);
const isDecimal = (s: unknown) => typeof s === 'string' && /^\d+(\.\d+)?$/.test(s);

function validHolding(h: unknown): h is Holding {
  if (!h || typeof h !== 'object') return false;
  const x = h as Record<string, unknown>;
  if (typeof x.id !== 'string' || typeof x.name !== 'string' || x.name.trim() === '' || x.name.length > 80) return false;
  if (!isSen(x.valueSen) || typeof x.valuedOn !== 'string' || !isISODate(x.valuedOn)) return false;
  if (x.method === 'value') return true;
  return x.method === 'quantity' && isDecimal(x.quantity) && isDecimal(x.price);
}

function validSnapshot(s: unknown): s is Snapshot {
  if (!s || typeof s !== 'object') return false;
  const x = s as Record<string, unknown>;
  return typeof x.date === 'string' && isISODate(x.date) && isSen(x.balanceSen) && (x.flowSen === null || isSen(x.flowSen, true));
}

export type LoadResult =
  | { status: 'empty'; data: AppData }
  | { status: 'loaded'; data: AppData }
  | { status: 'corrupt'; data: AppData }
  | { status: 'unavailable'; data: AppData };

export function parseStored(raw: string | null): LoadResult {
  if (raw === null) return { status: 'empty', data: emptyData() };
  try {
    const obj = JSON.parse(raw) as Partial<AppData>;
    if (obj?.version !== 1 || !Array.isArray(obj.holdings) || !Array.isArray(obj.snapshots)) throw new Error('shape');
    if (!obj.holdings.every(validHolding) || !obj.snapshots.every(validSnapshot)) throw new Error('entries');
    const dates = new Set(obj.snapshots.map((s) => s.date));
    if (dates.size !== obj.snapshots.length) throw new Error('duplicate dates');
    return { status: 'loaded', data: { version: 1, holdings: obj.holdings, snapshots: sortSnapshots(obj.snapshots) } };
  } catch {
    return { status: 'corrupt', data: emptyData() };
  }
}

export function loadData(storage: Storage | undefined = safeStorage()): LoadResult {
  if (!storage) return { status: 'unavailable', data: emptyData() };
  try {
    return parseStored(storage.getItem(STORAGE_KEY));
  } catch {
    return { status: 'unavailable', data: emptyData() };
  }
}

/** Returns false when the browser refuses to save (private mode, storage full). */
export function saveData(data: AppData, storage: Storage | undefined = safeStorage()): boolean {
  if (!storage) return false;
  try {
    if (data.holdings.length === 0 && data.snapshots.length === 0) storage.removeItem(STORAGE_KEY);
    else storage.setItem(STORAGE_KEY, JSON.stringify(data));
    return true;
  } catch {
    return false;
  }
}

function safeStorage(): Storage | undefined {
  try {
    return typeof window !== 'undefined' ? window.localStorage : undefined;
  } catch {
    return undefined;
  }
}
