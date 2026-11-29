import type { Route } from '../App';

const destinations = [
  { route: 'overview', href: '#/', label: 'Overview', icon: 'M3 5.5h18v13H3z M7 14l3-3 3 2 4-4' },
  { route: 'holdings', href: '#/holdings', label: 'Holdings', icon: 'M4 7h16 M4 12h16 M4 17h10' },
  { route: 'risk', href: '#/risk', label: 'Risk', icon: 'M12 3l9 16H3z M12 10v4 M12 17h.01' },
  { route: 'history', href: '#/history', label: 'History', icon: 'M12 7v5l3 2 M3.5 12a8.5 8.5 0 1 0 2.5-6 M3 4v4h4' },
] as const;

export function TopBar({ route }: { route: Route }) {
  return (
    <header className="topbar">
      <div className="topbar__inner">
        <a className="brand" href="#/">
          <img src={`${import.meta.env.BASE_URL}favicon.svg`} width="28" height="28" alt="" />
          <span>Portfolio Risk Monitor</span>
        </a>
        <nav className="app-nav" aria-label="Main">
          <ul className="nav">
            {destinations.map((d) => (
              <li key={d.route}>
                <a href={d.href} className="nav__link" aria-current={route === d.route ? 'page' : undefined}>
                  <svg viewBox="0 0 24 24" aria-hidden="true">
                    <path d={d.icon} />
                  </svg>
                  {d.label}
                </a>
              </li>
            ))}
          </ul>
        </nav>
      </div>
    </header>
  );
}
