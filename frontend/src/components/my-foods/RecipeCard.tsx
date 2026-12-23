import React from 'react';
import { Edit3 } from 'lucide-react';
import { Recipe } from '../../types/api';
import { DragFoodData } from './FoodCard';
import { MacroLine } from '../nutrition/MacroLine';
import { ingredientPortion } from '../../lib/nutrition/recipeIngredient';
import { amountText } from '../../utils/nutritionHelpers';

interface RecipeCardProps {
  recipe: Recipe;
  onEdit: (recipe: Recipe) => void;
  /** Tapping it: how much, and into which meal. */
  onLog: (recipe: Recipe) => void;
  onDragStart?: (e: React.DragEvent, data: DragFoodData) => void;
}

/** Ingredients are stored either as free text or as a JSON list of { quantity, product }. */
function ingredientsText(description?: string | null) {
  if (!description) return null;
  try {
    if (description.startsWith('[')) {
      const parsed = JSON.parse(description);
      if (Array.isArray(parsed))
        return parsed
          .map(
            (ing) =>
              `${amountText(Number(ing.quantity) || 0, ingredientPortion(ing))} ${ing.product}`,
          )
          .join(', ');
    }
  } catch {
    /* free text */
  }
  return description;
}

export default function RecipeCard({ recipe, onEdit, onLog, onDragStart }: RecipeCardProps) {
  const handleDrag = (e: React.DragEvent) => {
    onDragStart?.(e, {
      name: recipe.name,
      brand: '',
      kcal: recipe.totalKcal,
      protein: recipe.totalProtein,
      carbs: recipe.totalCarbs,
      fat: recipe.totalFat,
    });
  };
  const ingredients = ingredientsText(recipe.description);

  return (
    <li className="mf-item">
      <button
        type="button"
        className="mf-item-main"
        onClick={() => onLog(recipe)}
        draggable={!!onDragStart}
        onDragStart={onDragStart ? handleDrag : undefined}
      >
        <span className="mf-item-text">
          <span className="mf-item-name">{recipe.name}</span>
          {ingredients && <span className="mf-item-meta">{ingredients}</span>}
          <MacroLine
            kcal={recipe.totalKcal}
            protein={recipe.totalProtein}
            carbs={recipe.totalCarbs}
            fat={recipe.totalFat}
          />
        </span>
      </button>
      <span className="mf-item-actions">
        <button
          type="button"
          className="icon-btn mf-icon-btn"
          title="Editar"
          aria-label={`Editar ${recipe.name}`}
          onClick={() => onEdit(recipe)}
        >
          <Edit3 size={16} aria-hidden="true" />
        </button>
      </span>
    </li>
  );
}
