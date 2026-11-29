import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import {
  AreaSeries,
  createChart,
  CrosshairMode,
  type IChartApi,
  type ISeriesApi,
  type MouseEventParams,
  type Time,
} from 'lightweight-charts';
import { availableRanges, filterRange, intervalReturns, RANGE_LABELS, summarize, type RangeKey, type Snapshot } from '../lib/history';
import { formatRM } from '../lib/money';
import { formatDate, formatPct } from '../lib/format';

interface Props {
  snapshots: readonly Snapshot[];
  onEdit: (s: Snapshot) => void;
  onDelete: (date: string) => void;
  view: 'chart' | 'table';
}

/** Lightweight Charts gives business-day times back as strings or objects. */
function timeToISO(t: Time | undefined): string | null {
  if (t === undefined) return null;
  if (typeof t === 'string') return t;
  if (typeof t === 'number') return new Date(t * 1000).toISOString().slice(0, 10);
  return `${t.year}-${String(t.month).padStart(2, '0')}-${String(t.day).padStart(2, '0')}`;
}

const rmAxis = (v: number) => `RM${new Intl.NumberFormat('en-MY', { maximumFractionDigits: v >= 1000 ? 0 : 2 }).format(v)}`;

export function BalanceChart({ snapshots, onEdit, onDelete, view }: Props) {
  const ranges = availableRanges(snapshots);
  const [rangeChoice, setRangeChoice] = useState<RangeKey>('ALL');
  const range = ranges.includes(rangeChoice) ? rangeChoice : 'ALL';
  const points = useMemo(() => filterRange(snapshots, range), [snapshots, range]);
  const [selected, setSelected] = useState(points.length - 1);
  const sel = Math.min(Math.max(selected, 0), points.length - 1);

  const boxRef = useRef<HTMLDivElement>(null);
  const chartRef = useRef<IChartApi | null>(null);
  const seriesRef = useRef<ISeriesApi<'Area'> | null>(null);
  const pointsRef = useRef(points);
  pointsRef.current = points;

  // Default the selection to the latest point whenever the data or range changes.
  useEffect(() => setSelected(points.length - 1), [points]);

  // Create the chart once per mount while in chart view.
  useEffect(() => {
    const el = boxRef.current;
    if (!el || view !== 'chart' || points.length < 2) return;
    const chart = createChart(el, {
      autoSize: true,
      layout: {
        background: { color: 'transparent' },
        textColor: '#5b6478',
        fontFamily: "'Inter Variable', Inter, system-ui, sans-serif",
        fontSize: 11,
        attributionLogo: true,
      },
      grid: { vertLines: { visible: false }, horzLines: { color: '#eef0f5' } },
      rightPriceScale: { borderVisible: false, scaleMargins: { top: 0.15, bottom: 0.08 } },
      timeScale: { borderVisible: false, fixLeftEdge: true, fixRightEdge: true },
      crosshair: {
        mode: CrosshairMode.Magnet,
        vertLine: { color: '#8f9bb8', width: 1, style: 2, labelBackgroundColor: '#2347d6' },
        horzLine: { visible: false, labelVisible: false },
      },
      // Keep page scrolling and taps for the page; inspection is handled below.
      handleScroll: false,
      handleScale: false,
      localization: { locale: 'en-MY', priceFormatter: rmAxis },
    });
    const series = chart.addSeries(AreaSeries, {
      lineColor: '#2347d6',
      lineWidth: 2,
      topColor: 'rgba(35, 71, 214, 0.16)',
      bottomColor: 'rgba(35, 71, 214, 0.01)',
      priceLineVisible: false,
      lastValueVisible: false,
      crosshairMarkerRadius: 5,
      crosshairMarkerBorderColor: '#ffffff',
      crosshairMarkerBackgroundColor: '#2347d6',
    });
    chartRef.current = chart;
    seriesRef.current = series;

    const pick = (param: MouseEventParams<Time>) => {
      const iso = timeToISO(param.time);
      if (!iso) return;
      const idx = pointsRef.current.findIndex((p) => p.date === iso);
      if (idx >= 0) setSelected(idx);
    };
    chart.subscribeCrosshairMove(pick);
    chart.subscribeClick(pick);

    // Touch press-and-drag: horizontal drags inspect points; vertical drags scroll the page
    // (the container uses touch-action: pan-y).
    let dragging = false;
    const fromX = (clientX: number) => {
      const rect = el.getBoundingClientRect();
      const logical = chart.timeScale().coordinateToLogical(clientX - rect.left);
      if (logical === null) return;
      // Clamp so dragging past either edge (or over the price axis) selects the end point.
      setSelected(Math.min(Math.max(Math.round(logical), 0), pointsRef.current.length - 1));
    };
    const down = (e: PointerEvent) => {
      if (e.pointerType !== 'touch') return;
      dragging = true;
      fromX(e.clientX);
    };
    const move = (e: PointerEvent) => dragging && e.pointerType === 'touch' && fromX(e.clientX);
    const up = () => (dragging = false);
    el.addEventListener('pointerdown', down);
    el.addEventListener('pointermove', move);
    el.addEventListener('pointerup', up);
    el.addEventListener('pointercancel', up);

    return () => {
      el.removeEventListener('pointerdown', down);
      el.removeEventListener('pointermove', move);
      el.removeEventListener('pointerup', up);
      el.removeEventListener('pointercancel', up);
      chart.remove();
      chartRef.current = null;
      seriesRef.current = null;
    };
  }, [view, points.length >= 2]); // eslint-disable-line react-hooks/exhaustive-deps

  // Push data when points change.
  useEffect(() => {
    if (!seriesRef.current || points.length < 2) return;
    seriesRef.current.setData(points.map((p) => ({ time: p.date as Time, value: p.balanceSen / 100 })));
    chartRef.current?.timeScale().fitContent();
  }, [points, view]);

  // Show the crosshair on the selected point (keyboard, tap, drag).
  useEffect(() => {
    const p = points[sel];
    if (!p || !chartRef.current || !seriesRef.current) return;
    chartRef.current.setCrosshairPosition(p.balanceSen / 100, p.date as Time, seriesRef.current);
  }, [sel, points]);

  function onKey(e: KeyboardEvent) {
    const last = points.length - 1;
    const map: Record<string, number> = {
      ArrowLeft: sel - 1,
      ArrowRight: sel + 1,
      Home: 0,
      End: last,
      PageUp: sel - 5,
      PageDown: sel + 5,
    };
    if (!(e.key in map)) return;
    e.preventDefault();
    setSelected(Math.min(Math.max(map[e.key], 0), last));
  }

  if (snapshots.length === 0) {
    return (
      <div className="chart-empty">
        <p className="chart-empty__title">No balance history yet</p>
        <p>Add dated balances or import a CSV to see how your portfolio changed. Nothing is drawn until you do.</p>
      </div>
    );
  }
  if (points.length < 2) {
    const only = snapshots[snapshots.length - 1];
    return (
      <div className="chart-empty">
        <p className="chart-empty__title tabular">
          {formatRM(only.balanceSen)} on {formatDate(only.date)}
        </p>
        <p>Add one more dated balance to draw the chart.</p>
      </div>
    );
  }

  const point = points[sel];
  const summary = sel > 0 ? summarize(points.slice(0, sel + 1)) : null;
  const rangeSummary = summarize(points);
  const tone = (n: number | null) => (n === null || n === 0 ? '' : n > 0 ? 'pos' : 'neg');

  return (
    <div className="chart">
      {ranges.length > 1 && (
        <div className="pills" role="group" aria-label="Date range">
          {ranges.map((r) => (
            <button key={r} type="button" className="pill" aria-pressed={r === range} onClick={() => setRangeChoice(r)}>
              {RANGE_LABELS[r]}
            </button>
          ))}
        </div>
      )}

      <div className="readout" aria-live="polite">
        <p className="readout__date">{formatDate(point.date)}</p>
        <p className="readout__value tabular">{formatRM(point.balanceSen)}</p>
        {sel === 0 ? (
          <p className="readout__change muted">Start of range</p>
        ) : summary && summary.gainSen !== null ? (
          <p className={`readout__change tabular ${tone(summary.gainSen)}`}>
            {formatRM(summary.gainSen, { signed: true })}
            {summary.estimatedReturn !== null && ` (${formatPct(summary.estimatedReturn, { signed: true, maxDecimals: 2 })})`}
            <span className="muted"> gain/loss since {formatDate(points[0].date, { short: true })}, after deposits and withdrawals</span>
          </p>
        ) : summary ? (
          <p className="readout__change tabular">
            <span className={tone(summary.balanceChangeSen)}>
              {formatRM(summary.balanceChangeSen, { signed: true })}
              {summary.balanceChangePct !== null && ` (${formatPct(summary.balanceChangePct, { signed: true, maxDecimals: 2 })})`}
            </span>
            <span className="muted"> balance change since {formatDate(points[0].date, { short: true })}. Investment return unavailable: some cash flows are blank.</span>
          </p>
        ) : null}
      </div>

      {view === 'chart' ? (
        <div
          ref={boxRef}
          className="chart__box"
          tabIndex={0}
          role="img"
          aria-label={`Balance chart, ${points.length} dates from ${formatDate(points[0].date)} to ${formatDate(points[points.length - 1].date)}. Use the left and right arrow keys to move between dates.`}
          onKeyDown={onKey}
        />
      ) : (
        <div className="table-wrap">
          <table className="data-table">
            <caption className="visually-hidden">Recorded balances and net cash flows</caption>
            <thead>
              <tr>
                <th scope="col">Date</th>
                <th scope="col" className="num">Balance</th>
                <th scope="col" className="num">Net flow</th>
                <th scope="col" className="num">Return*</th>
                <th scope="col"><span className="visually-hidden">Actions</span></th>
              </tr>
            </thead>
            <tbody>
              {points.map((p, i) => {
                const r = i > 0 ? intervalReturns(points.slice(i - 1, i + 1))[0] : null;
                return (
                  <tr key={p.date} className={i === sel ? "is-selected" : undefined}>
                    <th scope="row">{formatDate(p.date)}</th>
                    <td className="num tabular">{formatRM(p.balanceSen)}</td>
                    <td className="num tabular">{i === 0 && p.flowSen === null ? '—' : p.flowSen === null ? 'Unknown' : formatRM(p.flowSen, { signed: true })}</td>
                    <td className="num tabular">{r === null ? '—' : formatPct(r, { signed: true, maxDecimals: 2 })}</td>
                    <td className="actions">
                      <button type="button" className="link-button" onClick={() => onEdit(p)} aria-label={`Edit ${formatDate(p.date)}`}>
                        Edit
                      </button>
                      <button type="button" className="link-button link-button--danger" onClick={() => onDelete(p.date)} aria-label={`Delete ${formatDate(p.date)}`}>
                        Delete
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          <p className="note">*Estimated return for each interval, after that date’s net flow. “—” means it cannot be calculated.</p>
        </div>
      )}

      {rangeSummary && (
        <details className="disclosure">
          <summary>How returns are estimated</summary>
          <div className="disclosure__body">
            <p>
              The line shows the balances you recorded, nothing in between. A <strong>deposit</strong> (money you added) is a
              positive net flow; a <strong>withdrawal</strong> (money you took out) is negative. Moving money in or out changes
              your balance but is not a gain or loss.
            </p>
            <p>
              Gain/loss = balance change − net flows. When every date after the first has a cash flow (0 counts), each
              interval’s return is (ending balance − net flow) ÷ starting balance − 1, assuming the flow happened at the end of
              the interval. Interval returns are then compounded. Treat it as an estimate.
            </p>
            <p>A blank cash flow means unknown, so only the balance change is shown for ranges that include it.</p>
            <p className="muted">
              Chart by TradingView Lightweight Charts™ (
              <a href="https://www.tradingview.com/" target="_blank" rel="noreferrer">
                tradingview.com
              </a>
              ).
            </p>
          </div>
        </details>
      )}
    </div>
  );
}
