import '../styles/athlete-home.css';
import { confirmAction } from '../lib/confirmation';
import { useQueryClient } from '@tanstack/react-query';
import { QueryErrorNotice } from './QueryErrorNotice';
import { useState, useEffect, useEffectEvent } from 'react';
import { DragDropContext, Droppable, Draggable, DropResult } from '@hello-pangea/dnd';
import toast from 'react-hot-toast';
import api from '../api/client';
import { Meal } from '../types/api';

import { Trash2 } from 'lucide-react';

/** Same limit as NutritionService.MAX_MEALS in the server. */
const MAX_MEALS = 20;

export default function MealConfigurator({ onSaved }: { onSaved?: () => void }) {
  const queryClient = useQueryClient();
  const [loadError, setLoadError] = useState(false);
  const notifySaved = () => {
    void queryClient.invalidateQueries({ queryKey: ['nutritionData'] });
    void queryClient.invalidateQueries({ queryKey: ['userMeals'] });
    onSaved?.();
  };
  const [meals, setMeals] = useState<Meal[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  const handleResetDefaults = async () => {
    setSaving(true);
    try {
      const res = await api.post<Meal[]>('/nutrition/meals/reset');
      setMeals([...res.data].sort((a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0)));
      setLoadError(false);
      toast.success('Comidas por defecto restablecidas');
      notifySaved();
    } catch {
      toast.error('Error al restablecer comidas');
    } finally {
      setSaving(false);
      setLoading(false);
    }
  };

  const fetchMeals = async () => {
    setLoading(true);
    setLoadError(false);
    try {
      const res = await api.get('/nutrition/meals');
      const sorted = res.data.sort((a: Meal, b: Meal) => (a.sortOrder || 0) - (b.sortOrder || 0));
      setMeals(sorted);
    } catch {
      setLoadError(true);
    } finally {
      setLoading(false);
    }
  };

  const loadInitialMeals = useEffectEvent(() => fetchMeals());
  useEffect(() => {
    loadInitialMeals();
  }, []);

  const handleDragEnd = (result: DropResult) => {
    if (!result.destination) return;
    const items = Array.from(meals);
    const [reorderedItem] = items.splice(result.source.index, 1);
    items.splice(result.destination.index, 0, reorderedItem);
    setMeals(items);
  };

  const handleSaveAll = async () => {
    setSaving(true);
    try {
      const payload = meals
        .filter((m) => m.id)
        .map((m, i) => ({
          ...m,
          sortOrder: i,
        }));
      await api.put('/nutrition/meals', payload);
      toast.success('Comidas y macros actualizados');
      notifySaved();
    } catch {
      toast.error('Error al guardar comidas');
    } finally {
      setSaving(false);
    }
  };

  const handleAddMeal = async () => {
    setSaving(true);
    try {
      await api.post('/nutrition/meals', { name: 'Nueva Comida', icon: '' });
      await fetchMeals();
      notifySaved();
    } catch {
      toast.error('Error al añadir comida');
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteMeal = async (id: number) => {
    if (
      !(await confirmAction({
        title: 'Eliminar comida',
        description:
          '¿Eliminar esta comida? Sus registros anteriores seguirán disponibles en el historial.',
        confirmLabel: 'Eliminar comida',
        destructive: true,
      }))
    )
      return;
    setSaving(true);
    try {
      await api.delete(`/nutrition/meals/${id}`);
      await fetchMeals();
      notifySaved();
    } catch {
      toast.error('Error al eliminar comida');
    } finally {
      setSaving(false);
    }
  };

  const updateMeal = (index: number, field: keyof Meal, value: string | number | null) => {
    const updated = [...meals];
    updated[index] = { ...updated[index], [field]: value } as Meal;
    setMeals(updated);
  };

  if (loading) return <div className="spinner" style={{ margin: 'auto' }} />;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-md)' }}>
      {loadError && <QueryErrorNotice retry={fetchMeals} pending={loading} />}
      <DragDropContext onDragEnd={handleDragEnd}>
        <Droppable droppableId="mealsList">
          {(provided) => (
            <div {...provided.droppableProps} ref={provided.innerRef} className="meal-rows">
              <div className="meal-rows-head" aria-hidden="true">
                <span>Comida</span>
                <span style={{ color: 'var(--color-protein)' }}>Proteínas (g)</span>
                <span style={{ color: 'var(--color-carbs)' }}>Hidratos (g)</span>
                <span style={{ color: 'var(--color-fat)' }}>Grasas (g)</span>
              </div>
              {meals.map((meal, index) => (
                <Draggable
                  key={(meal.id || index).toString()}
                  draggableId={(meal.id || index).toString()}
                  index={index}
                >
                  {(provided, snapshot) => (
                    <div
                      ref={provided.innerRef}
                      {...provided.draggableProps}
                      className="meal-row"
                      data-dragging={snapshot.isDragging ? '' : undefined}
                      style={provided.draggableProps.style}
                    >
                      <div className="meal-row-top">
                        <div
                          {...provided.dragHandleProps}
                          aria-label={`Mover ${meal.name || 'comida'}`}
                          style={{
                            padding: '10px',
                            cursor: 'grab',
                            color: 'var(--text-secondary)',
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            touchAction: 'none',
                          }}
                        >
                          <svg
                            width="24"
                            height="24"
                            viewBox="0 0 24 24"
                            fill="none"
                            stroke="currentColor"
                            strokeWidth="2"
                            strokeLinecap="round"
                            strokeLinejoin="round"
                          >
                            <line x1="8" y1="6" x2="21" y2="6"></line>
                            <line x1="8" y1="12" x2="21" y2="12"></line>
                            <line x1="8" y1="18" x2="21" y2="18"></line>
                            <line x1="3" y1="6" x2="3.01" y2="6"></line>
                            <line x1="3" y1="12" x2="3.01" y2="12"></line>
                            <line x1="3" y1="18" x2="3.01" y2="18"></line>
                          </svg>
                        </div>

                        <input
                          type="text"
                          className="form-input"
                          style={{ flex: 1 }}
                          value={meal.name || ''}
                          onChange={(e) => updateMeal(index, 'name', e.target.value)}
                          placeholder="Nombre"
                          aria-label="Nombre de la comida"
                        />
                        <button
                          className="btn"
                          style={{
                            width: '44px',
                            height: '44px',
                            padding: 0,
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            background: 'transparent',
                            border: 'none',
                            color: 'var(--color-danger)',
                          }}
                          onClick={() => {
                            if (meal.id) handleDeleteMeal(meal.id);
                          }}
                          disabled={saving || !meal.id}
                          title="Eliminar comida"
                          aria-label={`Eliminar ${meal.name || 'comida'}`}
                        >
                          <Trash2 size={18} />
                        </button>
                      </div>

                      <div className="meal-row-macros">
                        <label>
                          <span
                            style={{
                              fontSize: '0.7rem',
                              color: 'var(--color-protein)',
                              fontWeight: 600,
                            }}
                          >
                            Proteínas (g)
                          </span>
                          <input
                            type="number"
                            className="form-input"
                            inputMode="decimal"
                            value={meal.fixedProtein ?? ''}
                            onChange={(e) => {
                              const val = e.target.value;
                              updateMeal(
                                index,
                                'fixedProtein',
                                val === '' ? null : parseFloat(val),
                              );
                            }}
                            placeholder="Auto"
                          />
                        </label>
                        <label>
                          <span
                            style={{
                              fontSize: '0.7rem',
                              color: 'var(--color-carbs)',
                              fontWeight: 600,
                            }}
                          >
                            Hidratos (g)
                          </span>
                          <input
                            type="number"
                            className="form-input"
                            inputMode="decimal"
                            value={meal.fixedCarbs ?? ''}
                            onChange={(e) => {
                              const val = e.target.value;
                              updateMeal(index, 'fixedCarbs', val === '' ? null : parseFloat(val));
                            }}
                            placeholder="Auto"
                          />
                        </label>
                        <label>
                          <span
                            style={{
                              fontSize: '0.7rem',
                              color: 'var(--color-fat)',
                              fontWeight: 600,
                            }}
                          >
                            Grasas (g)
                          </span>
                          <input
                            type="number"
                            className="form-input"
                            inputMode="decimal"
                            value={meal.fixedFat ?? ''}
                            onChange={(e) => {
                              const val = e.target.value;
                              updateMeal(index, 'fixedFat', val === '' ? null : parseFloat(val));
                            }}
                            placeholder="Auto"
                          />
                        </label>
                      </div>
                    </div>
                  )}
                </Draggable>
              ))}
              {provided.placeholder}
            </div>
          )}
        </Droppable>
      </DragDropContext>

      {meals.length === 0 && (
        <div
          style={{
            padding: '20px',
            textAlign: 'center',
            background: 'var(--bg-glass)',
            borderRadius: 'var(--radius-md)',
            color: 'var(--text-secondary)',
          }}
        >
          <p style={{ margin: '0 0 12px 0' }}>No tienes comidas configuradas.</p>
          <button
            className="btn btn-secondary btn-sm"
            onClick={handleResetDefaults}
            disabled={saving}
          >
            Restablecer comidas por defecto
          </button>
        </div>
      )}

      <div style={{ display: 'flex', gap: '8px' }}>
        <button
          className="btn btn-secondary"
          style={{ flex: 1, borderStyle: 'dashed' }}
          onClick={handleAddMeal}
          disabled={saving || meals.length >= MAX_MEALS}
          title={meals.length >= MAX_MEALS ? `Máximo ${MAX_MEALS} comidas` : undefined}
        >
          Añadir comida
        </button>
        <button
          className="btn btn-secondary"
          style={{ borderStyle: 'dashed' }}
          onClick={handleResetDefaults}
          disabled={saving}
          title="Restablecer las 4 comidas por defecto (Desayuno, Comida, Cena, Snacks)"
        >
          Por defecto
        </button>
      </div>

      <button
        className="btn btn-primary min-h-11"
        onClick={handleSaveAll}
        disabled={saving || loading || meals.length === 0}
      >
        {saving ? 'Guardando…' : 'Guardar comidas y macros'}
      </button>
    </div>
  );
}
