import { DAY_TIMES, TIME_ZONES, timeZoneLabel } from '@/lib/coach/timeZones';
import { useState } from 'react';
import toast from 'react-hot-toast';
import { apiErrorMessage, type CoachClient } from '../../lib/coach/api';
import {
  defaultSchedule,
  nextReviewLabel,
  REVIEW_DAYS,
  useSaveSchedule,
  type ReviewSchedule,
} from '../../lib/coach/coachSchedule';
import { useSaveCoachSetup } from '../../lib/coach/setup';
import { Select } from '@/components/ui/select';
import { useKept } from '@/hooks/useSessionDraft';

const isEdits = (value: unknown): value is Partial<ReviewSchedule> =>
  !!value && typeof value === 'object' && !Array.isArray(value);

const differs = (a: ReviewSchedule, b: ReviewSchedule) =>
  a.day !== b.day ||
  a.time.slice(0, 5) !== b.time.slice(0, 5) ||
  a.timeZone !== b.timeZone ||
  a.paused !== b.paused;

/** One tap once the coach has gone through what the athlete filled in; follow-ups start from here. */
export function ConfirmOnboarding({ link }: { link: CoachClient }) {
  const confirm = useSaveCoachSetup(link);
  const setup = link.setup;
  if (!setup || setup.reviewed) return null;
  return (
    <button
      type="button"
      className="btn btn-secondary self-start"
      disabled={confirm.isPending}
      onClick={() =>
        confirm.mutate(
          { reviewed: true },
          {
            onSuccess: () => toast.success('Incorporación confirmada'),
            onError: (error) => toast.error(apiErrorMessage(error, 'No se pudo confirmar')),
          },
        )
      }
    >
      Confirmar incorporación
    </button>
  );
}

export function ClientSchedule({ link }: { link: CoachClient }) {
  // Leaving the tab with it half changed, it is still there on the way back.
  const kept = useKept(`schedule:${link.linkId}`, isEdits);
  const save = useSaveSchedule(link.linkId, () => kept.keep(null));
  const [initial] = useState(defaultSchedule);
  const current = link.followup?.schedule ?? initial;
  // Only what was touched: pausing from elsewhere does not take the rest of the form with it.
  const [edits, setEdits] = useState<Partial<ReviewSchedule>>(() => kept.read() ?? {});
  const schedule = { ...current, ...edits };
  const setSchedule = (next: Partial<ReviewSchedule>) => {
    const now = { ...edits, ...next };
    setEdits(now);
    // Put back as it was, there is nothing left to keep.
    kept.keep(differs({ ...current, ...now }, current) ? now : null);
  };
  const dirty = differs(schedule, current);
  return (
    <form
      className="card flex flex-col gap-4"
      onSubmit={(e) => {
        e.preventDefault();
        save.mutate(schedule, {
          onSuccess: () => {
            setEdits({});
            toast.success('Agenda guardada');
          },
          onError: (error) => toast.error(apiErrorMessage(error, 'No se pudo guardar la agenda')),
        });
      }}
    >
      <div>
        <h2>Agenda de seguimientos</h2>
      </div>
      <fieldset disabled={save.isPending} className="grid gap-4 sm:grid-cols-2">
        <legend className="sr-only">Horario del seguimiento</legend>
        <label className="coach-schedule-field flex flex-col gap-2 min-w-0">
          <span>Día del seguimiento</span>
          <Select
            className="form-input"
            value={schedule.day}
            onChange={(e) => setSchedule({ day: Number(e.target.value) })}
          >
            {REVIEW_DAYS.map((day, index) => (
              <option key={day} value={index + 1}>
                {day}
              </option>
            ))}
          </Select>
        </label>
        <label className="coach-schedule-field flex flex-col gap-2 min-w-0">
          <span>Hora del seguimiento</span>
          <Select
            className="form-input"
            value={schedule.time.slice(0, 5)}
            onChange={(e) => setSchedule({ time: e.target.value })}
          >
            {[...new Set([schedule.time.slice(0, 5), ...DAY_TIMES])].sort().map((time) => (
              <option key={time} value={time}>
                {time}
              </option>
            ))}
          </Select>
        </label>
        <label className="coach-schedule-field flex flex-col gap-2 min-w-0 sm:col-span-2">
          <span>Zona horaria</span>
          <Select
            className="form-input"
            value={schedule.timeZone}
            onChange={(e) => setSchedule({ timeZone: e.target.value })}
          >
            {[
              ...TIME_ZONES,
              ...(TIME_ZONES.some((zone) => zone.value === schedule.timeZone)
                ? []
                : [{ value: schedule.timeZone, label: timeZoneLabel(schedule.timeZone) }]),
            ].map((zone) => (
              <option key={zone.value} value={zone.value}>
                {zone.label}
              </option>
            ))}
          </Select>
        </label>
        <label className="switch-row sm:col-span-2">
          <input
            type="checkbox"
            className="switch"
            checked={schedule.paused}
            onChange={(e) => setSchedule({ paused: e.target.checked })}
          />
          Pausar seguimiento
        </label>
      </fieldset>
      {schedule.paused && <p className="coach-description">En pausa no recibe recordatorios.</p>}
      {link.followup && (
        <p className="text-sm">
          {link.followup.schedule.paused
            ? 'Seguimiento en pausa'
            : `Próxima fecha: ${nextReviewLabel(link.followup)}`}
        </p>
      )}
      {!link.setup?.reviewed && (
        <p className="text-sm">
          Los seguimientos automáticos empezarán cuando confirmes la incorporación.
        </p>
      )}
      <ConfirmOnboarding link={link} />
      <button
        type="submit"
        className="btn btn-primary self-start"
        disabled={!dirty || save.isPending}
      >
        {save.isPending ? 'Guardando…' : 'Guardar agenda'}
      </button>
    </form>
  );
}
