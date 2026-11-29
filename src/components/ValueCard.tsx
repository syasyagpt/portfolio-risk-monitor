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
  /** One-line price status (source, latest complete valuation, affected tickers). */
  status: string;
  /** Changes when another view asks to focus the chart. */
  focusToken?: number;
}

const tone = (n: number) => (n > 0 ? 'pos' : n < 0 ? 'neg' : '');

/** Daily holdings value with a selected-point readout, ranges and an accessible table. */
export function ValueCard({ series, provider, status, focusToken }: Props) {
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
  const gaps = useMemo(() => series.missing.map((m) => m.date), [series.missing]);
  const fromStart = range === 'ALL';
  const point = points[sel];
  const summary = point ? (fromStart ? summarizeRange(points.slice(0, sel + 1), true) : sel > 0 ? summarizeRange(points.slice(0, sel + 1), false) : null) : null;
  const rets = dailyReturns(points);
  const since = fromStart ? 'first purchase' : formatDate(points[0]?.date ?? '', { short: true });
  const gapsInRange = points.length ? series.missing.filter((m) => m.date > points[0].date && m.date < points[points.length - 1].date) : [];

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
      <p className="card__sub">{status}</p>

      {all.length === 0 ? (
        <div className="chart-empty">
          <p className="chart-empty__title">No complete daily value yet</p>
          <p>The chart appears once there is a closing price for every stock you hold on the same day.</p>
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
              <p className="readout__change tabular">
                <span className={tone(summary.gainSen)}>{formatRM(summary.gainSen, { signed: true })} market gain</span>
                {summary.twr !== null && (
                  <>
                    {' · '}
                    <span className={tone(summary.twr)}>{formatPct(summary.twr, { signed: true, maxDecimals: 2 })} period return</span>
                  </>
                )}
                <span className="muted"> since {since}</span>
              </p>
            ) : (
              <p className="readout__change muted">Start of range</p>
            )}
          </div>

          {points.length < 2 ? (
            <p className="note">One complete valuation so far. The chart starts from the second.</p>
          ) : view === 'chart' ? (
            <LineChart
              points={chartPoints}
              gaps={gaps}
              selected={sel}
              onSelect={setSelected}
              ariaLabel={`Holdings value chart, ${points.length} valued sessions from ${formatDate(points[0].date)} to ${formatDate(points[points.length - 1].date)}. Use the left and right arrow keys to move between days.`}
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
                    <th scope="col" className="num">Return*</th>
                  </tr>
                </thead>
                <tbody>
                  {points.map((p, i) => (
                    <tr key={p.date} className={i === sel ? 'is-selected' : undefined}>
                      <th scope="row">{formatDate(p.date)}{p.gapBefore ? ' †' : ''}</th>
                      <td className="num tabular">{formatRM(p.valueSen)}</td>
                      <td className="num tabular">{p.flowSen ? formatRM(p.flowSen, { signed: true }) : '—'}</td>
                      <td className="num tabular">{i === 0 && !fromStart ? '—' : rets[i] === null ? '—' : formatPct(rets[i]!, { signed: true, maxDecimals: 2 })}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <p className="note">*Market return since the previous valued session, excluding shares bought or sold. † after weekdays without complete prices, so it covers more than one day.</p>
            </div>
          )}
        </div>
      )}

      {gapsInRange.length > 0 && (
        <p className="note warn-text">
          Gap: no complete valuation on {gapsInRange.length} {gapsInRange.length === 1 ? 'weekday' : 'weekdays'} ({gapsInRange[0].stockNames.join(', ')} on {formatDate(gapsInRange[0].date)}
          {gapsInRange.length > 1 ? ', …' : ''}). Those days are left blank.
        </p>
      )}

      <details className="disclosure">
        <summary>What these figures mean</summary>
        <div className="disclosure__body">
          <dl className="defs">
            <dt>Holdings value</dt>
            <dd>Shares held after each day’s recorded trades × that day’s closing price, added up. Excludes uninvested cash.</dd>
            <dt>Remaining purchase cost</dt>
            <dd>What you paid (including fees) for the shares you still hold, using average cost.</dd>
            <dt>Gain/loss on open holdings</dt>
            <dd>Holdings value − remaining purchase cost, at the latest complete valuation.</dd>
            <dt>Market gain (RM)</dt>
            <dd>Change in holdings value − purchases + sale proceeds in the period. Buying or selling alone is never a gain.</dd>
            <dt>Period return (%)</dt>
            <dd>
              A time-weighted estimate: each session’s return is (value − that day’s trades) ÷ the previous valued session − 1, then the returns are compounded. Trades are
              assumed to happen at the day’s close.
            </dd>
          </dl>
          <p>
            Sessions are the dates in the price data; no verified Bursa calendar is bundled. Days missing a price for a stock you hold are left blank, and the next return is
            marked as covering several sessions. Fees you enter are part of cost. Dividends are not included. Splits and bonus issues can be recorded; rights issues and
            other corporate actions are not handled.
          </p>
          <p className="muted">
            Prices: {provider.label}. Never live quotes. Chart by TradingView Lightweight Charts™ (
            <a href="https://www.tradingview.com/" target="_blank" rel="noreferrer">tradingview.com</a>).
          </p>
        </div>
      </details>
    </section>
  );
}
