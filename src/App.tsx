import { useEffect, useRef, useState } from 'react';
import { TopBar } from './components/TopBar';
import { OverviewView } from './components/OverviewView';
import { HoldingsView } from './components/HoldingsView';
import { RiskView } from './components/RiskView';
import { Toast } from './components/Toast';
import { usePortfolio, type PortfolioStore } from './state/usePortfolio';

export type Route = 'overview' | 'holdings' | 'risk';

/** Where a "next step" should land: opens a form or focuses a tool on the target view. */
export type Intent =
  | { target: 'addHolding' }
  | { target: 'whatif'; holdingId?: string }
  | { target: 'ask'; question?: string }
  | { target: 'chart' }
  | { target: 'importCsv' }
  | null;

function routeFromHash(hash: string): Route {
  if (hash.startsWith('#/holdings')) return 'holdings';
  if (hash.startsWith('#/risk') || hash.startsWith('#/alert')) return 'risk';
  return 'overview';
}

const TITLES: Record<Route, string> = { overview: 'Overview', holdings: 'Holdings', risk: 'Risk' };
const HASH: Record<Route, string> = { overview: '#/', holdings: '#/holdings', risk: '#/risk' };

export type ViewProps = {
  store: PortfolioStore;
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
    // A pending intent moves focus itself (to a form or tool).
    if (!intentRef.current) document.getElementById('view-heading')?.focus();
  }, [route]);

  /** Navigate and carry an intent for the destination view. */
  const go = (to: Route, next: Intent = null) => {
    setIntent(next);
    if (routeFromHash(window.location.hash) !== to) window.location.hash = HASH[to];
  };
  const viewProps: ViewProps = { store, intent, clearIntent: () => setIntent(null), go };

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

      {store.loadStatus === 'corrupt' && (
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
      {(store.loadStatus === 'unavailable' || !store.saved) && (
        <div className="banner" role="status">
          <p>
            This browser isn’t saving your entries (private mode or storage blocked). They will be lost when you
            close the tab.
          </p>
        </div>
      )}

      <main id="main" className="page" tabIndex={-1}>
        {route === 'overview' && <OverviewView {...viewProps} />}
        {route === 'holdings' && <HoldingsView {...viewProps} />}
        {route === 'risk' && <RiskView {...viewProps} />}
      </main>

      <footer className="footer">
        <p>
          Your holdings, balances and questions stay in this browser. Nothing is sent to a server, and a shared
          link opens the other person’s own portfolio. A learning tool for exposure, not financial advice.
        </p>
        <p>
          Charts: TradingView Lightweight Charts™, Copyright © 2025 TradingView, Inc.,{' '}
          <a href="https://www.tradingview.com/" target="_blank" rel="noreferrer">
            tradingview.com
          </a>
          . UiTM INV613 project.
        </p>
      </footer>

      {store.undo && <Toast undo={store.undo} onClose={store.clearUndo} />}
    </>
  );
}
