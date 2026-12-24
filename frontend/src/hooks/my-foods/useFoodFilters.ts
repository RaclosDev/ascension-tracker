import { useState, useMemo } from 'react';
import { Recipe, FoodLog, SavedFood } from '../../types/api';
import { foodMatcher } from '../../lib/foodSearch';
import { recipeSearchText } from '../../lib/nutrition/recipeIngredient';

const recentName = (log: FoodLog) => log.product || '';
const foodName = ({ name, brand }: SavedFood) => `${name || ''} ${brand || ''}`.trim();

export function useFoodFilters(recentFoods: FoodLog[], savedFoods: SavedFood[], recipes: Recipe[]) {
  const [searchQuery, setSearchQuery] = useState('');
  const [macroFilter, setMacroFilter] = useState('all');
  const [sortBy, setSortBy] = useState('recent');
  const [viewMode, setViewMode] = useState('grid');

  const q = searchQuery.trim();
  const matching = useMemo(
    () =>
      foodMatcher(q, [
        ...recentFoods.map(recentName),
        ...savedFoods.map(foodName),
        ...recipes.map(recipeSearchText),
      ]),
    [q, recentFoods, savedFoods, recipes],
  );

  const getPredominantMacro = (f: SavedFood) => {
    const p = f.proteinPer100g || 0;
    const c = f.carbsPer100g || 0;
    const fat = f.fatPer100g || 0;
    if (p >= c && p >= fat) return 'protein';
    if (c >= p && c >= fat) return 'carbs';
    return 'fat';
  };

  const filteredRecent = useMemo(() => matching(recentFoods, recentName), [recentFoods, matching]);

  const filteredFoods = useMemo(() => {
    const sorted = savedFoods
      .filter((f: SavedFood) => macroFilter === 'all' || getPredominantMacro(f) === macroFilter)
      .sort((a: SavedFood, b: SavedFood) => {
        if (sortBy === 'recent') {
          if (a.id && b.id) {
            if (typeof a.id === 'number' && typeof b.id === 'number') return b.id - a.id;
            return String(b.id).localeCompare(String(a.id));
          }
          return 0;
        }
        return 0;
      });
    // Best match first, unless another order was asked for.
    const found = matching(sorted, foodName);
    return sortBy === 'name_asc'
      ? [...found].sort((a, b) => (a.name || '').localeCompare(b.name || ''))
      : found;
  }, [savedFoods, matching, macroFilter, sortBy]);

  const filteredRecipes = useMemo(() => matching(recipes, recipeSearchText), [recipes, matching]);

  return {
    searchQuery,
    setSearchQuery,
    macroFilter,
    setMacroFilter,
    sortBy,
    setSortBy,
    viewMode,
    setViewMode,
    filteredRecent,
    filteredFoods,
    filteredRecipes,
    totalResults: filteredRecent.length + filteredFoods.length + filteredRecipes.length,
  };
}
