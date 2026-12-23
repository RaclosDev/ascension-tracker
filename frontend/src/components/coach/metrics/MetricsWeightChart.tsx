import { useMemo } from 'react';
import { format, startOfWeek } from 'date-fns';
import { es } from 'date-fns/locale';
import {
  CartesianGrid,
  ComposedChart,
  Line,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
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
  const weights = data.flatMap((p) => (p.weight == null ? [] : [p.weight]));
  // A goal far below the weigh-ins would flatten them into a line: only drawn within 15 kg.
  const near = goal != null && Math.abs(goal - weights[weights.length - 1]) <= 15;
  if (near) weights.push(goal);
  const lo = Math.floor(Math.min(...weights) - 0.3);
  const hi = Math.ceil(Math.max(...weights) + 0.3);
  const step = Math.max(1, Math.ceil((hi - lo) / 5));
  const ticks = Array.from({ length: Math.floor((hi - lo) / step) + 1 }, (_, i) => lo + i * step);

  return (
    <ResponsiveContainer width="100%" height="100%">
      <ComposedChart data={data} margin={{ top: 8, right: 8, left: -8, bottom: 0 }}>
        <CartesianGrid vertical={false} stroke="var(--border-subtle)" />
        <XAxis
          dataKey="t"
          type="number"
          scale="time"
          domain={['dataMin', 'dataMax']}
          tickFormatter={day}
          tick={{ fill: 'var(--text-secondary)', fontSize: 11 }}
          axisLine={false}
          tickLine={false}
          minTickGap={28}
        />
        <YAxis
          domain={[lo, ticks.at(-1) ?? hi]}
          ticks={ticks}
          tickFormatter={(v: number) => kg.format(v)}
          tick={{ fill: 'var(--text-secondary)', fontSize: 11 }}
          axisLine={false}
          tickLine={false}
          width={44}
        />
        <Tooltip
          cursor={{ stroke: 'var(--border-medium)' }}
          content={({ active, payload }) => {
            const point = active && payload?.[0]?.payload;
            if (point?.weight == null) return null;
            return (
              <div className="metrics-tip">
                <span>{format(point.t, "EEEE d 'de' MMM", { locale: es })}</span>
                <strong>{kg.format(point.weight)} kg</strong>
                <small>Media 7 días · {kg.format(point.avg)} kg</small>
              </div>
            );
          }}
        />
        {near && (
          <ReferenceLine
            y={goal}
            stroke="var(--text-secondary)"
            strokeDasharray="4 4"
            ifOverflow="extendDomain"
            label={{
              value: `Objetivo ${kg.format(goal)} kg`,
              position: 'insideTopRight',
              fill: 'var(--text-secondary)',
              fontSize: 11,
            }}
          />
        )}
        <Line
          dataKey="weight"
          stroke="none"
          isAnimationActive={false}
          dot={{ r: 2.5, fill: 'var(--text-secondary)', strokeWidth: 0, fillOpacity: 0.55 }}
          activeDot={{ r: 4, fill: 'var(--text-primary)', strokeWidth: 0 }}
        />
        <Line
          dataKey="avg"
          type="monotone"
          stroke="var(--accent-primary)"
          strokeWidth={2.5}
          dot={false}
          activeDot={false}
          isAnimationActive={false}
        />
      </ComposedChart>
    </ResponsiveContainer>
  );
}
