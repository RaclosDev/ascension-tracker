import React from 'react';
import { CheckCircle2, Circle, Edit3, Trash2 } from 'lucide-react';
import { SavedFood } from '../../types/api';
import { MacroLine } from '../nutrition/MacroLine';
import { formatNumber } from '../../utils/formatNumber';
import { portionName } from '../../utils/nutritionHelpers';

export interface DragFoodData {
  name: string;
  brand: string;
  kcal: number;
  protein: number;
  carbs: number;
  fat: number;
}

interface FoodCardProps {
  food: SavedFood;
  isSelected: boolean;
  onToggleSelect: (id: number) => void;
  onEdit: (food: SavedFood) => void;
  /** Tapping it: how much, and into which meal. */
  onLog: (food: SavedFood) => void;
  onDelete?: (id: number | string) => void;
  onDragStart: (e: React.DragEvent, data: DragFoodData) => void;
}

/** One saved food: tap to log it; the circle selects it, to add several to a meal at once. */
export default function FoodCard({
  food,
  isSelected,
  onToggleSelect,
  onEdit,
  onLog,
  onDelete,
  onDragStart,
}: FoodCardProps) {
  const handleDrag = (e: React.DragEvent) => {
    onDragStart(e, {
      name: food.name,
      brand: food.brand || '',
      kcal: food.kcalPer100g,
      protein: food.proteinPer100g,
      carbs: food.carbsPer100g,
      fat: food.fatPer100g,
    });
  };
  const serving =
    food.servingSize && food.servingSize > 0
      ? `${formatNumber(food.servingSize, 1)} g por ${portionName(food.servingLabel || 'unidad')}`
      : null;
  const meta = [food.brand, serving].filter(Boolean).join(' · ');

  return (
    <li className="mf-item" data-selected={isSelected || undefined}>
      <button
        type="button"
        className="mf-check"
        aria-pressed={isSelected}
        aria-label={`Seleccionar ${food.name}`}
        onClick={() => {
          if (food.id) onToggleSelect(food.id);
        }}
      >
        {isSelected ? <CheckCircle2 size={20} /> : <Circle size={20} />}
      </button>
      <button
        type="button"
        className="mf-item-main"
        draggable
        onClick={() => onLog(food)}
        onDragStart={handleDrag}
      >
        <span className="mf-item-text">
          <span className="mf-item-name">{food.name}</span>
          {meta && <span className="mf-item-meta">{meta}</span>}
          <MacroLine
            kcal={food.kcalPer100g}
            protein={food.proteinPer100g}
            carbs={food.carbsPer100g}
            fat={food.fatPer100g}
          />
        </span>
      </button>
      <span className="mf-item-actions">
        <button
          type="button"
          className="icon-btn mf-icon-btn"
          title="Editar"
          aria-label={`Editar ${food.name}`}
          onClick={() => onEdit(food)}
        >
          <Edit3 size={16} aria-hidden="true" />
        </button>
        {onDelete && food.id && (
          <button
            type="button"
            className="icon-btn mf-icon-btn mf-icon-danger"
            title="Eliminar"
            aria-label={`Eliminar ${food.name}`}
            onClick={() => onDelete(food.id!)}
          >
            <Trash2 size={16} aria-hidden="true" />
          </button>
        )}
      </span>
    </li>
  );
}
