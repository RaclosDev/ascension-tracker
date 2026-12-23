import { format } from 'date-fns';
import { es } from 'date-fns/locale';
import { yearFormat } from '../../utils/dateHelper';
import { formatNumber } from '../../utils/formatNumber';
import { useMemo, useState } from 'react';
import { ChartFrame } from '../ui/chart/ChartFrame';
import { smoothPath, spreadDays, stretches } from '../ui/chart/chartMath';
import { SegmentedControl } from '../ui/segmented-control';
import { InfoTip } from '../ui/InfoTip';

export interface WeightPoint {
  date: string;
  weight: number;
  label: string;
}
export interface DeltaPoint {
  /** Lunes de la semana, para recortar por periodo. */
  date?: string;
  week: string;
  delta: number;
}

const RANGES = [
  { value: '30', label: '1M' },
  { value: '90', label: '3M' },
  { value: '180', label: '6M' },
  { value: 'all', label: 'Todo' },
];

const DAY = 86_400_000;
const time = (iso: string) => new Date(`${iso}T00:00:00`).getTime();
const dayLabel = (t: number) => format(new Date(t), 'd MMM', { locale: es });

/** Mean of the entries in the seven days up to each one: the line to read, over the daily noise. */
function withWeeklyMean(points: WeightPoint[]) {
  return points.map((p, i) => {
    const end = time(p.date);
    let sum = 0;
    let n = 0;
    for (let j = i; j >= 0 && end - time(points[j].date) < 7 * DAY; j--) {
      sum += points[j].weight;
      n++;
    }
    return { ...p, mean: Math.round((sum / n) * 100) / 100 };
  });
}

type TrendPoint = WeightPoint & { mean: number };

/** Longer than this without the scale, the line breaks and a faint dash crosses the wait. */
const LONG_WAIT = 10 * DAY;

/** The points on their real day, with a break in each long wait and the ends of that wait. */
function withBreaks(shown: TrendPoint[]) {
  const points: { t: number; weight: number | null; mean: number | null }[] = [];
  const waits: [{ x: number; y: number }, { x: number; y: number }][] = [];
  shown.forEach((p, i) => {
    const t = time(p.date);
    const before = shown[i - 1];
    const from = before && time(before.date);
    if (from && t - from > LONG_WAIT) {
      points.push({ t: (from + t) / 2, weight: null, mean: null });
      waits.push([
        { x: from, y: before.mean },
        { x: t, y: p.mean },
      ]);
    }
    points.push({ t, weight: p.weight, mean: p.mean });
  });
  return { points, waits };
}

const signed = (v: number) => `${v > 0 ? '+' : v < 0 ? '−' : ''}${formatNumber(Math.abs(v), 1)}`;

/** Even steps around zero for the weekly change: 0,1 · 0,25 · 0,5 · 1… never «0,33». */
function changeTicks(values: number[]) {
  const reach = Math.max(...values.map(Math.abs), 0.1);
  const step = [0.1, 0.2, 0.5, 1, 2, 5, 10].find((s) => reach <= s * 3) ?? Math.ceil(reach / 3);
  const low = Math.floor(Math.min(0, ...values) / step);
  const high = Math.ceil(Math.max(0, ...values) / step);
  return Array.from({ length: high - low + 1 }, (_, i) => Math.round((low + i) * step * 10) / 10);
}

const defaultRange = (data: WeightPoint[]) => {
  const span = data.length > 1 ? (time(data.at(-1)!.date) - time(data[0].date)) / DAY : 0;
  return span > 100 ? '90' : 'all';
};

/** Keeps the points of the last `range` days, counted back from the newest one. */
function inRange<T extends { date?: string }>(points: T[], range: string): T[] {
  const last = points.at(-1)?.date;
  if (range === 'all' || !last) return points;
  const from = time(last) - Number(range) * DAY;
  return points.filter((p) => !p.date || time(p.date) >= from);
}

/** The goal line only joins the scale when it is close; far away it would flatten the curve. */
function trendScale(shown: TrendPoint[], goalWeight?: number) {
  const weights = shown.map((p) => p.weight);
  const lo = Math.min(...weights);
  const hi = Math.max(...weights);
  const reach = Math.max(2, hi - lo);
  const goalInView = goalWeight != null && goalWeight >= lo - reach && goalWeight <= hi + reach;
  const from = Math.floor(Math.min(lo, goalInView ? goalWeight : lo) - 0.3);
  const to = Math.ceil(Math.max(hi, goalInView ? goalWeight : hi) + 0.3);
  // Even steps: «149, 145, 142» at the same distance is not a scale.
  const step = [1, 2, 5, 10, 20, 50].find((s) => (to - from) / s <= 4) ?? 100;
  const low = Math.floor(from / step) * step;
  const high = Math.ceil(to / step) * step;
  const scale = Array.from({ length: (high - low) / step + 1 }, (_, i) => low + i * step);
  return { goalInView, low, high, scale };
}

function TrendInfo({ goalInView }: { goalInView: boolean }) {
  return (
    <InfoTip label="Qué significan las líneas de la gráfica" align="start">
      <span>
        <strong>
          <span className="legend-key legend-daily" aria-hidden="true" />
          Diario
        </strong>
        Cada vez que te pesas. Sube y baja por el agua y la comida del día.
      </span>
      <span>
        <strong>
          <span className="legend-key legend-mean" aria-hidden="true" />
          Media 7 días
        </strong>
        La media de los pesajes de la última semana: la línea que de verdad cuenta.
      </span>
      {goalInView && (
        <span>
          <strong>
            <span className="legend-key legend-goal" aria-hidden="true" />
            Meta
          </strong>
          Tu peso objetivo. Solo aparece cuando está cerca de tus registros.
        </span>
      )}
    </InfoTip>
  );
}

function ChangeInfo({ gaining }: { gaining: boolean }) {
  return (
    <InfoTip label="Cómo se lee el cambio semanal" align="start">
      <span>Cada barra compara la media de una semana con la de la semana anterior.</span>
      <span>
        <strong>
          <span className="legend-swatch legend-toward" aria-hidden="true" />
          Hacia tu meta
        </strong>
        {gaining ? 'La media subió.' : 'La media bajó.'}
      </span>
      <span>
        <strong>
          <span className="legend-swatch legend-away" aria-hidden="true" />
          En contra
        </strong>
        {gaining ? 'La media bajó.' : 'La media subió.'}
      </span>
    </InfoTip>
  );
}

function TrendBody({
  shown,
  goalWeight,
  height,
}: {
  shown: TrendPoint[];
  goalWeight?: number;
  height: number;
}) {
  const { goalInView, low, high, scale } = trendScale(shown, goalWeight);
  // Each weight on its real day: three weeks without the scale take the room of three weeks.
  const { points, waits } = withBreaks(shown);
  const from = points[0]?.t ?? 0;
  const to = points.at(-1)?.t ?? 0;
  return (
    <div style={{ height }}>
      {shown.length === 0 ? (
        <p className="chart-empty">Registra tu peso para ver la evolución.</p>
      ) : (
        <ChartFrame
          label="Evolución del peso"
          xDomain={[from, to]}
          yDomain={[low, high]}
          yTicks={scale}
          xTicks={() => spreadDays(from, to).map((t) => ({ at: t, text: dayLabel(t) }))}
          points={shown.map((p) => time(p.date))}
          tip={(i) => (
            <>
              <strong>
                {dayLabel(time(shown[i].date))}
                {yearFormat(shown[i].date) && ` ${shown[i].date.slice(0, 4)}`}
              </strong>
              <span>Media 7 días: {formatNumber(shown[i].mean, 1)} kg</span>
              <span>Peso: {formatNumber(shown[i].weight, 2)} kg</span>
            </>
          )}
          mark={(i, { x, y }) => {
            const at = x(time(shown[i].date));
            return (
              <>
                <circle className="trend-day-on" cx={at} cy={y(shown[i].weight)} r={3.5} />
                <circle className="trend-mean-on" cx={at} cy={y(shown[i].mean)} r={4.5} />
              </>
            );
          }}
        >
          {({ x, y, left, right, bottom }) => (
            <>
              <defs>
                <linearGradient id="trendFill" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="var(--accent-primary)" stopOpacity={0.22} />
                  <stop offset="100%" stopColor="var(--accent-primary)" stopOpacity={0} />
                </linearGradient>
              </defs>
              {goalInView && goalWeight != null && (
                <line
                  className="trend-goal"
                  x1={left}
                  x2={right}
                  y1={y(goalWeight)}
                  y2={y(goalWeight)}
                />
              )}
              {waits.map(([start, end]) => (
                <line
                  key={start.x}
                  className="trend-wait"
                  x1={x(start.x)}
                  y1={y(start.y)}
                  x2={x(end.x)}
                  y2={y(end.y)}
                />
              ))}
              {stretches(points, (p) => p.weight == null).map((run) => {
                const line = (of: 'weight' | 'mean') =>
                  smoothPath(run.map((p) => ({ x: x(p.t), y: y(p[of]!) })));
                const daily = line('weight');
                return (
                  <g key={run[0].t}>
                    {daily ? (
                      <>
                        <path
                          d={`${daily}L${x(run.at(-1)!.t)},${bottom}L${x(run[0].t)},${bottom}Z`}
                          fill="url(#trendFill)"
                        />
                        <path className="trend-day" d={daily} />
                        <path className="trend-mean" d={line('mean')} />
                      </>
                    ) : (
                      // A weight on its own between two long waits has no line to be on.
                      <circle className="trend-lone" cx={x(run[0].t)} cy={y(run[0].mean!)} r={3} />
                    )}
                  </g>
                );
              })}
              {shown.length < 40 &&
                shown.map((p) => (
                  <circle
                    key={p.date}
                    className="trend-dot"
                    cx={x(time(p.date))}
                    cy={y(p.weight)}
                    r={2}
                  />
                ))}
            </>
          )}
        </ChartFrame>
      )}
    </div>
  );
}

function ChangeBody({
  shown,
  gaining,
  height,
}: {
  shown: DeltaPoint[];
  gaining: boolean;
  height: number;
}) {
  const ticks = changeTicks(shown.map((d) => d.delta));
  const last = shown.at(-1)?.delta ?? 0;
  const toward = (delta: number) => (gaining ? delta >= 0 : delta <= 0);
  return (
    <div style={{ height }}>
      {shown.length === 0 ? (
        <p className="chart-empty">Hace falta más de una semana con registros.</p>
      ) : (
        <ChartFrame
          label="Cambio semanal del peso"
          xDomain={[-0.5, shown.length - 0.5]}
          yDomain={[ticks[0], ticks.at(-1)! + (ticks.at(-1)! - ticks[0]) * 0.12]}
          yTicks={ticks}
          yText={signed}
          xTicks={() => shown.map((d, i) => ({ at: i, text: d.week }))}
          points={shown.map((_, i) => i)}
          tip={(i) => (
            <>
              <strong>{shown[i].week}</strong>
              <span>Cambio: {signed(shown[i].delta)} kg</span>
            </>
          )}
        >
          {({ x, y, left, right }) => {
            const wide = Math.min(28, (x(1) - x(0)) * 0.8);
            return (
              <>
                {shown.map((d, i) => {
                  const top = Math.min(y(0), y(d.delta));
                  return (
                    <rect
                      key={i}
                      className={toward(d.delta) ? 'change-toward' : 'change-away'}
                      x={x(i) - wide / 2}
                      y={top}
                      width={wide}
                      height={Math.abs(y(d.delta) - y(0))}
                      rx={3}
                    />
                  );
                })}
                <line className="chart-zero" x1={left} x2={right} y1={y(0)} y2={y(0)} />
                {/* The last one says its figure: the one people look for without having to touch it. */}
                <text
                  className="change-figure"
                  x={Math.min(x(shown.length - 1), right - 16)}
                  y={y(Math.max(0, last)) - 6}
                  textAnchor="middle"
                >
                  {signed(last)}
                </text>
              </>
            );
          }}
        </ChartFrame>
      )}
    </div>
  );
}

function RangePicker({ range, onChange }: { range: string; onChange: (r: string) => void }) {
  return (
    <SegmentedControl value={range} onChange={onChange} options={RANGES} className="segmented-sm" />
  );
}

export function WeightTrendChart({
  data,
  goalWeight,
  height = 300,
}: {
  data: WeightPoint[];
  goalWeight?: number;
  height?: number;
}) {
  const [range, setRange] = useState(() => defaultRange(data));
  const shown = useMemo(() => inRange(withWeeklyMean(data), range), [data, range]);
  return (
    <section className="trend-panel" aria-labelledby="trend-title">
      <header className="trend-head">
        <h2 id="trend-title" className="panel-title">
          Evolución
        </h2>
        <TrendInfo goalInView={trendScale(shown, goalWeight).goalInView} />
        <RangePicker range={range} onChange={setRange} />
      </header>
      <TrendBody shown={shown} goalWeight={goalWeight} height={height} />
    </section>
  );
}

/** Change of the weekly mean, week by week; the bars that go toward the goal are the green ones. */
export function WeeklyChangeChart({
  data,
  gaining = false,
  height = 200,
}: {
  data: DeltaPoint[];
  gaining?: boolean;
  height?: number;
}) {
  return (
    <section className="change-panel" aria-labelledby="change-title">
      <header className="trend-head">
        <h2 id="change-title" className="panel-title">
          Cambio semanal
        </h2>
        <ChangeInfo gaining={gaining} />
      </header>
      <ChangeBody shown={data.slice(-12)} gaining={gaining} height={height} />
    </section>
  );
}

const VIEWS = [
  { value: 'trend', label: 'Peso' },
  { value: 'change', label: 'Cambio semanal' },
] as const;
type View = (typeof VIEWS)[number]['value'];

/**
 * Evolución del Inicio: varias gráficas en la misma tarjeta, que se alternan con las pestañas
 * o deslizando, y comparten el periodo elegido.
 */
export function WeightEvolution({
  weights,
  deltas,
  goalWeight,
  gaining = false,
  height = 280,
}: {
  weights: WeightPoint[];
  deltas: DeltaPoint[];
  goalWeight?: number;
  gaining?: boolean;
  height?: number;
}) {
  const [range, setRange] = useState(() => defaultRange(weights));
  const [view, setView] = useState<View>('trend');
  const [touchX, setTouchX] = useState<number | null>(null);
  const trend = useMemo(() => inRange(withWeeklyMean(weights), range), [weights, range]);
  const change = useMemo(() => inRange(deltas, range), [deltas, range]);
  const step = (dir: 1 | -1) => {
    const next = VIEWS[VIEWS.findIndex((v) => v.value === view) + dir];
    if (next) setView(next.value);
  };
  return (
    <section className="trend-panel evo" aria-labelledby="evo-title">
      <header className="trend-head evo-head">
        <h2 id="evo-title" className="panel-title">
          Evolución
        </h2>
        {view === 'trend' ? (
          <TrendInfo goalInView={trendScale(trend, goalWeight).goalInView} />
        ) : (
          <ChangeInfo gaining={gaining} />
        )}
        <RangePicker range={range} onChange={setRange} />
        <div className="evo-tabs" role="tablist" aria-label="Gráfica">
          {VIEWS.map((v) => (
            <button
              key={v.value}
              type="button"
              role="tab"
              id={`evo-tab-${v.value}`}
              aria-selected={view === v.value}
              aria-controls="evo-panel"
              tabIndex={view === v.value ? 0 : -1}
              onClick={() => setView(v.value)}
              onKeyDown={(e) => {
                if (e.key === 'ArrowRight') step(1);
                if (e.key === 'ArrowLeft') step(-1);
              }}
            >
              {v.label}
            </button>
          ))}
        </div>
      </header>
      <div
        id="evo-panel"
        role="tabpanel"
        aria-labelledby={`evo-tab-${view}`}
        onTouchStart={(e) => setTouchX(e.touches[0].clientX)}
        onTouchEnd={(e) => {
          if (touchX === null) return;
          const dx = e.changedTouches[0].clientX - touchX;
          if (Math.abs(dx) > 60) step(dx < 0 ? 1 : -1);
          setTouchX(null);
        }}
      >
        {view === 'trend' ? (
          <TrendBody shown={trend} goalWeight={goalWeight} height={height} />
        ) : (
          <ChangeBody shown={change} gaining={gaining} height={height} />
        )}
      </div>
    </section>
  );
}
