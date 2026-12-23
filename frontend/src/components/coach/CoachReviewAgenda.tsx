import { timeZoneLabel } from '@/lib/coach/timeZones';
import { format, parseISO } from 'date-fns';
import { es } from 'date-fns/locale';
import { Link } from 'react-router-dom';
import { weeksWithoutCheckin } from '../../lib/coach/clientStatus';
import { personName } from '../../lib/coach/api';
import { ClientAvatar } from './ClientAvatar';
import { REVIEW_DAYS } from '../../lib/coach/coachSchedule';
import { clientHref, type CoachRow } from '../../lib/coach/workspace';
import { useKeepReviewsWalk } from '../../lib/coach/rosterWalk';
import { matchesText } from '../../utils/searchHelper';
import { who } from '@/lib/coach/who';

const LIST = 'vista=agenda';

export function CoachReviewAgenda({ rows, search }: { rows: CoachRow[]; search: string }) {
  const active = rows.filter(
    ({ link }) => link.setup?.reviewed && link.followup && !link.followup.schedule.paused,
  );
  const visible = active.filter(({ link }) => matchesText(personName(link.client), search));
  const localZone = Intl.DateTimeFormat().resolvedOptions().timeZone;
  const time = ({ link }: CoachRow) => {
    const schedule = link.followup!.schedule;
    const zone = schedule.timeZone === localZone ? '' : ` (${timeZoneLabel(schedule.timeZone)})`;
    return `${schedule.time.slice(0, 5)}${zone}`;
  };
  // By the date each one is due next, not by weekday: two Mondays are two different days.
  const dateKey = ({ link: { followup } }: CoachRow) =>
    followup!.nextDueAt
      ? new Intl.DateTimeFormat('en-CA', { timeZone: followup!.schedule.timeZone }).format(
          new Date(followup!.nextDueAt),
        )
      : '';
  const dayName = (row: CoachRow) => {
    const key = dateKey(row);
    if (!key) return REVIEW_DAYS[row.link.followup!.schedule.day - 1];
    const text = format(parseISO(key), "EEEE d 'de' MMMM", { locale: es });
    return text.charAt(0).toUpperCase() + text.slice(1);
  };
  const days = new Map<string, CoachRow[]>();
  for (const row of [...visible].sort(
    (a, b) =>
      (dateKey(a) || '9').localeCompare(dateKey(b) || '9') || time(a).localeCompare(time(b)),
  ))
    days.set(dateKey(row), [...(days.get(dateKey(row)) ?? []), row]);
  useKeepReviewsWalk(
    LIST,
    [...days.values()].flat().map(({ link }) => link.linkId),
  );
  return (
    <section aria-label="Agenda semanal" className="coach-agenda">
      {visible.length === 0 && (
        <div className="card coach-empty-inline">
          <h2>{search ? 'No hay coincidencias' : 'Sin seguimientos programados'}</h2>
          <p>Configura el servicio y la agenda desde Gestión en la ficha del {who.one}.</p>
          <Link to="/entrenador/atletas">Ver {who.many}</Link>
        </div>
      )}
      {[...days].map(([key, entries]) => {
        // Said once over the day when everyone shares it; on the row only when it is another one.
        const usual = time(entries[0]);
        return (
          <section className="card" key={key}>
            <h2>
              {dayName(entries[0])} · {usual}
              <span className="coach-agenda-count">{entries.length}</span>
            </h2>
            <ul className="coach-action-list">
              {entries.map((row) => {
                const { link } = row;
                const late = weeksWithoutCheckin(row.status);
                return (
                  <li key={link.linkId}>
                    <Link
                      to={`${clientHref(link.linkId, 'revisiones')}&origen=revisiones&lista=${encodeURIComponent(LIST)}`}
                    >
                      <ClientAvatar client={link.client} />
                      <span>
                        <strong>{personName(link.client)}</strong>
                        {time(row) !== usual && <small>A las {time(row)}</small>}
                      </span>
                      {row.status?.pendingReplies ? (
                        <span className="coach-row-action">Por responder</span>
                      ) : late > 0 ? (
                        <span className="coach-agenda-late">Falta el anterior</span>
                      ) : null}
                    </Link>
                  </li>
                );
              })}
            </ul>
          </section>
        );
      })}
    </section>
  );
}
