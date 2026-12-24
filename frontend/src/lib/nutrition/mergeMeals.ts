import type { Meal } from '../../types/api';

/** A meal just added has no id until it is saved: meanwhile it goes by its `draft`. */
export type DraftMeal = Meal & { draft?: string };
export const mealId = (meal: DraftMeal) => meal.draft ?? String(meal.id);

const EDITED = ['name', 'fixedProtein', 'fixedCarbs', 'fixedFat'] as const;

/**
 * What was changed here since `before`, over what the server has `now`: another device may have changed
 * the rest, added a meal or deleted one.
 */
export function mergeMeals(before: Meal[], mine: DraftMeal[], now: Meal[]): DraftMeal[] {
  const find = (list: DraftMeal[], meal: DraftMeal) => list.find((m) => mealId(m) === mealId(meal));
  const merged = now.map((there) => {
    const here = find(mine, there);
    if (!here) return there;
    const was = find(before, there);
    const changed = EDITED.filter((field) => (here[field] ?? null) !== (was?.[field] ?? null));
    return { ...there, ...Object.fromEntries(changed.map((field) => [field, here[field]])) };
  });
  const placed = mine.flatMap((meal) => (meal.id ? (find(merged, meal) ?? []) : meal));

  // Moved here, the order is the one left here; if not, the server's, with the new ones where they were put.
  const known = mine.filter((meal) => find(before, meal)).map(mealId);
  const moved = before
    .map(mealId)
    .filter((id) => known.includes(id))
    .some((id, i) => id !== known[i]);
  if (moved) return [...placed, ...merged.filter((meal) => !find(placed, meal))];
  const list: DraftMeal[] = merged.filter((meal) => find(before, meal) || !find(mine, meal));
  placed.forEach((meal, i) => {
    if (find(list, meal)) return;
    list.splice(
      i === 0 ? 0 : list.findIndex((m) => mealId(m) === mealId(placed[i - 1])) + 1,
      0,
      meal,
    );
  });
  return list;
}

/** The ones that are not in the server as they are here, each with its place. */
export const toSave = (meals: DraftMeal[], now: Meal[]) =>
  meals.flatMap((meal, sortOrder) => {
    const there = now.find((m) => m.id === meal.id);
    const same =
      there &&
      there.sortOrder === sortOrder &&
      EDITED.every((field) => (there[field] ?? null) === (meal[field] ?? null));
    return !meal.id || same ? [] : [{ ...meal, draft: undefined, sortOrder }];
  });
