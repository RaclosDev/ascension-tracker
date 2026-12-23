import { useState } from 'react';
import { Link } from 'react-router-dom';
import toast from 'react-hot-toast';
import { apiErrorMessage, type CoachClient } from '../../lib/coach/api';
import {
  emptySetup,
  serviceNames,
  useSaveCoachSetup,
  type CoachSetup,
} from '../../lib/coach/setup';
import { CoachSetupFields } from './CoachSetupFields';
import { who } from '@/lib/coach/who';
import { useKept } from '@/hooks/useSessionDraft';

const PARTS = {
  all: { title: 'Servicio e incorporación', save: 'Guardar servicio', saved: 'Servicio guardado' },
  servicio: {
    title: 'Servicios acordados',
    save: 'Guardar servicios',
    saved: 'Servicios guardados',
  },
  objetivo: {
    title: 'Objetivo y disponibilidad',
    save: 'Guardar objetivo',
    saved: 'Objetivo guardado',
  },
};

const isChanges = (value: unknown): value is Partial<CoachSetup> =>
  !!value && typeof value === 'object' && !Array.isArray(value);

/** The agreement with the athlete; `part` shows one half of it, and saving always sends it whole. */
export function ClientSetupForm({
  link,
  part,
}: {
  link: CoachClient;
  part?: 'servicio' | 'objetivo';
}) {
  const saved = link.setup ?? emptySetup();
  // Only what changes is held here, so that one half never sends back an old copy of the other. Leaving the
  // section with it half written, it is still there on the way back.
  const kept = useKept(`setup:${link.linkId}`, isChanges);
  const [changes, setChanges] = useState(() => (part === 'servicio' ? null : kept.read()) ?? {});
  const value: CoachSetup = { ...saved, ...changes };
  const dirty = !link.setup || Object.keys(changes).length > 0;
  const setValue = (next: CoachSetup) => {
    const now = Object.fromEntries(
      Object.entries(next).filter(
        ([key, v]) => JSON.stringify(v) !== JSON.stringify(saved[key as keyof CoachSetup]),
      ),
    ) as Partial<CoachSetup>;
    setChanges(now);
    if (part !== 'servicio') kept.keep(Object.keys(now).length ? now : null);
  };
  const save = useSaveCoachSetup(link.linkId);
  const text = PARTS[part ?? 'all'];
  const send = (next: typeof value) =>
    save.mutate(next, {
      onSuccess: () => {
        setChanges({});
        if (part !== 'servicio') kept.keep(null);
        toast.success(text.saved);
      },
      onError: (error) => {
        if (part === 'servicio') setChanges({});
        toast.error(apiErrorMessage(error, 'No se pudo guardar el servicio'));
      },
    });
  // Switches act at once, as everywhere else; the written half keeps its button.
  const change = (next: typeof value) => {
    if (part === 'servicio' && save.isPending) return;
    setValue(next);
    if (part === 'servicio' && Object.values(next.services).some(Boolean)) send(next);
  };
  return (
    <section className="card">
      <div className="setup-head">
        <h2>{text.title}</h2>
        {part !== 'servicio' && !value.reviewed && (
          <button
            type="button"
            className="btn btn-primary"
            disabled={save.isPending || !Object.values(value.services).some(Boolean)}
            onClick={() => {
              const next = { ...value, reviewed: true };
              setValue(next);
              send(next);
            }}
          >
            Marcar como revisada
          </button>
        )}
      </div>
      {!link.setup && part !== 'servicio' && (
        <p className="coach-description mb-4">Por configurar</p>
      )}
      <form
        className="flex flex-col gap-4 mt-4"
        onSubmit={(e) => {
          e.preventDefault();
          send(value);
        }}
      >
        <CoachSetupFields value={value} onChange={change} part={part} />
        {part !== 'servicio' && value.reviewed && (
          <label className="switch-row">
            <input
              type="checkbox"
              className="switch"
              checked={value.reviewed}
              onChange={(e) => setValue({ ...value, reviewed: e.target.checked })}
            />
            Datos iniciales revisados con el {who.one}
          </label>
        )}
        {!Object.values(value.services).some(Boolean) && (
          <p role="alert">Elige al menos un servicio.</p>
        )}
        <div hidden={part === 'servicio'}>
          <button
            className="btn btn-primary"
            type="submit"
            disabled={save.isPending || !dirty || !Object.values(value.services).some(Boolean)}
          >
            {save.isPending ? 'Guardando…' : text.save}
          </button>
        </div>
      </form>
    </section>
  );
}

export function ClientSetupSummary({ link, href }: { link: CoachClient; href: string }) {
  const setup = link.setup;
  const missing = setup
    ? [
        setup.services.training && !link.permissions.training && 'entrenamiento',
        setup.services.nutrition && !link.permissions.nutrition && 'nutrición',
        setup.services.progress && !link.permissions.body && 'seguimiento corporal',
      ].filter(Boolean)
    : [];
  return (
    <section className="card mb-4">
      <h2>{setup ? 'Servicio acordado' : 'Servicio por configurar'}</h2>
      {setup ? (
        <>
          <p className="mt-2 font-semibold">{serviceNames(setup)}</p>
          {setup.goal && <p className="coach-description mt-2 whitespace-pre-wrap">{setup.goal}</p>}
          <p className="coach-description mt-2">
            {setup.reviewed
              ? 'Datos iniciales revisados.'
              : `Incorporación pendiente: revisa los datos iniciales con el ${who.one}.`}
          </p>
          {missing.length > 0 && (
            <p className="coach-description mt-2">
              Falta autorización para {missing.join(' y ')}. El {who.one} puede concederla desde sus
              ajustes.
            </p>
          )}
        </>
      ) : (
        <p className="coach-description mt-2">
          Indica qué servicios habéis acordado. Los permisos actuales se conservan.
        </p>
      )}
      <Link className="btn btn-secondary mt-4" to={href}>
        {setup ? 'Revisar incorporación' : 'Configurar servicio'}
      </Link>
    </section>
  );
}
