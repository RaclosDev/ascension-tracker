import { confirmAction } from '../../lib/confirmation';
import { useRef, useState } from 'react';
import toast from 'react-hot-toast';
import { useEditHistory } from '@/hooks/use-edit-history';
import { useSessionDraft } from '@/hooks/useSessionDraft';
import { apiErrorMessage, formatCoachDate, useCoachClient } from '@/lib/coach/api';
import { useCoachRecipes } from '@/lib/coach/coachRecipes';
import {
  isNutritionDraft,
  previewNutrition,
  nutritionDraft,
  nutritionProblem,
  nutritionRequest,
  squareNote,
  type NutritionDraft,
} from '@/lib/coach/nutritionDraft';
import {
  useCoachNutritionPlan,
  useEndNutritionPlan,
  useSetNutritionPlan,
  dayKcal,
  type NutritionPlan,
  type NutritionPlanRequest,
} from '@/lib/coach/nutritionPlan';
import { useSaveNutritionTemplate } from '@/lib/coach/nutritionTemplates';
import { formatNumber } from '../../utils/formatNumber';
import { PlanMealMenu } from './PlanMealMenu';
import { NutritionPlanFields } from './NutritionPlanFields';
import { NutritionPlanHistory } from './NutritionPlanHistory';
import { NutritionPlanBrief, NutritionPlanSummary } from './NutritionPlanSummary';
import { NutritionTemplatePicker } from './NutritionTemplatePicker';
import { who } from '@/lib/coach/who';
import { isUnavailable } from '@/lib/workout/api';
import { QueryErrorNotice } from '@/components/QueryErrorNotice';

interface ClientDraft {
  baseId: string | null;
  fields: NutritionDraft;
}
const isClientDraft = (value: unknown): value is ClientDraft =>
  typeof value === 'object' &&
  value !== null &&
  'baseId' in value &&
  (value.baseId === null || typeof value.baseId === 'string') &&
  'fields' in value &&
  isNutritionDraft(value.fields);

export function NutritionPlanSection({ linkId, canEdit }: { linkId: string; canEdit: boolean }) {
  const plan = useCoachNutritionPlan(linkId);
  if (!plan.isError && isUnavailable(plan))
    return <QueryErrorNotice retry={() => void plan.refetch()} pending />;
  if (plan.isPending)
    return (
      <p role="status" className="state-loading">
        Cargando pauta…
      </p>
    );
  if (plan.isError)
    return (
      <div role="alert" className="query-error">
        No se pudo cargar la pauta de nutrición.
        <button type="button" className="btn btn-secondary" onClick={() => void plan.refetch()}>
          Reintentar pauta
        </button>
      </div>
    );
  return (
    <div data-tour="nutrition-plan">
      {canEdit ? (
        <PlanForm
          key={`${linkId}:${plan.data?.id ?? 'none'}`}
          linkId={linkId}
          plan={plan.data ?? null}
          reload={() => void plan.refetch()}
        />
      ) : (
        <>
          {plan.data ? (
            <NutritionPlanBrief plan={plan.data} />
          ) : (
            <p className="text-sm">
              Sin pauta de nutrición. Tu {who.one} no te ha dado permiso para pautarla.
            </p>
          )}
          <NutritionPlanHistory key={linkId} linkId={linkId} />
        </>
      )}
    </div>
  );
}

const sameDraft = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

/** «Aplicar a…» arrives with ?pauta=<id>; once used, it must not reopen the library over the result. */
function forgetTemplate() {
  const url = new URL(window.location.href);
  if (!url.searchParams.has('pauta')) return;
  url.searchParams.delete('pauta');
  window.history.replaceState(window.history.state, '', url);
}

/** Keeps the plan on screen in the library, so the next athlete starts from it. */
function SaveAsTemplate({
  plan,
  onClose,
}: {
  plan: NutritionPlanRequest | null;
  onClose: () => void;
}) {
  const save = useSaveNutritionTemplate();
  const [name, setName] = useState('');
  return (
    <form
      className="plan-save-template flex flex-wrap items-center gap-2"
      onSubmit={(event) => {
        event.preventDefault();
        if (!plan || !name.trim() || save.isPending) return;
        save.mutate(
          { id: null, name: name.trim(), plan, expectedVersion: null },
          {
            onSuccess: () => {
              toast.success('Pauta guardada en tu biblioteca');
              onClose();
            },
            onError: (cause) => toast.error(apiErrorMessage(cause, 'No se pudo guardar la pauta.')),
          },
        );
      }}
    >
      <input
        className="form-input min-h-11"
        aria-label="Nombre de la pauta en la biblioteca"
        placeholder="Nombre en la biblioteca"
        maxLength={120}
        autoFocus
        value={name}
        onChange={(event) => setName(event.target.value)}
      />
      <button type="submit" className="btn btn-secondary" disabled={!name.trim() || save.isPending}>
        Guardar
      </button>
      <button type="button" className="btn btn-secondary" onClick={onClose}>
        Cancelar
      </button>
    </form>
  );
}

function PlanForm({
  linkId,
  plan,
  reload,
}: {
  linkId: string;
  plan: NutritionPlan | null;
  reload: () => void;
}) {
  // The first plan starts from the kcal agreed at sign-up, if any.
  const kcalGoal = useCoachClient(linkId).data?.setup?.kcalGoal;
  const draft = useSessionDraft(
    `nutrition:${linkId}`,
    { baseId: plan?.id ?? null, fields: nutritionDraft(plan, kcalGoal) },
    isClientDraft,
  );
  const recipes = useCoachRecipes();
  const save = useSetNutritionPlan(linkId);
  const end = useEndNutritionPlan(linkId);
  const [preview, setPreview] = useState(false);
  // A published plan reads as a summary; the editor opens on demand, on a pending draft or on a
  // template sent from the library.
  const [editing, setEditing] = useState(
    () => !plan || draft.dirty || new URLSearchParams(window.location.search).has('pauta'),
  );
  const [error, setError] = useState<string | null>(null);
  const request = nutritionRequest(draft.value.fields);
  const busy = save.isPending || end.isPending;
  const stale = draft.value.baseId !== (plan?.id ?? null);
  const knownRecipes = recipes.data ?? [];
  // Only a recipe that was chosen and no longer exists is "missing"; an empty choice is a step to do.
  const missingRecipe = draft.value.fields.meals.some(
    (meal) => meal.recipeId !== null && !knownRecipes.some((r) => r.id === meal.recipeId),
  );
  const problem = nutritionProblem(draft.value.fields);
  const ready = request !== null && !missingRecipe;
  useEditHistory({
    content: draft.value,
    version: 0,
    same: sameDraft,
    enabled: !busy && editing && !preview,
    apply: draft.setValue,
  });

  const submit = async () => {
    if (!request || !ready || stale || busy) return;
    // An «o bien» is another option for a meal, not one more meal.
    // Nor is one more dish of a meal («y»).
    const dishes = (type: 'TRAINING' | 'REST') => {
      const n = draft.value.fields.meals.filter(
        (meal) => meal.dayType === type && !meal.alternative && !meal.part,
      ).length;
      return n ? ` con ${n} ${n === 1 ? 'comida' : 'comidas'}` : '';
    };
    if (
      !(await confirmAction({
        title: 'Publicar pauta nutricional',
        description: `Día de entreno: ${formatNumber(dayKcal(request.training))} kcal${dishes('TRAINING')}. Día de descanso: ${formatNumber(dayKcal(request.rest))} kcal${dishes('REST')}.${squareNote(draft.value.fields, recipes.data ?? [])} Se aplica ya y solo a este ${who.one}${plan ? '; la anterior queda en el historial' : ''}.`,
        confirmLabel: 'Publicar pauta',
        enterAccepts: true,
        destructive: false,
      }))
    )
      return;
    setError(null);
    save.mutate(
      {
        plan: {
          ...request,
          meals: request.meals.map((meal) => ({
            ...meal,
            expectedRecipeUpdatedAt: knownRecipes.find((recipe) => recipe.id === meal.recipeId)
              ?.updatedAt,
          })),
        },
        expectedPlanId: draft.value.baseId,
      },
      {
        onSuccess: () => {
          draft.clear();
          forgetTemplate();
          setEditing(false);
          toast.success('Pauta de nutrición publicada');
        },
        onError: (cause) =>
          setError(apiErrorMessage(cause, 'No se pudo publicar. Conservamos tus cambios.')),
      },
    );
  };

  const top = useRef<HTMLDivElement>(null);
  /** An earlier version as a draft over the plan in force: nothing changes for the athlete until it is published. */
  const reuse = async (version: NutritionPlan) => {
    if (
      draft.dirty &&
      !(await confirmAction({
        title: 'Sustituir borrador',
        description: '¿Sustituir tu borrador por esta versión?',
        confirmLabel: 'Sustituir borrador',
        destructive: true,
      }))
    )
      return;
    draft.setValue({ baseId: plan?.id ?? null, fields: nutritionDraft(version) });
    forgetTemplate();
    setEditing(true);
    setPreview(false);
    setError(null);
    toast.success('Versión cargada: ajústala y publícala');
    requestAnimationFrame(() => top.current?.scrollIntoView?.({ block: 'start' }));
  };
  const history = <NutritionPlanHistory linkId={linkId} onUse={reuse} disabled={busy} />;

  const [keeping, setKeeping] = useState(false);
  const discard = async () => {
    if (
      !(await confirmAction({
        title: 'Descartar cambios',
        description: '¿Descartar los cambios y volver a la pauta publicada?',
        confirmLabel: 'Descartar cambios',
        destructive: true,
      }))
    )
      return;
    draft.clear();
    forgetTemplate();
    setPreview(false);
    setError(null);
  };
  const remove = async () => {
    if (
      !plan ||
      busy ||
      !(await confirmAction({
        title: 'Retirar pauta nutricional',
        description: `¿Retirar la pauta activa? El ${who.one} volverá a usar sus propios objetivos. Se conserva el historial y se descarta el borrador local.`,
        confirmLabel: 'Retirar pauta',
        destructive: true,
      }))
    )
      return;
    setError(null);
    end.mutate(plan.id, {
      onSuccess: () => {
        draft.clear();
        toast.success('Pauta de nutrición retirada');
      },
      onError: (cause) => setError(apiErrorMessage(cause, 'No se pudo retirar la pauta.')),
    });
  };

  if (plan && !editing)
    return (
      <>
        <div className="plan-view">
          <div className="plan-view-head">
            <p>Activa desde el {formatCoachDate(plan.createdAt)}</p>
            <button type="button" className="btn btn-secondary" onClick={() => setEditing(true)}>
              Editar pauta
            </button>
          </div>
          {error && <p role="alert">{error}</p>}
          <NutritionPlanBrief plan={plan} />
        </div>
        {history}
      </>
    );

  return (
    <>
      <div ref={top} className="scroll-mt-16 flex flex-col gap-3">
        {/* What the draft has to say shares this line: under the bar it would push the boxes down. */}
        <div className="flex flex-wrap justify-between gap-x-4 text-sm">
          <p>{plan ? `Tu ${who.one} ve la publicada hasta que publiques.` : 'Sin pauta todavía'}</p>
          <p role="status">
            {/* Macros out of range already say so under their own box. */}
            {[
              draft.notice,
              problem && draft.dirty && !problem.startsWith('Revisa los gramos') && problem,
            ]
              .filter(Boolean)
              .join(' · ')}
          </p>
        </div>
        <NutritionTemplatePicker
          dirty={draft.dirty}
          disabled={busy || stale}
          onCopy={(fields) => {
            draft.setValue({ ...draft.value, fields });
            forgetTemplate();
            setPreview(false);
            setError(null);
          }}
        >
          <button
            type="button"
            className="btn btn-secondary"
            disabled={!ready}
            aria-pressed={preview}
            onClick={() => setPreview(!preview)}
          >
            {preview ? 'Volver al editor' : 'Vista previa'}
          </button>
          {plan && !draft.dirty && (
            <button
              type="button"
              className="btn btn-secondary"
              disabled={busy}
              onClick={() => {
                setEditing(false);
                setPreview(false);
                setError(null);
              }}
            >
              Volver a la pauta
            </button>
          )}
          <PlanMealMenu
            label="Más acciones de la pauta"
            actions={[
              {
                label: 'Guardar en biblioteca',
                aria: 'Guardar en biblioteca',
                icon: 'save',
                disabled: busy || !ready,
                run: () => setKeeping(true),
              },
              ...(draft.dirty
                ? [
                    {
                      label: 'Descartar cambios',
                      aria: 'Descartar cambios',
                      icon: 'undo' as const,
                      disabled: busy,
                      run: () => void discard(),
                    },
                  ]
                : []),
              ...(plan
                ? [
                    {
                      label: 'Retirar pauta',
                      aria: 'Retirar pauta',
                      icon: 'remove' as const,
                      disabled: busy,
                      run: () => void remove(),
                    },
                  ]
                : []),
            ]}
          />
          <button
            type="button"
            className="btn btn-primary plan-publish"
            disabled={busy || !ready || stale || (!draft.dirty && !!plan)}
            onClick={submit}
          >
            Publicar pauta
          </button>
        </NutritionTemplatePicker>
        {keeping && (
          <SaveAsTemplate plan={ready ? request : null} onClose={() => setKeeping(false)} />
        )}
        {stale && (
          <p role="alert">
            La pauta publicada ha cambiado desde que empezaste este borrador. Revisa la versión
            actual y descarta los cambios para empezar desde ella.
          </p>
        )}
        {error && (
          <div role="alert" className="query-error">
            <p>{error}</p>
            <button
              type="button"
              className="btn btn-secondary"
              disabled={busy}
              onClick={() => {
                reload();
                void recipes.refetch();
                setPreview(false);
              }}
            >
              Actualizar pauta y recetas
            </button>
          </div>
        )}
        {recipes.isError && (
          <div role="alert" className="query-error">
            No se pudieron cargar tus recetas.{' '}
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => void recipes.refetch()}
            >
              Reintentar recetas
            </button>
          </div>
        )}
        {missingRecipe && !recipes.isPending && !recipes.isError && (
          <p role="alert">
            Hay comidas sin receta disponible. Elige otra receta o quita esas comidas antes de
            publicar.
          </p>
        )}
        {preview && request && ready ? (
          <section aria-label="Vista previa de la pauta">
            <NutritionPlanSummary plan={previewNutrition(request, knownRecipes)} />
          </section>
        ) : (
          <NutritionPlanFields
            value={draft.value.fields}
            onChange={(fields) => draft.setValue({ ...draft.value, fields })}
            recipes={knownRecipes}
            disabled={busy}
          />
        )}
      </div>
      {history}
    </>
  );
}
