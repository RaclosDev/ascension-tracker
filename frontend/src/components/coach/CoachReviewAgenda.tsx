import { timeZoneLabel } from '@/lib/coach/timeZones';
import { Link } from 'react-router-dom';
import { personName } from '../../lib/coach/api';
import { ClientAvatar } from './ClientAvatar';
import { nextReviewLabel, REVIEW_DAYS } from '../../lib/coach/coachSchedule';
import { clientHref, searchName, type CoachRow } from '../../lib/coach/workspace';
import { who } from '@/lib/coach/who';

export function CoachReviewAgenda({ rows, search }: { rows: CoachRow[]; search: string }) {
  const active = rows.filter(
    ({ link }) => link.setup?.reviewed && link.followup && !link.followup.schedule.paused,
  );
  const visible = active.filter(({ link }) =>
    searchName(personName(link.client)).includes(searchName(search.trim())),
  );
  const localZone = Intl.DateTimeFormat().resolvedOptions().timeZone;
  return (
    <section aria-label="Agenda semanal" className="flex flex-col gap-4">
      {visible.length === 0 && (
        <div className="card coach-empty-inline">
          <h2>{search ? 'No hay coincidencias' : 'Sin seguimientos programados'}</h2>
          <p>Configura el servicio y la agenda desde Gestión en la ficha del {who.one}.</p>
          <Link to="/entrenador/atletas">Ver {who.many}</Link>
        </div>
      )}
      {REVIEW_DAYS.map((day, index) => {
        const entries = visible
          .filter(({ link }) => link.followup?.schedule.day === index + 1)
          .sort(
            (a, b) =>
              (a.link.followup?.nextDueAt ?? '').localeCompare(b.link.followup?.nextDueAt ?? '') ||
              (a.link.followup?.schedule.time ?? '').localeCompare(
                b.link.followup?.schedule.time ?? '',
              ),
          );
        if (!entries.length) return null;
        // Said once over the day when everyone shares it; on the row only when it is another one.
        const when = ({ link }: CoachRow) => {
          const schedule = link.followup!.schedule;
          const zone =
            schedule.timeZone === localZone ? '' : ` (${timeZoneLabel(schedule.timeZone)})`;
          return `${schedule.time.slice(0, 5)}${zone}`;
        };
        const usual = when(entries[0]);
        const date = ({ link }: CoachRow) => nextReviewLabel(link.followup!).split(',')[0];
        const next = date(entries[0]);
        return (
          <section className="card" key={day}>
            <h2>
              {day} · {next}, {usual}{' '}
              <span className="coach-agenda-count">
                · {entries.length} {entries.length === 1 ? who.one : who.many}
              </span>
            </h2>
            <ul className="coach-action-list">
              {entries.map((row) => {
                const { link } = row;
                return (
                  <li key={link.linkId}>
                    <Link
                      to={`${clientHref(link.linkId, 'revisiones')}&origen=revisiones&lista=vista%3Dagenda`}
                    >
                      <ClientAvatar client={link.client} />
                      <span>
                        <strong>{personName(link.client)}</strong>
                        {when(row) !== usual && <small>A las {when(row)}</small>}
                      </span>
                      {date(row) !== next && <span className="coach-row-action">{date(row)}</span>}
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
