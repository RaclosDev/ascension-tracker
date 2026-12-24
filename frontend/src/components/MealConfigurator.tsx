import '../styles/athlete-home.css';
import '../styles/meal-configurator.css';
import { apiErrorMessage } from '../lib/coach/api';
import { confirmAction } from '../lib/confirmation';
import { useLeaveGuard } from '../hooks/use-leave-guard';
import { useKept } from '../hooks/useSessionDraft';
import { DecimalInput } from './ui/decimal-input';
import { useQueryClient } from '@tanstack/react-query';
import { QueryErrorNotice } from './QueryErrorNotice';
import { useState, useEffect, useEffectEvent, useRef } from 'react';
import { DragDropContext, Droppable, Draggable, DropResult } from '@hello-pangea/dnd';
import { Skeleton } from './ui/skeleton';
import toast from 'react-hot-toast';
import api from '../api/client';
import { Meal } from '../types/api';
import { mealId, mergeMeals, toSave, type DraftMeal } from '../lib/nutrition/mergeMeals';

import { GripVertical, Trash2 } from 'lucide-react';

/** Same limit as NutritionService.MAX_MEALS in the server. */
const MAX_MEALS = 20;

const byPlace = (meals: Meal[]) =>
  [...meals].sort((a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0));
const repeatedName = (meals: DraftMeal[]) => {
  const names = meals.map((meal) => meal.name.trim());
  return names.find((name, index) => name && names.indexOf(name) !== index);
};

/** What was typed and not saved, over what the server had then. */
type Unsaved = { meals: DraftMeal[]; stored: string };
const isUnsaved = (value: unknown): value is Unsaved =>
  !!value &&
  typeof value === 'object' &&
  Array.isArray((value as Unsaved).meals) &&
  typeof (value as Unsaved).stored === 'string';

/** Four rows, the usual day, so the list lands where it was announced. */
function MealsSkeleton() {
  return (
    <div role="status" aria-label="Cargando comidas…" className="meal-rows">
      {[1, 2, 3, 4].map((n) => (
        <Skeleton key={n} className="meal-row-skeleton" />
      ))}
    </div>
  );
}

const sameAddress = (to: URL) => to.href === window.location.href;

export default function MealConfigurator({ onSaved }: { onSaved?: () => void }) {
  const queryClient = useQueryClient();
  const [loadError, setLoadError] = useState(false);
  const notifySaved = () => {
    void queryClient.invalidateQueries({ queryKey: ['nutritionData'] });
    void queryClient.invalidateQueries({ queryKey: ['userMeals'] });
    onSaved?.();
  };
  const [meals, setMeals] = useState<DraftMeal[]>([]);
  /** What the server has: without changes there is nothing to save. */
  const [stored, setStored] = useState('[]');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  /** Tried to save with a meal without a name: from then on, those are marked. */
  const [nameless, setNameless] = useState(false);
  const rows = useRef<HTMLDivElement>(null);
  const changed = !loading && JSON.stringify(meals) !== stored;
  const { read: readKept, keep } = useKept('meals', isUnsaved);
  const keepUnsaved = useRef(keep);
  useLeaveGuard(changed, sameAddress, () => keep(null));
  // It outlives an expired session or a reload, until it is saved or left behind.
  useEffect(() => {
    if (loading || loadError) return;
    keepUnsaved.current(changed ? { meals, stored } : null);
  }, [loading, loadError, changed, meals, stored]);
  // `saving` llega con el siguiente pintado: dos toques seguidos se colaban.
  const busy = useRef(false);
  const run = async (task: () => Promise<void>, fallback: string) => {
    if (busy.current) return;
    busy.current = true;
    setSaving(true);
    try {
      await task();
    } catch (error) {
      toast.error(apiErrorMessage(error, fallback));
    } finally {
      busy.current = false;
      setSaving(false);
    }
  };

  const handleResetDefaults = async () => {
    if (
      (meals.length > 0 || loadError) &&
      !(await confirmAction({
        title: '¿Volver a las comidas por defecto?',
        description: 'Lo que ya tienes apuntado se conserva.',
        confirmLabel: 'Restablecer',
        destructive: true,
      }))
    )
      return;
    await run(async () => {
      const res = await api.post<Meal[]>('/nutrition/meals/reset');
      const sorted = byPlace(res.data);
      setMeals(sorted);
      // They are saved already: nothing left for «Guardar» to do.
      setStored(JSON.stringify(sorted));
      setLoadError(false);
      toast.success('Comidas por defecto restablecidas');
      notifySaved();
    }, 'No se han podido restablecer las comidas');
  };

  const fetchMeals = async () => {
    setLoading(true);
    setLoadError(false);
    try {
      const now = byPlace((await api.get<Meal[]>('/nutrition/meals')).data);
      const unsaved = readKept();
      setMeals(
        unsaved ? mergeMeals(JSON.parse(unsaved.stored) as Meal[], unsaved.meals, now) : now,
      );
      setStored(JSON.stringify(now));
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

  const handleSaveAll = () => {
    // El servidor no admite dos iguales y su aviso no dice cuáles son.
    const names = meals.map((meal) => meal.name.trim());
    const unnamed = names.indexOf('');
    if (unnamed !== -1) {
      setNameless(true);
      const field =
        rows.current?.querySelectorAll<HTMLInputElement>('.meal-row-top input')[unnamed];
      field?.scrollIntoView({ block: 'center' });
      field?.focus({ preventScroll: true });
      return;
    }
    const repeated = repeatedName(meals);
    if (repeated) {
      toast.error(`Hay dos comidas que se llaman «${repeated}»`);
      return;
    }
    void run(async () => {
      const now = byPlace((await api.get<Meal[]>('/nutrition/meals')).data);
      const merged = mergeMeals(JSON.parse(stored) as Meal[], meals, now);
      const taken = repeatedName(merged);
      if (taken) {
        setMeals(merged);
        setStored(JSON.stringify(now));
        toast.error(`Hay dos comidas que se llaman «${taken}»`);
        return;
      }
      const saved = [...merged];
      // Primero las que ya había, por si una nueva se llama como otra que se acaba de renombrar.
      const put = async () => {
        const changes = toSave(saved, now);
        if (changes.length) await api.put('/nutrition/meals', changes);
      };
      await put();
      const added = merged.some((meal) => !meal.id);
      try {
        for (const [index, meal] of merged.entries()) {
          if (meal.id) continue;
          const { data } = await api.post<Meal>('/nutrition/meals', { ...meal, draft: undefined });
          saved[index] = { ...meal, id: data.id, mealKey: data.mealKey, draft: undefined };
        }
        // Las nuevas se crean al final: otra pasada las deja en su sitio.
        if (added) await put();
      } finally {
        // Las ya creadas se quedan con su id aunque falle lo demás: al reintentar no se repiten.
        if (added) setMeals(saved);
      }
      setStored(JSON.stringify(saved));
      setMeals(saved);
      toast.success('Comidas y macros actualizados');
      notifySaved();
    }, 'No se han podido guardar las comidas');
  };

  const handleAddMeal = () => {
    let name = 'Nueva comida';
    for (let n = 2; meals.some((meal) => meal.name.trim() === name); n++)
      name = `Nueva comida ${n}`;
    setMeals([...meals, { name, icon: '', draft: crypto.randomUUID() }]);
  };

  const handleDeleteMeal = async (meal: DraftMeal) => {
    const without = (list: DraftMeal[]) => list.filter((x) => mealId(x) !== mealId(meal));
    const remove = () => {
      setMeals(without);
      setStored((list) => JSON.stringify(without(JSON.parse(list) as DraftMeal[])));
    };
    if (!meal.id) {
      remove();
      return;
    }
    if (
      !(await confirmAction({
        title: '¿Borrar la comida?',
        description: 'Lo que ya tienes apuntado en ella se conserva.',
        confirmLabel: 'Borrar',
        destructive: true,
      }))
    )
      return;
    await run(async () => {
      await api.delete(`/nutrition/meals/${meal.id}`);
      // Sin volver a pedirlas: se perdería lo escrito y aún sin guardar en las demás.
      remove();
      notifySaved();
    }, 'No se ha podido eliminar la comida');
  };

  const updateMeal = (index: number, field: keyof Meal, value: string | number | null) => {
    const updated = [...meals];
    updated[index] = { ...updated[index], [field]: value } as DraftMeal;
    setMeals(updated);
  };

  if (loading) return <MealsSkeleton />;

  return (
    <div ref={rows} style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-md)' }}>
      {loadError && <QueryErrorNotice retry={fetchMeals} pending={loading} />}
      <DragDropContext onDragEnd={handleDragEnd}>
        <Droppable droppableId="mealsList">
          {(provided) => (
            <div {...provided.droppableProps} ref={provided.innerRef} className="meal-rows">
              <div className="meal-rows-head" aria-hidden="true">
                <span>Comida</span>
                <span style={{ color: 'var(--color-protein)' }}>Proteína</span>
                <span style={{ color: 'var(--color-carbs)' }}>Hidratos</span>
                <span style={{ color: 'var(--color-fat)' }}>Grasas</span>
              </div>
              {meals.map((meal, index) => (
                <Draggable key={mealId(meal)} draggableId={mealId(meal)} index={index}>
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
                          <GripVertical size={20} aria-hidden="true" />
                        </div>

                        <input
                          type="text"
                          className="form-input"
                          style={{ flex: 1 }}
                          maxLength={100}
                          value={meal.name || ''}
                          onChange={(e) => updateMeal(index, 'name', e.target.value)}
                          placeholder="Nombre"
                          aria-label="Nombre de la comida"
                          aria-invalid={(nameless && !meal.name?.trim()) || undefined}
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
                          onClick={() => void handleDeleteMeal(meal)}
                          disabled={saving}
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
                            Proteína
                          </span>
                          <DecimalInput
                            className="form-input"
                            value={meal.fixedProtein}
                            onChange={(value) => updateMeal(index, 'fixedProtein', value)}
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
                            Hidratos
                          </span>
                          <DecimalInput
                            className="form-input"
                            value={meal.fixedCarbs}
                            onChange={(value) => updateMeal(index, 'fixedCarbs', value)}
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
                            Grasas
                          </span>
                          <DecimalInput
                            className="form-input"
                            value={meal.fixedFat}
                            onChange={(value) => updateMeal(index, 'fixedFat', value)}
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
            onClick={() => void handleResetDefaults()}
            disabled={saving}
          >
            Restablecer comidas por defecto
          </button>
        </div>
      )}

      <div style={{ display: 'flex', gap: '8px' }}>
        <button
          className="btn btn-secondary"
          style={{ flex: 1 }}
          onClick={handleAddMeal}
          disabled={saving || meals.length >= MAX_MEALS}
          title={meals.length >= MAX_MEALS ? `Máximo ${MAX_MEALS} comidas` : undefined}
        >
          Añadir comida
        </button>
        <button
          className="btn btn-secondary"
          onClick={() => void handleResetDefaults()}
          disabled={saving}
          title="Restablecer las 4 comidas por defecto (Desayuno, Comida, Cena, Snacks)"
        >
          Por defecto
        </button>
      </div>

      <button
        className="btn btn-primary min-h-11"
        onClick={handleSaveAll}
        disabled={saving || meals.length === 0 || JSON.stringify(meals) === stored}
      >
        {saving ? 'Guardando…' : 'Guardar'}
      </button>
    </div>
  );
}
