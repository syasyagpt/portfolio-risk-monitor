import { invalidTradeIds, orderTrades, tradeCashSen, type Stock, type Trade } from '../lib/ledger';
import { formatDecimal, formatPrice, formatRM } from '../lib/money';
import { formatDate } from '../lib/format';

/** Dated transactions, newest first, each editable. */
export function TradeList({ stocks, trades, onEdit, allTrades }: { stocks: readonly Stock[]; trades: readonly Trade[]; onEdit: (t: Trade) => void; allTrades?: readonly Trade[] }) {
  const name = (id: string) => stocks.find((s) => s.id === id)?.name ?? id;
  const bad = invalidTradeIds(allTrades ?? trades);
  const list = orderTrades(trades).reverse();
  if (list.length === 0) return <p className="note">No transactions yet.</p>;
  return (
    <ul className="list-card trade-list">
      {list.map((t) => (
        <li key={t.id}>
          <button type="button" className="row row--button row--trade" onClick={() => onEdit(t)} aria-label={`Edit ${t.kind} of ${name(t.stockId)} on ${formatDate(t.date)}`}>
            <span className="row__main">
              <span className="row__title">
                <span className={`tag tag--${t.kind}`}>{t.kind === 'buy' ? 'Bought' : t.kind === 'sell' ? 'Sold' : 'Split'}</span> {name(t.stockId)}
                {bad.has(t.id) && <span className="tag tag--bad"> Needs fixing</span>}
              </span>
              <span className="row__sub tabular">
                {formatDate(t.date)} ·{' '}
                {t.kind === 'split' ? `${t.ratioNew} new for ${t.ratioOld} old` : `${formatDecimal(t.shares)} × ${formatPrice(t.price)}${t.feesSen ? ` + ${formatRM(t.feesSen)} fees` : ''}`}
              </span>
            </span>
            <span className="row__figures tabular">
              <span className="row__value">{t.kind === 'split' ? '—' : formatRM(tradeCashSen(t))}</span>
              <span className="row__sub">Edit</span>
            </span>
          </button>
        </li>
      ))}
    </ul>
  );
}
