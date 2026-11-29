/**
 * Local backup: a versioned JSON file with everything needed to rebuild the personal portfolio
 * (stocks, purchases, sales, splits, imported prices, earlier-version records). It is created
 * and read in the browser only. Restoring validates the whole file first and either replaces
 * all records or changes nothing.
 */
import { orderTrades, validateLedger } from './ledger';
import { parseStored, type AppData } from './storage';

export const BACKUP_APP = 'portfolio-risk-monitor';
export const BACKUP_VERSION = 1;
export const MAX_BACKUP_BYTES = 5_000_000;

export interface BackupFile {
  app: typeof BACKUP_APP;
  backupVersion: typeof BACKUP_VERSION;
  exportedAt: string;
  data: AppData;
}

export function serializeBackup(data: AppData, now: Date = new Date()): string {
  const file: BackupFile = { app: BACKUP_APP, backupVersion: BACKUP_VERSION, exportedAt: now.toISOString(), data };
  return JSON.stringify(file, null, 2);
}

export interface BackupSummary {
  exportedAt: string;
  stocks: number;
  trades: number;
  firstDate: string | null;
  lastDate: string | null;
  priceSeries: number;
  legacyHoldings: number;
  legacySnapshots: number;
}

export type BackupResult = { ok: true; data: AppData; summary: BackupSummary } | { ok: false; message: string };

export function parseBackup(text: string): BackupResult {
  if (text.length > MAX_BACKUP_BYTES) return { ok: false, message: 'The file is larger than 5 MB, so it is not a backup from this app.' };
  let obj: unknown;
  try {
    obj = JSON.parse(text);
  } catch {
    return { ok: false, message: 'The file is not readable JSON. Choose a backup downloaded from this app.' };
  }
  const f = obj as Partial<BackupFile>;
  if (!f || typeof f !== 'object' || f.app !== BACKUP_APP) return { ok: false, message: 'This file is not a Portfolio Risk Monitor backup.' };
  if (f.backupVersion !== BACKUP_VERSION) return { ok: false, message: `Backup version ${String(f.backupVersion)} is not supported by this version of the app.` };
  if (typeof f.exportedAt !== 'string' || Number.isNaN(Date.parse(f.exportedAt))) return { ok: false, message: 'The backup is missing its export date.' };
  const loaded = parseStored(JSON.stringify(f.data ?? null), null);
  if (loaded.status !== 'loaded') return { ok: false, message: 'Some records in the backup are damaged or incomplete. Nothing was changed.' };
  const problems = validateLedger(loaded.data.trades);
  if (problems.length) return { ok: false, message: `The backup contains an impossible transaction: ${problems[0].message} Nothing was changed.` };
  const ordered = orderTrades(loaded.data.trades);
  return {
    ok: true,
    data: loaded.data,
    summary: {
      exportedAt: f.exportedAt,
      stocks: loaded.data.stocks.length,
      trades: loaded.data.trades.length,
      firstDate: ordered[0]?.date ?? null,
      lastDate: ordered.at(-1)?.date ?? null,
      priceSeries: loaded.data.prices.length,
      legacyHoldings: loaded.data.legacy?.holdings.length ?? 0,
      legacySnapshots: loaded.data.legacy?.snapshots.length ?? 0,
    },
  };
}

/** Trigger a download of the backup file (browser only). */
export function downloadBackup(data: AppData): void {
  const blob = new Blob([serializeBackup(data)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `portfolio-risk-monitor-backup-${new Date().toISOString().slice(0, 10)}.json`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
