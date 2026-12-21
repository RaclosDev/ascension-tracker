import React, { useEffect, useRef, useState, useMemo } from 'react';
import FoodSearchModal from '../FoodSearchModal';
import { Plus, Trash2 } from 'lucide-react';
import { formatNumber } from '../../utils/formatNumber';
import { readDecimal, showDecimal } from '../../utils/decimalText';

export interface RecipeForm {
  name: string;
  description: string;
  protein: string;
  carbs: string;
  fat: string;
  kcal: string;
}

export interface RecipeIngredient {
  product: string;
  quantity: number;
  kcal: number;
  protein: number;
  carbs: number;
  fat: number;
}

interface RecipeFormModalProps {
  isOpen: boolean;
  onToggle: () => void;
  recipeForm: RecipeForm;
  updateRecipeForm: (field: keyof RecipeForm | Partial<RecipeForm>, value?: string | null) => void;
  handleAddRecipe: (e: React.FormEvent) => void;
  saving?: boolean;
  editingRecipeId: number | string | null;
  onCancelEdit: () => void;
  handleDeleteRecipe: (id: number | string) => void;
}

export default function RecipeFormModal({
  isOpen,
  onToggle,
  recipeForm,
  updateRecipeForm,
  handleAddRecipe,
  saving = false,
  editingRecipeId,
  onCancelEdit,
  handleDeleteRecipe,
}: RecipeFormModalProps) {
  const [searchOpen, setSearchOpen] = useState(false);
  const formRef = useRef<HTMLFormElement>(null);
  // El formulario va debajo de las listas: al pulsar «Editar» en una receta hay que traerlo a la vista.
  useEffect(() => {
    if (isOpen && editingRecipeId) formRef.current?.scrollIntoView({ block: 'center' });
  }, [isOpen, editingRecipeId]);
  const typeAmount = (field: 'protein' | 'carbs' | 'fat' | 'kcal', text: string) => {
    const value = readDecimal(text);
    if (value !== null) updateRecipeForm(field, value);
  };
  const ingredients = useMemo<RecipeIngredient[]>(() => {
    try {
      const parsed: unknown = JSON.parse(recipeForm.description);
      return Array.isArray(parsed) ? (parsed as RecipeIngredient[]) : [];
    } catch {
      return [];
    }
  }, [recipeForm.description]);

  const setIngredients = (next: RecipeIngredient[]) => {
    const totals = next.reduce(
      (acc, ing) => ({
        kcal: acc.kcal + (ing.kcal || 0),
        protein: acc.protein + (ing.protein || 0),
        carbs: acc.carbs + (ing.carbs || 0),
        fat: acc.fat + (ing.fat || 0),
      }),
      { kcal: 0, protein: 0, carbs: 0, fat: 0 },
    );
    updateRecipeForm({
      description: JSON.stringify(next),
      kcal: String(Math.round(totals.kcal * 10) / 10),
      protein: String(Math.round(totals.protein * 10) / 10),
      carbs: String(Math.round(totals.carbs * 10) / 10),
      fat: String(Math.round(totals.fat * 10) / 10),
    });
  };

  const addIngredient = (food: Partial<RecipeIngredient>) => {
    setIngredients([
      ...ingredients,
      {
        product: food.product || '',
        quantity: food.quantity || 100,
        kcal: food.kcal || 0,
        protein: food.protein || 0,
        carbs: food.carbs || 0,
        fat: food.fat || 0,
      },
    ]);
  };

  const removeIngredient = (index: number) => {
    const newIngs = [...ingredients];
    newIngs.splice(index, 1);
    setIngredients(newIngs);
  };

  return (
    <>
      <form
        ref={formRef}
        onSubmit={handleAddRecipe}
        style={{
          marginBottom: '0.75rem',
          display: 'flex',
          flexDirection: 'column',
          gap: '0.5rem',
          padding: '0.6rem',
          background: 'var(--bg-secondary)',
          borderRadius: '10px',
          border: '1px solid var(--border-subtle)',
        }}
      >
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            cursor: 'pointer',
          }}
          onClick={onToggle}
        >
          <h3 style={{ fontSize: '0.85rem', margin: 0, color: 'var(--text-secondary)' }}>
            {editingRecipeId ? 'Editar receta' : 'Crear receta con ingredientes'}
          </h3>
          <span style={{ fontSize: '0.9rem', color: 'var(--text-secondary)' }}>
            {isOpen ? '' : '+'}
          </span>
        </div>
        {isOpen && (
          <div
            style={{ display: 'flex', flexDirection: 'column', gap: '0.6rem', marginTop: '0.4rem' }}
          >
            <input
              className="form-input"
              placeholder="Nombre de receta"
              required
              value={recipeForm.name}
              onChange={(e) => updateRecipeForm('name', e.target.value)}
              style={{ padding: '0.4rem 0.6rem', fontSize: '0.9rem', fontWeight: 600 }}
            />

            <div style={{ background: 'rgba(0,0,0,0.2)', padding: '0.5rem', borderRadius: '8px' }}>
              <h4
                style={{
                  margin: '0 0 0.5rem 0',
                  fontSize: '0.8rem',
                  color: 'var(--text-secondary)',
                }}
              >
                Ingredientes
              </h4>

              {ingredients.length > 0 ? (
                <div
                  style={{
                    display: 'flex',
                    flexDirection: 'column',
                    gap: '0.4rem',
                    marginBottom: '0.5rem',
                  }}
                >
                  {ingredients.map((ing, idx) => (
                    <div
                      key={idx}
                      style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                        fontSize: '0.8rem',
                        background: 'var(--bg-card)',
                        padding: '0.4rem',
                        borderRadius: '6px',
                      }}
                    >
                      <div style={{ display: 'flex', flexDirection: 'column' }}>
                        <span style={{ fontWeight: 500 }}>{ing.product}</span>
                        <span style={{ color: 'var(--text-muted)', fontSize: '0.75rem' }}>
                          {formatNumber(ing.quantity, 1)} g · {formatNumber(ing.kcal)} kcal
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() => removeIngredient(idx)}
                        aria-label={`Eliminar ingrediente ${ing.product}`}
                        style={{
                          background: 'none',
                          border: 'none',
                          color: 'var(--color-danger)',
                          cursor: 'pointer',
                          padding: '0.2rem',
                        }}
                      >
                        <Trash2 size={14} />
                      </button>
                    </div>
                  ))}
                </div>
              ) : (
                <p
                  style={{
                    fontSize: '0.8rem',
                    color: 'var(--text-muted)',
                    fontStyle: 'italic',
                    margin: '0 0 0.5rem 0',
                  }}
                >
                  No hay ingredientes. ¡Añade algunos!
                </p>
              )}

              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => setSearchOpen(true)}
                style={{
                  width: '100%',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: '0.3rem',
                  fontSize: '0.8rem',
                }}
              >
                <Plus size={14} /> Añadir ingrediente
              </button>
            </div>

            <div
              style={{
                display: 'grid',
                gridTemplateColumns: '1fr 1fr',
                gap: '0.3rem',
                opacity: ingredients.length > 0 ? 0.7 : 1,
                pointerEvents: ingredients.length > 0 ? 'none' : 'auto',
              }}
            >
              <input
                inputMode="decimal"
                className="form-input"
                placeholder="Prot total"
                value={showDecimal(recipeForm.protein)}
                onChange={(e) => typeAmount('protein', e.target.value)}
                style={{ padding: '0.35rem 0.5rem', fontSize: '0.85rem' }}
              />
              <input
                inputMode="decimal"
                className="form-input"
                placeholder="Carb total"
                value={showDecimal(recipeForm.carbs)}
                onChange={(e) => typeAmount('carbs', e.target.value)}
                style={{ padding: '0.35rem 0.5rem', fontSize: '0.85rem' }}
              />
              <input
                inputMode="decimal"
                className="form-input"
                placeholder="Grasa total"
                value={showDecimal(recipeForm.fat)}
                onChange={(e) => typeAmount('fat', e.target.value)}
                style={{ padding: '0.35rem 0.5rem', fontSize: '0.85rem' }}
              />
              <input
                inputMode="decimal"
                className="form-input"
                placeholder="Kcal total"
                value={showDecimal(recipeForm.kcal)}
                onChange={(e) => typeAmount('kcal', e.target.value)}
                style={{ padding: '0.35rem 0.5rem', fontSize: '0.85rem' }}
              />
            </div>

            <div style={{ display: 'flex', gap: '0.3rem' }}>
              {editingRecipeId && (
                <>
                  <button
                    type="button"
                    className="btn btn-secondary"
                    style={{ padding: '0.4rem', flex: 1, fontSize: '0.85rem' }}
                    onClick={onCancelEdit}
                  >
                    Cancelar
                  </button>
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
                    }}
                    onClick={() => handleDeleteRecipe(editingRecipeId)}
                    aria-label="Eliminar receta"
                    title="Eliminar receta"
                  >
                    <Trash2 size={16} />
                  </button>
                </>
              )}
              <button
                type="submit"
                disabled={saving}
                aria-busy={saving}
                className="btn btn-primary"
                style={{ padding: '0.4rem', flex: 2, fontSize: '0.85rem', fontWeight: 600 }}
              >
                {editingRecipeId ? 'Actualizar receta' : 'Guardar receta'}
              </button>
            </div>
          </div>
        )}
      </form>
      {/* Fuera del formulario: el «Buscar» o «Guardar» de dentro burbujea por React y enviaba la receta. */}
      <FoodSearchModal
        isOpen={searchOpen}
        onClose={() => setSearchOpen(false)}
        onCustomAdd={addIngredient}
      />
    </>
  );
}
