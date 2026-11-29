import { useEffect, useMemo, useRef, useState } from 'react';
import { availableRanges, filterRange, RANGE_LABELS, type RangeKey } from '../lib/history';
import { dailyReturns, summarizeRange, type ValuationSeries } from '../lib/valuation';
import type { PriceProvider } from '../lib/prices';
import { formatRM } from '../lib/money';
import { formatDate, formatPct } from '../lib/format';
import { LineChart } from './LineChart';

interface Props {
  series: ValuationSeries;
  provider: PriceProvider;
  /** Changes when another view asks to focus the chart. */
  focusToken?: number;
}

/** Daily holdings value with a selected-point readout, ranges and an accessible table. */
export function ValueCard({ series, provider, focusToken }: Props) {
  const all = series.points;
  const ranges = availableRanges(all);
  const [choice, setChoice] = useState<RangeKey>('ALL');
  const range = ranges.includes(choice) ? choice : 'ALL';
  const points = useMemo(() => filterRange(all, range), [all, range]);
  const [selected, setSelected] = useState(points.length - 1);
  const [view, setView] = useState<'chart' | 'table'>('chart');
  const sel = Math.min(Math.max(selected, 0), points.length - 1);
  const cardRef = useRef<HTMLElement>(null);

  useEffect(() => setSelected(points.length - 1), [points]);
  useEffect(() => {
    if (!focusToken) return;
    cardRef.current?.scrollIntoView({ block: 'start' });
    (cardRef.current?.querySelector('.chart__box') as HTMLElement | null)?.focus({ preventScroll: true });
  }, [focusToken]);

  const chartPoints = useMemo(() => points.map((p) => ({ date: p.date, value: p.valueSen / 100 })), [points]);
  const fromStart = range === 'ALL';
  const point = points[sel];
  const summary = point ? (fromStart ? summarizeRange(points.slice(0, sel + 1), true) : sel > 0 ? summarizeRange(points.slice(0, sel + 1), false) : null) : null;
  const tone = (n: number) => (n > 0 ? 'pos' : n < 0 ? 'neg' : '');
  const rets = dailyReturns(points);

  return (
    <section ref={cardRef} className="card history" aria-labelledby="value-title">
      <div className="section-head">
        <h2 id="value-title" className="card__title">Holdings value</h2>
        {points.length >= 2 && (
          <div className="pills pills--quiet" role="group" aria-label="Show as">
            <button type="button" className="pill" aria-pressed={view === 'chart'} onClick={() => setView('chart')}>Chart</button>
            <button type="button" className="pill" aria-pressed={view === 'table'} onClick={() => setView('table')}>Table</button>
          </div>
        )}
      </div>
      <p className="card__sub">{provider.label}</p>

      {all.length === 0 ? (
        <div className="chart-empty">
          <p className="chart-empty__title">No daily values yet</p>
          <p>Values appear once there are closing prices for every stock you hold.</p>
        </div>
      ) : (
        <div className="chart">
          {ranges.length > 1 && (
            <div className="pills" role="group" aria-label="Date range">
              {ranges.map((r) => (
                <button key={r} type="button" className="pill" aria-pressed={r === range} onClick={() => setChoice(r)}>
                  {RANGE_LABELS[r]}
                </button>
              ))}
            </div>
          )}

          <div className="readout" aria-live="polite">
            <p className="readout__date">{formatDate(point.date)}</p>
            <p className="readout__value tabular">{formatRM(point.valueSen)}</p>
            {summary ? (
              <p className={`readout__change tabular ${tone(summary.gainSen)}`}>
                {formatRM(summary.gainSen, { signed: true })}
                {summary.twr !== null && ` (${formatPct(summary.twr, { signed: true, maxDecimals: 2 })})`}
                <span className="muted">
                  {' '}
                  market gain since {fromStart ? 'first purchase' : formatDate(points[0].date, { short: true })}. % = time-weighted return; buying
                  and selling excluded.
                </span>
              </p>
            ) : (
              <p className="readout__change muted">Start of range</p>
            )}
          </div>

          {points.length < 2 ? (
            <p className="note">One valued day so far. The chart appears from the second trading day.</p>
          ) : view === 'chart' ? (
            <LineChart
              points={chartPoints}
              selected={sel}
              onSelect={setSelected}
              ariaLabel={`Holdings value chart, ${points.length} trading days from ${formatDate(points[0].date)} to ${formatDate(points[points.length - 1].date)}. Use the left and right arrow keys to move between days.`}
            />
          ) : (
            <div className="table-wrap">
              <table className="data-table">
                <caption className="visually-hidden">Daily holdings value</caption>
                <thead>
                  <tr>
                    <th scope="col">Date</th>
                    <th scope="col" className="num">Holdings value</th>
                    <th scope="col" className="num">Bought / sold</th>
                    <th scope="col" className="num">Day return*</th>
                  </tr>
                </thead>
                <tbody>
                  {points.map((p, i) => (
                    <tr key={p.date} className={i === sel ? 'is-selected' : undefined}>
                      <th scope="row">{formatDate(p.date)}</th>
                      <td className="num tabular">{formatRM(p.valueSen)}</td>
                      <td className="num tabular">{p.flowSen ? formatRM(p.flowSen, { signed: true }) : '—'}</td>
                      <td className="num tabular">{i === 0 && !fromStart ? '—' : rets[i] === null ? '—' : formatPct(rets[i]!, { signed: true, maxDecimals: 2 })}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <p className="note">*Market return for the day, excluding shares bought or sold that day.</p>
            </div>
          )}
        </div>
      )}

      {series.missing.length > 0 && (
        <p className="note warn-text">
          Prices are missing for {series.missing.length} trading {series.missing.length === 1 ? 'day' : 'days'} (e.g. {series.missing[0].stockNames.join(', ')} on{' '}
          {formatDate(series.missing[0].date)}). Those days are not drawn.
        </p>
      )}

      <details className="disclosure">
        <summary>How this is calculated</summary>
        <div className="disclosure__body">
          <p>
            For each trading day, the shares you held at the close (rebuilt from your dated purchases, sales and splits) are multiplied by that
            day’s closing price and added up. <strong>Holdings value</strong> excludes uninvested cash.
          </p>
          <p>
            Market gain = change in holdings value − money spent on purchases + sale proceeds, so buying or selling is never counted as a gain.
            The percentage is a time-weighted return: each day’s return is (value − that day’s trades) ÷ the previous day’s value − 1, then
            compounded.
          </p>
          <p>
            Days missing a price for a stock you held are skipped, never valued at zero. Dividends are not included. Fees you enter are part of the
            cost. Bonus issues can be recorded as splits; rights issues and other corporate actions are not handled.
          </p>
          <p className="muted">
            Prices: {provider.label}. Not live quotes. Chart by TradingView Lightweight Charts™ (
            <a href="https://www.tradingview.com/" target="_blank" rel="noreferrer">tradingview.com</a>).
          </p>
        </div>
      </details>
    </section>
  );
}
