const MINUS = '−';

function num(n: number, min: number, max: number) {
  return new Intl.NumberFormat('en-MY', { minimumFractionDigits: min, maximumFractionDigits: max }).format(Math.abs(n));
}

/** Percentage from a fraction: 0.6 → "60%", −0.12 → "−12%". */
export function formatPct(
  fraction: number,
  { decimals, maxDecimals, signed = false }: { decimals?: number; maxDecimals?: number; signed?: boolean } = {},
): string {
  const min = decimals ?? 0;
  const max = decimals ?? maxDecimals ?? 1;
  const pct = Number((fraction * 100).toFixed(max));
  const body = `${num(pct, min, max)}%`;
  if (pct < 0) return `${MINUS}${body}`;
  if (signed && pct > 0) return `+${body}`;
  return body;
}

/**
 * A weight shown next to its threshold with enough precision that the two never look
 * equal unless they are: 0.400004 vs 0.4 → "40.0004%", 0.6 → "60%".
 */
export function formatShare(fraction: number, limit: number): string {
  const base = formatPct(fraction, { maxDecimals: 1 });
  if (fraction === limit || base !== formatPct(limit, { maxDecimals: 1 })) return base;
  for (let d = 2; d <= 6; d++) {
    const s = formatPct(fraction, { decimals: d });
    if (s !== formatPct(limit, { decimals: d })) return s;
  }
  return fraction > limit ? `just over ${formatPct(limit)}` : `just under ${formatPct(limit)}`;
}

/** ISO date → "29 Nov 2026" (or "29 Nov" with short). */
export function formatDate(iso: string, { short = false } = {}): string {
  const d = new Date(`${iso}T00:00:00Z`);
  if (Number.isNaN(d.getTime())) return iso;
  return new Intl.DateTimeFormat('en-GB', {
    day: 'numeric',
    month: 'short',
    ...(short ? {} : { year: 'numeric' }),
    timeZone: 'UTC',
  }).format(d);
}

/** Today's date in the visitor's local time zone, as YYYY-MM-DD. */
export function todayISO(now: Date = new Date()): string {
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

/** True for a real calendar date written as YYYY-MM-DD. */
export function isISODate(s: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const d = new Date(`${s}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s;
}

export function daysBetween(a: string, b: string): number {
  return Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86_400_000);
}

/** ISO date `months` calendar months before `iso` (clamped to month end). */
export function monthsBefore(iso: string, months: number): string {
  const [y, m, d] = iso.split('-').map(Number);
  const target = new Date(Date.UTC(y, m - 1 - months, 1));
  const lastDay = new Date(Date.UTC(target.getUTCFullYear(), target.getUTCMonth() + 1, 0)).getUTCDate();
  target.setUTCDate(Math.min(d, lastDay));
  return target.toISOString().slice(0, 10);
}
