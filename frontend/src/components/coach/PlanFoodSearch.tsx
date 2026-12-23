import { useEffect, useRef, useState } from 'react';
import api from '../../api/client';
import type { PlannedFood } from '../../lib/coach/nutritionPlan';
import { basicFoods } from '../../lib/coach/basicFoods';
import { formatNumber } from '../../utils/formatNumber';
import { mealNutrition } from '../../lib/coach/nutritionDraft';

type Product = Record<string, unknown>;

/** A product from the food search, as the plan stores it: name and macros per 100 g. */
function toFood(product: Product): PlannedFood | null {
  const name = String(product.product_name_es || product.product_name || '').trim();
  const nut = (product.nutriments ?? {}) as Record<string, unknown>;
  const grams = (key: string) => {
    const value = Number(nut[`${key}_100g`] ?? nut[key] ?? 0) || 0;
    return Math.min(100, Math.max(0, Math.round(value * 10) / 10));
  };
  if (!name) return null;
  return {
    name: name.slice(0, 120),
    protein: grams('proteins'),
    carbs: grams('carbohydrates'),
    fat: grams('fat'),
  };
}

const macro = (text: string) => {
  const value = Number(text.replace(',', '.'));
  return text.trim() !== '' && Number.isFinite(value) && value >= 0 && value <= 100 ? value : null;
};

function FoodButton({
  food,
  onPick,
  tag,
}: {
  food: PlannedFood;
  onPick: () => void;
  tag?: string;
}) {
  return (
    <li>
      <button type="button" onClick={onPick}>
        <strong>{food.name}</strong>
        <small>
          {tag && <span className="plan-food-tag">{tag} · </span>}
          {formatNumber(mealNutrition(food, 1).kcal)} kcal/100 g · P {formatNumber(food.protein)} H{' '}
          {formatNumber(food.carbs)} G {formatNumber(food.fat)}
        </small>
      </button>
    </li>
  );
}

/**
 * A loose food for a planned meal (rice, chicken, a yoghurt) without making a recipe of it first.
 * Generic foods answer as you type and work offline; Enter takes the first, or asks for branded
 * products when there is none; and anything else can be written by hand. Macros are per 100 g; the grams go in the meal.
 */
export function PlanFoodSearch({
  label,
  onPick,
  onCancel,
  cancelLabel = 'Volver a receta',
}: {
  label: string;
  onPick: (food: PlannedFood) => void;
  onCancel: () => void;
  cancelLabel?: string;
}) {
  const [query, setQuery] = useState('');
  const [state, setState] = useState<'idle' | 'loading' | 'error'>('idle');
  const [brands, setBrands] = useState<PlannedFood[] | null>(null);
  const [manual, setManual] = useState<{ name: string; p: string; c: string; f: string } | null>(
    null,
  );
  const basics = basicFoods(query);
  // Only the last search may answer: a second Enter cancels the first, and so does closing the search.
  const pending = useRef<AbortController | null>(null);
  useEffect(() => () => pending.current?.abort(), []);
  const search = async () => {
    const q = query.trim();
    if (!q) return;
    pending.current?.abort();
    const controller = new AbortController();
    pending.current = controller;
    setState('loading');
    try {
      const { data } = await api.get<Product>(`/food-external/search?q=${encodeURIComponent(q)}`, {
        signal: controller.signal,
      });
      if (controller.signal.aborted) return;
      const products = (data.products ?? (data.product ? [data.product] : [])) as Product[];
      const seen = new Set(basics.map((food) => food.name.toLowerCase()));
      setBrands(
        products
          .map(toFood)
          .filter((food): food is PlannedFood => {
            if (!food || seen.has(food.name.toLowerCase())) return false;
            seen.add(food.name.toLowerCase());
            return true;
          })
          .slice(0, 8),
      );
      setState('idle');
    } catch {
      if (controller.signal.aborted) return;
      setState('error');
    } finally {
      if (pending.current === controller) pending.current = null;
    }
  };

  if (manual) {
    const food = {
      name: manual.name.trim().slice(0, 120),
      protein: macro(manual.p),
      carbs: macro(manual.c),
      fat: macro(manual.f),
    };
    const ready =
      food.name !== '' && food.protein != null && food.carbs != null && food.fat != null;
    const field = (key: 'p' | 'c' | 'f', text: string) => (
      <label className="plan-food-manual-macro">
        {text}
        <input
          type="text"
          inputMode="decimal"
          className="rounded-lg px-2 py-2 border min-h-11 w-20 text-right"
          style={{ borderColor: 'var(--mac-field-edge)' }}
          value={manual[key]}
          onChange={(e) => setManual({ ...manual, [key]: e.target.value })}
        />
      </label>
    );
    return (
      <div className="plan-food-search">
        <div className="plan-food-manual">
          <label className="plan-food-manual-name">
            Nombre
            <input
              className="rounded-lg px-3 py-2 border min-h-11"
              style={{ borderColor: 'var(--mac-field-edge)' }}
              maxLength={120}
              autoFocus
              value={manual.name}
              onChange={(e) => setManual({ ...manual, name: e.target.value })}
            />
          </label>
          <div className="plan-food-manual-row">
            <span className="text-xs" style={{ color: 'var(--text-secondary)' }}>
              Por 100 g, en gramos:
            </span>
            {field('p', 'Proteína')}
            {field('c', 'Hidratos')}
            {field('f', 'Grasa')}
            <output className="plan-food-manual-kcal" aria-live="polite">
              {ready
                ? `${formatNumber(mealNutrition({ protein: food.protein!, carbs: food.carbs!, fat: food.fat! }, 1).kcal)} kcal/100 g`
                : '— kcal/100 g'}
            </output>
          </div>
        </div>
        <div className="plan-food-search-bar">
          <button
            type="button"
            className="btn btn-primary"
            disabled={!ready}
            onClick={() =>
              ready &&
              onPick({
                name: food.name,
                protein: food.protein!,
                carbs: food.carbs!,
                fat: food.fat!,
              })
            }
          >
            Usar este alimento
          </button>
          <button type="button" className="btn btn-secondary" onClick={() => setManual(null)}>
            Volver a buscar
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="plan-food-search">
      <div className="plan-food-search-bar">
        <input
          type="search"
          className="rounded-lg px-3 py-2 border min-w-0 min-h-11 flex-1"
          style={{ borderColor: 'var(--mac-field-edge)' }}
          aria-label={label}
          placeholder="Alimento: arroz, pechuga de pollo…"
          value={query}
          autoFocus
          onChange={(e) => {
            setQuery(e.target.value);
            setBrands(null);
            setState('idle');
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              // The first of the list, as in the exercises; with none, the brands are asked for.
              const first = basics[0] ?? brands?.[0];
              if (query.trim() && first) onPick(first);
              else void search();
            } else if (e.key === 'Escape') onCancel();
          }}
        />
        <button type="button" className="btn btn-secondary" onClick={() => void search()}>
          Buscar marcas
        </button>
        <button
          type="button"
          className="btn btn-secondary"
          onClick={() => setManual({ name: query.trim(), p: '', c: '', f: '' })}
        >
          Escribirlo a mano
        </button>
        <button type="button" className="btn btn-secondary" onClick={onCancel}>
          {cancelLabel}
        </button>
      </div>
      {state === 'loading' && <p className="text-xs">Buscando marcas…</p>}
      {state === 'error' && (
        <p className="text-xs" role="alert">
          La búsqueda de marcas no responde ahora. Usa un básico o escríbelo a mano.
        </p>
      )}
      {(basics.length > 0 || (brands && state === 'idle')) && (
        <ul className="plan-edit-results" aria-label="Alimentos encontrados">
          {basics.slice(0, 8).map((food) => (
            <FoodButton key={food.name} food={food} tag="Básico" onPick={() => onPick(food)} />
          ))}
          {brands?.map((food) => (
            <FoodButton key={food.name} food={food} onPick={() => onPick(food)} />
          ))}
          {brands && brands.length === 0 && basics.length === 0 && (
            <li className="text-xs" style={{ color: 'var(--text-secondary)' }}>
              Nada con ese nombre. Prueba con una palabra más general o escríbelo a mano.
            </li>
          )}
        </ul>
      )}
    </div>
  );
}
