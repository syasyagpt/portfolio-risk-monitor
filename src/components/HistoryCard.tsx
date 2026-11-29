import { useEffect, useRef, useState } from 'react';
import type { PortfolioStore } from '../state/usePortfolio';
import type { Snapshot } from '../lib/history';
import { totalSen } from '../lib/portfolio';
import { BalanceChart } from './BalanceChart';
import { CsvImport, SnapshotForm } from './HistoryTools';

type Panel = { kind: 'none' } | { kind: 'add' } | { kind: 'edit'; snapshot: Snapshot } | { kind: 'import' };

/** Balance history: chart or table, plus add/import/edit tools. */
export function HistoryCard({ store, openImport, focusChart }: { store: PortfolioStore; openImport?: boolean; focusChart?: number }) {
  const { snapshots, holdings } = store.data;
  const [panel, setPanel] = useState<Panel>({ kind: openImport ? 'import' : 'none' });
  const [view, setView] = useState<'chart' | 'table'>('chart');
  const [message, setMessage] = useState('');
  const cardRef = useRef<HTMLElement>(null);

  useEffect(() => {
    if (openImport) setPanel({ kind: 'import' });
  }, [openImport]);
  useEffect(() => {
    if (!focusChart) return;
    cardRef.current?.scrollIntoView({ block: 'start' });
    (cardRef.current?.querySelector('.chart__box') as HTMLElement | null)?.focus({ preventScroll: true });
  }, [focusChart]);

  const close = (msg = '') => {
    setPanel({ kind: 'none' });
    setMessage(msg);
  };

  return (
    <section ref={cardRef} className="card history" aria-labelledby="history-title">
      <div className="section-head">
        <h2 id="history-title" className="card__title">
          Balance history
        </h2>
        {snapshots.length >= 2 && (
          <div className="pills pills--quiet" role="group" aria-label="Show as">
            <button type="button" className="pill" aria-pressed={view === 'chart'} onClick={() => setView('chart')}>
              Chart
            </button>
            <button type="button" className="pill" aria-pressed={view === 'table'} onClick={() => setView('table')}>
              Table
            </button>
          </div>
        )}
      </div>

      <BalanceChart
        snapshots={snapshots}
        view={view}
        onEdit={(s) => setPanel({ kind: 'edit', snapshot: s })}
        onDelete={(date) => {
          store.removeSnapshot(date);
          setMessage('');
        }}
      />

      <p role="status" className={message ? 'status-line status-line--compact' : 'visually-hidden'}>
        {message}
      </p>

      {panel.kind === 'none' && (
        <div className="toolbar toolbar--tight">
          <button type="button" className="button button--small button--secondary" onClick={() => setPanel({ kind: 'add' })}>
            + Add balance
          </button>
          <button type="button" className="button button--small button--secondary" onClick={() => setPanel({ kind: 'import' })}>
            Import CSV
          </button>
        </div>
      )}
      {panel.kind === 'add' && (
        <SnapshotForm
          snapshots={snapshots}
          suggestedBalanceSen={holdings.length ? totalSen(holdings) : undefined}
          onCancel={() => close()}
          onSave={(s) => {
            store.upsertSnapshot(s);
            close('Balance saved.');
          }}
        />
      )}
      {panel.kind === 'edit' && (
        <SnapshotForm
          existing={panel.snapshot}
          snapshots={snapshots}
          onCancel={() => close()}
          onSave={(s, replaceDate) => {
            store.upsertSnapshot(s, replaceDate);
            close('Balance updated.');
          }}
        />
      )}
      {panel.kind === 'import' && (
        <CsvImport
          hasExisting={snapshots.length > 0}
          onCancel={() => close()}
          onImport={(rows, mode) => {
            store.importSnapshots(rows, mode);
            close(`Imported ${rows.length} balances.`);
          }}
        />
      )}
    </section>
  );
}
