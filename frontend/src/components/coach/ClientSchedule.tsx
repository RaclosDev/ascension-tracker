import { DAY_TIMES, TIME_ZONES, timeZoneLabel } from '@/lib/coach/timeZones';
import { useState } from 'react';
import toast from 'react-hot-toast';
import { apiErrorMessage, type CoachClient } from '../../lib/coach/api';
import {
  defaultSchedule,
  nextReviewLabel,
  REVIEW_DAYS,
  useSaveSchedule,
} from '../../lib/coach/coachSchedule';
import { Select } from '@/components/ui/select';
import { who } from '@/lib/coach/who';

export function ClientSchedule({ link }: { link: CoachClient }) {
  const save = useSaveSchedule(link.linkId);
  const [schedule, setSchedule] = useState(() => link.followup?.schedule ?? defaultSchedule());
  const current = link.followup?.schedule ?? defaultSchedule();
  const dirty =
    schedule.day !== current.day ||
    schedule.time.slice(0, 5) !== current.time.slice(0, 5) ||
    schedule.timeZone !== current.timeZone ||
    schedule.paused !== current.paused;
  return (
    <form
      className="card flex flex-col gap-4"
      onSubmit={(e) => {
        e.preventDefault();
        save.mutate(schedule, {
          onSuccess: () => toast.success('Agenda guardada'),
          onError: (error) => toast.error(apiErrorMessage(error, 'No se pudo guardar la agenda')),
        });
      }}
    >
      <div>
        <h2>Agenda de seguimientos</h2>
        <p className="coach-description">
          Acuerda con el {who.one} cuándo debe enviar su seguimiento semanal. Recibirá un
          recordatorio si aún no lo ha enviado y tiene los avisos activados.
        </p>
      </div>
      <fieldset disabled={save.isPending} className="grid gap-4 sm:grid-cols-2">
        <legend className="sr-only">Horario del seguimiento</legend>
        <label className="coach-schedule-field flex flex-col gap-2 min-w-0">
          <span>Día del seguimiento</span>
          <Select
            className="form-input"
            value={schedule.day}
            onChange={(e) => setSchedule({ ...schedule, day: Number(e.target.value) })}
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
            onChange={(e) => setSchedule({ ...schedule, time: e.target.value })}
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
            onChange={(e) => setSchedule({ ...schedule, timeZone: e.target.value })}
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
        <label className="flex items-center gap-2 min-h-11 sm:col-span-2">
          <input
            type="checkbox"
            checked={schedule.paused}
            onChange={(e) => setSchedule({ ...schedule, paused: e.target.checked })}
          />
          Pausar seguimiento
        </label>
      </fieldset>
      <p className="coach-description">
        La pausa detiene recordatorios y alertas de seguimiento. Conserva el historial y los
        permisos; el {who.one} sigue ocupando una plaza. Al reanudar o cambiar el horario, dispone
        de al menos siete días para el siguiente seguimiento.
      </p>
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
