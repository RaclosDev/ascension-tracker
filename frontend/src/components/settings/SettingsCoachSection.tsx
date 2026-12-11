import { useState } from 'react';
import { confirmAction } from '../../lib/confirmation';
import { Link } from 'react-router-dom';
import toast from 'react-hot-toast';
import { GraduationCap } from 'lucide-react';
import '../../styles/athlete-home.css';
import { SettingsSectionHeader } from './SettingsSectionHeader';
import {
  PERMISSION_LABELS,
  scopeDisabled,
  withScope,
  accessActionLabel,
  apiErrorMessage,
  formatCoachDate,
  personName,
  useCoachAccessLog,
  useEndCoach,
  useMyCoaches,
  useUpdateCoachPermissions,
  type AccessLogEntry,
  type CoachPermissions,
  type MyCoach,
} from '../../lib/coach/api';

const SCOPES = Object.keys(PERMISSION_LABELS) as (keyof CoachPermissions)[];

/** Days shown before the rest folds away: the last week of visits answers "has my coach looked?". */
const RECENT_DAYS = 5;

/** One line per day and coach, with everything they opened that day, instead of a line per request. */
function AccessLog({ entries }: { entries: AccessLogEntry[] }) {
  const days: { key: string; who: string; date: string; actions: string[] }[] = [];
  for (const entry of entries) {
    const key = `${entry.coach.email}-${entry.date.slice(0, 10)}`;
    let day = days.find((d) => d.key === key);
    if (!day) {
      day = { key, who: personName(entry.coach), date: entry.date, actions: [] };
      days.push(day);
    }
    const label = accessActionLabel(entry.action);
    if (!day.actions.includes(label)) day.actions.push(label);
  }
  const row = (day: (typeof days)[number]) => (
    <li key={day.key} className="access-day">
      <span className="access-date">{formatCoachDate(day.date)}</span>
      <span>
        <b>{day.who}</b>
        <span className="access-actions">{day.actions.join(' · ')}</span>
      </span>
    </li>
  );
  const older = days.slice(RECENT_DAYS);
  const [allDays, setAllDays] = useState(false);
  return (
    <>
      <ul className="access-log">{(allDays ? days : days.slice(0, RECENT_DAYS)).map(row)}</ul>
      {older.length > 0 && (
        <button
          type="button"
          className="reveal-link access-older"
          aria-expanded={allDays}
          onClick={() => setAllDays((v) => !v)}
        >
          {allDays
            ? 'Ver menos'
            : `Ver ${older.length} ${older.length === 1 ? 'día anterior' : 'días anteriores'}`}
        </button>
      )}
    </>
  );
}

/** The client's control panel: who coaches them, what each coach sees, and when they looked. */
export function SettingsCoachSection() {
  const coaches = useMyCoaches();
  const accessLog = useCoachAccessLog();

  return (
    <div className="card p-4 sm:p-6">
      <SettingsSectionHeader
        title="Entrenador"
        icon={GraduationCap}
        description="Quién te entrena y qué ha consultado de tus datos."
      />
      <div className="settings-card-body flex flex-col gap-6">
        <div>
          <h3 className="settings-group-title" style={{ marginBottom: '0.5rem' }}>
            Mis entrenadores
          </h3>
          {coaches.isLoading && <p style={{ color: 'var(--text-secondary)' }}>Cargando…</p>}
          {coaches.isError && <p role="alert">No se pudieron cargar tus entrenadores.</p>}
          {coaches.data?.length === 0 && (
            <p style={{ color: 'var(--text-secondary)' }}>
              No tienes entrenador. Si te envía un enlace de invitación, ábrelo para vincularte.
            </p>
          )}
          <ul className="flex flex-col gap-4">
            {coaches.data?.map((link) => (
              <CoachLink key={link.linkId} link={link} />
            ))}
          </ul>
        </div>

        {accessLog.data && accessLog.data.length > 0 && (
          <div>
            <h3 className="settings-group-title" style={{ marginBottom: '0.5rem' }}>
              Qué han consultado (últimos 90 días)
            </h3>
            <AccessLog entries={accessLog.data} />
          </div>
        )}

        <div>
          <h3 className="settings-group-title" style={{ marginBottom: '0.5rem' }}>
            ¿Eres entrenador?
          </h3>
          <Link to="/entrenador" className="btn btn-secondary">
            Abrir modo entrenador
          </Link>
        </div>
      </div>
    </div>
  );
}

function CoachLink({ link }: { link: MyCoach }) {
  const update = useUpdateCoachPermissions();
  const end = useEndCoach();
  const name = personName(link.coach);

  const toggle = (scope: keyof CoachPermissions, checked: boolean) => {
    const permissions = withScope(link.permissions, scope, checked);
    if (!SCOPES.some((s) => permissions[s])) {
      toast.error('Comparte al menos una cosa o termina la relación');
      return;
    }
    update.mutate(
      { linkId: link.linkId, permissions },
      { onError: (e) => toast.error(apiErrorMessage(e, 'No se pudieron guardar los permisos')) },
    );
  };

  return (
    <li className="rounded-lg p-3 border" style={{ borderColor: 'var(--border-subtle)' }}>
      <div className="font-bold text-foreground">{name}</div>
      <div className="text-sm mb-3" style={{ color: 'var(--text-secondary)' }}>
        {link.coach.email} · desde {formatCoachDate(link.since)}
      </div>
      {link.coach.picture && (
        <img
          src={link.coach.picture}
          alt=""
          className="h-14 w-14 rounded-full object-cover mb-3"
          referrerPolicy="no-referrer"
        />
      )}
      {link.coachPresentation && (
        <p className="whitespace-pre-wrap break-words mb-3">{link.coachPresentation}</p>
      )}
      <fieldset className="flex flex-col gap-2 mb-3">
        <legend className="sr-only">Qué compartes con {name}</legend>
        {SCOPES.map((scope) => (
          <label key={scope} className="flex items-start gap-3 cursor-pointer">
            <input
              type="checkbox"
              className="mt-1 shrink-0"
              checked={link.permissions[scope]}
              disabled={update.isPending || scopeDisabled(link.permissions, scope)}
              onChange={(e) => toggle(scope, e.target.checked)}
            />
            {/* Title over its explanation: side by side, both columns wrapped into a staircase. */}
            <span className="flex min-w-0 flex-col">
              <span>{PERMISSION_LABELS[scope].title}</span>
              <span className="text-sm" style={{ color: 'var(--text-secondary)' }}>
                {PERMISSION_LABELS[scope].detail}
              </span>
            </span>
          </label>
        ))}
      </fieldset>
      <div className="flex flex-wrap gap-2">
        <Link to={`/checkin/${encodeURIComponent(link.linkId)}`} className="btn btn-primary">
          Seguimiento semanal
        </Link>
        <button
          type="button"
          className="btn btn-secondary"
          disabled={end.isPending}
          onClick={async () => {
            if (
              !(await confirmAction({
                title: 'Terminar relación con el entrenador',
                description: `¿Terminar la relación con ${name}? Dejará de ver tus datos al momento.`,
                confirmLabel: 'Terminar relación',
                destructive: true,
              }))
            )
              return;
            end.mutate(link.linkId, {
              onSuccess: () => toast.success('Relación terminada'),
              onError: (e) => toast.error(apiErrorMessage(e, 'No se pudo terminar la relación')),
            });
          }}
        >
          Terminar relación
        </button>
      </div>
    </li>
  );
}
