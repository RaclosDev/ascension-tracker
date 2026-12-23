import './chart.css';
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { nearest, thinOut } from './chartMath';

const LEFT = 36;
const RIGHT = 8;
const TOP = 8;
const BOTTOM = 30;
/** Held this long, the finger reads the chart; moved before, it scrolls the page or changes the tab. */
const HOLD_MS = 200;
const SLOP = 8;

export interface Plot {
  x: (value: number) => number;
  y: (value: number) => number;
  left: number;
  right: number;
  top: number;
  bottom: number;
}

/**
 * Axes, grid and reading by hand of a chart: what is drawn inside comes from `children`. With a mouse the
 * value follows the pointer; with a finger, a tap reads the nearest point and a held finger runs along them.
 */
export function ChartFrame({
  label,
  xDomain,
  yDomain,
  yTicks,
  yText = String,
  xTicks,
  points,
  tip,
  mark,
  children,
}: {
  label: string;
  xDomain: [number, number];
  yDomain: [number, number];
  yTicks: number[];
  yText?: (value: number) => string;
  /** Given the width inside, as the number of dates that fit depends on it. */
  xTicks: (width: number) => { at: number; text: string }[];
  /** Where there is something to read, ascending. */
  points: number[];
  tip: (index: number) => ReactNode;
  /** What stands out on the point being read. */
  mark?: (index: number, plot: Plot) => ReactNode;
  children: (plot: Plot) => ReactNode;
}) {
  const box = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ width: 0, height: 0 });
  const [picked, setPicked] = useState<number | null>(null);
  // The period changed under it: that position is another day, or none.
  const active = picked != null && picked < points.length ? picked : null;

  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    const measure = () => setSize({ width: el.clientWidth, height: el.clientHeight });
    measure();
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const { width, height } = size;
  const plot: Plot = {
    left: LEFT,
    right: Math.max(LEFT, width - RIGHT),
    top: TOP,
    bottom: Math.max(TOP, height - BOTTOM),
    x: (value) =>
      xDomain[1] > xDomain[0]
        ? LEFT + ((value - xDomain[0]) / (xDomain[1] - xDomain[0])) * (width - LEFT - RIGHT)
        : (LEFT + width - RIGHT) / 2,
    y: (value) =>
      height -
      BOTTOM -
      ((value - yDomain[0]) / (yDomain[1] - yDomain[0] || 1)) * (height - BOTTOM - TOP),
  };

  const read = useRef<(clientX: number) => void>(() => {});
  useLayoutEffect(() => {
    read.current = (clientX) => {
      const from = box.current?.getBoundingClientRect().left ?? 0;
      if (points.length) setPicked(nearest(points.map(plot.x), clientX - from));
    };
  });

  // By hand and not with React's own: it has to be able to stop the page from scrolling.
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    let from: { x: number; y: number } | null = null;
    let reading = false;
    let timer = 0;
    const start = (e: TouchEvent) => {
      const touch = e.touches[0];
      window.clearTimeout(timer);
      reading = false;
      from = e.touches.length === 1 ? { x: touch.clientX, y: touch.clientY } : null;
      if (!from) return;
      timer = window.setTimeout(() => {
        reading = true;
        read.current(from!.x);
      }, HOLD_MS);
    };
    const move = (e: TouchEvent) => {
      const touch = e.touches[0];
      if (reading) {
        e.preventDefault();
        read.current(touch.clientX);
      } else if (from && Math.hypot(touch.clientX - from.x, touch.clientY - from.y) > SLOP) {
        window.clearTimeout(timer);
        from = null;
      }
    };
    const end = (e: TouchEvent) => {
      window.clearTimeout(timer);
      // Read, not swiped: whoever changes the tab with a swipe must not hear of it.
      if (reading) e.stopPropagation();
      else if (from) read.current(from.x);
      from = null;
      reading = false;
    };
    const cancel = () => {
      window.clearTimeout(timer);
      from = null;
      reading = false;
    };
    const outside = (e: PointerEvent) => {
      if (!el.contains(e.target as Node)) setPicked(null);
    };
    el.addEventListener('touchstart', start, { passive: true });
    el.addEventListener('touchmove', move, { passive: false });
    el.addEventListener('touchend', end);
    el.addEventListener('touchcancel', cancel);
    document.addEventListener('pointerdown', outside);
    return () => {
      cancel();
      el.removeEventListener('touchstart', start);
      el.removeEventListener('touchmove', move);
      el.removeEventListener('touchend', end);
      el.removeEventListener('touchcancel', cancel);
      document.removeEventListener('pointerdown', outside);
    };
  }, []);

  // Kept while only the point being read changes: running a finger along it must not draw it all again.
  const drawn = useMemo(
    () => (width > 0 ? children(plot) : null),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `plot` comes from these
    [children, xDomain, yDomain, width, height],
  );

  const at = active == null ? 0 : plot.x(points[active]);
  const dates = xTicks(plot.right - plot.left).map((tick) => ({ ...tick, x: plot.x(tick.at) }));
  const wide = Math.max(0, ...dates.map((tick) => tick.text.length)) * 6;
  return (
    <div
      ref={box}
      className="chart-frame"
      onPointerMove={(e) => e.pointerType === 'mouse' && read.current(e.clientX)}
      onPointerLeave={(e) => e.pointerType === 'mouse' && setPicked(null)}
      // A held finger would open the browser's own menu.
      onContextMenu={(e) =>
        (e.nativeEvent as PointerEvent).pointerType === 'touch' && e.preventDefault()
      }
      // eslint-disable-next-line jsx-a11y/no-noninteractive-tabindex -- the arrows read the points
      tabIndex={points.length ? 0 : undefined}
      onKeyDown={(e) => {
        const step = { ArrowLeft: -1, ArrowRight: 1 }[e.key];
        if (step && points.length) {
          e.preventDefault();
          const next = active == null ? points.length - 1 : active + step;
          setPicked(Math.min(points.length - 1, Math.max(0, next)));
        } else if (e.key === 'Escape') setPicked(null);
      }}
      onBlur={() => setPicked(null)}
    >
      {width > 0 && (
        <svg width={width} height={height} role="img" aria-label={label}>
          {yTicks.map((tick) => (
            <g key={tick}>
              <line
                className="chart-grid"
                x1={plot.left}
                x2={plot.right}
                y1={plot.y(tick)}
                y2={plot.y(tick)}
              />
              <text x={plot.left - 8} y={plot.y(tick)} dy="0.355em" textAnchor="end">
                {yText(tick)}
              </text>
            </g>
          ))}
          {thinOut(dates, wide + 20).map((tick) => {
            const over = tick.x + wide / 2 > width;
            return (
              <text
                key={tick.at}
                x={over ? width : tick.x}
                y={plot.bottom + 19}
                textAnchor={over ? 'end' : 'middle'}
              >
                {tick.text}
              </text>
            );
          })}
          {drawn}
          {active != null && (
            <>
              <line className="chart-cursor" x1={at} x2={at} y1={plot.top} y2={plot.bottom} />
              {mark?.(active, plot)}
            </>
          )}
        </svg>
      )}
      {active != null && width > 0 && (
        <div
          className="chart-tip"
          style={{
            left: at,
            transform: at > width / 2 ? 'translateX(calc(-100% - 12px))' : 'translateX(12px)',
          }}
        >
          {tip(active)}
        </div>
      )}
    </div>
  );
}
