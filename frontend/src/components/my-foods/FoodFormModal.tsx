import React from 'react';
import { X, Trash2 } from 'lucide-react';
import { readDecimal, showDecimal } from '../../utils/decimalText';

interface FoodForm {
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
  foodForm: FoodForm;
  updateFoodForm: (field: string, value: string) => void;
  handleAddSavedFood: (e: React.FormEvent) => void;
  saving?: boolean;
  editingFoodId: number | string | null;
  /** Resolves true once the food is really deleted; false if the user backed out or it failed. */
  handleDeleteFood?: (id: number | string) => Promise<boolean> | void;
}

export default function FoodFormModal({
  isOpen,
  onClose,
  foodForm,
  updateFoodForm,
  handleAddSavedFood,
  saving = false,
  editingFoodId,
  handleDeleteFood,
}: FoodFormModalProps) {
  if (!isOpen) return null;

  return (
    <div
      className="modal-backdrop"
      style={{
        position: 'fixed',
        inset: 0,
        background: 'rgba(0,0,0,0.75)',
        backdropFilter: 'blur(6px)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        zIndex: 9999,
        padding: '1rem',
      }}
    >
      <div
        className="card"
        role="dialog"
        aria-modal="true"
        aria-labelledby="food-form-modal-title"
        style={{
          maxWidth: '450px',
          width: '100%',
          background: 'var(--bg-primary)',
          border: '1px solid var(--border-subtle)',
          borderRadius: '16px',
          padding: '1.25rem',
          display: 'flex',
          flexDirection: 'column',
          gap: '1rem',
          boxShadow: '0 20px 25px -5px rgba(0, 0, 0, 0.5)',
        }}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <h3
            id="food-form-modal-title"
            style={{
              fontSize: '1.1rem',
              margin: 0,
              color: 'var(--text-primary)',
              display: 'flex',
              alignItems: 'center',
              gap: '0.5rem',
            }}
          >
            {editingFoodId ? 'Editar alimento' : 'Crear alimento'}
          </h3>
          <button onClick={onClose} className="close-btn" aria-label="Cerrar">
            <X size={20} />
          </button>
        </div>

        <form
          onSubmit={handleAddSavedFood}
          style={{ display: 'flex', flexDirection: 'column', gap: '0.8rem' }}
        >
          <div>
            <label htmlFor="food-form-modal-nombre" className="form-label">
              Nombre *
            </label>
            <input
              id="food-form-modal-nombre"
              className="form-input"
              required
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
              value={foodForm.brand}
              onChange={(e) => updateFoodForm('brand', e.target.value)}
            />
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.8rem' }}>
            <div>
              <label htmlFor="food-form-modal-prot-100g" className="form-label">
                Prot / 100 g
              </label>
              <input
                id="food-form-modal-prot-100g"
                inputMode="decimal"
                className="form-input"
                value={showDecimal(foodForm.protein)}
                onChange={(e) => {
                  const value = readDecimal(e.target.value);
                  if (value !== null) updateFoodForm('protein', value);
                }}
              />
            </div>
            <div>
              <label htmlFor="food-form-modal-carb-100g" className="form-label">
                Carb / 100 g
              </label>
              <input
                id="food-form-modal-carb-100g"
                inputMode="decimal"
                className="form-input"
                value={showDecimal(foodForm.carbs)}
                onChange={(e) => {
                  const value = readDecimal(e.target.value);
                  if (value !== null) updateFoodForm('carbs', value);
                }}
              />
            </div>
            <div>
              <label htmlFor="food-form-modal-grasa-100g" className="form-label">
                Grasa / 100 g
              </label>
              <input
                id="food-form-modal-grasa-100g"
                inputMode="decimal"
                className="form-input"
                value={showDecimal(foodForm.fat)}
                onChange={(e) => {
                  const value = readDecimal(e.target.value);
                  if (value !== null) updateFoodForm('fat', value);
                }}
              />
            </div>
            <div>
              <label htmlFor="food-form-modal-kcal-100g" className="form-label">
                Kcal / 100 g
              </label>
              <input
                id="food-form-modal-kcal-100g"
                inputMode="decimal"
                className="form-input"
                value={showDecimal(foodForm.kcal)}
                onChange={(e) => {
                  const value = readDecimal(e.target.value);
                  if (value !== null) updateFoodForm('kcal', value);
                }}
              />
            </div>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.8rem' }}>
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
                Etiqueta ración
              </label>
              <input
                id="food-form-modal-etiqueta-racion"
                className="form-input"
                placeholder="Ej: 1 cazo"
                value={foodForm.servingLabel}
                onChange={(e) => updateFoodForm('servingLabel', e.target.value)}
              />
            </div>
          </div>

          <div style={{ display: 'flex', gap: '0.5rem', marginTop: '0.5rem' }}>
            {editingFoodId && handleDeleteFood && (
              <button
                type="button"
                style={{
                  padding: '0.4rem 0.6rem',
                  fontSize: '0.85rem',
                  background: 'rgba(239,68,68,0.1)',
                  border: '1px solid rgba(239,68,68,0.3)',
                  color: 'var(--color-danger)',
                  borderRadius: '8px',
                  cursor: 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
                onClick={() => {
                  // Close only once the deletion is confirmed and done: backing out keeps the form open.
                  void (async () => {
                    if ((await handleDeleteFood(editingFoodId)) === true) onClose();
                  })();
                }}
                title="Eliminar alimento"
                aria-label="Eliminar alimento"
              >
                <Trash2 size={16} />
              </button>
            )}
            <button
              type="button"
              className="btn btn-secondary"
              style={{ flex: 1 }}
              onClick={onClose}
            >
              Cancelar
            </button>
            <button
              type="submit"
              className="btn btn-primary"
              style={{ flex: 1 }}
              disabled={saving}
              aria-busy={saving}
            >
              {editingFoodId ? 'Actualizar' : 'Guardar'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
