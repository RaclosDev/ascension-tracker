import { confirmAction } from '../lib/confirmation';
import { useState, type ReactNode } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import toast from 'react-hot-toast';
import { ApplyDialog } from '../components/coach/ApplyDialog';
import { CoachPageHeader, CoachWorkspace } from '../components/coach/CoachWorkspace';
import { NutritionPlanFields } from '../components/coach/NutritionPlanFields';
import { NutritionPlanSummary } from '../components/coach/NutritionPlanSummary';
import { useEditHistory } from '../hooks/use-edit-history';
import { useSessionDraft } from '../hooks/useSessionDraft';
import { apiErrorMessage } from '../lib/coach/api';
import { useCoachRecipes } from '../lib/coach/coachRecipes';
import {
  isNutritionDraft,
  nutritionDraft,
  nutritionProblem,
  nutritionRequest,
  previewNutrition,
  type NutritionDraft,
} from '../lib/coach/nutritionDraft';
import {
  useNutritionTemplate,
  useSaveNutritionTemplate,
  type NutritionTemplate,
} from '../lib/coach/nutritionTemplates';
// The plan editor's one-screen layout lives with the athlete's file, where it was drawn first.
import '../styles/coach-athlete.css';

interface TemplateDraft {
  baseVersion: number | null;
  name: string;
  fields: NutritionDraft;
}
const isTemplateDraft = (value: unknown): value is TemplateDraft =>
  typeof value === 'object' &&
  value !== null &&
  'baseVersion' in value &&
  (value.baseVersion === null ||
    (typeof value.baseVersion === 'number' &&
      Number.isInteger(value.baseVersion) &&
      value.baseVersion > 0)) &&
  'name' in value &&
  typeof value.name === 'string' &&
  value.name.length <= 120 &&
  'fields' in value &&
  isNutritionDraft(value.fields);

const sameDraft = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

export default function CoachNutritionTemplateEditorPage() {
  const { templateId } = useParams<{ templateId: string }>();
  const existing = !!templateId && templateId !== 'nueva';
  const template = useNutritionTemplate(existing ? templateId : null);
  return (
    <CoachWorkspace>
      {existing && !template.isSuccess && <EditorHeader existing />}
      {existing && template.isPending ? (
        <p role="status" className="state-loading">
          Cargando pauta…
        </p>
      ) : existing && template.isError ? (
        <div role="alert" className="query-error">
          No se pudo cargar la pauta.{' '}
          <button className="btn btn-secondary" onClick={() => void template.refetch()}>
            Reintentar pauta
          </button>
        </div>
      ) : (
        <TemplateEditor
          key={`${templateId}:${template.data?.version ?? 0}`}
          template={existing ? (template.data ?? null) : null}
          reload={() => void template.refetch()}
        />
      )}
    </CoachWorkspace>
  );
}

function EditorHeader({ existing, children }: { existing: boolean; children?: ReactNode }) {
  return (
    <CoachPageHeader
      back={{ to: '/entrenador/planificacion?pestana=nutricion', label: 'Volver a pautas' }}
      title={existing ? 'Editar pauta' : 'Nueva pauta'}
    >
      {children}
    </CoachPageHeader>
  );
}

function TemplateEditor({
  template,
  reload,
}: {
  template: NutritionTemplate | null;
  reload: () => void;
}) {
  const navigate = useNavigate();
  const draft = useSessionDraft(
    `nutrition-template:${template?.id ?? 'new'}`,
    {
      baseVersion: template?.version ?? null,
      name: template?.name ?? '',
      fields: nutritionDraft(template?.content ?? null),
    },
    isTemplateDraft,
  );
  const recipes = useCoachRecipes();
  const save = useSaveNutritionTemplate();
  const [preview, setPreview] = useState(false);
  const [applying, setApplying] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const request = nutritionRequest(draft.value.fields);
  const knownRecipes = recipes.data ?? [];
  const missing = draft.value.fields.meals.some(
    (meal) =>
      // An empty choice is a step to do; only a recipe that was chosen and is gone is missing.
      meal.recipeId !== null && !knownRecipes.some((recipe) => recipe.id === meal.recipeId),
  );
  const ready = !!request && !missing && !!draft.value.name.trim();
  useEditHistory({
    content: draft.value,
    version: 0,
    same: sameDraft,
    enabled: !save.isPending && !preview,
    apply: draft.setValue,
  });
  const stale = draft.value.baseVersion !== (template?.version ?? null);
  const submit = (copy: boolean) => {
    if (!request || !ready || save.isPending || (!copy && stale)) return;
    setError(null);
    save.mutate(
      {
        id: copy ? null : (template?.id ?? null),
        name: draft.value.name.trim(),
        plan: request,
        expectedVersion: copy ? null : draft.value.baseVersion,
      },
      {
        onSuccess: (saved) => {
          draft.clear();
          toast.success('Pauta guardada en la biblioteca');
          navigate(`/entrenador/pautas/${encodeURIComponent(saved.id)}`, { replace: true });
        },
        onError: (cause) =>
          setError(apiErrorMessage(cause, 'No se pudo guardar la pauta. Conservamos tu borrador.')),
      },
    );
  };
  return (
    <>
      <EditorHeader existing={!!template}>
        <div className="coach-inline-actions">
          <button
            className="btn btn-secondary"
            disabled={!ready || save.isPending}
            aria-pressed={preview}
            onClick={() => setPreview(!preview)}
          >
            {preview ? 'Volver al editor' : 'Vista previa'}
          </button>
          {template && (
            <button
              className="btn btn-secondary"
              disabled={!ready || save.isPending}
              onClick={() => submit(true)}
            >
              Guardar como nueva
            </button>
          )}
          {template && !draft.dirty && ready ? (
            <button className="btn btn-primary" onClick={() => setApplying(true)}>
              Aplicar a…
            </button>
          ) : (
            <button
              className="btn btn-primary"
              disabled={!ready || save.isPending || stale || (!draft.dirty && !!template)}
              onClick={() => submit(false)}
            >
              Guardar
            </button>
          )}
        </div>
      </EditorHeader>
      {applying && template && (
        <ApplyDialog
          applying={{ row: { id: template.id, name: template.name }, kind: 'nutrition' }}
          onClose={() => setApplying(false)}
        />
      )}
      <section className="plan-library card flex flex-col gap-4 min-w-0">
        {(draft.notice || draft.dirty) && (
          <p role="status" className="pe-draft-line">
            {draft.notice?.replace('enviar', 'guardar')}{' '}
            {draft.dirty && (
              <button
                type="button"
                className="pe-discard"
                disabled={save.isPending}
                onClick={async () => {
                  if (
                    await confirmAction({
                      title: 'Descartar cambios',
                      description: '¿Descartar los cambios locales de esta pauta?',
                      confirmLabel: 'Descartar cambios',
                      destructive: true,
                    })
                  ) {
                    draft.clear();
                    setPreview(false);
                    setError(null);
                  }
                }}
              >
                Descartar cambios locales
              </button>
            )}
            {draft.dirty && !ready && !missing && (
              <span className="ml-auto">
                {!draft.value.name.trim()
                  ? 'Ponle un nombre para poder guardarla.'
                  : (nutritionProblem(draft.value.fields) ?? 'Revisa las cifras.')}
              </span>
            )}
          </p>
        )}
        {stale && (
          <p role="alert">
            La versión guardada ha cambiado. Descarta el borrador para usarla o guarda tus cambios
            como una pauta nueva.
          </p>
        )}
        {error && (
          <div role="alert" className="query-error">
            <p>{error}</p>
            {template && (
              <button className="btn btn-secondary" onClick={reload}>
                Actualizar versión guardada
              </button>
            )}
          </div>
        )}
        <label className="flex flex-col gap-1">
          Nombre de la pauta
          <input
            className="form-input min-h-11"
            maxLength={120}
            value={draft.value.name}
            disabled={save.isPending}
            onChange={(e) => draft.setValue({ ...draft.value, name: e.target.value })}
          />
        </label>
        {recipes.isError && (
          <div role="alert" className="query-error">
            No se pudieron cargar tus recetas.{' '}
            <button className="btn btn-secondary" onClick={() => void recipes.refetch()}>
              Reintentar recetas
            </button>
          </div>
        )}
        {missing && !recipes.isPending && !recipes.isError && (
          <p role="alert">
            Hay comidas sin receta disponible. Elige otra receta o quita esas comidas antes de
            guardar.
          </p>
        )}
        {preview && ready && request ? (
          <section aria-label="Vista previa de la pauta">
            <NutritionPlanSummary plan={previewNutrition(request, knownRecipes)} />
          </section>
        ) : (
          <NutritionPlanFields
            value={draft.value.fields}
            onChange={(fields) => draft.setValue({ ...draft.value, fields })}
            recipes={knownRecipes}
            disabled={save.isPending}
          />
        )}
        {template && (
          <details>
            <summary className="cursor-pointer py-2">Ver versión guardada</summary>
            <NutritionPlanSummary plan={template.content} />
          </details>
        )}
      </section>
    </>
  );
}
