import { Select } from '@/components/ui/select';
import { useClientStatus } from '../lib/coach/clientStatus';
import { useShowsTraining } from '@/lib/coach/terms';
import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { ArrowRight, Plus, Search, Star, X } from 'lucide-react';
import toast from 'react-hot-toast';
import { useQueryClient } from '@tanstack/react-query';
import api from '../api/client';
import { assignTo, publishNutrition, startsFor } from '../lib/coach/assignMany';
import { CoachPageHeader, CoachWorkspace } from '../components/coach/CoachWorkspace';
import { apiErrorMessage, personName, useCoachClients } from '../lib/coach/api';
import { ClientAvatar } from '../components/coach/ClientAvatar';
import {
  useCoachPrograms,
  useDeleteProgram,
  useDuplicateProgram,
  type Program,
  type ProgramSummary,
} from '../lib/coach/coachPrograms';
import {
  defaultItem,
  programCategory,
  useLibraryItems,
  useSaveLibraryItem,
  type LibraryItem,
} from '../lib/coach/library';
import {
  useDeleteNutritionTemplate,
  useNutritionTemplates,
  type NutritionTemplate,
} from '../lib/coach/nutritionTemplates';
import type { NutritionPlan } from '../lib/coach/nutritionPlan';
import { shortDate } from '../lib/coach/home';
import { useCoachRecipes, useDeleteRecipe, type CoachRecipe } from '../lib/coach/coachRecipes';
import { PlanMealMenu } from '../components/coach/PlanMealMenu';
import { LibraryItemFields } from '../components/coach/LibraryItemFields';
import { confirmAction } from '../lib/confirmation';
import { clientHref, searchName } from '../lib/coach/workspace';
import { formatNumber } from '../utils/formatNumber';
import '../styles/coach-library.css';
import { who } from '@/lib/coach/who';
import { useScrollEdges } from '../hooks/use-scroll-edges';

const TABS = [
  {
    id: 'sesiones',
    label: 'Sesiones',
    create: 'Nueva sesión',
    to: '/entrenador/programas/nuevo?tipo=sesion',
  },
  {
    id: 'semanas',
    label: 'Semanas',
    create: 'Nueva semana',
    to: '/entrenador/programas/nuevo?tipo=semana',
  },
  {
    id: 'programas',
    label: 'Bloques',
    create: 'Nuevo bloque',
    to: '/entrenador/programas/nuevo',
  },
  { id: 'nutricion', label: 'Nutrición', create: 'Nueva pauta', to: '/entrenador/pautas/nueva' },
  { id: 'recetas', label: 'Recetas', create: 'Nueva receta', to: '/entrenador/recetas?nueva=1' },
] as const;
type TabId = (typeof TABS)[number]['id'];

const EMPTY: Record<TabId, string> = {
  sesiones: 'Aún no has guardado ninguna sesión suelta.',
  semanas: 'Aún no has guardado ninguna semana.',
  programas: 'Aún no has guardado ningún bloque.',
  nutricion: 'Aún no has guardado ninguna pauta de nutrición.',
  recetas: 'Aún no has guardado ninguna receta.',
};

interface Row {
  id: string;
  name: string;
  to: string;
  meta: string;
  /** Extra text the search looks into, besides the name. */
  words?: string;
  draft?: boolean;
  program?: ProgramSummary;
  apply?: 'training' | 'nutrition';
  remove: () => void;
}
interface Applying {
  row: Row;
  kind: 'training' | 'nutrition';
}

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

function programMeta(program: ProgramSummary, tab: TabId, item?: LibraryItem) {
  const days = plural(program.dayCount, 'sesión', 'sesiones');
  const size =
    tab === 'sesiones'
      ? ''
      : tab === 'semanas'
        ? days
        : `${plural(program.weeks, 'semana', 'semanas')} · ${days}`;
  return [
    size,
    // A week or a block lasts weeks: the minutes are each session's.
    item?.minutes ? `${item.minutes} min${tab === 'sesiones' ? '' : ' por sesión'}` : '',
    item?.equipment ?? '',
    ...(item?.tags ?? []).map((tag) => `#${tag}`),
  ]
    .filter(Boolean)
    .join('\u00a0· ');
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

function ApplyDialog({ applying, onClose }: { applying: Applying; onClose: () => void }) {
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

  const found = allowed.filter((c) =>
    searchName(personName(c.client)).includes(searchName(search.trim())),
  );

  const [chosen, setChosen] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  /** What each one would get, looked at before anything is published; null while still choosing. */
  const [plans, setPlans] = useState<Record<string, Plan> | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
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
          return [linkId, { ok: false, text: apiErrorMessage(e, 'No se pudo publicar') }];
        }
      }),
    );
    setPlans(Object.fromEntries(results));
    setBusy(false);
    void cache.invalidateQueries({ queryKey: ['coach'] });
  };
  const trainingPlans = async () => {
    const { data: program } = await api.get<Program>(
      `/coach/programs/${encodeURIComponent(applying.row.id)}`,
    );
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
  const published = Object.values(plans ?? {}).some((plan) => plan.ok !== undefined);

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog || dialog.open) return;
    if (typeof dialog.showModal === 'function') dialog.showModal();
    else dialog.setAttribute('open', '');
  }, []);

  return (
    <dialog
      ref={ref}
      className="coach-library-dialog"
      aria-labelledby="coach-library-apply-title"
      onClose={onClose}
      onClick={(e) => {
        if (e.target === ref.current) onClose();
      }}
    >
      <header>
        <h2 id="coach-library-apply-title">Aplicar «{applying.row.name}»</h2>
        <button type="button" className="coach-library-close" aria-label="Cerrar" onClick={onClose}>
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
                          Desde el {shortDate(start)}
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
              <button type="button" className="btn btn-primary" onClick={onClose}>
                Listo
              </button>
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
                {allowed.length > 1 && (
                  <input
                    type="checkbox"
                    aria-label={`Elegir a ${personName(c.client)}`}
                    disabled={busy}
                    checked={chosen.includes(c.linkId)}
                    onChange={(e) =>
                      setChosen((all) =>
                        e.target.checked ? [...all, c.linkId] : all.filter((id) => id !== c.linkId),
                      )
                    }
                  />
                )}
                <button
                  type="button"
                  onClick={() =>
                    navigate(
                      training
                        ? `${clientHref(c.linkId, 'entrenamiento')}&programa=${encodeURIComponent(applying.row.id)}`
                        : `${clientHref(c.linkId, 'pauta')}&pauta=${encodeURIComponent(applying.row.id)}`,
                    )
                  }
                >
                  <ClientAvatar client={c.client} />
                  <span className="min-w-0 flex-1 text-left">{personName(c.client)}</span>
                  {needs(c.linkId) && <small>{training ? 'Sin preparar' : 'Sin pauta'}</small>}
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

export default function CoachPlanningPage() {
  const [params, setParams] = useSearchParams();
  // A nutrition coach opens the library on what they use: plans and recipes.
  const tabsRef = useRef<HTMLDivElement>(null);
  useScrollEdges(tabsRef);
  const home: TabId = useShowsTraining() ? 'sesiones' : 'nutricion';
  // A dietitian's library holds diets and recipes only: no empty training shelves.
  const tabs = home === 'nutricion' ? TABS.slice(3) : TABS;
  const tab: TabId = tabs.find((t) => t.id === params.get('pestana'))?.id ?? home;
  const current = TABS.find((t) => t.id === tab)!;
  const training = tab === 'sesiones' || tab === 'semanas' || tab === 'programas';
  const [search, setSearch] = useState('');
  const [favorites, setFavorites] = useState(false);
  const [organizing, setOrganizing] = useState<string | null>(null);
  const [applying, setApplying] = useState<Applying | null>(null);
  const programs = useCoachPrograms();
  const items = useLibraryItems();
  const templates = useNutritionTemplates();
  const recipes = useCoachRecipes();
  const duplicate = useDuplicateProgram();
  const saveItem = useSaveLibraryItem();
  const removeProgram = useDeleteProgram();
  const removeTemplate = useDeleteNutritionTemplate();
  const removeRecipe = useDeleteRecipe();
  const removing = removeProgram.isPending || removeTemplate.isPending || removeRecipe.isPending;
  const failed = { onError: (e: unknown) => toast.error(apiErrorMessage(e, 'No se pudo borrar')) };

  const itemFor = (id: string) => items.data?.find((i) => i.type === 'PROGRAM' && i.id === id);
  const itemOf = (program: ProgramSummary): LibraryItem => ({
    ...defaultItem('PROGRAM', program.id),
    category: programCategory(program),
    ...itemFor(program.id),
  });
  const tabOf = (program: ProgramSummary): TabId => {
    const saved = itemFor(program.id)?.category;
    const category = saved && saved !== 'EXERCISE' ? saved : programCategory(program);
    return category === 'SESSION' ? 'sesiones' : category === 'WEEK' ? 'semanas' : 'programas';
  };
  const confirmed = async (title: string, description: string, confirmLabel: string) =>
    confirmAction({ title, description, confirmLabel, destructive: true });
  const programRows = (id: TabId): Row[] =>
    (programs.data ?? [])
      .filter((p) => tabOf(p) === id)
      .map((p) => {
        const item = itemFor(p.id);
        return {
          id: p.id,
          name: p.name,
          to: `/entrenador/programas/${p.id}`,
          meta: programMeta(p, id, item),
          words: [...(item?.tags ?? []), item?.equipment ?? ''].join(' '),
          draft: p.status === 'DRAFT',
          program: p,
          apply: p.status === 'DRAFT' ? undefined : 'training',
          remove: async () => {
            if (
              await confirmed(
                'Borrar de la biblioteca',
                `¿Borrar «${p.name}» de la biblioteca? Los ${who.many} conservan sus copias. No se puede deshacer.`,
                'Borrar',
              )
            )
              removeProgram.mutate(p.id, failed);
          },
        };
      });
  const rowsByTab: Record<TabId, Row[]> = {
    sesiones: programRows('sesiones'),
    semanas: programRows('semanas'),
    programas: programRows('programas'),
    nutricion: (templates.data ?? []).map((t) => ({
      id: t.id,
      name: t.name,
      to: `/entrenador/pautas/${encodeURIComponent(t.id)}`,
      meta: `${formatNumber(t.trainingKcal)} kcal entreno · ${formatNumber(t.restKcal)} kcal descanso`,
      apply: 'nutrition',
      remove: async () => {
        if (
          await confirmed(
            'Borrar pauta de la biblioteca',
            `¿Borrar «${t.name}» de la biblioteca? Las pautas de tus ${who.many} se conservarán.`,
            'Borrar pauta',
          )
        )
          removeTemplate.mutate(t, {
            onError: (e) => {
              toast.error(apiErrorMessage(e, 'No se pudo borrar la pauta.'));
              void templates.refetch();
            },
          });
      },
    })),
    recetas: (recipes.data ?? []).map((r) => ({
      id: r.id,
      name: r.name,
      to: `/entrenador/recetas?editar=${encodeURIComponent(r.id)}`,
      meta: `${formatNumber(r.kcal)} kcal · P ${formatNumber(r.protein, 1)} · H ${formatNumber(r.carbs, 1)} · G ${formatNumber(r.fat, 1)} g por ración`,
      remove: async () => {
        if (
          await confirmed(
            'Borrar receta',
            `¿Borrar «${r.name}»? No se puede deshacer.`,
            'Borrar receta',
          )
        )
          removeRecipe.mutate(r.id, failed);
      },
    })),
  };
  const query = tab === 'nutricion' ? templates : tab === 'recetas' ? recipes : programs;
  const term = search.trim().toLocaleLowerCase('es');
  // The favourites lead, each group in its own order: the ones a coach uses most are at hand.
  const rows = rowsByTab[tab]
    .filter(
      (r) =>
        `${r.name} ${r.words ?? ''}`.toLocaleLowerCase('es').includes(term) &&
        (!training || !favorites || itemFor(r.id)?.favorite),
    )
    .sort(
      (a, b) =>
        Number(!!training && !!itemFor(b.id)?.favorite) -
        Number(!!training && !!itemFor(a.id)?.favorite),
    );

  const select = (id: TabId) => {
    const next = new URLSearchParams(params);
    setSearch('');
    setOrganizing(null);
    if (id === home) next.delete('pestana');
    else next.set('pestana', id);
    setParams(next, { replace: true });
  };

  const copy = (row: Row) =>
    duplicate.mutate(row.id, {
      onSuccess: (made) => {
        // The copy stays where its original is filed, not where its size would put it.
        const source = itemFor(row.id);
        if (source && made.id)
          saveItem.mutate({ ...source, id: made.id, favorite: false, lastUsed: null });
        toast.success(`Copia creada como borrador: «${made.name}»`);
      },
      onError: (e) => toast.error(apiErrorMessage(e, 'No se pudo duplicar')),
    });

  return (
    <CoachWorkspace>
      <CoachPageHeader title="Biblioteca">
        <Link className="btn btn-primary" to={current.to}>
          <Plus size={16} aria-hidden /> {current.create}
        </Link>
      </CoachPageHeader>
      <div ref={tabsRef} className="coach-library-tabs" role="tablist" aria-label="Tipo de recurso">
        {tabs.map((t) => (
          <button
            key={t.id}
            type="button"
            role="tab"
            id={`biblioteca-tab-${t.id}`}
            aria-selected={t.id === tab}
            aria-controls="biblioteca-panel"
            tabIndex={t.id === tab ? 0 : -1}
            onClick={() => select(t.id)}
            onKeyDown={(e) => {
              if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
              const index = tabs.findIndex((x) => x.id === t.id);
              const next =
                tabs[(index + (e.key === 'ArrowRight' ? 1 : -1) + tabs.length) % tabs.length];
              select(next.id);
              document.getElementById(`biblioteca-tab-${next.id}`)?.focus();
            }}
          >
            {t.label}
            <span>{rowsByTab[t.id].length}</span>
          </button>
        ))}
      </div>
      <div
        id="biblioteca-panel"
        role="tabpanel"
        aria-labelledby={`biblioteca-tab-${tab}`}
        className="coach-library-panel"
      >
        <div className="coach-library-tools" data-tour="library-filters">
          <label className="coach-search">
            <Search size={18} aria-hidden />
            <span className="sr-only">Buscar en {current.label.toLowerCase()}</span>
            <input
              type="search"
              placeholder={
                training ? 'Buscar por nombre, etiqueta o material' : 'Buscar por nombre'
              }
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </label>
          {training && (
            <button
              type="button"
              className="coach-chip"
              aria-pressed={favorites}
              onClick={() => setFavorites(!favorites)}
            >
              <Star size={14} fill={favorites ? 'currentColor' : 'none'} aria-hidden /> Favoritos
            </button>
          )}
        </div>
        {query.isLoading ? (
          <p role="status" className="coach-library-empty">
            Cargando…
          </p>
        ) : query.isError ? (
          <p role="alert" className="coach-library-empty">
            No se pudo cargar esta lista.{' '}
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => void query.refetch()}
            >
              Reintentar
            </button>
          </p>
        ) : rows.length === 0 ? (
          <div className="coach-library-empty">
            <p>
              {term
                ? `Nada coincide con «${search.trim()}».`
                : training && favorites
                  ? 'Aún no has marcado ningún favorito aquí.'
                  : EMPTY[tab]}
            </p>
          </div>
        ) : (
          <ul className="coach-library-list" data-tab={tab}>
            {rows.map((row) => (
              <li key={row.id}>
                {row.program && (
                  <button
                    type="button"
                    className="coach-library-icon coach-library-star"
                    aria-label={`Favorito: ${row.name}`}
                    aria-pressed={itemFor(row.id)?.favorite ?? false}
                    disabled={saveItem.isPending || !items.isSuccess}
                    onClick={() => {
                      const item = itemOf(row.program!);
                      saveItem.mutate(
                        { ...item, favorite: !item.favorite },
                        {
                          onError: (e) =>
                            toast.error(apiErrorMessage(e, 'No se pudo guardar el favorito')),
                        },
                      );
                    }}
                  >
                    <Star
                      size={17}
                      fill={itemFor(row.id)?.favorite ? 'currentColor' : 'none'}
                      aria-hidden
                    />
                  </button>
                )}
                <Link to={row.to} className="coach-library-name">
                  <strong>{row.name}</strong>
                  <small>
                    {row.draft && <em>Borrador</em>}
                    {row.draft && row.meta ? ' · ' : ''}
                    {row.meta}
                  </small>
                </Link>
                <div className="coach-library-actions">
                  {row.apply && (
                    <button
                      type="button"
                      className="coach-library-apply"
                      aria-label={`Aplicar ${row.name} a un ${who.one}`}
                      onClick={() => setApplying({ row, kind: row.apply! })}
                    >
                      Aplicar a…
                    </button>
                  )}
                  {/* Named, behind one button: three bare icons on every row were a guess each. */}
                  <PlanMealMenu
                    label={`Más acciones de ${row.name}`}
                    actions={[
                      ...(row.program
                        ? ([
                            {
                              label: 'Etiquetas y material',
                              aria: `Clasificar ${row.name}`,
                              icon: 'tag',
                              disabled: !items.isSuccess,
                              run: () => setOrganizing(organizing === row.id ? null : row.id),
                            },
                            {
                              label: 'Duplicar',
                              aria: `Duplicar ${row.name}`,
                              icon: 'copy',
                              disabled: duplicate.isPending,
                              run: () => copy(row),
                            },
                          ] as const)
                        : []),
                      {
                        label: 'Borrar',
                        aria: `Borrar ${row.name}`,
                        icon: 'remove',
                        disabled: removing,
                        run: row.remove,
                      },
                    ]}
                  />
                </div>
                {row.program && organizing === row.id && (
                  <LibraryItemFields
                    key={JSON.stringify(itemFor(row.id))}
                    item={itemOf(row.program)}
                    onDone={() => setOrganizing(null)}
                  />
                )}
              </li>
            ))}
          </ul>
        )}
      </div>
      {applying && <ApplyDialog applying={applying} onClose={() => setApplying(null)} />}
    </CoachWorkspace>
  );
}
