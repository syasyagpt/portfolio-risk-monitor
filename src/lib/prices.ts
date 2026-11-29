/**
 * Price providers. Each one supplies dated daily closing prices (RM per share) for stocks.
 *
 * Published build modes:
 * - 'demo'      bundled fictional dataset, demo portfolio only
 * - 'imported'  closing prices from a CSV the user imports (stays in the browser)
 * - 'none'      no prices: values use the money invested
 *
 * A licensed live provider would implement the same interface behind a server that keeps the
 * API key. None is enabled: no free Bursa Malaysia feed was found whose terms allow public
 * display of the data and values derived from it.
 */
import type { Stock } from './ledger';
import { isISODate, todayISO } from './format';
import { checkPrice } from './ledger';

export type PriceMode = 'demo' | 'imported' | 'none';

export interface PriceProvider {
  mode: PriceMode;
  /** Short label shown next to every valuation. */
  label: string;
  /** Dated closes for a stock (date → price string), or undefined if the provider has none. */
  closes(stock: Stock): ReadonlyMap<string, string> | undefined;
}

export const noPrices: PriceProvider = { mode: 'none', label: 'Daily prices are unavailable', closes: () => undefined };

/* ---------- imported prices ---------- */

export interface ImportedSeries {
  /** Ticker, stock code or name as written in the file. */
  key: string;
  closes: [date: string, price: string][];
}

export const normKey = (s: string) => s.trim().toUpperCase().replace(/\s+/g, ' ');

/** Imported closes are matched to a stock by its code, else by its name (case-insensitive). */
export function importedProvider(series: readonly ImportedSeries[]): PriceProvider {
  const byKey = new Map(series.map((s) => [normKey(s.key), new Map(s.closes)]));
  return {
    mode: 'imported',
    label: 'Imported closing prices',
    closes: (stock) => (stock.code && byKey.get(normKey(stock.code))) || byKey.get(normKey(stock.name)),
  };
}

export interface PriceCsvResult {
  series: ImportedSeries[];
  rows: number;
  errors: { line: number; message: string }[];
}

/** CSV with header date,ticker,close_myr (one row per stock per trading day). */
export function parsePriceCsv(text: string, today: string = todayISO()): PriceCsvResult {
  const errors: PriceCsvResult['errors'] = [];
  if (text.length > 2_000_000) return { series: [], rows: 0, errors: [{ line: 0, message: 'The file is larger than 2 MB.' }] };
  const lines = text.replace(/^﻿/, '').split(/\r\n|\n|\r/);
  const h = lines.findIndex((l) => l.trim());
  if (h === -1) return { series: [], rows: 0, errors: [{ line: 0, message: 'The file is empty.' }] };
  const header = lines[h].split(',').map((c) => c.trim().toLowerCase().replace(/[^a-z]/g, ''));
  const di = header.indexOf('date');
  const ti = header.findIndex((c) => c === 'ticker' || c === 'code' || c === 'stock' || c === 'symbol');
  const ci = header.findIndex((c) => c.startsWith('close'));
  if (di < 0 || ti < 0 || ci < 0) return { series: [], rows: 0, errors: [{ line: h + 1, message: 'The first row must be the header: date,ticker,close_myr' }] };

  const map = new Map<string, Map<string, string>>();
  const names = new Map<string, string>();
  let rows = 0;
  for (let i = h + 1; i < lines.length; i++) {
    if (!lines[i].trim()) continue;
    const cells = lines[i].split(',').map((c) => c.trim().replace(/^"|"$/g, ''));
    const line = i + 1;
    const date = cells[di] ?? '';
    const key = cells[ti] ?? '';
    const price = checkPrice(cells[ci] ?? '');
    const problems: string[] = [];
    if (!isISODate(date)) problems.push(`date "${date}" is not YYYY-MM-DD`);
    else if (date > today) problems.push(`date ${date} is in the future`);
    if (!key) problems.push('ticker is blank');
    if (!price.ok) problems.push(`close: ${price.message}`);
    const k = normKey(key);
    if (!problems.length && map.get(k)?.has(date)) problems.push(`${key} on ${date} appears twice in the file (kept the first)`);
    if (problems.length) {
      errors.push({ line, message: problems.join('; ') });
      if (errors.length > 200) break;
      continue;
    }
    if (!map.has(k)) {
      map.set(k, new Map());
      names.set(k, key);
    }
    map.get(k)!.set(date, (price as { value: string }).value);
    rows++;
    if (rows > 60_000) {
      errors.push({ line, message: 'Too many rows; the limit is 60,000.' });
      break;
    }
  }
  if (!rows && !errors.length) errors.push({ line: h + 1, message: 'No price rows below the header.' });
  const series = [...map.entries()].map(([k, m]) => ({
    key: names.get(k)!,
    closes: [...m.entries()].sort((a, b) => a[0].localeCompare(b[0])) as [string, string][],
  }));
  return { series, rows, errors };
}

export interface ImportPreview {
  tickers: string[];
  firstDate: string | null;
  lastDate: string | null;
  accepted: number;
  rejected: number;
  /** Rows whose ticker and date already have a different imported price (they would replace it). */
  conflicts: number;
  /** Rows identical to prices already imported. */
  unchanged: number;
}

export function previewImport(existing: readonly ImportedSeries[], parsed: PriceCsvResult): ImportPreview {
  const have = new Map(existing.map((s) => [normKey(s.key), new Map(s.closes)]));
  let conflicts = 0;
  let unchanged = 0;
  const dates: string[] = [];
  for (const s of parsed.series) {
    const old = have.get(normKey(s.key));
    for (const [d, p] of s.closes) {
      dates.push(d);
      const prev = old?.get(d);
      if (prev === undefined) continue;
      if (prev === p) unchanged++;
      else conflicts++;
    }
  }
  dates.sort();
  return {
    tickers: parsed.series.map((s) => s.key),
    firstDate: dates[0] ?? null,
    lastDate: dates.at(-1) ?? null,
    accepted: parsed.rows,
    rejected: parsed.errors.filter((e) => e.line > 0).length,
    conflicts,
    unchanged,
  };
}

/** Merge newly imported series into existing ones (new values win on the same date). */
export function mergeSeries(existing: readonly ImportedSeries[], incoming: readonly ImportedSeries[]): ImportedSeries[] {
  const out = new Map(existing.map((s) => [normKey(s.key), { key: s.key, closes: new Map(s.closes) }]));
  for (const s of incoming) {
    const k = normKey(s.key);
    const cur = out.get(k) ?? { key: s.key, closes: new Map<string, string>() };
    s.closes.forEach(([d, p]) => cur.closes.set(d, p));
    out.set(k, cur);
  }
  return [...out.values()].map((s) => ({ key: s.key, closes: [...s.closes.entries()].sort((a, b) => a[0].localeCompare(b[0])) }));
}
