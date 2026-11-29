import type { HoldingView, PortfolioView } from '../lib/model';
import { basisLabel } from '../lib/model';
import { APP_SETTINGS } from '../lib/portfolio';
import { formatDecimal, formatRM } from '../lib/money';
import { formatPct, formatShare } from '../lib/format';
import { unitsToShares } from '../lib/ledger';

/** Average cost per share, e.g. "RM2.005" (2 to 4 decimals). */
export function avgPrice(h: HoldingView): string {
  if (h.units <= 0) return 'RM0.00';
  const rm = (h.costSen / 100) / (h.units / 10_000);
  const s = rm.toFixed(4).replace(/0{1,2}$/, '');
  return `RM${Number(s.split('.')[0]).toLocaleString('en-MY')}.${s.split('.')[1]}`;
}

/** Compact watchlist-style rows. `onOpen` makes each row a button. */
export function HoldingRows({ view, onOpen, openId }: { view: PortfolioView; onOpen?: (id: string) => void; openId?: string | null }) {
  return (
    <div>
      <p className="list-label">
        <span>Holding</span>
        <span>{basisLabel(view)}</span>
      </p>
      <ul className="list-card">
        {view.holdings.map((h) => {
          const over = h.weight > APP_SETTINGS.concentration;
          const body = (
            <>
              <span className="row__main">
                <span className="row__title">{h.stock.name}</span>
                <span className="row__sub tabular">
                  {formatDecimal(unitsToShares(h.units))} sh · avg {avgPrice(h)}
                </span>
              </span>
              <span className={`row__bar${over ? ' row__bar--over' : ''}`} aria-hidden="true">
                <span style={{ width: `${h.weight * 100}%` }} />
                <i style={{ left: `${APP_SETTINGS.concentration * 100}%` }} />
              </span>
              <span className="row__figures tabular">
                <span className="row__value">{formatRM(h.valueSen ?? h.costSen)}</span>
                <span className="row__sub">
                  <span className={over ? 'warn-text' : undefined}>{formatShare(h.weight, APP_SETTINGS.concentration)}</span>
                  {h.unrealisedPct !== null && (
                    <span className={h.unrealisedSen! > 0 ? 'pos' : h.unrealisedSen! < 0 ? 'neg' : ''}> · {formatPct(h.unrealisedPct, { signed: true, maxDecimals: 1 })}</span>
                  )}
                </span>
              </span>
            </>
          );
          return (
            <li key={h.stock.id}>
              {onOpen ? (
                <button
                  type="button"
                  className="row row--button"
                  aria-expanded={openId === h.stock.id}
                  aria-label={`${h.stock.name}, ${formatRM(h.valueSen ?? h.costSen)}, ${formatShare(h.weight, APP_SETTINGS.concentration)}. Details`}
                  onClick={() => onOpen(h.stock.id)}
                >
                  {body}
                </button>
              ) : (
                <div className="row">{body}</div>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
