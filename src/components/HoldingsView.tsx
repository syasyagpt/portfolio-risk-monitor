import { useEffect, useState } from 'react';
import type { ViewProps } from '../App';
import type { Trade } from '../lib/ledger';
import { unitsToShares } from '../lib/ledger';
import { formatDecimal, formatRM } from '../lib/money';
import { formatDate, formatPct } from '../lib/format';
import { HoldingRows, avgPrice } from './HoldingRows';
import { priceStatus } from '../lib/model';
import { TradeForm } from './TradeForm';
import { TradeList } from './TradeList';

type Panel = { kind: 'none' } | { kind: 'new'; trade: 'buy' | 'sell' | 'split'; stockId?: string } | { kind: 'edit'; trade: Trade };

export function HoldingsView({ store, view, intent, clearIntent }: ViewProps) {
  const { stocks, trades } = store.data;
  const [panel, setPanel] = useState<Panel>({ kind: 'none' });
  const [openId, setOpenId] = useState<string | null>(null);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    if (intent?.target === 'addPurchase') {
      setPanel({ kind: 'new', trade: 'buy' });
      clearIntent();
    }
  }, [intent, clearIntent]);

  const done = (msg: string) => {
    setPanel({ kind: 'none' });
    setMessage(msg);
    setError('');
  };
  const open = view.holdings.find((h) => h.stock.id === openId);
  const closedStocks = stocks.filter((s) => !view.holdings.some((h) => h.stock.id === s.id));

  const formFor = (p: Panel) =>
    p.kind === 'none' ? null : (
      <TradeForm
        kind={p.kind === 'edit' ? p.trade.kind : p.trade}
        existing={p.kind === 'edit' ? p.trade : undefined}
        stockId={p.kind === 'new' ? p.stockId : undefined}
        stocks={stocks}
        trades={trades}
        priceNote={store.mode === 'personal' ? priceStatus(view, stocks).summary : undefined}
        onCancel={() => setPanel({ kind: 'none' })}
        onSave={(t, s) => {
          const r = p.kind === 'edit' ? store.updateTrade(t, s) : store.addTrade(t, s);
          if (!r.ok) return setError(r.message);
          done(p.kind === 'edit' ? 'Changes saved.' : t.kind === 'buy' ? 'Purchase saved.' : t.kind === 'sell' ? 'Sale saved.' : 'Split saved.');
        }}
        onDelete={
          p.kind === 'edit'
            ? () => {
                const r = store.removeTrade(p.trade.id, 'transaction');
                if (!r.ok) return setError(r.message);
                done('');
              }
            : undefined
        }
      />
    );

  return (
    <div className="narrow">
      <header className="page-head page-head--row">
        <div>
          <h1 id="view-heading" tabIndex={-1} className="page-title">Holdings</h1>
          {view.holdings.length > 0 && (
            <p className="page-sub">
              {view.basis === 'value' ? `Valued at closes on ${formatDate(view.valuationDate!)} · ${view.provider.label}` : 'Shown at remaining purchase cost (average cost).'}
            </p>
          )}
        </div>
        {panel.kind === 'none' && (
          <button type="button" className="button button--primary" onClick={() => setPanel({ kind: 'new', trade: 'buy' })}>
            Add a purchase
          </button>
        )}
      </header>

      <p role="status" className={message ? 'status-line' : 'visually-hidden'}>{message}</p>
      {error && <p role="alert" className="error-line">{error}</p>}
      {panel.kind !== 'none' && !(panel.kind === 'new' && panel.stockId) && panel.kind !== 'edit' && formFor(panel)}

      {view.holdings.length === 0 && panel.kind === 'none' && (
        <div className="empty">
          <h2 className="empty__title">No holdings yet</h2>
          <p className="empty__text">Add your first purchase. It stays in this browser.</p>
        </div>
      )}

      {view.holdings.length > 0 && <HoldingRows view={view} onOpen={(id) => setOpenId(openId === id ? null : id)} openId={openId} />}

      {open && (
        <section className="card detail" aria-labelledby="detail-title">
          <h2 id="detail-title" className="card__title">{open.stock.name}{open.stock.code ? ` · ${open.stock.code}` : ''}</h2>
          <dl className="stats">
            <div><dt>Shares</dt><dd className="tabular">{formatDecimal(unitsToShares(open.units))}</dd></div>
            <div><dt>Average cost</dt><dd className="tabular">{avgPrice(open)}</dd></div>
            <div><dt>Remaining purchase cost</dt><dd className="tabular">{formatRM(open.costSen)}</dd></div>
            {open.valueSen !== null && (
              <>
                <div><dt>Value ({formatDate(view.valuationDate!, { short: true })})</dt><dd className="tabular">{formatRM(open.valueSen)}</dd></div>
                <div>
                  <dt>Gain/loss (open)</dt>
                  <dd className={`tabular ${open.unrealisedSen! > 0 ? 'pos' : open.unrealisedSen! < 0 ? 'neg' : ''}`}>
                    {formatRM(open.unrealisedSen!, { signed: true })}
                    {open.unrealisedPct !== null && ` (${formatPct(open.unrealisedPct, { signed: true, maxDecimals: 2 })})`}
                  </dd>
                </div>
              </>
            )}
            {open.realisedSen !== 0 && <div><dt>Realised from sales</dt><dd className="tabular">{formatRM(open.realisedSen, { signed: true })}</dd></div>}
          </dl>
          <p className="note">Average cost method; fees you entered are included. Dividends are not tracked.</p>
          {panel.kind === 'new' && panel.stockId === open.stock.id ? (
            formFor(panel)
          ) : panel.kind === 'edit' && panel.trade.stockId === open.stock.id ? (
            formFor(panel)
          ) : (
            <div className="toolbar">
              <button type="button" className="button button--small button--secondary" onClick={() => setPanel({ kind: 'new', trade: 'buy', stockId: open.stock.id })}>Buy more</button>
              <button type="button" className="button button--small button--secondary" onClick={() => setPanel({ kind: 'new', trade: 'sell', stockId: open.stock.id })}>Record a sale</button>
              <button type="button" className="button button--small button--quiet" onClick={() => setPanel({ kind: 'new', trade: 'split', stockId: open.stock.id })}>Share split</button>
            </div>
          )}
          <h3 className="subhead">Transactions</h3>
          <TradeList stocks={stocks} allTrades={trades} trades={trades.filter((t) => t.stockId === open.stock.id)} onEdit={(t) => { setError(''); setPanel({ kind: 'edit', trade: t }); }} />
        </section>
      )}

      {closedStocks.length > 0 && (
        <p className="note">
          Fully sold: {closedStocks.map((s) => s.name).join(', ')}. Their transactions are under <a href="#/history">History</a>.
        </p>
      )}
    </div>
  );
}
