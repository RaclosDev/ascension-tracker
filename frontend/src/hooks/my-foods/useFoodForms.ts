import { askField } from '@/utils/askField';
import { useEffect, useRef, useState } from 'react';
import { Recipe, SavedFood } from '../../types/api';
import api from '../../api/client';
import toast from 'react-hot-toast';
import { apiErrorMessage } from '../../lib/coach/api';
import { recipesWithFood } from '../../lib/nutrition/recipesWithFood';
import { useKept } from '../useSessionDraft';
import { offerNotice } from '../../lib/undoNotice';
import { parseNumber } from '../../utils/nutritionCalculators';
import { foodProblem, kcalFromMacros, updateManualFoodForm } from '../../utils/manualFoodForm';

/** Blank means 0 (an empty macro), but text that is not a number is an error, not a silent 0. */
const amount = (value: string): number | null => {
  if (value.trim() === '') return 0;
  const n = parseNumber(value);
  return n !== null && n >= 0 ? n : null;
};

/** Gives the recipes a food is in its new figures: read again first, in case they changed meanwhile. */
async function updateRecipes(before: SavedFood, after: SavedFood, refresh: () => void) {
  try {
    const { data } = await api.get<Recipe[]>('/nutrition/recipes');
    const outdated = recipesWithFood(data, before, after);
    const saved = await Promise.allSettled(
      outdated.map(({ id, ...recipe }) => api.put(`/nutrition/recipes/${id}`, recipe)),
    );
    const failed = saved.filter(({ status }) => status === 'rejected').length;
    if (failed) toast.error(`No se ha podido actualizar ${failed} de ${saved.length} recetas`);
    else toast.success(saved.length === 1 ? 'Receta actualizada' : 'Recetas actualizadas');
  } catch {
    toast.error('No se han podido actualizar las recetas');
  }
  refresh();
}

const BLANK_RECIPE = {
  name: '',
  description: '',
  protein: '',
  carbs: '',
  fat: '',
  kcal: '',
  servings: 1,
};
type UnsavedRecipe = { id: string | null; form: typeof BLANK_RECIPE };
const isUnsavedRecipe = (value: unknown): value is UnsavedRecipe => {
  const form = (value as UnsavedRecipe | null)?.form;
  return (
    !!form &&
    typeof form.name === 'string' &&
    typeof form.description === 'string' &&
    'id' in (value as object)
  );
};

export function useFoodForms(fetchData: () => void, recipes: Recipe[] = []) {
  /** The food being edited, as it was. */
  const before = useRef<SavedFood | null>(null);
  const [foodForm, setFoodForm] = useState({
    name: '',
    brand: '',
    protein: '',
    carbs: '',
    fat: '',
    kcal: '',
    servingSize: '',
    servingLabel: '',
  });
  // A recipe half written outlives an expired session or a reload, until it is saved or left behind.
  const { read: readRecipe, keep } = useKept('recipe', isUnsavedRecipe);
  const keepRecipe = useRef(keep);
  const [unsavedRecipe] = useState(readRecipe);
  const [recipeForm, setRecipeForm] = useState(unsavedRecipe?.form ?? BLANK_RECIPE);
  const [recipeTouched, setRecipeTouched] = useState(!!unsavedRecipe);

  const savingRef = useRef(false);
  const [saving, setSaving] = useState(false);
  const [isFoodFormOpen, setIsFoodFormOpen] = useState(false);
  const [isRecipeFormOpen, setIsRecipeFormOpen] = useState(!!unsavedRecipe);
  const [editingFoodId, setEditingFoodId] = useState<string | null>(null);
  const [editingRecipeId, setEditingRecipeId] = useState<string | null>(unsavedRecipe?.id ?? null);
  useEffect(() => {
    if (!recipeTouched) keepRecipe.current(null);
    // With an amount emptied to type another, the figures of that ingredient could not be worked out again.
    else if (!/"quantity":(0|null)\b(?!\.)/.test(recipeForm.description))
      keepRecipe.current({ id: editingRecipeId, form: recipeForm });
  }, [recipeTouched, recipeForm, editingRecipeId]);

  const toFormVal = (val: string | number | null | undefined) =>
    val !== null && val !== undefined ? val : '';

  const updateFoodForm = (field: string, value: string) =>
    setFoodForm((prev) => updateManualFoodForm(prev, field, value));

  const updateRecipeForm = (
    field: Exclude<keyof typeof recipeForm, 'servings'> | Partial<typeof recipeForm>,
    value?: string | null,
  ) => {
    setRecipeTouched(true);
    setRecipeForm((prev) =>
      typeof field === 'object'
        ? { ...prev, ...field }
        : updateManualFoodForm(prev, field, value ?? ''),
    );
  };

  const handleAddSavedFood = async (e: React.FormEvent) => {
    e.preventDefault();
    if (savingRef.current) return;
    if (!foodForm.name.trim()) {
      askField(document.getElementById('food-form-modal-nombre'));
      return;
    }
    const kcal = amount(foodForm.kcal || kcalFromMacros(foodForm));
    const protein = amount(foodForm.protein);
    const carbs = amount(foodForm.carbs);
    const fat = amount(foodForm.fat);
    const servingSize =
      foodForm.servingSize !== '' && foodForm.servingSize !== null
        ? parseNumber(foodForm.servingSize)
        : null;
    if (
      kcal === null ||
      protein === null ||
      carbs === null ||
      fat === null ||
      (foodForm.servingSize !== '' && (servingSize === null || servingSize <= 0))
    ) {
      toast.error('Revisa los números: usa solo cifras positivas');
      return;
    }
    // The form already says it, under the figures.
    if (foodProblem(foodForm)) return;
    const food = {
      name: foodForm.name,
      brand: foodForm.brand,
      kcalPer100g: kcal,
      proteinPer100g: protein,
      carbsPer100g: carbs,
      fatPer100g: fat,
    };
    const dto = {
      ...food,
      servingSize,
      servingLabel: foodForm.servingLabel || null,
    };
    savingRef.current = true;
    setSaving(true);
    try {
      if (editingFoodId) {
        await api.put(`/nutrition/my-foods/${editingFoodId}`, dto);
        const old = before.current;
        const inside = old ? recipesWithFood(recipes, old, { ...old, ...food }).length : 0;
        if (old && inside)
          offerNotice(
            inside === 1
              ? 'Actualizado. Está en 1 receta'
              : `Actualizado. Está en ${inside} recetas`,
            inside === 1 ? 'Actualizarla' : 'Actualizarlas',
            () => void updateRecipes(old, { ...old, ...food }, fetchData),
          );
        else toast.success('Actualizado');
      } else {
        await api.post('/nutrition/my-foods', dto);
        toast.success('Guardado');
      }
      setFoodForm({
        name: '',
        brand: '',
        protein: '',
        carbs: '',
        fat: '',
        kcal: '',
        servingSize: '',
        servingLabel: '',
      });
      setEditingFoodId(null);
      setIsFoodFormOpen(false);
      fetchData();
    } catch (error) {
      toast.error(apiErrorMessage(error, 'No se ha podido guardar el alimento'));
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  };

  const handleEditFood = (food: SavedFood) => {
    before.current = food;
    setFoodForm({
      name: food.name || '',
      brand: food.brand || '',
      kcal: String(toFormVal(food.kcalPer100g)),
      protein: String(toFormVal(food.proteinPer100g)),
      carbs: String(toFormVal(food.carbsPer100g)),
      fat: String(toFormVal(food.fatPer100g)),
      servingSize: String(toFormVal(food.servingSize)),
      servingLabel: food.servingLabel || '',
    });
    setEditingFoodId(String(food.id));
    setIsFoodFormOpen(true);
  };

  const handleAddRecipe = async (e: React.FormEvent) => {
    e.preventDefault();
    if (savingRef.current) return;
    if (!recipeForm.name.trim()) {
      askField(document.getElementById('recipe-name'));
      return;
    }
    const totalKcal = amount(recipeForm.kcal || kcalFromMacros(recipeForm));
    const totalProtein = amount(recipeForm.protein);
    const totalCarbs = amount(recipeForm.carbs);
    const totalFat = amount(recipeForm.fat);
    if (totalKcal === null || totalProtein === null || totalCarbs === null || totalFat === null) {
      toast.error('Revisa los números: usa solo cifras positivas');
      return;
    }
    const dto = {
      name: recipeForm.name,
      description: recipeForm.description,
      totalKcal,
      totalProtein,
      totalCarbs,
      totalFat,
      servings: recipeForm.servings,
    };
    savingRef.current = true;
    setSaving(true);
    try {
      if (editingRecipeId) {
        await api.put(`/nutrition/recipes/${editingRecipeId}`, dto);
        toast.success('Actualizada');
      } else {
        await api.post('/nutrition/recipes', dto);
        toast.success('Guardada');
      }
      closeRecipeForm();
      fetchData();
    } catch (error) {
      toast.error(apiErrorMessage(error, 'No se ha podido guardar la receta'));
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  };

  const handleEditRecipe = (recipe: Recipe) => {
    setRecipeForm({
      name: recipe.name || '',
      description: recipe.description || '',
      kcal: String(toFormVal(recipe.totalKcal)),
      protein: String(toFormVal(recipe.totalProtein)),
      carbs: String(toFormVal(recipe.totalCarbs)),
      fat: String(toFormVal(recipe.totalFat)),
      servings: recipe.servings ?? 1,
    });
    setEditingRecipeId(String(recipe.id));
    setIsRecipeFormOpen(true);
  };

  const openNewFoodForm = () => {
    setFoodForm({
      name: '',
      brand: '',
      protein: '',
      carbs: '',
      fat: '',
      kcal: '',
      servingSize: '',
      servingLabel: '',
    });
    setEditingFoodId(null);
    setIsFoodFormOpen(true);
  };

  const openNewRecipeForm = () => {
    closeRecipeForm();
    setIsRecipeFormOpen(true);
  };

  /** Cierra y olvida la receta: si no, la siguiente que se escribiera pisaría la que se editaba. */
  const closeRecipeForm = () => {
    setRecipeForm(BLANK_RECIPE);
    setRecipeTouched(false);
    setEditingRecipeId(null);
    setIsRecipeFormOpen(false);
  };

  return {
    foodForm,
    setFoodForm,
    recipeForm,
    recipeTouched,
    setRecipeForm,
    isFoodFormOpen,
    setIsFoodFormOpen,
    isRecipeFormOpen,
    setIsRecipeFormOpen,
    editingFoodId,
    editingRecipeId,
    updateFoodForm,
    updateRecipeForm,
    saving,
    handleAddSavedFood,
    handleEditFood,
    handleAddRecipe,
    handleEditRecipe,
    openNewFoodForm,
    openNewRecipeForm,
    closeRecipeForm,
    setEditingFoodId,
  };
}
