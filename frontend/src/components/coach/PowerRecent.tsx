import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { daysAgo, useClientData } from '../../lib/coach/api';
import { powerProgress } from '../../lib/coach/powerProgress';
import type { PowerProfile } from '../../lib/coach/powerlifting';
import { LIFT_LABELS } from '../../lib/powerlifting';
import type { RecentWorkout } from '../../lib/workout/types';
import { formatNumber } from '../../utils/formatNumber';
import { isUnavailable } from '@/lib/workout/api';
import { QueryErrorNotice } from '@/components/QueryErrorNotice';

const DAY = 24 * 60 * 60 * 1000;
const WEEKS = 4;

/** The best estimated 1RM of each week as a small line: up, flat or down at a glance. */
function Spark({ values }: { values: (number | null)[] }) {
  const points = values.filter((value): value is number => value != null);
  if (points.length === 0) return <span aria-hidden="true">—</span>;
  const lo = Math.min(...points);
  const hi = Math.max(...points);
  const x = (i: number) => (points.length === 1 ? 40 : 4 + (i * 72) / (points.length - 1));
  const y = (v: number) => (hi === lo ? 12 : 20 - ((v - lo) / (hi - lo)) * 16);
  const last = points[points.length - 1];
  const label = last > points[0] ? 'sube' : last < points[0] ? 'baja' : 'estable';
  return (
    <svg width="80" height="24" viewBox="0 0 80 24" role="img" aria-label={`Tendencia: ${label}`}>
      <polyline
        points={points.map((v, i) => `${x(i)},${y(v)}`).join(' ')}
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinejoin="round"
        strokeLinecap="round"
      />
      {/* A dot per week, its figure on hover: a deload week reads as one lower point, not a trend. */}
      {points.map((v, i) => (
        <circle
          key={i}
          cx={x(i)}
          cy={y(v)}
          r={i === points.length - 1 ? 2.5 : 1.8}
          fill="currentColor"
        >
          <title>{`${formatNumber(v, 1)} kg`}</title>
        </circle>
      ))}
    </svg>
  );
}

/**
 * The last four weeks of the three lifts at a glance, next to the TM: how heavy the athlete is
 * moving (best estimated 1RM), how that sits against the TM, and how many series it took.
 */
export function PowerRecent({
  linkId,
  profile,
  progressHref,
}: {
  linkId: string;
  profile: PowerProfile;
  progressHref: string;
}) {
  const [now] = useState(Date.now);
  const since = now - WEEKS * 7 * DAY;
  // Rounded to the day, so coming back to the summary reuses the cached answer instead of a new key.
  const query = useClientData<RecentWorkout[]>(
    linkId,
    `workouts/recent?since=${daysAgo(WEEKS * 7, now)}`,
    true,
  );
  const rows = useMemo(
    () => powerProgress(query.data ?? [], since, now, profile.exerciseMappings ?? []),
    [query.data, since, now, profile.exerciseMappings],
  );
  return (
    <section className="card pw-card pw-recent" aria-labelledby="pw-recent-title">
      <div className="pw-card-head">
        <h3 id="pw-recent-title">Últimas {WEEKS} semanas</h3>
        <Link className="pw-link" to={progressHref} replace>
          Ver el seguimiento S/B/D
        </Link>
      </div>
      {!query.isError && isUnavailable(query) ? (
        <QueryErrorNotice retry={() => void query.refetch()} pending />
      ) : query.isPending ? (
        <p className="pw-hint state-loading">Cargando…</p>
      ) : query.isError ? (
        <p className="pw-hint">No se pudieron cargar los entrenos.</p>
      ) : (
        <table className="pw-recent-table">
          <thead>
            <tr>
              <th scope="col">
                <span className="sr-only">Levantamiento</span>
              </th>
              <th scope="col" title="1RM estimado">
                e1RM (kg)
              </th>
              <th scope="col">% del TM</th>
              <th scope="col">Series</th>
              <th scope="col" className="pw-recent-trend">
                Tendencia
              </th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => {
              const tm = profile.trainingMax[row.lift];
              const share = row.e1rm != null && tm ? Math.round((row.e1rm / tm) * 100) : null;
              return (
                <tr key={row.lift}>
                  <th scope="row">{LIFT_LABELS[row.lift]}</th>
                  <td>{row.e1rm != null ? formatNumber(row.e1rm, 1) : '—'}</td>
                  <td>{share != null ? `${share} %` : '—'}</td>
                  <td>{row.sets || '—'}</td>
                  <td className="pw-recent-trend">
                    <Spark values={row.weeks.map((week) => week.e1rm)} />
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      )}
    </section>
  );
}
