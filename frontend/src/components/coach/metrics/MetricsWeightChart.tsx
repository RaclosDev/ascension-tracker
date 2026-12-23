import { useMemo } from 'react';
import { format, startOfWeek } from 'date-fns';
import { es } from 'date-fns/locale';
import { ChartFrame } from '../../ui/chart/ChartFrame';
import { smoothPath, spreadDays, stretches } from '../../ui/chart/chartMath';
import type { WeightEntry } from '../../../types/api';
import { esNumber } from '../../../utils/formatNumber';

const DAY = 86_400_000;
const kg = esNumber(1);
const day = (t: number) => format(t, 'd MMM', { locale: es });

/** Every weigh-in as a faint dot, and the 7-day average as the line that tells the trend. */
export default function MetricsWeightChart({
  entries,
  goal = null,
}: {
  entries: WeightEntry[];
  /** The goal weight, drawn as a dashed line when it is near enough to read beside the weigh-ins. */
  goal?: number | null;
}) {
  const data = useMemo(() => {
    const points = [...entries]
      .map((e) => ({ t: new Date(e.date + 'T00:00:00').getTime(), weight: e.weight }))
      .sort((a, b) => a.t - b.t);
    const last = points.at(-1);
    const averaged = points.map((p) => {
      // Around each day, so the line runs through the dots instead of trailing behind them; the last
      // one is the week in progress, the same figure as the big number beside it.
      const monday = startOfWeek(p.t, { weekStartsOn: 1 }).getTime();
      const week = points.filter((q) =>
        p === last ? q.t >= monday : Math.abs(q.t - p.t) <= 3 * DAY,
      );
      return { ...p, avg: week.reduce((sum, q) => sum + q.weight, 0) / week.length };
    });
    // More than two weeks without a weigh-in cuts the line: nobody knows what happened in between.
    return averaged.flatMap((p, i) =>
      i && p.t - averaged[i - 1].t > 15 * DAY
        ? [{ t: p.t - DAY, weight: null, avg: null }, p]
        : [p],
    );
  }, [entries]);
  const weighed = data.filter(
    (p): p is { t: number; weight: number; avg: number } => p.weight != null,
  );
  const last = weighed[weighed.length - 1];
  // A goal far below the weigh-ins would flatten them into a line: only drawn within 15 kg.
  const near = goal != null && Math.abs(goal - last.weight) <= 15 ? goal : null;
  const weights = [...weighed.map((p) => p.weight), ...(near == null ? [] : [near])];
  const lo = Math.floor(Math.min(...weights) - 0.3);
  const hi = Math.ceil(Math.max(...weights) + 0.3);
  const step = Math.max(1, Math.ceil((hi - lo) / 5));
  // Up to the step that covers the highest one: ending on the one below cut it off the frame.
  const ticks = Array.from({ length: Math.ceil((hi - lo) / step) + 1 }, (_, i) => lo + i * step);

  return (
    <ChartFrame
      label="Peso y media de 7 días"
      xDomain={[weighed[0].t, last.t]}
      yDomain={[lo, ticks[ticks.length - 1]]}
      yTicks={ticks}
      yText={(v) => kg.format(v)}
      xTicks={(width) =>
        spreadDays(weighed[0].t, last.t, Math.max(2, Math.round(width / 95))).map((t) => ({
          at: t,
          text: day(t),
        }))
      }
      points={weighed.map((p) => p.t)}
      tip={(i) => (
        <>
          <span className="chart-tip-day">
            {format(weighed[i].t, "EEEE d 'de' MMM", { locale: es })}
          </span>
          <strong>{kg.format(weighed[i].weight)} kg</strong>
          <span>Media 7 días: {kg.format(weighed[i].avg)} kg</span>
        </>
      )}
      mark={(i, { x, y }) => (
        <circle cx={x(weighed[i].t)} cy={y(weighed[i].weight)} r={4} fill="var(--text-primary)" />
      )}
    >
      {({ x, y, left, right }) => (
        <>
          {near != null && (
            <>
              <line className="metrics-goal-line" x1={left} x2={right} y1={y(near)} y2={y(near)} />
              <text x={right - 5} y={y(near) + 14} textAnchor="end">
                Objetivo {kg.format(near)} kg
              </text>
            </>
          )}
          {weighed.map((p) => (
            <circle key={p.t} className="metrics-dot" cx={x(p.t)} cy={y(p.weight)} r={2.5} />
          ))}
          {stretches(data, (p) => p.avg == null).map((run) => (
            <path
              key={run[0].t}
              className="trend-mean"
              d={smoothPath(run.map((p) => ({ x: x(p.t), y: y(p.avg!) })))}
            />
          ))}
        </>
      )}
    </ChartFrame>
  );
}
