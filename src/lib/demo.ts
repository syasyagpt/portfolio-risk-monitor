/**
 * Demo portfolio: four FICTIONAL companies with a generated, dated closing-price history
 * (weekdays 4 May – 27 Nov 2026, public holidays ignored). Deterministic, so every visitor
 * and every test sees the same figures. Not real market data and never a live quote.
 */
import type { Stock, Trade } from './ledger';
import type { PriceProvider } from './prices';

export const DEMO_START = '2026-05-04';
export const DEMO_END = '2026-11-27';
export const DEMO_LABEL = 'Fictional demo prices';

interface Spec {
  stock: Stock;
  start: number;
  vol: number;
  /** Daily drift by trading-day index. */
  drift: (i: number, n: number) => number;
}

const SPECS: Spec[] = [
  {
    stock: { id: 'demo-snrt', name: 'Sinar Tech (demo)', code: 'SNRT', source: 'demo' },
    start: 1.8,
    vol: 0.022,
    // Strong rise to September, then a sharp pull-back.
    drift: (i, n) => (i < n * 0.62 ? 0.0042 : -0.0055),
  },
  {
    stock: { id: 'demo-lmbf', name: 'Lembah Foods (demo)', code: 'LMBF', source: 'demo' },
    start: 3.4,
    vol: 0.009,
    drift: () => 0.0004,
  },
  {
    stock: { id: 'demo-trsp', name: 'Teras Power (demo)', code: 'TRSP', source: 'demo' },
    start: 4.6,
    vol: 0.007,
    drift: () => 0.0002,
  },
  {
    stock: { id: 'demo-kayu', name: 'Kayu Property (demo)', code: 'KAYU', source: 'demo' },
    start: 0.95,
    vol: 0.014,
    drift: (i, n) => (i < n / 2 ? -0.0006 : 0.0009),
  },
];

/** Weekdays between two ISO dates, inclusive. */
export function weekdays(from: string, to: string): string[] {
  const out: string[] = [];
  const d = new Date(`${from}T00:00:00Z`);
  const end = Date.parse(`${to}T00:00:00Z`);
  while (d.getTime() <= end) {
    const wd = d.getUTCDay();
    if (wd !== 0 && wd !== 6) out.push(d.toISOString().slice(0, 10));
    d.setUTCDate(d.getUTCDate() + 1);
  }
  return out;
}

function mulberry32(seed: number) {
  return () => {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Bursa-style ticks: RM0.005 below RM1, RM0.01 from RM1. */
function tick(p: number): string {
  return p < 1 ? (Math.round(p * 200) / 200).toFixed(3) : (Math.round(p * 100) / 100).toFixed(2);
}

function generate(): Map<string, Map<string, string>> {
  const days = weekdays(DEMO_START, DEMO_END);
  const out = new Map<string, Map<string, string>>();
  SPECS.forEach((spec, k) => {
    const rand = mulberry32(613 + k * 97);
    let p = spec.start;
    const m = new Map<string, string>();
    days.forEach((d, i) => {
      if (i > 0) {
        // Approximately normal shock from the sum of uniforms.
        const z = (rand() + rand() + rand() + rand() - 2) * Math.sqrt(3);
        p = Math.max(0.05, p * (1 + spec.drift(i, days.length) + spec.vol * z));
      }
      m.set(d, tick(p));
    });
    out.set(spec.stock.id, m);
  });
  return out;
}

const DATA = generate();

export const DEMO_STOCKS: readonly Stock[] = SPECS.map((s) => s.stock);

export const demoProvider: PriceProvider = {
  mode: 'demo',
  label: DEMO_LABEL,
  closes: (stock) => DATA.get(stock.id),
};

const close = (id: string, date: string) => DATA.get(id)!.get(date)!;
const buy = (id: string, stockId: string, date: string, shares: string): Trade => ({
  id,
  stockId,
  date,
  kind: 'buy',
  shares,
  price: close(stockId, date),
  feesSen: 850,
});

/** Demo trades at each day's demo close, with an RM8.50 fee per trade. */
export const DEMO_TRADES: readonly Trade[] = [
  buy('demo-1', 'demo-snrt', '2026-05-05', '2000'),
  buy('demo-2', 'demo-lmbf', '2026-05-12', '1000'),
  buy('demo-3', 'demo-trsp', '2026-06-02', '800'),
  buy('demo-4', 'demo-kayu', '2026-07-14', '3000'),
  buy('demo-5', 'demo-snrt', '2026-08-18', '1500'),
  { id: 'demo-6', stockId: 'demo-lmbf', date: '2026-10-06', kind: 'sell', shares: '400', price: close('demo-lmbf', '2026-10-06'), feesSen: 850 },
];
