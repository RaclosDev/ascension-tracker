import { useEffect, useState } from 'react';
import { Link, Navigate, useNavigate, useSearchParams } from 'react-router-dom';
import { Plus } from 'lucide-react';
import toast from 'react-hot-toast';
import { CoachPageHeader } from '../components/coach/CoachWorkspace';
import { apiErrorMessage } from '../lib/coach/api';
import {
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

/** Editor of one recipe of the coach's library; the list lives in the library itself. */
export default function CoachRecipesPage() {
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const recipes = useCoachRecipes();
  const [ready, setReady] = useState(false);
  const id = params.get('editar');
  const recipe = id ? recipes.data?.find((r) => r.id === id) : undefined;

  if (!id && !params.has('nueva')) return <Navigate to={LIBRARY} replace />;
  if (id && recipes.isSuccess && !recipe) return <Navigate to={LIBRARY} replace />;

  return (
    <div className="fade-in coach-page coach-workspace">
      <CoachPageHeader
        back={{ to: LIBRARY, label: 'Volver a biblioteca' }}
        title={id ? 'Editar receta' : 'Nueva receta'}
      >
        <div className="coach-inline-actions">
          <Link to={LIBRARY} className="btn btn-secondary">
            Cancelar
          </Link>
          <button type="submit" form="coach-recipe" className="btn btn-primary" disabled={!ready}>
            Guardar
          </button>
        </div>
      </CoachPageHeader>
      {id && recipes.isLoading && (
        <p role="status" className="state-loading">
          Cargando…
        </p>
      )}
      {id && recipes.isError && (
        <p role="alert">{apiErrorMessage(recipes.error, 'No se pudo cargar la receta.')}</p>
      )}
      {(!id || recipe) && (
        <RecipeForm
          key={id ?? 'new'}
          recipe={recipe ?? null}
          onReady={setReady}
          onDone={() => navigate(LIBRARY)}
        />
      )}
    </div>
  );
}

function RecipeForm({
  recipe,
  onReady,
  onDone,
}: {
  recipe: CoachRecipe | null;
  /** Tells the page bar whether its button can save. */
  onReady: (ready: boolean) => void;
  onDone: () => void;
}) {
  const [name, setName] = useState(recipe?.name ?? '');
  const [description, setDescription] = useState(recipe?.description ?? '');
  const [grams, setGrams] = useState<Record<MacroKey, string>>({
    protein: recipe ? comma(recipe.protein) : '',
    carbs: recipe ? comma(recipe.carbs) : '',
    fat: recipe ? comma(recipe.fat) : '',
  });
  const save = useSaveRecipe();
  const [searching, setSearching] = useState(false);
  const [picked, setPicked] = useState<PlannedFood | null>(null);
  const [amount, setAmount] = useState('100');
  const amountGrams = parseGrams(amount);
  /** Writes the ingredient down and adds what it brings to the macros. */
  const addIngredient = () => {
    if (!picked || !amountGrams) return;
    setDescription((text) =>
      `${text.trimEnd()}${text.trim() ? '\n' : ''}${amount.trim()} g · ${picked.name}`.slice(
        0,
        2000,
      ),
    );
    setGrams((all) => {
      const sum = (key: MacroKey) =>
        comma(
          Math.round(((parseGrams(all[key]) ?? 0) + (picked[key] * amountGrams) / 100) * 10) / 10,
        );
      return { protein: sum('protein'), carbs: sum('carbs'), fat: sum('fat') };
    });
    setPicked(null);
    setAmount('100');
    setSearching(true);
  };
  const protein = parseGrams(grams.protein);
  const carbs = parseGrams(grams.carbs);
  const fat = parseGrams(grams.fat);
  // The total grows as the macros are typed; an empty box counts as nothing yet.
  const outOfRange = MACROS.some(
    ({ key }) => grams[key].trim() !== '' && parseGrams(grams[key]) == null,
  );
  const started = name.trim() !== '' || MACROS.some(({ key }) => grams[key].trim() !== '');
  const valid = name.trim() !== '' && protein != null && carbs != null && fat != null;
  const changed =
    !recipe ||
    name.trim() !== recipe.name ||
    description.trim() !== (recipe.description ?? '') ||
    protein !== recipe.protein ||
    carbs !== recipe.carbs ||
    fat !== recipe.fat;
  const ready = valid && changed && !save.isPending;
  useEffect(() => onReady(ready), [onReady, ready]);

  return (
    <form
      id="coach-recipe"
      className="card coach-recipe-form"
      onSubmit={(event) => {
        event.preventDefault();
        if (!valid) return;
        save.mutate(
          {
            id: recipe?.id ?? null,
            request: {
              name: name.trim(),
              description: description.trim() || null,
              protein,
              carbs,
              fat,
            },
          },
          {
            onSuccess: () => {
              toast.success('Receta guardada');
              onDone();
            },
            onError: (e) => toast.error(apiErrorMessage(e, 'No se pudo guardar la receta')),
          },
        );
      }}
    >
      <label>
        Nombre
        <input
          className="form-input"
          maxLength={120}
          value={name}
          onChange={(e) => setName(e.target.value)}
        />
      </label>
      <label>
        Ingredientes y preparación
        <textarea
          className="form-input"
          rows={5}
          maxLength={2000}
          value={description}
          onChange={(e) => setDescription(e.target.value)}
        />
      </label>
      {picked ? (
        <div className="coach-recipe-amount">
          <strong>{picked.name}</strong>
          <input
            type="text"
            inputMode="decimal"
            className="form-input"
            aria-label={`Gramos de ${picked.name} por ración`}
            autoFocus
            value={amount}
            onFocus={(e) => e.target.select()}
            onChange={(e) => setAmount(e.target.value)}
            onKeyDown={(e) => {
              if (e.key !== 'Enter') return;
              e.preventDefault();
              addIngredient();
            }}
          />
          <span>g</span>
          <button
            type="button"
            className="btn btn-primary"
            disabled={!amountGrams}
            onClick={addIngredient}
          >
            Añadir
          </button>
          <button type="button" className="btn btn-secondary" onClick={() => setPicked(null)}>
            Quitar
          </button>
        </div>
      ) : searching ? (
        <PlanFoodSearch
          label="Buscar ingrediente"
          cancelLabel="Listo"
          onPick={setPicked}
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
              onChange={(e) => setGrams((g) => ({ ...g, [macro.key]: e.target.value }))}
            />
          </label>
        ))}
      </fieldset>
      <p className="coach-recipe-kcal">
        {outOfRange
          ? 'Cada macro va de 0 a 1000 g'
          : `${recipeKcal({ protein: protein ?? 0, carbs: carbs ?? 0, fat: fat ?? 0 })} kcal por ración`}
      </p>
      {started && !valid && !outOfRange && (
        <p className="plan-missing">
          {name.trim() ? 'Faltan macros: pon 0 si no lleva.' : 'Falta el nombre.'}
        </p>
      )}
    </form>
  );
}
