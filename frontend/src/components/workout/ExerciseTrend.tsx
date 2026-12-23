import { format } from 'date-fns';
import { es } from 'date-fns/locale';
import { formatNumber } from '@/utils/formatNumber';
import { estimateOneRepMax } from '@/lib/powerlifting';
import { clockMinutes, clockOf } from '@/lib/workout/format';
import type { HistorySet, Measure } from '@/utils/exerciseHistoryStats';
import '@/styles/athlete-tracking.css';

const SHOWN = 20;

interface Session {
  date: number;
  sets: HistorySet[];
}

const UNIT: Record<Measure, string> = {
  weight: 'kg',
  reps: 'repeticiones',
  seconds: 'segundos',
  distance: 'km',
  time: 'minutos',
};

/** Best of a day in what the exercise is measured by. */
const bestOf = (session: Session, measure: Measure) =>
  Math.max(
    0,
    ...session.sets.map((s) => {
      if (measure === 'distance') return Number(s.distance) || 0;
      if (measure === 'time') return clockMinutes(s.duration) || 0;
      // Written down with 0 repetitions, it was not lifted.
      return Number(s.reps) === 0 ? 0 : Number(measure === 'weight' ? s.weight : s.reps) || 0;
    }),
  );

/** Strongest set of a day whatever its repetitions: a light day with more of them is not strength lost. */
const strengthOf = (session: Session) =>
  Math.max(0, ...session.sets.map((s) => estimateOneRepMax(Number(s.weight), Number(s.reps)) ?? 0));

/** The best set of each of the last sessions as a line: whether the exercise goes up. */
export function ExerciseTrend({
  sessions,
  measure,
  held = false,
}: {
  sessions: Session[];
  measure: Measure;
  /** Kilos held for a time: there are no repetitions to estimate a maximum from. */
  held?: boolean;
}) {
  const pointsBy = (value: (session: Session) => number) =>
    sessions
      .slice(0, SHOWN)
      .map((s) => ({ date: s.date, value: value(s) }))
      .filter((p) => p.value > 0)
      .reverse();
  const strength = measure === 'weight' && !held ? pointsBy(strengthOf) : [];
  // Always done in long sets there is nothing to estimate: the kilos then.
  const estimated = strength.length >= 3;
  const points = estimated ? strength : pointsBy((s) => bestOf(s, measure));
  if (points.length < 3) return null;
  const values = points.map((p) => p.value);
  const low = Math.min(...values);
  const high = Math.max(...values);
  // 2,5 kg up must not fill the whole height.
  const pad = Math.max((high - low) * 0.12, (high * 0.1 - (high - low)) / 2, 0.5);
  const first = points[0].date;
  const span = points[points.length - 1].date - first || 1;
  const x = (date: number) => 46 + ((date - first) / span) * 268;
  const y = (value: number) => 8 + ((high + pad - value) / (high - low + 2 * pad)) * 72;
  const figure = (value: number, decimals: number) =>
    measure === 'time' ? clockOf(value) : formatNumber(value, decimals);
  const day = (date: number) => format(date, 'd MMM', { locale: es });
  const last = points.length - 1;
  return (
    <svg
      className="tv-trend"
      viewBox="0 0 326 108"
      role="img"
      aria-label={`${estimated ? '1RM estimado' : 'Mejor serie'} por sesión: de ${figure(values[0], 2)} a ${figure(values[last], 2)} ${UNIT[measure]}`}
    >
      {[...new Set([high, low])].map((value) => (
        <g key={value}>
          <line x1="46" x2="314" y1={y(value)} y2={y(value)} className="tv-trend-grid" />
          <text x="38" y={y(value) + 4} textAnchor="end" className="tv-trend-label">
            {figure(value, 1)}
          </text>
        </g>
      ))}
      <g data-metric="weight" data-lead="">
        <path
          d={points.map((p, i) => `${i ? 'L' : 'M'}${x(p.date)} ${y(p.value)}`).join(' ')}
          className="tv-trend-line"
        />
        {points.map((p, i) => (
          <circle
            key={p.date}
            cx={x(p.date)}
            cy={y(p.value)}
            r={i === last ? 5 : 3}
            className={i === last ? 'tv-trend-now' : 'tv-trend-dot'}
          />
        ))}
      </g>
      <text x="46" y="102" className="tv-trend-label">
        {day(first)}
      </text>
      {estimated && (
        <text x="180" y="102" textAnchor="middle" className="tv-trend-label">
          1RM estimado
        </text>
      )}
      <text x="314" y="102" textAnchor="end" className="tv-trend-label">
        {day(points[last].date)}
      </text>
    </svg>
  );
}
