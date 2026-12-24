import { useState, type ReactNode } from 'react';
import { confirmAction } from '../../lib/confirmation';
import { Link } from 'react-router-dom';
import toast from 'react-hot-toast';
import { ChevronRight, GraduationCap } from 'lucide-react';
import { DEMO } from '../../demo/mode';
import '../../styles/athlete-home.css';
import { ProfilePhoto } from '../ProfilePhoto';
import { Reveal } from '../ui/Reveal';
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
import { isFromLastVisit } from '../../lib/lastSeen';
import { QueryErrorNotice } from '../QueryErrorNotice';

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
  // Permissions are sent whole: from an old list, a switch would give back what was taken away elsewhere.
  const old = isFromLastVisit(coaches.dataUpdatedAt);
  const links = old ? undefined : coaches.data;
  // Paused for lack of network: neither loading nor without coaches.
  const offline = !links && !coaches.isError && coaches.fetchStatus === 'paused';

  return (
    <div className="card p-4 sm:p-6">
      <SettingsSectionHeader title="Entrenador" icon={GraduationCap} />
      <div className="settings-card-body flex flex-col gap-6">
        <div>
          {offline && <QueryErrorNotice retry={coaches.refetch} pending={coaches.isFetching} />}
          {!offline && (coaches.isLoading || (old && !coaches.isError)) && (
            <p style={{ color: 'var(--text-secondary)' }}>Cargando…</p>
          )}
          {coaches.isError && <p role="alert">No se pudieron cargar tus entrenadores.</p>}
          {links?.length === 0 && (
            <p style={{ color: 'var(--text-secondary)' }}>
              Aún no tienes. Abre el enlace de invitación que te envíe.
            </p>
          )}
          <ul className="flex flex-col gap-4">
            {links?.map((link, i, all) => (
              <CoachLink key={link.linkId} link={link}>
                {i === all.length - 1 && accessLog.data && accessLog.data.length > 0 && (
                  <Reveal row show="Qué ha consultado">
                    <AccessLog entries={accessLog.data} />
                  </Reveal>
                )}
              </CoachLink>
            ))}
          </ul>
        </div>

        {/* The demo's coach side is another page load: from here there is no coach mode to turn on. */}
        <Link
          to="/entrenador"
          reloadDocument={DEMO}
          data-reload={DEMO || undefined}
          className="settings-coach-row"
        >
          ¿Eres entrenador? <ChevronRight size={18} aria-hidden="true" />
        </Link>
      </div>
    </div>
  );
}

function CoachLink({ link, children }: { link: MyCoach; children?: ReactNode }) {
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
    <li>
      <div className="my-coach">
        <span className="my-coach-icon" aria-hidden="true">
          <ProfilePhoto src={link.coach.picture}>
            <GraduationCap size={22} />
          </ProfilePhoto>
        </span>
        <div className="min-w-0">
          <strong>{name}</strong>
          <small>Desde {formatCoachDate(link.since)}</small>
        </div>
      </div>
      <fieldset className="switch-list mb-3">
        <legend className="settings-coach-legend">Puede ver y pautar</legend>
        {SCOPES.map((scope) => (
          <label key={scope} className="switch-row">
            <span>{PERMISSION_LABELS[scope].title}</span>
            <input
              type="checkbox"
              className="switch"
              title={PERMISSION_LABELS[scope].detail}
              checked={link.permissions[scope]}
              disabled={update.isPending || scopeDisabled(link.permissions, scope)}
              onChange={(e) => toggle(scope, e.target.checked)}
            />
          </label>
        ))}
      </fieldset>
      <Link to={`/checkin/${encodeURIComponent(link.linkId)}`} className="settings-coach-row">
        Seguimiento semanal <ChevronRight size={18} aria-hidden="true" />
      </Link>
      {link.coachPresentation && (
        <Reveal row show={`Sobre ${name}`}>
          <p className="m-0 whitespace-pre-wrap break-words">{link.coachPresentation}</p>
        </Reveal>
      )}
      {children}
      <div className="settings-coach-last">
        <button
          type="button"
          className="settings-coach-end"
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
