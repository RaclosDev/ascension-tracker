import React, { useState } from 'react';
import { Trash2 } from 'lucide-react';
import { readDecimal, showDecimal } from '../../utils/decimalText';
import { foodProblem, foodTextMax, noFigures } from '../../utils/manualFoodForm';
import { confirmLeave } from '../../hooks/use-leave-guard';
import { FoodSheet } from '../food/FoodSheet';
import { MacroFields } from '../food/MacroFields';

interface FoodFields {
  name: string;
  brand: string;
  protein: string;
  carbs: string;
  fat: string;
  kcal: string;
  servingSize: string;
  servingLabel: string;
}

interface FoodFormModalProps {
  isOpen: boolean;
  onClose: () => void;
  foodForm: FoodFields;
  updateFoodForm: (field: string, value: string) => void;
  handleAddSavedFood: (e: React.FormEvent) => void;
  saving?: boolean;
  editingFoodId: number | string | null;
  /** Resolves true once the food is really deleted; false if the user backed out or it failed. */
  handleDeleteFood?: (id: number | string) => Promise<boolean> | void;
}

function FoodForm({
  onClose,
  foodForm,
  updateFoodForm,
  handleAddSavedFood,
  saving = false,
  editingFoodId,
  handleDeleteFood,
}: Omit<FoodFormModalProps, 'isOpen'>) {
  const [opened] = useState(foodForm);
  const problem = foodProblem(foodForm);
  const close = async () => {
    const dirty = (Object.keys(opened) as (keyof FoodFields)[]).some(
      (key) => opened[key] !== foodForm[key],
    );
    if (!dirty || (await confirmLeave())) onClose();
  };

  return (
    <FoodSheet
      full
      title={editingFoodId ? 'Editar alimento' : 'Crear alimento'}
      pending={saving}
      onClose={() => void close()}
      onSubmit={handleAddSavedFood}
      actions={
        editingFoodId && handleDeleteFood ? (
          <button
            type="button"
            className="workout-sheet-close"
            aria-label="Eliminar alimento"
            onClick={() => {
              // Close only once the deletion is confirmed and done: backing out keeps the form open.
              void (async () => {
                if ((await handleDeleteFood(editingFoodId)) === true) onClose();
              })();
            }}
          >
            <Trash2 size={18} aria-hidden="true" />
          </button>
        ) : undefined
      }
      footer={
        <button
          type="submit"
          className="btn btn-primary"
          disabled={saving || !!problem || noFigures(foodForm)}
          aria-busy={saving}
        >
          Guardar
        </button>
      }
    >
      <div className="food-fields">
        <div>
          <label htmlFor="food-form-modal-nombre" className="form-label">
            Nombre
          </label>
          <input
            id="food-form-modal-nombre"
            className="form-input"
            required
            maxLength={foodTextMax(foodForm.brand)}
            value={foodForm.name}
            onChange={(e) => updateFoodForm('name', e.target.value)}
          />
        </div>
        <div>
          <label htmlFor="food-form-modal-marca" className="form-label">
            Marca
          </label>
          <input
            id="food-form-modal-marca"
            className="form-input"
            maxLength={foodTextMax(foodForm.name)}
            value={foodForm.brand}
            onChange={(e) => updateFoodForm('brand', e.target.value)}
          />
        </div>

        <MacroFields
          id="food-form-modal"
          legend="Por 100 g"
          values={foodForm}
          onChange={updateFoodForm}
        />
        {problem && (
          <p role="alert" className="food-field-error">
            {problem}
          </p>
        )}

        <div className="food-fields-pair">
          <div>
            <label htmlFor="food-form-modal-racion-g" className="form-label">
              Ración (g)
            </label>
            <input
              id="food-form-modal-racion-g"
              inputMode="decimal"
              className="form-input"
              placeholder="Ej: 30"
              value={showDecimal(foodForm.servingSize)}
              onChange={(e) => {
                const value = readDecimal(e.target.value);
                if (value !== null) updateFoodForm('servingSize', value);
              }}
            />
          </div>
          <div>
            <label htmlFor="food-form-modal-etiqueta-racion" className="form-label">
              Nombre de la ración
            </label>
            <input
              id="food-form-modal-etiqueta-racion"
              className="form-input"
              placeholder="Ej: 1 cazo"
              maxLength={100}
              value={foodForm.servingLabel}
              onChange={(e) => updateFoodForm('servingLabel', e.target.value)}
            />
          </div>
        </div>
      </div>
    </FoodSheet>
  );
}

export default function FoodFormModal({ isOpen, ...props }: FoodFormModalProps) {
  return isOpen ? <FoodForm {...props} /> : null;
}
