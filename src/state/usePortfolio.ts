import { useCallback, useEffect, useReducer, useRef, useState } from 'react';
import type { Holding } from '../lib/portfolio';
import { sortSnapshots, type Snapshot } from '../lib/history';
import { mergeSnapshots } from '../lib/csv';
import { emptyData, loadData, saveData, type AppData, type LoadResult } from '../lib/storage';

type Action =
  | { type: 'addHolding'; holding: Holding }
  | { type: 'updateHolding'; holding: Holding }
  | { type: 'removeHolding'; id: string }
  | { type: 'restoreHolding'; holding: Holding; index: number }
  | { type: 'upsertSnapshot'; snapshot: Snapshot; replaceDate?: string }
  | { type: 'removeSnapshot'; date: string }
  | { type: 'importSnapshots'; rows: Snapshot[]; mode: 'replace' | 'merge' }
  | { type: 'replaceAll'; data: AppData };

function reducer(d: AppData, a: Action): AppData {
  switch (a.type) {
    case 'addHolding':
      return { ...d, holdings: [...d.holdings, a.holding] };
    case 'updateHolding':
      return { ...d, holdings: d.holdings.map((h) => (h.id === a.holding.id ? a.holding : h)) };
    case 'removeHolding':
      return { ...d, holdings: d.holdings.filter((h) => h.id !== a.id) };
    case 'restoreHolding': {
      const holdings = [...d.holdings];
      holdings.splice(Math.min(a.index, holdings.length), 0, a.holding);
      return { ...d, holdings };
    }
    case 'upsertSnapshot': {
      const rest = d.snapshots.filter((s) => s.date !== a.snapshot.date && s.date !== a.replaceDate);
      return { ...d, snapshots: sortSnapshots([...rest, a.snapshot]) };
    }
    case 'removeSnapshot':
      return { ...d, snapshots: d.snapshots.filter((s) => s.date !== a.date) };
    case 'importSnapshots':
      return { ...d, snapshots: mergeSnapshots(d.snapshots, a.rows, a.mode) };
    case 'replaceAll':
      return a.data;
  }
}

export type Undo = { message: string; undo: () => void } | null;

export function newId(): string {
  return typeof crypto !== 'undefined' && 'randomUUID' in crypto
    ? crypto.randomUUID()
    : `h-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

/** Portfolio data kept in this browser, with save status and a one-step undo for deletes. */
export function usePortfolio() {
  const initial = useRef<LoadResult>();
  initial.current ??= loadData();
  const [data, dispatch] = useReducer(reducer, initial.current.data);
  const [loadStatus, setLoadStatus] = useState(initial.current.status);
  const [saved, setSaved] = useState(true);
  const [undo, setUndo] = useState<Undo>(null);
  const first = useRef(true);

  useEffect(() => {
    // Never overwrite unreadable saved data until the visitor chooses to start fresh.
    if (first.current) {
      first.current = false;
      return;
    }
    if (loadStatus === 'corrupt') return;
    setSaved(saveData(data));
  }, [data, loadStatus]);

  const removeHolding = useCallback(
    (id: string) => {
      const index = data.holdings.findIndex((h) => h.id === id);
      if (index === -1) return;
      const holding = data.holdings[index];
      dispatch({ type: 'removeHolding', id });
      setUndo({ message: `Deleted ${holding.name}`, undo: () => dispatch({ type: 'restoreHolding', holding, index }) });
    },
    [data.holdings],
  );

  const removeSnapshot = useCallback(
    (date: string) => {
      const snapshot = data.snapshots.find((s) => s.date === date);
      if (!snapshot) return;
      dispatch({ type: 'removeSnapshot', date });
      setUndo({ message: 'Deleted balance entry', undo: () => dispatch({ type: 'upsertSnapshot', snapshot }) });
    },
    [data.snapshots],
  );

  return {
    data,
    loadStatus,
    saved,
    undo,
    clearUndo: () => setUndo(null),
    addHolding: (holding: Holding) => dispatch({ type: 'addHolding', holding }),
    updateHolding: (holding: Holding) => dispatch({ type: 'updateHolding', holding }),
    removeHolding,
    upsertSnapshot: (snapshot: Snapshot, replaceDate?: string) => dispatch({ type: 'upsertSnapshot', snapshot, replaceDate }),
    removeSnapshot,
    importSnapshots: (rows: Snapshot[], mode: 'replace' | 'merge') => dispatch({ type: 'importSnapshots', rows, mode }),
    /** Delete everything stored by this app in this browser. */
    clearAll: () => {
      setLoadStatus('empty');
      setUndo(null);
      dispatch({ type: 'replaceAll', data: emptyData() });
    },
  };
}

export type PortfolioStore = ReturnType<typeof usePortfolio>;
