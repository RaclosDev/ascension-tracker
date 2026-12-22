import { DAY_TIMES, TIME_ZONES, timeZoneLabel } from '@/lib/coach/timeZones';
import { confirmAction } from '../../lib/confirmation';
import { useState } from 'react';
import toast from 'react-hot-toast';
import { useSessionDraft } from '../../hooks/useSessionDraft';
import { apiErrorMessage } from '../../lib/coach/api';
import { REVIEW_DAYS } from '../../lib/coach/coachSchedule';
import { SERVICE_LABELS } from '../../lib/coach/setup';
import {
  isProfessionalSettings,
  useProfessionalSettings,
  useSaveProfessionalSettings,
  type ProfessionalSettings,
} from '../../lib/coach/professionalSettings';
import { QueryErrorNotice } from '../QueryErrorNotice';
import { Select } from '@/components/ui/select';
import { SPECIALTIES, type ClientTerm } from '../../lib/coach/terms';
import { who } from '@/lib/coach/who';

export type ProfessionalSection = 'perfil' | 'incorporaciones' | 'pautar';
const TITLES: Record<ProfessionalSection, string> = {
  get perfil() {
    return `Lo que ve tu ${who.one}`;
  },
  incorporaciones: 'Nuevas incorporaciones',
  pautar: 'Forma de pautar',
};

/** One part of the professional settings; the three share a draft and a single save. */
export function ProfessionalSettingsEditor({ section }: { section: ProfessionalSection }) {
  const settings = useProfessionalSettings();
  return (
    <section data-tour="professional-settings" className="card">
      <h2>{TITLES[section]}</h2>
      {settings.isPending ? (
        <p role="status" className="state-loading">
          Cargando ajustes profesionales…
        </p>
      ) : settings.isError ? (
        <QueryErrorNotice pending={settings.isFetching} retry={() => void settings.refetch()} />
      ) : (
        <SettingsForm
          key={settings.data.version}
          saved={settings.data}
          section={section}
          reload={() => void settings.refetch()}
        />
      )}
    </section>
  );
}

function SettingsForm({
  saved,
  section,
  reload,
}: {
  saved: ProfessionalSettings;
  section: ProfessionalSection;
  reload: () => void;
}) {
  const draft = useSessionDraft('professional-settings', saved, isProfessionalSettings);
  const save = useSaveProfessionalSettings();
  const [error, setError] = useState<string | null>(null);
  const value = draft.value;
  const stale = value.version !== saved.version;
  const set = (patch: Partial<ProfessionalSettings>) => draft.setValue({ ...value, ...patch });
  const review = (patch: Partial<ProfessionalSettings['review']>) =>
    set({ review: { ...value.review, ...patch } });
  return (
    <form
      className="coach-settings-form"
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        if (stale || save.isPending) return;
        setError(null);
        save.mutate(value, {
          onSuccess: () => {
            draft.clear();
            toast.success('Ajustes profesionales guardados');
          },
          onError: (cause) =>
            setError(
              apiErrorMessage(
                cause,
                'No se pudieron guardar los ajustes. Conservamos tu borrador.',
              ),
            ),
        });
      }}
    >
      <fieldset
        className="flex flex-col gap-3"
        aria-label={TITLES.perfil}
        hidden={section !== 'perfil'}
        disabled={save.isPending}
      >
        <p className="coach-description">
          Esta identidad aparece en tus invitaciones, planes y seguimientos. Se guarda separada del
          nombre de tu cuenta.
        </p>
        <label className="flex flex-col gap-1">
          Nombre profesional
          <input
            className="form-input min-h-11"
            maxLength={80}
            required
            value={value.displayName}
            onChange={(e) => set({ displayName: e.target.value })}
          />
        </label>
        <label className="flex flex-col gap-1">
          Presentación para tus {who.many}
          <textarea
            className="form-input"
            rows={3}
            maxLength={500}
            value={value.presentation}
            onChange={(e) => set({ presentation: e.target.value })}
            placeholder="Qué trabajáis juntos y cómo te organizas."
          />
        </label>
        <label className="flex flex-col gap-1">
          Tu especialidad
          <Select
            value={value.specialty ?? ''}
            onChange={(e) => {
              const chosen = SPECIALTIES.find((s) => s.value === e.target.value);
              if (chosen) set({ specialty: chosen.value, services: chosen.services });
            }}
          >
            {!value.specialty && <option value="">Sin elegir</option>}
            {SPECIALTIES.map((s) => (
              <option key={s.value} value={s.value}>
                {s.label}
              </option>
            ))}
          </Select>
          <small className="coach-description">
            Esconde lo que no usas (las herramientas de fuerza, si no haces fuerza) y propone los
            servicios de las invitaciones. Con cada persona puedes cambiarlo en sus ajustes.
          </small>
        </label>
        <label className="flex flex-col gap-1">
          Cómo llamas a las personas que llevas
          <Select
            value={value.clientTerm ?? 'ATLETA'}
            onChange={(e) => set({ clientTerm: e.target.value as ClientTerm })}
          >
            <option value="ATLETA">{who.Many}</option>
            <option value="CLIENTE">Clientes</option>
            <option value="PACIENTE">Pacientes</option>
          </Select>
        </label>
        <label className="flex items-center gap-3 min-h-11">
          <input
            type="checkbox"
            checked={value.showAccountPhoto}
            onChange={(e) => set({ showAccountPhoto: e.target.checked })}
          />
          Mostrar mi foto de cuenta a mis {who.many}
        </label>
        <aside className="rounded-lg border p-4" aria-label="Vista previa del perfil">
          <p className="text-sm mb-2">Así te presentas</p>
          <p className="font-semibold break-words">
            {value.displayName || 'Tu nombre profesional'}
          </p>
          <p className="whitespace-pre-wrap break-words">
            {value.presentation || 'Sin presentación adicional'}
          </p>
        </aside>
      </fieldset>
      <fieldset
        className="flex flex-col gap-3"
        aria-label={TITLES.incorporaciones}
        hidden={section !== 'incorporaciones'}
        disabled={save.isPending}
      >
        <p className="coach-description">
          Se proponen al crear invitaciones. Puedes adaptar los servicios y quién rellena los datos
          antes de enviarlas. El {who.one} decide sus permisos.
        </p>
        {(Object.keys(SERVICE_LABELS) as (keyof typeof SERVICE_LABELS)[]).map((key) => (
          <label key={key} className="flex items-center gap-3 min-h-11">
            <input
              type="checkbox"
              checked={value.services[key]}
              onChange={(e) => set({ services: { ...value.services, [key]: e.target.checked } })}
            />
            {SERVICE_LABELS[key]}
          </label>
        ))}
        <label className="flex items-center gap-3 min-h-11">
          <input
            type="checkbox"
            checked={value.prefill}
            onChange={(e) => set({ prefill: e.target.checked })}
          />
          Yo relleno los datos iniciales del {who.one}
        </label>
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="flex flex-col gap-1">
            <label htmlFor="default-review-day">Día del seguimiento inicial</label>
            <Select
              id="default-review-day"
              className="form-input min-h-11"
              value={value.review.day}
              onChange={(e) => review({ day: Number(e.target.value) })}
            >
              {REVIEW_DAYS.map((day, index) => (
                <option key={day} value={index + 1}>
                  {day}
                </option>
              ))}
            </Select>
          </div>
          <label className="flex flex-col gap-1">
            Hora del seguimiento inicial
            <Select
              className="form-input min-h-11"
              value={value.review.time.slice(0, 5)}
              onChange={(e) => review({ time: e.target.value })}
            >
              {[...new Set([value.review.time.slice(0, 5), ...DAY_TIMES])].sort().map((time) => (
                <option key={time} value={time}>
                  {time}
                </option>
              ))}
            </Select>
          </label>
        </div>
        <label className="flex flex-col gap-1">
          Zona horaria de los seguimientos
          <Select
            className="form-input min-h-11"
            value={value.review.timeZone}
            onChange={(e) => review({ timeZone: e.target.value })}
          >
            {[
              ...TIME_ZONES,
              ...(TIME_ZONES.some((zone) => zone.value === value.review.timeZone)
                ? []
                : [{ value: value.review.timeZone, label: timeZoneLabel(value.review.timeZone) }]),
            ].map((zone) => (
              <option key={zone.value} value={zone.value}>
                {zone.label}
              </option>
            ))}
          </Select>
        </label>
        <p className="coach-description">
          La agenda se fija al crear la invitación. Estos cambios no modifican invitaciones enviadas
          ni {who.many} actuales. Podrás ajustar cada agenda en la ficha del {who.one}.
        </p>
      </fieldset>

      <fieldset
        className="flex flex-col gap-3"
        aria-label={TITLES.pautar}
        hidden={section !== 'pautar'}
        disabled={save.isPending}
      >
        <p className="coach-description">
          Se aplica a todos los ejercicios que pautes, para no elegirlo en cada uno. Un {who.one}{' '}
          concreto puede tener otro método de esfuerzo desde su ficha.
        </p>
        <div className="grid gap-4 sm:grid-cols-2">
          <label className="flex flex-col gap-1">
            Objetivo de esfuerzo
            <Select
              className="form-input min-h-11"
              value={value.effortMethod ?? 'RIR'}
              onChange={(e) =>
                set({ effortMethod: e.target.value as ProfessionalSettings['effortMethod'] })
              }
            >
              <option value="RIR">RIR (repeticiones en reserva)</option>
              <option value="RPE">RPE (esfuerzo percibido)</option>
              <option value="NONE">No pauto esfuerzo</option>
            </Select>
          </label>
          <label className="flex flex-col gap-1">
            Carga con mancuernas
            <Select
              className="form-input min-h-11"
              value={value.dumbbellLoad ?? 'EACH'}
              onChange={(e) =>
                set({ dumbbellLoad: e.target.value as ProfessionalSettings['dumbbellLoad'] })
              }
            >
              <option value="EACH">Peso de cada mancuerna</option>
              <option value="TOTAL">Suma de las dos</option>
            </Select>
          </label>
        </div>
        <p className="coach-description">En barra, máquina y polea la carga es siempre el total.</p>
        <label className="flex items-start gap-3 min-h-10 cursor-pointer">
          <input
            type="checkbox"
            className="mt-1"
            checked={!!value.repeatWeeks}
            onChange={(e) => set({ repeatWeeks: e.target.checked })}
          />
          <span>
            Repetir la semana sola cada viernes, a todos
            <small className="block coach-description">
              Si el viernes no has preparado la semana siguiente de un {who.one}, se le copia la
              actual y se publica. Puedes quitárselo a uno concreto desde su ficha.
            </small>
          </span>
        </label>
      </fieldset>

      {draft.notice && (
        <p role="status" className="coach-description">
          {draft.notice}
        </p>
      )}
      {stale && (
        <p role="alert">
          Hay una versión más reciente. Conservamos tu borrador para que puedas copiarlo antes de
          descartarlo.
        </p>
      )}
      {error && (
        <div role="alert">
          <p>{error}</p>
          <button type="button" className="btn btn-secondary mt-2" onClick={reload}>
            Consultar versión guardada
          </button>
        </div>
      )}
      <div className="flex flex-wrap gap-3">
        <button
          className="btn btn-primary"
          type="submit"
          disabled={
            save.isPending ||
            stale ||
            !draft.dirty ||
            !value.displayName.trim() ||
            !value.review.time ||
            !value.review.timeZone.trim() ||
            !Object.values(value.services).some(Boolean)
          }
        >
          {save.isPending ? 'Guardando…' : 'Guardar cambios'}
        </button>
        {draft.dirty && (
          <button
            type="button"
            className="btn btn-secondary"
            disabled={save.isPending}
            onClick={async () => {
              if (
                await confirmAction({
                  title: 'Descartar borrador',
                  description: '¿Descartar este borrador y recuperar los ajustes guardados?',
                  confirmLabel: 'Descartar borrador',
                  destructive: true,
                })
              ) {
                draft.clear();
                setError(null);
              }
            }}
          >
            Descartar borrador
          </button>
        )}
      </div>
    </form>
  );
}
