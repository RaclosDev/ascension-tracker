import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import { ArrowRight, Search, X } from 'lucide-react';
import api from '@/api/client';
import { Select } from '@/components/ui/select';
import { apiErrorMessage, personName, useCoachClients } from '@/lib/coach/api';
import { assignTo, publishNutrition, startsFor } from '@/lib/coach/assignMany';
import { useClientStatus } from '@/lib/coach/clientStatus';
import type { Program } from '@/lib/coach/coachPrograms';
import type { CoachRecipe } from '@/lib/coach/coachRecipes';
import { emptyWeeks } from '@/lib/coach/emptyWeeks';
import { shortDate } from '@/lib/coach/home';
import type { NutritionPlan } from '@/lib/coach/nutritionPlan';
import type { NutritionTemplate } from '@/lib/coach/nutritionTemplates';
import { clientHref } from '@/lib/coach/workspace';
import { matchesText } from '@/utils/searchHelper';
import { who } from '@/lib/coach/who';
import '@/styles/coach-library.css';
import { ClientAvatar } from './ClientAvatar';

export interface Applying {
  row: { id: string; name: string };
  kind: 'training' | 'nutrition';
}

/** What applying does to one athlete: first what would happen, then what did. */
interface Plan {
  text: string;
  /** Missing when it cannot be given to them; `text` says why. */
  publish?: () => Promise<unknown>;
  done?: string;
  ok?: boolean;
  /** The Mondays it could start, the chosen one and how to choose another. */
  start?: string;
  starts?: string[];
  from?: (start: string) => Plan;
}

export function ApplyDialog({ applying, onClose }: { applying: Applying; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  const navigate = useNavigate();
  const clients = useCoachClients(true);
  const training = applying.kind === 'training';
  const [search, setSearch] = useState('');
  // Who is waiting for one, first: a week not prepared, or no plan at all.
  const status = useClientStatus(true);
  const statusOf = (linkId: string) => status.data?.find((row) => row.linkId === linkId);
  const needs = (linkId: string) =>
    training
      ? statusOf(linkId)?.nextWeekStatus === 'MISSING'
      : !!statusOf(linkId)?.signals.some((signal) => signal.reason === 'NO_NUTRITION_PLAN');
  const allowed = (clients.data ?? [])
    .filter((c) => (training ? c.permissions.editTraining : c.permissions.editNutrition))
    .sort(
      (a, b) =>
        Number(!needs(a.linkId)) - Number(!needs(b.linkId)) ||
        personName(a.client).localeCompare(personName(b.client), 'es'),
    );

  const found = allowed.filter((c) => matchesText(personName(c.client), search));

  const [chosen, setChosen] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  /** What each one would get, looked at before anything is published; null while still choosing. */
  const [plans, setPlans] = useState<Record<string, Plan> | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  /** Weeks of the block without a session: published all the same, but never by surprise. */
  const [empty, setEmpty] = useState<string | null>(null);
  const cache = useQueryClient();
  const prepare = async () => {
    setBusy(true);
    setFailed(null);
    try {
      const planFor = training ? await trainingPlans() : await nutritionPlans();
      const found = await Promise.all(
        chosen.map(async (linkId) => {
          try {
            return [linkId, await planFor(linkId)] as const;
          } catch (e) {
            return [linkId, { text: apiErrorMessage(e, 'No se pudo consultar') }] as const;
          }
        }),
      );
      setPlans(Object.fromEntries(found));
    } catch (e) {
      setFailed(apiErrorMessage(e, 'No se pudo cargar la plantilla'));
    } finally {
      setBusy(false);
    }
  };
  const publishAll = async () => {
    if (!plans) return;
    setBusy(true);
    const results = await Promise.all(
      Object.entries(plans).map(async ([linkId, plan]): Promise<[string, Plan]> => {
        if (!plan.publish) return [linkId, plan];
        try {
          await plan.publish();
          return [linkId, { ok: true, text: plan.done ?? plan.text }];
        } catch (e) {
          // It keeps how to publish it, to try again with these alone.
          return [linkId, { ...plan, ok: false, text: apiErrorMessage(e, 'No se pudo publicar') }];
        }
      }),
    );
    setPlans(Object.fromEntries(results));
    setBusy(false);
    // Gone to another screen meanwhile, this list no longer says who is left.
    const missed = new Set(results.filter(([, plan]) => plan.ok === false).map(([id]) => id));
    if (!ref.current && missed.size)
      toast.error(
        `«${applying.row.name}», sin publicar: ${allowed
          .filter((c) => missed.has(c.linkId))
          .map((c) => personName(c.client))
          .join(', ')}`,
      );
    void cache.invalidateQueries({ queryKey: ['coach'] });
  };
  const trainingPlans = async () => {
    const { data: program } = await api.get<Program>(
      `/coach/programs/${encodeURIComponent(applying.row.id)}`,
    );
    setEmpty(emptyWeeks(program));
    return async (linkId: string): Promise<Plan> => {
      const starts = await startsFor(linkId, program);
      if (!starts) return { text: 'Faltan sus máximos' };
      const from = (start: string): Plan => ({
        text: `Desde el ${shortDate(start)}`,
        done: `Publicada · desde el ${shortDate(start)}`,
        publish: () => assignTo(linkId, program, start),
        start,
        starts,
        from,
      });
      return from(starts[0]);
    };
  };
  const nutritionPlans = async () => {
    const [template, recipes] = await Promise.all([
      api.get<NutritionTemplate>(
        `/coach/nutrition-templates/${encodeURIComponent(applying.row.id)}`,
      ),
      api.get<CoachRecipe[]>('/coach/recipes'),
    ]);
    return async (linkId: string): Promise<Plan> => {
      const { data } = await api.get<NutritionPlan | ''>(
        `/coach/clients/${encodeURIComponent(linkId)}/nutrition-plan`,
      );
      return {
        text: data
          ? `Sustituye la del ${shortDate(data.createdAt.slice(0, 10))}`
          : 'Su primera pauta',
        done: 'Publicada',
        publish: () =>
          publishNutrition(linkId, template.data.content, recipes.data, data ? data.id : null),
      };
    };
  };
  const ready = Object.values(plans ?? {}).filter((plan) => plan.publish).length;
  // The Mondays that are free for all of them, to start together with one choice.
  const dated = Object.values(plans ?? {}).filter((plan) => plan.starts);
  const together =
    dated.length > 1
      ? dated[0].starts!.filter((start) => dated.every((plan) => plan.starts!.includes(start)))
      : [];
  const same = dated.every((plan) => plan.start === dated[0].start) ? (dated[0]?.start ?? '') : '';
  const published = Object.values(plans ?? {}).some((plan) => plan.ok !== undefined);

  /** Closed now, who was left without it would never be seen. */
  const publishing = busy && !!plans;

  const show = () => {
    const dialog = ref.current;
    if (!dialog || dialog.open) return;
    if (typeof dialog.showModal === 'function') dialog.showModal();
    else dialog.setAttribute('open', '');
  };
  useEffect(show, []);

  return (
    <dialog
      ref={ref}
      className="coach-library-dialog"
      aria-labelledby="coach-library-apply-title"
      onCancel={(e) => {
        if (publishing) e.preventDefault();
      }}
      // A second Escape closes it whatever `cancel` says.
      onClose={() => (publishing ? show() : onClose())}
      onClick={(e) => {
        if (e.target === ref.current && !publishing) onClose();
      }}
    >
      <header>
        <h2 id="coach-library-apply-title">Aplicar «{applying.row.name}»</h2>
        <button
          type="button"
          className="coach-library-close"
          aria-label="Cerrar"
          disabled={publishing}
          onClick={onClose}
        >
          <X size={18} aria-hidden />
        </button>
      </header>
      {clients.isLoading ? (
        <p role="status" className="state-loading">
          Cargando {who.many}…
        </p>
      ) : clients.isError ? (
        <p role="alert">No se pudieron cargar tus {who.many}. Cierra y vuelve a intentarlo.</p>
      ) : allowed.length === 0 ? (
        <p className="coach-library-empty">
          {training
            ? `Ningún ${who.one} te ha dado permiso para pautar su entrenamiento.`
            : `Ningún ${who.one} te ha dado permiso para pautar su nutrición.`}
        </p>
      ) : plans ? (
        <>
          {!published && empty && (
            <p role="status" className="coach-library-warn">
              {empty}
            </p>
          )}
          {!published && together.length > 0 && (
            <label className="coach-library-plan">
              <span className="min-w-0 flex-1">Todos empiezan</span>
              <Select
                className="form-input"
                aria-label="Empiezan todos"
                disabled={busy}
                value={same}
                onChange={(e) => {
                  if (!e.target.value) return;
                  setPlans(
                    Object.fromEntries(
                      Object.entries(plans).map(([id, plan]) => [
                        id,
                        plan.from ? plan.from(e.target.value) : plan,
                      ]),
                    ),
                  );
                }}
              >
                <option value="">Cada uno</option>
                {together.map((start) => (
                  <option key={start} value={start}>
                    Lun {shortDate(start)}
                  </option>
                ))}
              </Select>
            </label>
          )}
          <ul>
            {allowed
              .filter((c) => plans[c.linkId])
              .map((c) => (
                <li key={c.linkId} className="coach-library-plan">
                  <ClientAvatar client={c.client} />
                  <span className="min-w-0 flex-1">{personName(c.client)}</span>
                  {plans[c.linkId].from && plans[c.linkId].ok === undefined ? (
                    <Select
                      className="form-input"
                      aria-label={`Empieza para ${personName(c.client)}`}
                      disabled={busy}
                      value={plans[c.linkId].start ?? ''}
                      onChange={(e) =>
                        setPlans({ ...plans, [c.linkId]: plans[c.linkId].from!(e.target.value) })
                      }
                    >
                      {plans[c.linkId].starts!.map((start) => (
                        <option key={start} value={start}>
                          Lun {shortDate(start)}
                        </option>
                      ))}
                    </Select>
                  ) : (
                    <small
                      role="status"
                      data-ok={plans[c.linkId].ok ?? (plans[c.linkId].publish ? undefined : false)}
                    >
                      {plans[c.linkId].text}
                    </small>
                  )}
                </li>
              ))}
          </ul>
          <footer>
            {published ? (
              <>
                <button
                  type="button"
                  className={`btn ${ready > 0 ? 'btn-secondary' : 'btn-primary'}`}
                  disabled={busy}
                  onClick={onClose}
                >
                  {ready > 0 ? 'Cerrar' : 'Listo'}
                </button>
                {ready > 0 && (
                  <button
                    type="button"
                    className="btn btn-primary"
                    disabled={busy}
                    onClick={() => void publishAll()}
                  >
                    {busy ? 'Publicando…' : `Reintentar con ${ready}`}
                  </button>
                )}
              </>
            ) : (
              <>
                <button
                  type="button"
                  className="btn btn-secondary"
                  disabled={busy}
                  onClick={() => setPlans(null)}
                >
                  Volver
                </button>
                {ready > 0 && (
                  <button
                    type="button"
                    className="btn btn-primary"
                    disabled={busy}
                    onClick={() => void publishAll()}
                  >
                    {busy ? 'Publicando…' : `Publicar a ${ready}`}
                  </button>
                )}
              </>
            )}
          </footer>
        </>
      ) : (
        <>
          {allowed.length > 8 && (
            <label className="coach-search">
              <Search size={18} aria-hidden />
              <span className="sr-only">Buscar {who.one}</span>
              <input
                type="search"
                placeholder={`Buscar ${who.one}`}
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
            </label>
          )}
          {found.length === 0 && <p role="status">Nadie se llama así.</p>}
          {found.length > 1 && (
            <label className="coach-library-all">
              <input
                type="checkbox"
                disabled={busy}
                checked={found.every((c) => chosen.includes(c.linkId))}
                onChange={(e) => {
                  const shown = found.map((c) => c.linkId);
                  setChosen((all) => [
                    ...all.filter((id) => !shown.includes(id)),
                    ...(e.target.checked ? shown : []),
                  ]);
                }}
              />
              Todos
            </label>
          )}
          <ul>
            {found.map((c) => (
              <li key={c.linkId}>
                {/* The whole row picks; only the arrow leaves for the athlete's page. */}
                <label className="coach-library-pick">
                  <input
                    type="checkbox"
                    disabled={busy}
                    checked={chosen.includes(c.linkId)}
                    onChange={(e) =>
                      setChosen((all) =>
                        e.target.checked ? [...all, c.linkId] : all.filter((id) => id !== c.linkId),
                      )
                    }
                  />
                  <ClientAvatar client={c.client} />
                  <span className="min-w-0 flex-1">{personName(c.client)}</span>
                  {needs(c.linkId) && <small>{training ? 'Sin preparar' : 'Sin pauta'}</small>}
                </label>
                <button
                  type="button"
                  className="coach-library-open"
                  aria-label={`Abrir la ficha de ${personName(c.client)}`}
                  title="Abrir su ficha"
                  onClick={() =>
                    navigate(
                      training
                        ? `${clientHref(c.linkId, 'entrenamiento')}&programa=${encodeURIComponent(applying.row.id)}`
                        : `${clientHref(c.linkId, 'pauta')}&pauta=${encodeURIComponent(applying.row.id)}`,
                    )
                  }
                >
                  <ArrowRight size={16} aria-hidden />
                </button>
              </li>
            ))}
          </ul>
          {failed && <p role="alert">{failed}</p>}
          {chosen.length > 0 && (
            <footer>
              <button
                type="button"
                className="btn btn-primary"
                disabled={busy}
                onClick={() => void prepare()}
              >
                {busy ? 'Comprobando…' : `Continuar con ${chosen.length}`}
              </button>
            </footer>
          )}
        </>
      )}
    </dialog>
  );
}
