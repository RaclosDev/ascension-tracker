import { AlertTriangle } from 'lucide-react';
import { Link, useNavigate } from 'react-router-dom';
import { personName } from '../../lib/coach/api';
import { SERVICE_LABELS } from '../../lib/coach/setup';
import { alertHref, clientTasks, taskHref, type CoachTask } from '../../lib/coach/tasks';
import {
  alertSignals,
  reasonText,
  trainingText,
  useWeekReview,
  reasonStep,
} from '../../lib/coach/weekReview';
import { activityText, type CoachRow } from '../../lib/coach/workspace';
import { format, parseISO, addDays } from 'date-fns';
import { es } from 'date-fns/locale';
import { who } from '@/lib/coach/who';
import { formatNumber } from '../../utils/formatNumber';
import { ClientAvatar } from './ClientAvatar';
import { WriteToClient } from './RosterWeek';
import { isUnavailable } from '@/lib/workout/api';

/** The services agreed with this athlete, in one line. */
const setupServices = ({ link }: CoachRow) =>
  link.setup
    ? (Object.keys(SERVICE_LABELS) as (keyof typeof SERVICE_LABELS)[])
        .filter((key) => link.setup?.services[key])
        .map((key) => SERVICE_LABELS[key])
        .join(' · ') || 'Ninguno acordado'
    : '';

const signedKg = new Intl.NumberFormat('es-ES', {
  maximumFractionDigits: 1,
  signDisplay: 'exceptZero',
});

/**
 * The athlete picked in the roster, read without leaving the list: who they are, what is off and
 * what each side owes. Shown beside the table by the looks that have room for it.
 */
export function RosterInspector({
  row,
  href,
}: {
  row: CoachRow;
  href: (linkId: string, section?: string) => string;
}) {
  const { link, status } = row;
  const navigate = useNavigate();
  // The same query the home page and the week view read: asked once, shared by the three.
  const weekQuery = useWeekReview(null);
  const review = weekQuery.data;
  const week = Array.isArray(review?.rows)
    ? review.rows.find((item) => item.linkId === link.linkId)
    : undefined;
  // The week those figures belong to, so they are not read against today's alerts.
  const weekLabel = review?.start
    ? `Semana del ${format(parseISO(review.start), 'd MMM', { locale: es })} al ${format(addDays(parseISO(review.start), 6), 'd MMM', { locale: es })}`
    : 'Última semana cerrada';
  const trains = link.permissions.training && link.setup?.services.training !== false;
  const services = setupServices(row);
  const taskList = (list: CoachTask[]) => (
    <ul className="roster-inspector-tasks">
      {list.map((task) => (
        <li key={task.id}>
          {/* A button, not a second link with the name the row's own next step already carries. */}
          <button type="button" onClick={() => navigate(taskHref(link.linkId, task, href))}>
            <span>{task.title}</span>
            <small>{task.detail}</small>
          </button>
        </li>
      ))}
    </ul>
  );
  const setup = link.setup;
  const signals = alertSignals(week);
  const tasks = clientTasks(row);
  const mine = tasks.filter((task) => task.owner === 'coach');
  const theirs = tasks.filter((task) => task.owner === 'client');
  // What already waits for the athlete is not the coach's as well.
  const alert = signals.find((signal) => !theirs.some((task) => task.id === signal.reason));
  const about = [
    trains ? setup?.experience : null,
    trains && setup?.trainingDays ? `${setup.trainingDays} días por semana` : null,
  ]
    .filter(Boolean)
    .join(' · ');
  const context = [setup?.goal, setup?.equipment].filter(Boolean).join(' ');
  const weight =
    link.permissions.body && status?.weightChange != null
      ? `${signedKg.format(status.weightChange).replace('-', '−')} kg`
      : '—';

  return (
    <aside className="roster-inspector" aria-label={`Resumen de ${personName(link.client)}`}>
      <header className="roster-inspector-head">
        <ClientAvatar client={link.client} />
        <div className="min-w-0">
          <h2>{personName(link.client)}</h2>
          {about && <small>{about}</small>}
        </div>
      </header>
      {context && <p className="roster-inspector-about">{context}</p>}
      {signals.length > 0 && (
        <ul className="roster-inspector-signals">
          {signals.map((signal) => (
            <li key={signal.reason} data-level={signal.level}>
              <AlertTriangle size={14} aria-hidden />
              {reasonText(signal)}
            </li>
          ))}
        </ul>
      )}
      <div className="roster-inspector-actions">
        <Link className="btn btn-primary" to={href(link.linkId)}>
          Abrir ficha
        </Link>
        <WriteToClient client={link} />
      </div>

      {week ? (
        <>
          <h3>{weekLabel}</h3>
          <dl className="roster-inspector-facts">
            {trains && week.training && (
              <div>
                <dt>Entrenos</dt>
                <dd>{trainingText(week.training)}</dd>
              </div>
            )}
            {week.weight && (
              <div>
                <dt>Pesajes</dt>
                <dd>{week.weight.days} de 7 días</dd>
              </div>
            )}
            {week.food && (
              <div>
                <dt>Comidas apuntadas</dt>
                <dd>{week.food.days} de 7 días</dd>
              </div>
            )}
            {week.steps?.average != null && (
              <div>
                <dt>Pasos de media</dt>
                <dd>{formatNumber(Math.round(week.steps.average), 0)}</dd>
              </div>
            )}
            {trains && (
              <div>
                <dt>Último entreno</dt>
                <dd>{activityText(status?.lastWorkout)}</dd>
              </div>
            )}
          </dl>
        </>
      ) : weekQuery.isLoading ? (
        <>
          <h3>{weekLabel}</h3>
          <dl className="roster-inspector-facts" aria-busy="true">
            {['Entrenos', 'Pesajes', 'Comidas apuntadas', 'Pasos de media'].map((label) => (
              <div key={label}>
                <dt>{label}</dt>
                <dd>—</dd>
              </div>
            ))}
          </dl>
        </>
      ) : (
        <>
          <h3>Ahora mismo</h3>
          {isUnavailable(weekQuery) && (
            <p className="roster-inspector-none">No se pudo cargar la última semana.</p>
          )}
          <dl className="roster-inspector-facts">
            <div>
              <dt>Último registro</dt>
              <dd>{activityText(status?.lastActivity)}</dd>
            </div>
            {trains && (
              <div>
                <dt>Último entreno</dt>
                <dd>{activityText(status?.lastWorkout)}</dd>
              </div>
            )}
            <div>
              <dt>Peso · 3 semanas</dt>
              <dd>{weight}</dd>
            </div>
          </dl>
        </>
      )}

      <h3>Pendiente contigo</h3>
      {mine.length ? (
        taskList(mine)
      ) : alert ? (
        <ul className="roster-inspector-tasks">
          <li>
            <button
              type="button"
              onClick={() => navigate(alertHref(link.linkId, alert, href, { status: row.status }))}
            >
              <span>{reasonStep(alert)}</span>
              <small>{reasonText(alert)}</small>
            </button>
          </li>
        </ul>
      ) : (
        <p className="roster-inspector-none">Nada pendiente por tu parte.</p>
      )}
      {theirs.length > 0 && (
        <>
          <h3>Le toca al {who.one}</h3>
          {taskList(theirs)}
        </>
      )}

      {services && (
        <>
          <h3>Servicios</h3>
          <p className="roster-inspector-none">{services}</p>
        </>
      )}
    </aside>
  );
}
