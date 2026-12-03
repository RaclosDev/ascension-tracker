import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useClientData } from '../../lib/coach/api';
import { powerProgress } from '../../lib/coach/powerProgress';
import type { PowerProfile } from '../../lib/coach/powerlifting';
import { LIFT_LABELS } from '../../lib/powerlifting';
import type { CompletedWorkout } from '../../lib/workout/types';
import { formatNumber } from '../../utils/formatNumber';

const DAY = 24 * 60 * 60 * 1000;
const WEEKS = 4;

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
  const query = useClientData<CompletedWorkout[]>(linkId, `workouts/recent?since=${since}`, true);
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
      {query.isPending ? (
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
              <th scope="col">1RM est.</th>
              <th scope="col">% del TM</th>
              <th scope="col">Series</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => {
              const tm = profile.trainingMax[row.lift];
              const share = row.e1rm != null && tm ? Math.round((row.e1rm / tm) * 100) : null;
              return (
                <tr key={row.lift}>
                  <th scope="row">{LIFT_LABELS[row.lift]}</th>
                  <td>{row.e1rm != null ? `${formatNumber(row.e1rm, 1)} kg` : '—'}</td>
                  <td>{share != null ? `${share} %` : '—'}</td>
                  <td>{row.sets || '—'}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      )}
    </section>
  );
}
