import { useEffect, useRef, useState } from 'react';
import { isAxiosError } from 'axios';
import { Link, useNavigate } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import { ArrowRight, Search, TriangleAlert, X } from 'lucide-react';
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
import { athleteParts, clientHref } from '@/lib/coach/workspace';
import { matchesText } from '@/utils/searchHelper';
import { who } from '@/lib/coach/who';
import { isUnavailable } from '@/lib/workout/api';
import '@/styles/coach-library.css';
import { QueryErrorNotice } from '../QueryErrorNotice';
import { ClientAvatar } from './ClientAvatar';
import { avoidedIn } from '@/lib/coach/setup';

export interface Applying {
  /** `version`, only from a screen that shows the template: the one in front of the coach. */
  row: { id: string; name: string; version?: string | number | null };
  kind: 'training' | 'nutrition';
}

/** What applying does to one athlete: first what would happen, then what did. */
interface Plan {
  /** What the template brings that this athlete should not do. */
  avoided?: string[];
  text: string;
  /** Missing when it cannot be given to them; `text` says why. */
  publish?: () => Promise<unknown>;
  done?: string;
  ok?: boolean;
  /** Something changed since it was looked at: it is looked at again before publishing. */
  stale?: boolean;
  /** The Mondays it could start, the chosen one and how to choose another. */
  start?: string;
  starts?: string[];
  from?: (start: string) => Plan;
}

export function ApplyDialog({ applying, onClose }: { applying: Applying; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  const cache = useQueryClient();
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
    .filter((c) =>
      training
        ? athleteParts(c).training && c.permissions.editTraining
        : athleteParts(c).nutrition && c.permissions.editNutrition,
    )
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
  /** The template as it was looked at, to say when what would be published is no longer that. */
  const [name, setName] = useState(applying.row.name);
  const seen = useRef<string | number | null>(applying.row.version ?? null);
  const [changed, setChanged] = useState(false);
  const lookedAt = (version: string | number | null, title: string) => {
    const other = seen.current !== null && seen.current !== version;
    setChanged(other);
    // The editor behind shows the one from before: «Verla» has to find the new one there.
    if (other)
      void cache.invalidateQueries({
        queryKey: ['coach', training ? 'programs' : 'nutrition-templates', applying.row.id],
      });
    seen.current = version;
    setName(title);
  };
  const prepare = async (linkIds = chosen) => {
    setBusy(true);
    setFailed(null);
    try {
      const planFor = training ? await trainingPlans() : await nutritionPlans();
      const found = await Promise.all(
        linkIds.map(async (linkId) => {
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
          const stale = isAxiosError(e) && e.response?.status === 409;
          const text = stale ? 'Ha cambiado: revísalo' : apiErrorMessage(e, 'No se pudo publicar');
          return [linkId, { ...plan, ok: false, stale, text }];
        }
      }),
    );
    setPlans(Object.fromEntries(results));
    setBusy(false);
    // Gone to another screen meanwhile, this list no longer says who is left.
    const missed = new Set(results.filter(([, plan]) => plan.ok === false).map(([id]) => id));
    if (!ref.current && missed.size)
      toast.error(
        `«${name}», sin publicar: ${allowed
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
    lookedAt(program.updatedAt ?? null, program.name);
    setEmpty(emptyWeeks(program));
    return async (linkId: string): Promise<Plan> => {
      const starts = await startsFor(linkId, program);
      if (!starts) return { text: 'Faltan sus máximos' };
      const avoided = avoidedIn(
        program,
        clients.data?.find((c) => c.linkId === linkId)?.notes?.avoidedExercises,
      );
      const from = (start: string): Plan => ({
        avoided,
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
    lookedAt(template.data.version, template.data.name);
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
  const stale = Object.values(plans ?? {}).some((plan) => plan.stale);
  /** Those left out, with what they would get now: nothing is published until it has been seen. */
  const lookAgain = async () => {
    const left = Object.entries(plans ?? {}).flatMap(([id, plan]) => (plan.publish ? [id] : []));
    setChosen(left);
    await prepare(left);
  };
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
  // Closed by the dialog itself, the focus goes back to the button that opened it.
  const close = () => {
    if (ref.current?.open && typeof ref.current.close === 'function') ref.current.close();
    else onClose();
  };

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
        if (e.target === ref.current && !publishing) close();
      }}
    >
      <header>
        <h2 id="coach-library-apply-title">Aplicar «{name}»</h2>
        <button
          type="button"
          className="coach-library-close"
          aria-label="Cerrar"
          disabled={publishing}
          onClick={close}
        >
          <X size={18} aria-hidden />
        </button>
      </header>
      {clients.isLoading ? (
        <p role="status" className="state-loading">
          Cargando {who.many}…
        </p>
      ) : !clients.isError && isUnavailable(clients) ? (
        <QueryErrorNotice retry={() => void clients.refetch()} pending={clients.isFetching} />
      ) : clients.isError ? (
        <p role="alert">No se pudieron cargar tus {who.many}. Cierra y vuelve a intentarlo.</p>
      ) : allowed.length === 0 ? (
        <p className="coach-library-empty">
          {training
            ? `Ningún ${who.one} tiene contigo entrenamiento y permiso para pautárselo.`
            : `Ningún ${who.one} tiene contigo nutrición y permiso para pautársela.`}
        </p>
      ) : plans ? (
        <>
          {!published && changed && (
            <p role="status" className="coach-library-warn">
              La plantilla ha cambiado: se publicará como está ahora.{' '}
              <Link
                to={`/entrenador/${training ? 'programas' : 'pautas'}/${encodeURIComponent(applying.row.id)}`}
                onClick={close}
              >
                Verla
              </Link>
            </p>
          )}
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
                  <span className="min-w-0 flex-1">
                    {personName(c.client)}
                    {!!plans[c.linkId].avoided?.length && (
                      <span className="coach-library-vetoed">
                        <TriangleAlert size={13} aria-hidden /> Vetado:{' '}
                        {plans[c.linkId].avoided!.join(', ')}
                      </span>
                    )}
                  </span>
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
          {failed && <p role="alert">{failed}</p>}
          <footer>
            {published ? (
              <>
                <button
                  type="button"
                  className={`btn ${ready > 0 ? 'btn-secondary' : 'btn-primary'}`}
                  disabled={busy}
                  onClick={close}
                >
                  {ready > 0 ? 'Cerrar' : 'Listo'}
                </button>
                {ready > 0 && (
                  <button
                    type="button"
                    className="btn btn-primary"
                    disabled={busy}
                    onClick={() => void (stale ? lookAgain() : publishAll())}
                  >
                    {busy ? 'Un momento…' : stale ? `Revisar ${ready}` : `Reintentar con ${ready}`}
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
