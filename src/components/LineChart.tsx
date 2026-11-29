import { useEffect, useRef, type KeyboardEvent } from 'react';
import { AreaSeries, createChart, CrosshairMode, type IChartApi, type ISeriesApi, type MouseEventParams, type Time } from 'lightweight-charts';

export interface ChartPoint {
  date: string;
  /** Value in RM. */
  value: number;
}

interface Props {
  points: readonly ChartPoint[];
  /** Sessions with no complete valuation: drawn as visible gaps, never filled. */
  gaps?: readonly string[];
  selected: number;
  onSelect: (index: number) => void;
  ariaLabel: string;
}

function timeToISO(t: Time | undefined): string | null {
  if (t === undefined) return null;
  if (typeof t === 'string') return t;
  if (typeof t === 'number') return new Date(t * 1000).toISOString().slice(0, 10);
  return `${t.year}-${String(t.month).padStart(2, '0')}-${String(t.day).padStart(2, '0')}`;
}

const rmAxis = (v: number) => `RM${new Intl.NumberFormat('en-MY', { maximumFractionDigits: v >= 1000 ? 0 : 2 }).format(v)}`;

/**
 * TradingView Lightweight Charts area chart (attribution logo kept on).
 * Inspect with mouse hover, tap, horizontal press-and-drag (vertical swipes scroll the page)
 * or the arrow keys. The chart follows its container's size, so it refits when the window
 * narrows, widens or rotates, without a reload.
 */
export function LineChart({ points, gaps = [], selected, onSelect, ariaLabel }: Props) {
  const boxRef = useRef<HTMLDivElement>(null);
  const chartRef = useRef<IChartApi | null>(null);
  const seriesRef = useRef<ISeriesApi<'Area'> | null>(null);
  const pointsRef = useRef(points);
  pointsRef.current = points;
  const selectRef = useRef(onSelect);
  selectRef.current = onSelect;
  // Chart data in time order, with whitespace entries for gap sessions.
  const full = [...points.map((p) => ({ date: p.date, value: p.value as number | null })), ...gaps.filter((g) => g > (points[0]?.date ?? '') && g < (points.at(-1)?.date ?? '')).map((g) => ({ date: g, value: null }))].sort((a, b) => a.date.localeCompare(b.date));
  const fullRef = useRef(full);
  fullRef.current = full;

  useEffect(() => {
    const el = boxRef.current;
    if (!el) return;
    const chart = createChart(el, {
      width: el.clientWidth,
      height: el.clientHeight,
      layout: {
        background: { color: 'transparent' },
        textColor: '#5a6377',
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

    // Resize: follow the container in both directions (and on rotation).
    const ro = new ResizeObserver(() => {
      const w = Math.floor(el.clientWidth);
      const h = Math.floor(el.clientHeight);
      if (w > 0 && h > 0) chart.resize(w, h);
    });
    ro.observe(el);

    const pick = (param: MouseEventParams<Time>) => {
      const iso = timeToISO(param.time);
      const idx = iso ? pointsRef.current.findIndex((p) => p.date === iso) : -1;
      if (idx >= 0) selectRef.current(idx);
    };
    chart.subscribeCrosshairMove(pick);
    chart.subscribeClick(pick);

    let dragging = false;
    const fromX = (clientX: number) => {
      const logical = chart.timeScale().coordinateToLogical(clientX - el.getBoundingClientRect().left);
      if (logical === null) return;
      // Clamp so dragging past either edge selects the end point; step off gap sessions.
      const f = fullRef.current;
      const i = Math.min(Math.max(Math.round(logical), 0), f.length - 1);
      let hit = -1;
      for (let d = 0; d < f.length && hit < 0; d++) {
        if (f[i + d] && f[i + d].value !== null) hit = i + d;
        else if (f[i - d] && f[i - d].value !== null) hit = i - d;
      }
      const idx = hit < 0 ? -1 : pointsRef.current.findIndex((p) => p.date === f[hit].date);
      if (idx >= 0) selectRef.current(idx);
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
      ro.disconnect();
      el.removeEventListener('pointerdown', down);
      el.removeEventListener('pointermove', move);
      el.removeEventListener('pointerup', up);
      el.removeEventListener('pointercancel', up);
      chart.remove();
      chartRef.current = null;
      seriesRef.current = null;
    };
  }, []);

  const dataKey = full.map((f) => `${f.date}:${f.value ?? ''}`).join('|');
  useEffect(() => {
    // The library joins the line across whitespace, so the segment that bridges a gap is
    // drawn transparent: the missing days stay visibly blank.
    const hide = { lineColor: 'rgba(0,0,0,0)', topColor: 'rgba(0,0,0,0)', bottomColor: 'rgba(0,0,0,0)' };
    seriesRef.current?.setData(
      fullRef.current.map((p, i, all) =>
        p.value === null ? { time: p.date as Time } : all[i + 1]?.value === null ? { time: p.date as Time, value: p.value, ...hide } : { time: p.date as Time, value: p.value },
      ),
    );
    chartRef.current?.timeScale().fitContent();
  }, [dataKey]);

  useEffect(() => {
    const p = points[selected];
    if (p && chartRef.current && seriesRef.current) chartRef.current.setCrosshairPosition(p.value, p.date as Time, seriesRef.current);
  }, [selected, points]);

  function onKey(e: KeyboardEvent) {
    const last = points.length - 1;
    const map: Record<string, number> = { ArrowLeft: selected - 1, ArrowRight: selected + 1, Home: 0, End: last, PageUp: selected - 5, PageDown: selected + 5 };
    if (!(e.key in map)) return;
    e.preventDefault();
    onSelect(Math.min(Math.max(map[e.key], 0), last));
  }

  return <div ref={boxRef} className="chart__box" tabIndex={0} role="img" aria-label={ariaLabel} onKeyDown={onKey} />;
}
