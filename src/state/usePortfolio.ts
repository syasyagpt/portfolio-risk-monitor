import { useCallback, useEffect, useMemo, useReducer, useRef, useState } from 'react';
import { checkChange, validateLedger, type ChangeCheck, type Stock, type Trade } from '../lib/ledger';
import { mergeSeries, type ImportedSeries } from '../lib/prices';
import { clearAllStored, emptyData, loadData, saveData, type AppData, type LoadStatus } from '../lib/storage';
import { DEMO_STOCKS, DEMO_TRADES } from '../lib/demo';

type Action =
  | { type: 'addTrade'; trade: Trade; stock?: Stock }
  | { type: 'updateTrade'; trade: Trade; stock?: Stock }
  | { type: 'removeTrade'; id: string }
  | { type: 'restoreTrade'; trade: Trade }
  | { type: 'importPrices'; series: ImportedSeries[] }
  | { type: 'clearPrices' }
  | { type: 'replaceAll'; data: AppData };

function withStock(stocks: Stock[], stock?: Stock) {
  return stock && !stocks.some((s) => s.id === stock.id) ? [...stocks, stock] : stocks;
}

/** Drop stocks no trade refers to (keeps the list tidy after deletes). */
function prune(d: AppData): AppData {
  const used = new Set(d.trades.map((t) => t.stockId));
  return { ...d, stocks: d.stocks.filter((s) => used.has(s.id)) };
}

function reducer(d: AppData, a: Action): AppData {
  switch (a.type) {
    case 'addTrade':
      return { ...d, stocks: withStock(d.stocks, a.stock), trades: [...d.trades, a.trade] };
    case 'updateTrade':
      return prune({ ...d, stocks: withStock(d.stocks, a.stock), trades: d.trades.map((t) => (t.id === a.trade.id ? a.trade : t)) });
    case 'removeTrade':
      return { ...d, trades: d.trades.filter((t) => t.id !== a.id) };
    case 'restoreTrade':
      return { ...d, trades: [...d.trades, a.trade] };
    case 'importPrices':
      return { ...d, prices: mergeSeries(d.prices, a.series) };
    case 'clearPrices':
      return { ...d, prices: [] };
    case 'replaceAll':
      return a.data;
  }
}

export type Undo = { message: string; undo: () => void } | null;

export function newId(prefix = 't'): string {
  return typeof crypto !== 'undefined' && 'randomUUID' in crypto
    ? `${prefix}-${crypto.randomUUID()}`
    : `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

const demoData = (): AppData => ({ version: 2, stocks: [...DEMO_STOCKS], trades: [...DEMO_TRADES], prices: [], legacy: null });

export type Mode = 'personal' | 'demo';

/**
 * Two separate workspaces: personal records (saved in this browser) and the demo portfolio
 * (in memory only, reset each time it is opened). Demo actions never touch personal records.
 */
export function usePortfolio() {
  const initial = useRef<ReturnType<typeof loadData>>();
  initial.current ??= loadData();
  const [personal, dispatchPersonal] = useReducer(reducer, initial.current.data);
  const [demo, dispatchDemo] = useReducer(reducer, undefined, demoData);
  const [mode, setMode] = useState<Mode>('personal');
  const [loadStatus, setLoadStatus] = useState<LoadStatus>(initial.current.status);
  const [saved, setSaved] = useState(true);
  const [undo, setUndo] = useState<Undo>(null);
  const first = useRef(true);

  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    if (loadStatus === 'corrupt') return; // never overwrite unreadable data until the visitor chooses
    setSaved(saveData(personal));
  }, [personal, loadStatus]);

  const data = mode === 'demo' ? demo : personal;
  const dispatch = mode === 'demo' ? dispatchDemo : dispatchPersonal;
  // Latest state for checks that run later (undo).
  const latest = useRef(data);
  latest.current = data;

  const guard = useCallback(
    (after: Trade[], stocks: readonly Stock[] = latest.current.stocks): ChangeCheck => checkChange(latest.current.trades, after, stocks),
    [],
  );

  const addTrade = useCallback(
    (trade: Trade, stock?: Stock): ChangeCheck => {
      const r = guard([...latest.current.trades, trade], stock ? [...latest.current.stocks, stock] : undefined);
      if (r.ok) dispatch({ type: 'addTrade', trade, stock });
      return r;
    },
    [guard, dispatch],
  );

  const updateTrade = useCallback(
    (trade: Trade, stock?: Stock): ChangeCheck => {
      const r = guard(latest.current.trades.map((t) => (t.id === trade.id ? trade : t)), stock ? [...latest.current.stocks, stock] : undefined);
      if (r.ok) dispatch({ type: 'updateTrade', trade, stock });
      return r;
    },
    [guard, dispatch],
  );

  const removeTrade = useCallback(
    (id: string, label: string): ChangeCheck => {
      const trade = latest.current.trades.find((t) => t.id === id);
      if (!trade) return { ok: true };
      const r = guard(latest.current.trades.filter((t) => t.id !== id));
      if (!r.ok) return r;
      dispatch({ type: 'removeTrade', id });
      setUndo({
        message: `Deleted ${label}`,
        undo: () => {
          const back = guard([...latest.current.trades, trade]);
          if (back.ok) dispatch({ type: 'restoreTrade', trade });
          else setBlocked(back.message);
        },
      });
      return r;
    },
    [guard, dispatch],
  );
  const [blocked, setBlocked] = useState('');

  return useMemo(
    () => ({
      mode,
      data,
      personal,
      loadStatus,
      saved,
      undo,
      clearUndo: () => setUndo(null),
      enterDemo: () => {
        dispatchDemo({ type: 'replaceAll', data: demoData() });
        setUndo(null);
        setMode('demo');
      },
      exitDemo: () => {
        setUndo(null);
        setMode('personal');
      },
      addTrade,
      updateTrade,
      removeTrade,
      /** Message from a change that was refused after the fact (e.g. an undo). */
      blocked,
      clearBlocked: () => setBlocked(''),
      /** Replace personal records with a validated backup. Nothing changes if it is invalid. */
      restoreBackup: (next: AppData): ChangeCheck => {
        const problems = validateLedger(next.trades);
        if (problems.length) return { ok: false, message: `The backup has an impossible transaction: ${problems[0].message}` };
        setUndo(null);
        setLoadStatus('loaded');
        dispatchPersonal({ type: 'replaceAll', data: next });
        return { ok: true };
      },
      importPrices: (series: ImportedSeries[]) => dispatchPersonal({ type: 'importPrices', series }),
      clearPrices: () => dispatchPersonal({ type: 'clearPrices' }),
      /** Delete every personal record in this browser (both storage versions). */
      clearAll: () => {
        clearAllStored();
        setLoadStatus('empty');
        setUndo(null);
        dispatchPersonal({ type: 'replaceAll', data: emptyData() });
      },
    }),
    [mode, data, personal, loadStatus, saved, undo, dispatch, addTrade, updateTrade, removeTrade, blocked],
  );
}

export type PortfolioStore = ReturnType<typeof usePortfolio>;
