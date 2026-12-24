import { useState, type ReactNode } from 'react';
import { Link, Navigate, useNavigate, useSearchParams } from 'react-router-dom';
import { Plus, X } from 'lucide-react';
import toast from 'react-hot-toast';
import { useSessionDraft } from '../hooks/useSessionDraft';
import { CoachPageHeader } from '../components/coach/CoachWorkspace';
import { DraftNote } from '../components/coach/DraftNote';
import { apiErrorMessage } from '../lib/coach/api';
import { QueryErrorNotice } from '../components/QueryErrorNotice';
import { isUnavailable } from '../lib/workout/api';
import { confirmAction } from '../lib/confirmation';
import {
  ingredientLines,
  preparationOf,
  recipeKcal,
  useCoachRecipes,
  useSaveRecipe,
  type CoachRecipe,
} from '../lib/coach/coachRecipes';
import { PlanFoodSearch } from '../components/coach/PlanFoodSearch';
import type { PlannedFood } from '../lib/coach/nutritionPlan';
import '../styles/coach-athlete.css';
import '../styles/coach-library.css';

const LIBRARY = '/entrenador/planificacion?pestana=recetas';
const MACROS = [
  { key: 'protein', label: 'Proteína' },
  { key: 'carbs', label: 'Hidratos' },
  { key: 'fat', label: 'Grasa' },
] as const;
type MacroKey = (typeof MACROS)[number]['key'];

const comma = (value: number) => String(value).replace('.', ',');
const parseGrams = (value: string) => {
  const n = Number(value.replace(',', '.'));
  return value.trim() !== '' && Number.isFinite(n) && n >= 0 && n <= 1000 ? n : null;
};

const amountOf = (value: string) => {
  const n = Number(value.replace(',', '.'));
  return value.trim() !== '' && n >= 0.1 && n <= 5000 ? n : null;
};
const oneDecimal = (value: number) => Math.max(0, Math.round(value * 10) / 10);
interface Row {
  key: number;
  food: PlannedFood;
  grams: string;
}
/** What is written of a recipe, kept when leaving halfway. */
interface Written {
  /** The saved recipe it started from; null in a new one. */
  version: string | null;
  name: string;
  preparation: string;
  rows: Row[];
  grams: Record<MacroKey, string>;
}
const isWritten = (value: unknown): value is Written => {
  const v = value as Written | null;
  return (
    !!v &&
    (v.version === null || typeof v.version === 'string') &&
    typeof v.name === 'string' &&
    typeof v.preparation === 'string' &&
    Array.isArray(v.rows) &&
    v.rows.every((row) => typeof row?.grams === 'string' && typeof row.food?.name === 'string') &&
    MACROS.every(({ key }) => typeof v.grams?.[key] === 'string')
  );
};
const totalOf = (rows: Row[], key: MacroKey) =>
  rows.reduce((sum, row) => sum + (row.food[key] * (amountOf(row.grams) ?? 0)) / 100, 0);

const writtenOf = (recipe: CoachRecipe | null): Written => ({
  version: recipe?.updatedAt ?? null,
  name: recipe?.name ?? '',
  preparation: preparationOf(recipe),
  rows: (recipe?.ingredients ?? []).map((food, key) => ({ key, food, grams: comma(food.grams) })),
  grams: {
    protein: recipe ? comma(recipe.protein) : '',
    carbs: recipe ? comma(recipe.carbs) : '',
    fat: recipe ? comma(recipe.fat) : '',
  },
});

/** Editor of one recipe of the coach's library; the list lives in the library itself. */
export default function CoachRecipesPage() {
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const recipes = useCoachRecipes();
  const id = params.get('editar');
  const recipe = id ? recipes.data?.find((r) => r.id === id) : undefined;

  if (!id && !params.has('nueva')) return <Navigate to={LIBRARY} replace />;
  if (id && recipes.isSuccess && !recipe) return <Navigate to={LIBRARY} replace />;

  return (
    <div className="fade-in coach-page coach-workspace">
      {id && !recipe && <RecipeHeader existing />}
      {id && recipes.isLoading && (
        <p role="status" className="state-loading">
          Cargando…
        </p>
      )}
      {id && !recipes.isError && isUnavailable(recipes) && (
        <QueryErrorNotice retry={() => void recipes.refetch()} pending={recipes.isFetching} />
      )}
      {id && recipes.isError && (
        <p role="alert">{apiErrorMessage(recipes.error, 'No se pudo cargar la receta.')}</p>
      )}
      {(!id || recipe) && (
        <RecipeForm key={id ?? 'new'} recipe={recipe ?? null} onDone={() => navigate(LIBRARY)} />
      )}
    </div>
  );
}

function RecipeHeader({
  existing,
  ready = false,
  onCancel,
  children,
}: {
  existing: boolean;
  ready?: boolean;
  /** With something written, it is asked about before leaving. */
  onCancel?: () => void;
  children?: ReactNode;
}) {
  return (
    <CoachPageHeader
      back={{ to: LIBRARY, label: 'Volver a biblioteca' }}
      title={existing ? 'Editar receta' : 'Nueva receta'}
    >
      {children}
      <div className="coach-inline-actions">
        <Link
          to={LIBRARY}
          className="btn btn-secondary"
          onClick={(event) => {
            if (!onCancel) return;
            event.preventDefault();
            onCancel();
          }}
        >
          Cancelar
        </Link>
        <button type="submit" form="coach-recipe" className="btn btn-primary" disabled={!ready}>
          Guardar
        </button>
      </div>
    </CoachPageHeader>
  );
}

function RecipeForm({ recipe, onDone }: { recipe: CoachRecipe | null; onDone: () => void }) {
  const draft = useSessionDraft(`recipe:${recipe?.id ?? 'new'}`, writtenOf(recipe), isWritten);
  const { name, preparation, rows, grams } = draft.value;
  const write = (part: Partial<Written>) => draft.setValue({ ...draft.value, ...part });
  /** The row just added: it takes the focus. */
  const [added, setAdded] = useState<number | null>(null);
  const save = useSaveRecipe();
  // Its own save moves the version too, before the draft is let go.
  const stale =
    draft.dirty && !save.isPending && draft.value.version !== (recipe?.updatedAt ?? null);
  const [searching, setSearching] = useState(!recipe && !rows.length);
  /** The macros follow the ingredients; what the coach added by hand on top stays added. */
  const change = (next: Row[]) => {
    const followed = (all: Written['grams']) => {
      const follow = (key: MacroKey) => {
        const extra = (parseGrams(all[key]) ?? 0) - totalOf(rows, key);
        return comma(oneDecimal(totalOf(next, key) + (Math.abs(extra) < 0.15 ? 0 : extra)));
      };
      return { protein: follow('protein'), carbs: follow('carbs'), fat: follow('fat') };
    };
    write({ rows: next, grams: followed(grams) });
  };
  const add = (food: PlannedFood) => {
    const key = Math.max(-1, ...rows.map((row) => row.key)) + 1;
    change([...rows, { key, food, grams: '100' }]);
    setAdded(key);
    setSearching(false);
  };
  const ingredients = rows.map(({ food, grams: amount }) => ({
    name: food.name,
    protein: food.protein,
    carbs: food.carbs,
    fat: food.fat,
    grams: amountOf(amount) ?? 0,
  }));
  const blank = ingredients.find((item) => !item.grams);
  const description = [ingredientLines(ingredients), preparation.trim()]
    .filter(Boolean)
    .join('\n\n');
  const protein = parseGrams(grams.protein);
  const carbs = parseGrams(grams.carbs);
  const fat = parseGrams(grams.fat);
  // The total grows as the macros are typed; an empty box counts as nothing yet.
  const outOfRange = MACROS.some(
    ({ key }) => grams[key].trim() !== '' && parseGrams(grams[key]) == null,
  );
  const started = name.trim() !== '' || MACROS.some(({ key }) => grams[key].trim() !== '');
  const valid =
    !blank &&
    description.length <= 2000 &&
    name.trim() !== '' &&
    protein != null &&
    carbs != null &&
    fat != null;
  const changed =
    !recipe ||
    name.trim() !== recipe.name ||
    description !== (recipe.description ?? '') ||
    JSON.stringify(ingredients.map((i) => [i.name, i.grams])) !==
      JSON.stringify((recipe.ingredients ?? []).map((i) => [i.name, i.grams])) ||
    protein !== recipe.protein ||
    carbs !== recipe.carbs ||
    fat !== recipe.fat;
  const ready = valid && changed && !stale && !save.isPending;
  const hint =
    !started || valid || outOfRange
      ? null
      : !name.trim()
        ? 'Falta el nombre.'
        : blank
          ? `Faltan los gramos de ${blank.name}.`
          : description.length > 2000
            ? 'La preparación es demasiado larga.'
            : 'Faltan macros: pon 0 si no lleva.';

  const submit = (copy = false) => {
    if (!valid || save.isPending || (stale && !copy)) return;
    const id = copy ? null : (recipe?.id ?? null);
    save.mutate(
      {
        id,
        request: {
          name: name.trim(),
          description: description || null,
          ingredients,
          protein,
          carbs,
          fat,
          ...(id && draft.value.version && { updatedAt: draft.value.version }),
        },
      },
      {
        onSuccess: () => {
          draft.clear();
          toast.success('Receta guardada');
          onDone();
        },
        onError: (e) => toast.error(apiErrorMessage(e, 'No se pudo guardar la receta')),
      },
    );
  };
  const cancel = async () => {
    if (
      !(await confirmAction({
        title: 'Descartar cambios',
        description: '¿Salir sin guardar lo que has escrito en esta receta?',
        confirmLabel: 'Descartar cambios',
        destructive: true,
      }))
    )
      return;
    draft.clear();
    onDone();
  };

  return (
    <>
      <RecipeHeader
        existing={!!recipe}
        ready={ready}
        onCancel={draft.dirty ? () => void cancel() : undefined}
      >
        <DraftNote
          notice={draft.notice?.replace('enviar', 'guardar')}
          hint={hint}
          dirty={draft.dirty}
          disabled={save.isPending}
          question="¿Descartar lo que dejaste escrito en esta receta?"
          onDiscard={draft.clear}
        />
      </RecipeHeader>
      {stale && (
        <div role="alert" className="card mb-3">
          <p>
            La receta guardada ha cambiado desde que empezaste. Guarda la tuya como nueva o descarta
            tus cambios para ver la actual.
          </p>
          <button
            type="button"
            className="btn btn-secondary mt-2"
            disabled={!valid}
            onClick={() => submit(true)}
          >
            Guardar como nueva
          </button>
        </div>
      )}
      <form
        id="coach-recipe"
        className="card coach-recipe-form"
        onSubmit={(event) => {
          event.preventDefault();
          submit();
        }}
      >
        <label>
          Nombre
          <input
            className="form-input"
            maxLength={120}
            value={name}
            onChange={(e) => write({ name: e.target.value })}
          />
        </label>
        <section className="coach-recipe-foods" aria-label="Ingredientes">
          <h2>Ingredientes</h2>
          {rows.length > 0 && (
            <ul>
              {rows.map((row) => (
                <li key={row.key} className="coach-recipe-amount">
                  <strong>{row.food.name}</strong>
                  <small>
                    {recipeKcal({
                      protein: totalOf([row], 'protein'),
                      carbs: totalOf([row], 'carbs'),
                      fat: totalOf([row], 'fat'),
                    })}{' '}
                    kcal
                  </small>
                  <input
                    type="text"
                    inputMode="decimal"
                    className="form-input"
                    aria-label={`Gramos de ${row.food.name} por ración`}
                    aria-invalid={!amountOf(row.grams) || undefined}
                    autoFocus={row.key === added}
                    value={row.grams}
                    onFocus={(e) => e.target.select()}
                    onChange={(e) =>
                      change(
                        rows.map((other) =>
                          other.key === row.key ? { ...other, grams: e.target.value } : other,
                        ),
                      )
                    }
                    onKeyDown={(e) => {
                      if (e.key !== 'Enter') return;
                      e.preventDefault();
                      setSearching(true);
                    }}
                  />
                  <span>g</span>
                  <button
                    type="button"
                    className="set-icon"
                    aria-label={`Quitar ${row.food.name}`}
                    onClick={() => change(rows.filter((other) => other.key !== row.key))}
                  >
                    <X size={16} aria-hidden />
                  </button>
                </li>
              ))}
            </ul>
          )}
          {searching ? (
            <PlanFoodSearch
              label="Buscar ingrediente"
              cancelLabel="Listo"
              onPick={add}
              onCancel={() => setSearching(false)}
            />
          ) : (
            <button
              type="button"
              className="btn btn-secondary coach-recipe-add"
              onClick={() => setSearching(true)}
            >
              <Plus size={16} aria-hidden /> Añadir ingrediente
            </button>
          )}
        </section>
        <div className="coach-recipe-side">
          <fieldset>
            <legend>Macros por ración (g)</legend>
            {MACROS.map((macro) => (
              <label key={macro.key}>
                {macro.label}
                <input
                  type="text"
                  inputMode="decimal"
                  autoComplete="off"
                  aria-invalid={
                    (grams[macro.key].trim() !== '' && parseGrams(grams[macro.key]) == null) ||
                    undefined
                  }
                  className="form-input"
                  aria-label={`${macro.label} por ración`}
                  value={grams[macro.key]}
                  onChange={(e) => write({ grams: { ...grams, [macro.key]: e.target.value } })}
                />
              </label>
            ))}
          </fieldset>
          <p className="coach-recipe-kcal">
            {outOfRange
              ? 'Cada macro va de 0 a 1000 g'
              : `${recipeKcal({ protein: protein ?? 0, carbs: carbs ?? 0, fat: fat ?? 0 })} kcal por ración`}
          </p>
          <label>
            Preparación
            <textarea
              className="form-input"
              rows={5}
              maxLength={2000}
              value={preparation}
              onChange={(e) => write({ preparation: e.target.value })}
            />
          </label>
        </div>
      </form>
    </>
  );
}
