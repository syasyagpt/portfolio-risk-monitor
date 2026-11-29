import { useEffect, useMemo, useRef, useState } from 'react';
import { TopBar } from './components/TopBar';
import { OverviewView } from './components/OverviewView';
import { HoldingsView } from './components/HoldingsView';
import { RiskView } from './components/RiskView';
import { HistoryView } from './components/HistoryView';
import { Toast } from './components/Toast';
import { usePortfolio, type PortfolioStore } from './state/usePortfolio';
import { buildView, type PortfolioView } from './lib/model';
import { importedProvider, noPrices } from './lib/prices';
import { DEMO_END, demoProvider } from './lib/demo';
import { formatDate } from './lib/format';
import { downloadBackup } from './lib/backup';

export type Route = 'overview' | 'holdings' | 'risk' | 'history';

/** Where a "next step" should land: opens a form or focuses a tool on the target view. */
export type Intent =
  | { target: 'addPurchase' }
  | { target: 'whatif'; holdingId?: string }
  | { target: 'ask' }
  | { target: 'chart' }
  | null;

function routeFromHash(hash: string): Route {
  if (hash.startsWith('#/holdings')) return 'holdings';
  if (hash.startsWith('#/risk') || hash.startsWith('#/alert')) return 'risk';
  if (hash.startsWith('#/history')) return 'history';
  return 'overview';
}

const TITLES: Record<Route, string> = { overview: 'Overview', holdings: 'Holdings', risk: 'Risk', history: 'History' };
const HASH: Record<Route, string> = { overview: '#/', holdings: '#/holdings', risk: '#/risk', history: '#/history' };

export type ViewProps = {
  store: PortfolioStore;
  view: PortfolioView;
  intent: Intent;
  clearIntent: () => void;
  go: (to: Route, next?: Intent) => void;
};

export default function App() {
  const store = usePortfolio();
  const [route, setRoute] = useState<Route>(() => routeFromHash(window.location.hash));
  const [intent, setIntent] = useState<Intent>(null);
  const lastRoute = useRef(route);
  const intentRef = useRef(intent);
  intentRef.current = intent;

  const provider = useMemo(
    () => (store.mode === 'demo' ? demoProvider : store.data.prices.length ? importedProvider(store.data.prices) : noPrices),
    [store.mode, store.data.prices],
  );
  const view = useMemo(() => buildView(store.data.stocks, store.data.trades, provider), [store.data.stocks, store.data.trades, provider]);

  useEffect(() => {
    const onHash = () => setRoute(routeFromHash(window.location.hash));
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);

  useEffect(() => {
    document.title = `${TITLES[route]} · Portfolio Risk Monitor`;
    if (lastRoute.current === route) return;
    lastRoute.current = route;
    window.scrollTo(0, 0);
    if (!intentRef.current) document.getElementById('view-heading')?.focus();
  }, [route]);

  const go = (to: Route, next: Intent = null) => {
    setIntent(next);
    if (routeFromHash(window.location.hash) !== to) window.location.hash = HASH[to];
  };
  const viewProps: ViewProps = { store, view, intent, clearIntent: () => setIntent(null), go };

  return (
    <>
      <a
        className="skip-link"
        href="#main"
        onClick={(e) => {
          e.preventDefault();
          document.getElementById('main')?.focus();
        }}
      >
        Skip to content
      </a>
      <TopBar route={route} />

      {store.mode === 'demo' && (
        <div className="demo-bar" role="status">
          <p>
            <strong>Demo portfolio.</strong> Fictional companies and prices to {formatDate(DEMO_END)}. Your own records are untouched.
          </p>
          <button
            type="button"
            className="button button--small button--light"
            onClick={() => {
              store.exitDemo();
              go('overview');
            }}
          >
            Exit demo
          </button>
        </div>
      )}
      {store.loadStatus === 'corrupt' && store.mode === 'personal' && (
        <div className="banner banner--error" role="alert">
          <p>Saved data in this browser couldn’t be read, so nothing is shown or saved.</p>
          <button
            type="button"
            className="button button--small button--secondary"
            onClick={() => {
              if (window.confirm('Delete the unreadable saved data and start with an empty portfolio?')) store.clearAll();
            }}
          >
            Start fresh
          </button>
        </div>
      )}
      {(store.loadStatus === 'unavailable' || !store.saved) && store.mode === 'personal' && (
        <div className="banner" role="alert">
          <p>This browser couldn’t save your latest change (private mode, storage full or blocked). It is kept until you close this tab. Download a backup to keep it.</p>
          <button type="button" className="button button--small button--secondary" onClick={() => downloadBackup(store.personal)}>Download backup</button>
        </div>
      )}
      {store.blocked && (
        <div className="banner banner--error" role="alert">
          <p>{store.blocked}</p>
          <button type="button" className="button button--small button--secondary" onClick={store.clearBlocked}>Dismiss</button>
        </div>
      )}
      {view.ledgerProblems.length > 0 && route !== 'history' && (
        <div className="banner banner--error" role="alert">
          <p>
            {view.ledgerProblems.length === 1 ? 'A saved transaction' : `${view.ledgerProblems.length} saved transactions`} can’t be applied and{' '}
            {view.ledgerProblems.length === 1 ? 'is' : 'are'} left out of all figures ({view.ledgerProblems[0].stockName}, {formatDate(view.ledgerProblems[0].date)}).
          </p>
          <a className="button button--small button--secondary" href="#/history">Fix in History</a>
        </div>
      )}

      <main id="main" className="page" tabIndex={-1}>
        {route === 'overview' && <OverviewView {...viewProps} />}
        {route === 'holdings' && <HoldingsView {...viewProps} />}
        {route === 'risk' && <RiskView {...viewProps} />}
        {route === 'history' && <HistoryView {...viewProps} />}
      </main>

      <footer className="footer">
        {store.mode === 'personal' && store.data.trades.length > 0 && (
          <p>
            <button
              type="button"
              className="text-link"
              onClick={() => {
                store.enterDemo();
                go('overview');
              }}
            >
              Try the demo portfolio
            </button>{' '}
            <span>(your records stay as they are)</span>
          </p>
        )}
        <p>No live market data. A learning tool for understanding exposure, not financial advice.</p>
        <p>
          Charts: TradingView Lightweight Charts™, Copyright © 2025 TradingView, Inc.,{' '}
          <a href="https://www.tradingview.com/" target="_blank" rel="noreferrer">tradingview.com</a>. UiTM INV613 project.
        </p>
      </footer>

      {store.undo && <Toast undo={store.undo} onClose={store.clearUndo} />}
    </>
  );
}
