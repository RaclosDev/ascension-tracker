import { useState } from 'react';
import api from '../../api/client';
import type { PlannedFood } from '../../lib/coach/nutritionPlan';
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

/**
 * A loose food for a planned meal (rice, chicken, a yoghurt) without making a recipe of it first:
 * the same food search the athlete uses, macros per 100 g, and the grams go in the meal.
 */
export function PlanFoodSearch({
  label,
  onPick,
  onCancel,
}: {
  label: string;
  onPick: (food: PlannedFood) => void;
  onCancel: () => void;
}) {
  const [query, setQuery] = useState('');
  const [state, setState] = useState<'idle' | 'loading' | 'error'>('idle');
  const [foods, setFoods] = useState<PlannedFood[] | null>(null);
  const search = async () => {
    const q = query.trim();
    if (!q) return;
    setState('loading');
    try {
      const { data } = await api.get<Product>(`/food-external/search?q=${encodeURIComponent(q)}`);
      const products = (data.products ?? (data.product ? [data.product] : [])) as Product[];
      const seen = new Set<string>();
      setFoods(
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
      setState('error');
    }
  };
  return (
    <div className="plan-food-search">
      <div className="plan-food-search-bar">
        <input
          type="search"
          className="rounded-lg px-3 py-2 border min-w-0 min-h-11 flex-1"
          style={{ borderColor: 'var(--border-subtle)' }}
          aria-label={label}
          placeholder="Alimento: arroz, pechuga de pollo… (Intro busca)"
          value={query}
          autoFocus
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              void search();
            } else if (e.key === 'Escape') onCancel();
          }}
        />
        <button type="button" className="btn btn-secondary" onClick={() => void search()}>
          Buscar
        </button>
        <button type="button" className="btn btn-secondary" onClick={onCancel}>
          Volver a receta
        </button>
      </div>
      {state === 'loading' && <p className="text-xs">Buscando…</p>}
      {state === 'error' && (
        <p className="text-xs" role="alert">
          No se pudo buscar ahora. Prueba otra vez.
        </p>
      )}
      {foods && state === 'idle' && (
        <ul className="plan-edit-results" aria-label="Alimentos encontrados">
          {foods.length === 0 ? (
            <li className="text-xs" style={{ color: 'var(--text-secondary)' }}>
              Nada con ese nombre. Prueba con una palabra más general.
            </li>
          ) : (
            foods.map((food) => (
              <li key={food.name}>
                <button type="button" onClick={() => onPick(food)}>
                  <strong>{food.name}</strong>
                  <small>
                    {formatNumber(mealNutrition(food, 1).kcal)} kcal/100 g · P{' '}
                    {formatNumber(food.protein)} H {formatNumber(food.carbs)} G{' '}
                    {formatNumber(food.fat)}
                  </small>
                </button>
              </li>
            ))
          )}
        </ul>
      )}
    </div>
  );
}
