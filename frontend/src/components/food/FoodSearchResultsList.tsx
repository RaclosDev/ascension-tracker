import { useEffect, useRef, useState, type ReactNode } from 'react';
import { CalendarDays, Check, ChevronRight, Flame, Plus, Search } from 'lucide-react';
import { normalizeString } from '../../lib/workout/format';
import { foodQuery, matchFoods } from '@/lib/foodSearch';
import { GENERIC_FOODS } from '../../lib/nutrition/generic-foods';
import { EVERYDAY_FOODS } from '../../lib/nutrition/everyday-foods';
import { getSanitizedKcal } from '../../utils/portionHelper';
import { FoodLog } from '../../types/api';
import { offBrand, offName } from '../../utils/searchHelper';
import { formatNumber } from '../../utils/formatNumber';
import { GRAMS_PER_SERVING, isServing, logPortion, recentFood } from '../../utils/nutritionHelpers';
import {
  byFullName,
  diaryEntry,
  foodOfLog,
  fullName,
  pickedOff,
  pickedRecent,
  pickedSaved,
  type Picked,
} from '../../lib/nutrition/pickFood';
import { useProgressiveList } from '../../hooks/useProgressiveList';
import { Skeleton } from '../ui/skeleton';

/** «360 kcal · P 7 g · H 79 g · G 0,6 g», como en el resto de la app. */
const macroText = (kcal = 0, protein = 0, carbs = 0, fat = 0) =>
  `${formatNumber(kcal)} kcal · P ${formatNumber(protein, 1)} g · H ${formatNumber(carbs, 1)} g · G ${formatNumber(fat, 1)} g`;

export type SavedFoodExtended = {
  id?: number | string;
  name: string;
  brand?: string;
  kcalPer100g?: number;
  proteinPer100g?: number;
  carbsPer100g?: number;
  fatPer100g?: number;
  servingSize?: number;
  servingLabel?: string;
  isRecipe?: boolean;
  kcal?: number;
  protein?: number;
  carbs?: number;
  fat?: number;
};

const BASIC_FOODS: SavedFoodExtended[] = [...GENERIC_FOODS, ...EVERYDAY_FOODS];

interface FoodSearchResultsListProps {
  query: string;
  savedFoods: SavedFoodExtended[];
  recentLogs: FoodLog[];
  offResults: Array<Record<string, unknown>>;
  onSelectRecent: (log: FoodLog) => void;
  /** `amount`: the one of the last time, when it was logged lately. */
  onSelectSaved: (food: SavedFoodExtended, amount?: number) => void;
  onSelectOff: (product: Record<string, unknown>) => void;
  onOpenManual: () => void;
  /** Writes down kcal alone; a recipe has no use for it. */
  onOpenQuick?: () => void;
  /** Writes it down as it is, without leaving the list. False when it could not. */
  onQuickAdd?: (picked: Picked) => void;
  /** Brings the whole meal from another day. */
  onCopyDay?: () => void;
  /** Mientras llegan los productos de fuera: su sitio, con barras. */
  searching?: boolean;
  /** Looks beyond what is saved; missing once it has been done for this text. */
  onSearch?: () => void;
  /** The search is over and brought nothing. */
  nothingFound?: boolean;
}

/** The rest come up when looked for. */
const RECENT_SHOWN = 8;

export function FoodSearchResultsList({
  query,
  savedFoods,
  recentLogs,
  offResults,
  onSelectRecent,
  onSelectSaved,
  onSelectOff,
  onOpenManual,
  onOpenQuick,
  onQuickAdd,
  onCopyDay,
  searching = false,
  onSearch,
  nothingFound = false,
}: FoodSearchResultsListProps) {
  const qLower = normalizeString(query.trim());

  const asked = foodQuery(query);
  const recentName = (log: FoodLog) => log.product;
  const foodName = (food: { name?: string; brand?: string }) =>
    `${food.name ?? ''} ${food.brand ?? ''}`.trim();
  const direct =
    !qLower ||
    recentLogs.some((log) => asked.score(recentName(log))) ||
    [...savedFoods, ...BASIC_FOODS].some((food) => asked.score(foodName(food)));
  /** As it was typed; only when nothing at all matches, forgiving a slip. */
  const matching = <T,>(list: T[], nameOf: (item: T) => string) =>
    direct ? matchFoods(list, nameOf, asked) : list.filter((item) => asked.close(nameOf(item)));

  const filteredRecent = qLower
    ? matching(recentLogs, recentName)
    : recentLogs.slice(0, RECENT_SHOWN);

  const known = byFullName([...BASIC_FOODS, ...savedFoods]);
  // One just logged is enough once: its row already brings the last amount.
  const lately = new Set(
    filteredRecent.flatMap((log) => {
      const food = foodOfLog(log, known);
      return food ? [normalizeString(fullName(food))] : [];
    }),
  );
  const unlisted = savedFoods.filter((f) => !lately.has(normalizeString(fullName(f))));
  const filteredSaved = qLower ? matching(unlisted, foodName) : unlisted;
  // Up to 500 foods and as many recipes: painted in batches as the list scrolls.
  const { visible, hasMore, sentinelRef } = useProgressiveList(filteredSaved);

  // A plate written down by its kcal that is called like a basic food is not that food.
  const byServing = (log: FoodLog) => isServing(logPortion(log));

  // The same food once: what the user already has goes before the basic one.
  const listed = new Set([
    ...filteredRecent
      .filter((log) => !byServing(log))
      .map((log) => normalizeString(recentFood(log.product).name)),
    ...filteredSaved.map((food) => normalizeString(food.name || '')),
  ]);
  const filteredGeneric = qLower
    ? matching(
        BASIC_FOODS.filter((f) => !listed.has(normalizeString(f.name))),
        foodName,
      )
    : [];

  return (
    <div className="food-results">
      {!qLower && (onCopyDay || onOpenQuick) && (
        <div className="food-other-ways">
          {onCopyDay && (
            <button type="button" onClick={onCopyDay}>
              <CalendarDays size={20} aria-hidden="true" />
              <span>Copiar de otro día</span>
              <ChevronRight size={18} aria-hidden="true" />
            </button>
          )}
          {onOpenQuick && (
            <button type="button" onClick={onOpenQuick}>
              <Flame size={20} aria-hidden="true" />
              <span>Solo kcal</span>
              <ChevronRight size={18} aria-hidden="true" />
            </button>
          )}
        </div>
      )}
      {filteredRecent.length > 0 && (
        <FoodGroup title="Últimos alimentos">
          {filteredRecent.map((log) => {
            const amount = Number(log.quantity) || 100;
            const food = foodOfLog(log, known);
            if (food)
              return (
                <SavedPick
                  key={log.id}
                  food={food}
                  amount={amount}
                  onPick={onSelectSaved}
                  onQuickAdd={onQuickAdd}
                />
              );
            const per100 = 100 / amount;
            return (
              <FoodPick
                key={log.id}
                name={recentFood(log.product).name}
                kcal={(Number(log.kcal) || 0) * per100}
                protein={(Number(log.protein) || 0) * per100}
                carbs={(Number(log.carbs) || 0) * per100}
                fat={(Number(log.fat) || 0) * per100}
                per={byServing(log) ? 'ración' : '100 g'}
                onPick={() => onSelectRecent(log)}
                quick={pickedRecent(log)}
                onQuickAdd={onQuickAdd}
              />
            );
          })}
        </FoodGroup>
      )}
      {filteredSaved.length > 0 && (
        <FoodGroup title="Mis alimentos">
          {visible.map((food) => (
            <SavedPick
              key={`${food.isRecipe ? 'r' : 'f'}${food.id}`}
              food={food}
              onPick={onSelectSaved}
              onQuickAdd={onQuickAdd}
            />
          ))}
          {hasMore && <div ref={sentinelRef} aria-hidden="true" style={{ minHeight: 1 }} />}
        </FoodGroup>
      )}
      {filteredGeneric.length > 0 && (
        <FoodGroup title="Alimentos básicos">
          {filteredGeneric.map((food: SavedFoodExtended) => (
            <SavedPick key={food.id} food={food} onPick={onSelectSaved} onQuickAdd={onQuickAdd} />
          ))}
        </FoodGroup>
      )}
      {(searching || offResults.length > 0) && (
        <FoodGroup title="Resultados" busy={searching}>
          {searching &&
            offResults.length === 0 &&
            [1, 2, 3].map((n) => <Skeleton key={n} className="h-14 w-full rounded-lg" />)}
          {offResults.map((p, idx) => {
            const nut = (p.nutriments || {}) as Record<string, unknown>;
            const per100 = (key: string) => Number(nut[`${key}_100g`] ?? nut[key] ?? 0) || 0;
            return (
              <FoodPick
                key={(p.code as string) || idx}
                name={offName(p) || 'Producto'}
                brand={offBrand(p)}
                kcal={getSanitizedKcal(nut)}
                protein={per100('proteins')}
                carbs={per100('carbohydrates')}
                fat={per100('fat')}
                per="100 g"
                onPick={() => onSelectOff(p)}
                quick={pickedOff(p)}
                onQuickAdd={onQuickAdd}
              />
            );
          })}
        </FoodGroup>
      )}
      {onSearch && query.trim() && !searching && (
        <button type="button" className="btn btn-primary food-results-new" onClick={onSearch}>
          <Search size={18} aria-hidden="true" />
          <span>Buscar «{query.trim()}»</span>
        </button>
      )}
      {nothingFound && <p className="food-results-none">Sin resultados</p>}
      <button type="button" className="btn btn-secondary food-results-new" onClick={onOpenManual}>
        <Plus size={18} aria-hidden="true" />
        <span>{query.trim() ? `Crear «${query.trim()}»` : 'Crear alimento'}</span>
      </button>
    </div>
  );
}

function FoodGroup({
  title,
  busy,
  children,
}: {
  title: string;
  busy?: boolean;
  children: ReactNode;
}) {
  return (
    <section aria-busy={busy || undefined}>
      <h3>{title}</h3>
      {children}
    </section>
  );
}

function SavedPick({
  food,
  amount,
  onPick,
  onQuickAdd,
}: {
  food: SavedFoodExtended;
  /** What was had of it the last time. */
  amount?: number;
  onPick: (food: SavedFoodExtended, amount?: number) => void;
  onQuickAdd?: (picked: Picked) => void;
}) {
  return (
    <FoodPick
      name={food.name}
      brand={food.brand}
      kcal={food.kcalPer100g ?? food.kcal}
      protein={food.proteinPer100g ?? food.protein}
      carbs={food.carbsPer100g ?? food.carbs}
      fat={food.fatPer100g ?? food.fat}
      per={food.isRecipe ? 'ración' : '100 g'}
      onPick={() => onPick(food, amount)}
      quick={pickedSaved(food, amount)}
      onQuickAdd={onQuickAdd}
    />
  );
}

/** One food of any list: its name, what it carries and per how much. */
function FoodPick({
  name,
  brand,
  kcal,
  protein,
  carbs,
  fat,
  per,
  onPick,
  quick,
  onQuickAdd,
}: {
  name: string;
  brand?: string;
  kcal?: number;
  protein?: number;
  carbs?: number;
  fat?: number;
  per: string;
  onPick: () => void;
  quick: Picked;
  onQuickAdd?: (picked: Picked) => void;
}) {
  const now = diaryEntry(quick);
  return (
    <div className="food-row">
      <button type="button" className="food-pick" onClick={onPick}>
        <span className="food-pick-name">
          {name} {brand && <small>{brand}</small>}
        </span>
        <span className="food-pick-facts">
          {/* With the amount beside the «+», the figures are the ones it adds. */}
          {onQuickAdd
            ? macroText(now.kcal, now.protein, now.carbs, now.fat)
            : macroText(kcal, protein, carbs, fat)}
          {!onQuickAdd && <span>{per}</span>}
        </span>
      </button>
      {onQuickAdd && (
        <QuickAdd
          name={name}
          amount={per === 'ración' ? servings(quick.quantity) : `${formatNumber(quick.quantity)} g`}
          add={() => onQuickAdd(quick)}
        />
      )}
    </div>
  );
}

const servings = (quantity: number) => {
  const count = quantity / GRAMS_PER_SERVING;
  return `${formatNumber(count, 2)} ${count === 1 ? 'ración' : 'rac.'}`;
};

/** Adds the food with one tap, in the amount it shows; the tick says it is in. */
function QuickAdd({ name, amount, add }: { name: string; amount: string; add: () => void }) {
  const [done, setDone] = useState(false);
  const timer = useRef<number | undefined>(undefined);
  useEffect(() => () => window.clearTimeout(timer.current), []);
  return (
    <button
      type="button"
      className="food-quick"
      data-done={done || undefined}
      disabled={done}
      aria-label={`Añadir ${amount} de ${name}`}
      onClick={() => {
        if (done) return;
        add();
        setDone(true);
        // The same again is another helping: the button comes back.
        timer.current = window.setTimeout(() => setDone(false), 1_500);
      }}
    >
      {done ? (
        <Check size={20} strokeWidth={3} aria-hidden="true" />
      ) : (
        <Plus size={20} aria-hidden="true" />
      )}
      <span>{amount}</span>
    </button>
  );
}
