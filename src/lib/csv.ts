/**
 * Balance history CSV: date, balance in MYR, net external cash flow in MYR.
 * A blank cash flow means "unknown"; 0 means "confirmed no deposit or withdrawal".
 */
import { isISODate, todayISO } from './format';
import { parseMoney } from './money';
import { sortSnapshots, type Snapshot } from './history';

export const CSV_HEADER = 'date,balance_myr,net_external_flow_myr';
export const MAX_CSV_ROWS = 5000;
export const MAX_CSV_BYTES = 1_000_000;

export interface CsvIssue {
  line: number;
  message: string;
}

export interface CsvResult {
  rows: Snapshot[];
  errors: CsvIssue[];
}

/** Split one CSV line, honouring double quotes ("1,234.56"). */
function splitLine(line: string): string[] {
  const out: string[] = [];
  let cur = '';
  let quoted = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (quoted) {
      if (ch === '"' && line[i + 1] === '"') {
        cur += '"';
        i++;
      } else if (ch === '"') quoted = false;
      else cur += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === ',') {
      out.push(cur);
      cur = '';
    } else cur += ch;
  }
  out.push(cur);
  return out.map((c) => c.trim());
}

const norm = (h: string) => h.toLowerCase().replace(/[^a-z]/g, '');

export function parseBalanceCsv(text: string, today: string = todayISO()): CsvResult {
  const errors: CsvIssue[] = [];
  if (text.length > MAX_CSV_BYTES) return { rows: [], errors: [{ line: 0, message: 'The file is larger than 1 MB.' }] };
  const lines = text.replace(/^﻿/, '').split(/\r\n|\n|\r/);
  const headerIdx = lines.findIndex((l) => l.trim() !== '');
  if (headerIdx === -1) return { rows: [], errors: [{ line: 0, message: 'The file is empty.' }] };

  const header = splitLine(lines[headerIdx]).map(norm);
  const dateCol = header.findIndex((h) => h === 'date');
  const balCol = header.findIndex((h) => h.startsWith('balance'));
  const flowCol = header.findIndex((h) => h.includes('flow'));
  if (dateCol === -1 || balCol === -1 || flowCol === -1) {
    return {
      rows: [],
      errors: [{ line: headerIdx + 1, message: `The first row must be the header: ${CSV_HEADER}` }],
    };
  }

  const rows: Snapshot[] = [];
  const seen = new Map<string, number>();
  for (let i = headerIdx + 1; i < lines.length; i++) {
    if (lines[i].trim() === '') continue;
    const line = i + 1;
    if (rows.length + errors.length >= MAX_CSV_ROWS) {
      errors.push({ line, message: `Too many rows; the limit is ${MAX_CSV_ROWS}.` });
      break;
    }
    const cells = splitLine(lines[i]);
    const date = cells[dateCol] ?? '';
    const rowErrors: string[] = [];
    if (!isISODate(date)) rowErrors.push(`date "${date}" is not a real date in YYYY-MM-DD form`);
    else if (date > today) rowErrors.push(`date ${date} is in the future`);
    else if (seen.has(date)) rowErrors.push(`date ${date} repeats line ${seen.get(date)}`);

    const bal = parseMoney(cells[balCol] ?? '');
    if (!bal.ok) rowErrors.push(`balance: ${bal.message}`);
    const flow = parseMoney(cells[flowCol] ?? '', { allowNegative: true, required: false });
    if (!flow.ok) rowErrors.push(`cash flow: ${flow.message}`);

    if (rowErrors.length) {
      errors.push({ line, message: rowErrors.join('; ') });
      continue;
    }
    seen.set(date, line);
    rows.push({ date, balanceSen: (bal as { value: number }).value, flowSen: (flow as { value: number | null }).value });
  }
  if (rows.length === 0 && errors.length === 0) errors.push({ line: headerIdx + 1, message: 'No data rows below the header.' });
  return { rows: sortSnapshots(rows), errors };
}

/** Replace all snapshots, or merge (imported rows win on the same date). */
export function mergeSnapshots(existing: readonly Snapshot[], incoming: readonly Snapshot[], mode: 'replace' | 'merge'): Snapshot[] {
  if (mode === 'replace') return sortSnapshots(incoming);
  const byDate = new Map(existing.map((s) => [s.date, s]));
  incoming.forEach((s) => byDate.set(s.date, s));
  return sortSnapshots([...byDate.values()]);
}
