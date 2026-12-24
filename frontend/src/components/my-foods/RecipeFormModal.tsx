import React, { useState } from 'react';
import { Plus, Trash2, X } from 'lucide-react';
import toast from 'react-hot-toast';
import FoodSearchModal from '../FoodSearchModal';
import { FoodSheet } from '../food/FoodSheet';
import { MacroFields } from '../food/MacroFields';
import { QuantityInput } from '../food/QuantityInput';
import { confirmLeave } from '../../hooks/use-leave-guard';
import { ingredientPortion, type RecipeIngredient } from '../../lib/nutrition/recipeIngredient';
import { formatNumber } from '../../utils/formatNumber';
import { isServing, logPortion, roundAmount } from '../../utils/nutritionHelpers';
import type { FoodLog } from '../../types/api';

export interface RecipeForm {
  name: string;
  description: string;
  protein: string;
  carbs: string;
  fat: string;
  kcal: string;
  servings: number;
}

/** The fields written by hand. */
type TextField = Exclude<keyof RecipeForm, 'servings'>;

interface RecipeFormModalProps {
  isOpen: boolean;
  onClose: () => void;
  recipeForm: RecipeForm;
  /** It comes with changes still to save. */
  touched?: boolean;
  updateRecipeForm: (field: TextField | Partial<RecipeForm>, value?: string | null) => void;
  handleAddRecipe: (e: React.FormEvent) => void;
  saving?: boolean;
  editingRecipeId: number | string | null;
  handleDeleteRecipe: (id: number | string) => void;
}

/** An ingredient as it was added, and how much of it goes in now. */
type Row = { key: number; base: RecipeIngredient; quantity: number };

const round = (value: number) => Math.round(value * 10) / 10;

/** The figures of the amount typed; with the first one, the exact figures it came with. */
function scaled({ base, quantity }: Row): RecipeIngredient {
  if (quantity === base.quantity || !(base.quantity > 0)) return { ...base, quantity };
  const factor = quantity / base.quantity;
  return {
    ...base,
    quantity,
    kcal: round(base.kcal * factor),
    protein: round(base.protein * factor),
    carbs: round(base.carbs * factor),
    fat: round(base.fat * factor),
  };
}

function readIngredients(description: string): RecipeIngredient[] | null {
  try {
    const parsed: unknown = JSON.parse(description);
    return Array.isArray(parsed) ? (parsed as RecipeIngredient[]) : null;
  } catch {
    return null;
  }
}

const validServings = (count: number) => Number.isInteger(count) && count >= 1 && count <= 100;

const TOTALS = [
  { field: 'kcal', label: 'Kcal', unit: '' },
  { field: 'protein', label: 'Proteína', unit: ' g' },
  { field: 'carbs', label: 'Hidratos', unit: ' g' },
  { field: 'fat', label: 'Grasas', unit: ' g' },
] as const;

/** A recipe open: its name, what goes in it and what it adds up to. */
function RecipeSheet({
  onClose,
  recipeForm,
  touched = false,
  updateRecipeForm,
  handleAddRecipe,
  saving = false,
  editingRecipeId,
  handleDeleteRecipe,
}: Omit<RecipeFormModalProps, 'isOpen'>) {
  const [searchOpen, setSearchOpen] = useState(false);
  const [dirty, setDirty] = useState(touched);
  const [hadFigures] = useState(() => Number(recipeForm.kcal) > 0);
  const [rows, setRows] = useState<Row[]>(() =>
    (readIngredients(recipeForm.description) ?? []).map((base, key) => ({
      key,
      base,
      quantity: base.quantity,
    })),
  );
  const [nextKey, setNextKey] = useState(rows.length);
  // Old recipes may keep their ingredients as plain text.
  const note =
    rows.length === 0 && readIngredients(recipeForm.description) === null
      ? recipeForm.description.trim()
      : '';

  const wrongServings = !validServings(recipeForm.servings);
  // Typing «1,5» does not share it out: the figures stay those of the last right number.
  const [sharedOut, setSharedOut] = useState(
    validServings(recipeForm.servings) ? recipeForm.servings : 1,
  );

  const update = (field: TextField | Partial<RecipeForm>, value?: string) => {
    setDirty(true);
    updateRecipeForm(field, value);
  };
  const change = (next: Row[], servings = recipeForm.servings) => {
    const by = validServings(servings) ? servings : sharedOut;
    setRows(next);
    setSharedOut(by);
    const list = next.map(scaled);
    const total = (key: 'kcal' | 'protein' | 'carbs' | 'fat') =>
      String(round(list.reduce((sum, item) => sum + (item[key] || 0), 0) / (by || 1)));
    update({
      servings,
      description: JSON.stringify(list),
      kcal: total('kcal'),
      protein: total('protein'),
      carbs: total('carbs'),
      fat: total('fat'),
    });
  };
  const addIngredient = (food: Partial<FoodLog>) => {
    const serving = isServing(logPortion({ product: '', ...food }));
    const base: RecipeIngredient = {
      product: food.product || '',
      quantity: food.quantity || 100,
      kcal: food.kcal || 0,
      protein: food.protein || 0,
      carbs: food.carbs || 0,
      fat: food.fat || 0,
      // Also said when it is not, if its name alone would make it one.
      ...((serving || ingredientPortion({ product: food.product || '' })) && { serving }),
    };
    setNextKey(nextKey + 1);
    change([...rows, { key: nextKey, base, quantity: base.quantity }]);
  };

  const close = async () => {
    if (!dirty || (await confirmLeave())) onClose();
  };
  const submit = (event: React.FormEvent) => {
    // One saved long ago without figures can still be renamed.
    const hadNone = editingRecipeId !== null && !hadFigures;
    if (!rows.length && !(Number(recipeForm.kcal) > 0) && !hadNone) {
      event.preventDefault();
      toast.error('Añade ingredientes o las kcal por ración');
      return;
    }
    const blank = rows.find((row) => !(row.quantity > 0));
    if (blank) {
      event.preventDefault();
      toast.error(
        `${ingredientPortion(blank.base) ? 'Indica cuántas raciones' : 'Indica cuántos gramos'} de ${blank.base.product}`,
      );
      return;
    }
    if (wrongServings) {
      event.preventDefault();
      document.getElementById('recipe-servings')?.focus();
      return;
    }
    handleAddRecipe(event);
  };

  return (
    <>
      <FoodSheet
        full
        title={editingRecipeId ? 'Editar receta' : 'Nueva receta'}
        pending={saving}
        onClose={() => void close()}
        onSubmit={submit}
        actions={
          editingRecipeId ? (
            <button
              type="button"
              className="workout-sheet-close"
              aria-label="Eliminar receta"
              onClick={() => handleDeleteRecipe(editingRecipeId)}
            >
              <Trash2 size={18} aria-hidden="true" />
            </button>
          ) : undefined
        }
        footer={
          <button
            type="submit"
            className="btn btn-primary"
            disabled={saving || !recipeForm.name.trim()}
            aria-busy={saving}
          >
            Guardar receta
          </button>
        }
      >
        <div className="recipe-name">
          <label htmlFor="recipe-name" className="form-label">
            Nombre
          </label>
          <input
            id="recipe-name"
            aria-label="Nombre de la receta"
            className="form-input"
            required
            maxLength={200}
            enterKeyHint="done"
            autoCapitalize="sentences"
            autoComplete="off"
            value={recipeForm.name}
            onChange={(event) => update('name', event.target.value)}
            onKeyDown={(event) => {
              if (event.key !== 'Enter') return;
              event.preventDefault();
              event.currentTarget.blur();
            }}
          />
        </div>
        {rows.length > 0 ? (
          <>
            <div className="recipe-servings">
              <label htmlFor="recipe-servings">Raciones</label>
              <QuantityInput
                id="recipe-servings"
                className="form-input"
                inputMode="numeric"
                value={recipeForm.servings}
                aria-invalid={wrongServings || undefined}
                onValueChange={(n) => change(rows, n)}
              />
            </div>
            {wrongServings && (
              <p role="alert" className="food-field-error">
                De 1 a 100, sin decimales
              </p>
            )}
            <dl className="food-totals" aria-label="Por ración">
              {TOTALS.map(({ field, label, unit }) => (
                <div key={field}>
                  <dt>{label}</dt>
                  <dd>
                    {formatNumber(Number(recipeForm[field]) || 0, field === 'kcal' ? 0 : 1)}
                    {unit}
                  </dd>
                </div>
              ))}
            </dl>
          </>
        ) : (
          <MacroFields id="recipe" legend="Por ración" values={recipeForm} onChange={update} />
        )}
        {note && <p className="recipe-note">{note}</p>}

        {rows.length > 0 && (
          <ul className="recipe-rows">
            {rows.map((row) => {
              const { product } = row.base;
              const portion = ingredientPortion(row.base);
              const unit = portion?.amount ?? 1;
              return (
                <li key={row.key}>
                  <span className="recipe-row-main">
                    <strong>{product}</strong>
                    <small>{formatNumber(scaled(row).kcal)} kcal</small>
                  </span>
                  <span className="recipe-row-amount">
                    <QuantityInput
                      className="form-input"
                      aria-label={`${portion ? 'Raciones' : 'Gramos'} de ${product}`}
                      value={roundAmount(row.quantity / unit)}
                      onValueChange={(count) => {
                        const quantity = roundAmount(count * unit);
                        change(rows.map((x) => (x.key === row.key ? { ...x, quantity } : x)));
                      }}
                    />
                    {portion ? 'rac.' : 'g'}
                  </span>
                  <button
                    type="button"
                    className="recipe-row-remove"
                    aria-label={`Quitar ${product}`}
                    onClick={() => change(rows.filter((x) => x.key !== row.key))}
                  >
                    <X size={18} aria-hidden="true" />
                  </button>
                </li>
              );
            })}
          </ul>
        )}
        <button type="button" className="food-sheet-add" onClick={() => setSearchOpen(true)}>
          <Plus size={18} aria-hidden="true" /> Añadir ingrediente
        </button>
      </FoodSheet>
      {/* Fuera del formulario: el «Buscar» o «Guardar» de dentro burbujea por React y enviaba la receta. */}
      <FoodSearchModal
        isOpen={searchOpen}
        onClose={() => setSearchOpen(false)}
        onCustomAdd={addIngredient}
      />
    </>
  );
}

export default function RecipeFormModal({ isOpen, ...props }: RecipeFormModalProps) {
  return isOpen ? <RecipeSheet key={props.editingRecipeId ?? 'new'} {...props} /> : null;
}
