import { MacroLine } from './MacroLine';
import { MealSubtotal } from './MealSubtotal';
import React, { useMemo } from 'react';
import { ChevronDown, Copy, Plus } from 'lucide-react';
import { MealIcon } from '../MealIcon';
import { FoodLog, Macros, Meal } from '../../types/api';
import { EditingLog } from '../../types/nutrition';
import {
  amountText,
  isServing,
  logName,
  logPortion,
  roundAmount,
} from '../../utils/nutritionHelpers';
import { QuantityInput } from '../food/QuantityInput';
import { SegmentedControl } from '../ui/segmented-control';
import { SwipeableRow } from '../SwipeableRow';

interface MealFoodGroupProps {
  historical?: boolean;
  meal: Meal;
  mealIndex: number;
  logs: FoodLog[];
  /** The coach's dishes for this meal still to eat: they stay in sight, folded or not. */
  planned?: React.ReactNode;
  isCollapsed: boolean;
  isDragOver: boolean;
  editingLog: EditingLog | null;
  editInputMode: 'grams' | 'portions';
  onToggleCollapse: (index: number, e?: React.MouseEvent | React.KeyboardEvent) => void;
  onCopyFromYesterday: (e: React.MouseEvent<HTMLButtonElement>, index: number) => void;
  onOpenAddFoodModal: (mealIndex: number) => void;
  onDragStart: (e: React.DragEvent<HTMLDivElement>, log: FoodLog) => void;
  onDrag: (e: React.DragEvent<HTMLDivElement>) => void;
  onDragOver: (e: React.DragEvent<HTMLDivElement>, index: number) => void;
  onDragLeave: () => void;
  onDrop: (e: React.DragEvent<HTMLDivElement>, index: number) => void;
  onEditLog: (log: FoodLog) => void;
  onDeleteLog: (id: number | string) => void;
  onEditInputModeChange: (mode: 'grams' | 'portions') => void;
  onEditQuantityChange: (qty: number | string) => void;
  onUpdateLog: () => void;
  /** Mientras se guarda la edición: «Guardar» queda desactivado. */
  updatingLog?: boolean;
  onCancelEdit: () => void;
}

export const MealFoodGroup: React.FC<MealFoodGroupProps> = ({
  historical = false,
  meal,
  mealIndex,
  logs,
  planned,
  isCollapsed,
  isDragOver,
  editingLog,
  editInputMode,
  onToggleCollapse,
  onCopyFromYesterday,
  onOpenAddFoodModal,
  onDragStart,
  onDrag,
  onDragOver,
  onDragLeave,
  onDrop,
  onEditLog,
  onDeleteLog,
  onEditInputModeChange,
  onEditQuantityChange,
  onUpdateLog,
  updatingLog = false,
  onCancelEdit,
}) => {
  const mealSubtotal = useMemo(() => {
    return logs.reduce(
      (acc: Macros, log: FoodLog) => ({
        kcal: acc.kcal + (Number(log.kcal) || 0),
        protein: acc.protein + (Number(log.protein) || 0),
        carbs: acc.carbs + (Number(log.carbs) || 0),
        fat: acc.fat + (Number(log.fat) || 0),
      }),
      { kcal: 0, protein: 0, carbs: 0, fat: 0 },
    );
  }, [logs]);

  return (
    <div
      className="card meal-group"
      style={{
        border: isDragOver ? '2px dashed var(--color-carbs)' : undefined,
        transition: 'all 0.2s ease',
        display: 'flex',
        flexDirection: 'column',
        gap: '0.5rem',
      }}
      onDragOver={historical ? undefined : (e) => onDragOver(e, mealIndex)}
      onDragLeave={onDragLeave}
      onDrop={historical ? undefined : (e) => onDrop(e, mealIndex)}
    >
      <div
        style={{
          display: 'flex',
          flexWrap: 'wrap',
          justifyContent: 'space-between',
          alignItems: 'center',
          marginBottom: '0.25rem',
        }}
      >
        <button
          type="button"
          aria-expanded={!isCollapsed}
          aria-label={`${meal.name}, ${logs.length} alimentos, ${Math.round(mealSubtotal.kcal)} kcal`}
          onClick={(e) => onToggleCollapse(mealIndex, e)}
          style={{
            background: 'transparent',
            border: 'none',
            padding: 0,
            minHeight: '44px',
            cursor: 'pointer',
            fontWeight: 600,
            fontSize: '1.1rem',
            display: 'flex',
            alignItems: 'center',
            gap: '0.5rem',
            color: 'inherit',
            textAlign: 'left',
            // With large letters a long name breaks instead of pushing the buttons out of the screen.
            minWidth: 0,
            maxWidth: '100%',
            overflowWrap: 'anywhere',
          }}
        >
          <ChevronDown
            size={18}
            aria-hidden="true"
            data-empty={logs.length === 0 || undefined}
            className="meal-group-fold"
            style={{
              transform: isCollapsed ? 'rotate(-90deg)' : 'rotate(0deg)',
              transition: 'transform 0.2s ease',
              color: 'var(--text-secondary)',
            }}
          />
          <span style={{ marginRight: 'var(--space-xs)' }}>
            <MealIcon
              iconString={meal.icon || meal.name}
              className="w-5 h-5 inline-block text-[var(--text-secondary)]"
            />
          </span>{' '}
          {meal.name}
        </button>

        {!historical && (
          <div data-meal-actions style={{ display: 'flex', gap: '0.5rem' }}>
            <button
              type="button"
              className="btn btn-secondary btn-sm min-h-11 min-w-11 meal-group-copy"
              style={{
                padding: '0.45rem',
                borderRadius: '12px',
                color: 'var(--text-secondary)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
              }}
              title="Copiar comida de ayer"
              aria-label={`Copiar comida ${meal.name} de ayer`}
              onClick={(e) => onCopyFromYesterday(e, mealIndex)}
            >
              <Copy size={16} aria-hidden="true" />
            </button>
            <button
              type="button"
              className="btn btn-primary btn-sm min-h-11 min-w-11"
              style={{
                padding: '0.45rem 0.75rem',
                borderRadius: '12px',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
              }}
              aria-label={`Añadir alimento a ${meal.name}`}
              onClick={(e) => {
                e.stopPropagation();
                onOpenAddFoodModal(mealIndex);
              }}
            >
              <Plus size={16} />
            </button>
          </div>
        )}
      </div>

      {logs.length > 0 && <MealSubtotal mealSubtotal={mealSubtotal} isCollapsed={isCollapsed} />}
      {planned}

      {!isCollapsed && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
          {logs.length === 0 ? (
            <div
              style={{
                color: 'var(--text-secondary)',
                fontSize: '0.9rem',
                fontStyle: 'italic',
                marginTop: '0.25rem',
              }}
            >
              Sin registrar
            </div>
          ) : (
            logs.map((log: FoodLog) => (
              <div
                key={log.id}
                draggable
                onDragStart={(e) => onDragStart(e, log)}
                onDrag={(e) => onDrag(e)}
                style={{
                  background: 'var(--bg-primary)',
                  borderRadius: '12px',
                  overflow: 'hidden',
                  cursor: 'grab',
                }}
              >
                {editingLog && editingLog.id === log.id ? (
                  <div
                    style={{
                      padding: '0.75rem',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: '0.5rem',
                    }}
                  >
                    <div
                      style={{
                        fontWeight: 500,
                        marginBottom: '0.15rem',
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                      }}
                    >
                      <span>{logName(editingLog.product, meal.name)}</span>
                    </div>
                    {(() => {
                      const basePortion = logPortion(editingLog);
                      const hasPortions = basePortion !== null;
                      // Una receta solo se cuenta en raciones: sus gramos no son de verdad.
                      const serving = isServing(basePortion);
                      const multiplier =
                        hasPortions && editingLog.quantity
                          ? Number((editingLog.quantity / basePortion.amount).toFixed(2))
                          : 0;
                      const setMultiplier = (count: number) =>
                        onEditQuantityChange(roundAmount(count * (basePortion?.amount ?? 1)));

                      return (
                        <div
                          style={{
                            display: 'flex',
                            flexDirection: 'column',
                            gap: '0.75rem',
                            marginBottom: '0.25rem',
                          }}
                        >
                          {hasPortions && !serving && (
                            <div style={{ width: '100%' }}>
                              <SegmentedControl
                                options={[
                                  { label: 'Gramos', value: 'grams' },
                                  { label: 'Porción', value: 'portions' },
                                ]}
                                value={editInputMode}
                                onChange={(val: string) =>
                                  onEditInputModeChange(val as 'grams' | 'portions')
                                }
                              />
                            </div>
                          )}

                          {!hasPortions || (editInputMode === 'grams' && !serving) ? (
                            <div
                              style={{
                                display: 'flex',
                                flexDirection: 'column',
                                alignItems: 'center',
                                gap: '0.5rem',
                              }}
                            >
                              <div
                                style={{
                                  display: 'flex',
                                  gap: '0.5rem',
                                  alignItems: 'center',
                                  justifyContent: 'center',
                                }}
                              >
                                <QuantityInput
                                  className="form-input"
                                  style={{
                                    fontSize: '1.2rem',
                                    padding: '0.5rem',
                                    fontWeight: 600,
                                    width: '100px',
                                    textAlign: 'center',
                                  }}
                                  aria-label="Cantidad en gramos"
                                  value={editingLog.quantity}
                                  onValueChange={onEditQuantityChange}
                                  autoFocus
                                />
                                <span
                                  style={{
                                    fontSize: '1.1rem',
                                    color: 'var(--text-secondary)',
                                  }}
                                >
                                  g
                                </span>
                              </div>
                              <div
                                style={{
                                  display: 'flex',
                                  gap: '0.35rem',
                                  flexWrap: 'wrap',
                                  justifyContent: 'center',
                                }}
                              >
                                {[-50, -10, 10, 50].map((delta) => (
                                  <button
                                    key={delta}
                                    type="button"
                                    className="btn btn-secondary btn-sm min-h-11 min-w-11"
                                    style={{ padding: '0.2rem 0.5rem', fontSize: '0.75rem' }}
                                    onClick={() => {
                                      const current = Number(editingLog.quantity) || 0;
                                      const next = Math.max(0, current + delta);
                                      onEditQuantityChange(next);
                                    }}
                                  >
                                    {delta > 0 ? `+${delta} g` : `${delta} g`}
                                  </button>
                                ))}
                              </div>
                            </div>
                          ) : (
                            <div
                              style={{
                                display: 'flex',
                                gap: '0.5rem',
                                alignItems: 'center',
                                justifyContent: 'center',
                              }}
                            >
                              <button
                                type="button"
                                className="btn btn-secondary"
                                aria-label="Restar una porción"
                                onClick={() => setMultiplier(Math.max(0, multiplier - 1))}
                                style={{
                                  width: '44px',
                                  height: '44px',
                                  fontSize: '1.2rem',
                                  display: 'flex',
                                  alignItems: 'center',
                                  justifyContent: 'center',
                                  padding: 0,
                                }}
                              >
                                -
                              </button>
                              <QuantityInput
                                className="form-input"
                                style={{
                                  fontSize: '1.2rem',
                                  padding: '0.5rem',
                                  fontWeight: 600,
                                  width: '80px',
                                  textAlign: 'center',
                                }}
                                aria-label="Número de porciones"
                                value={multiplier}
                                onValueChange={setMultiplier}
                                autoFocus
                              />
                              <button
                                type="button"
                                className="btn btn-secondary"
                                aria-label="Sumar una porción"
                                onClick={() => setMultiplier(multiplier + 1)}
                                style={{
                                  width: '44px',
                                  height: '44px',
                                  fontSize: '1.2rem',
                                  display: 'flex',
                                  alignItems: 'center',
                                  justifyContent: 'center',
                                  padding: 0,
                                }}
                              >
                                +
                              </button>
                              <span
                                style={{
                                  fontSize: '1.1rem',
                                  color: 'var(--text-secondary)',
                                }}
                              >
                                × {basePortion.label}
                              </span>
                            </div>
                          )}
                        </div>
                      );
                    })()}
                    <MacroLine
                      kcal={editingLog.kcal}
                      protein={editingLog.protein}
                      carbs={editingLog.carbs}
                      fat={editingLog.fat}
                    />
                    <div
                      style={{
                        display: 'flex',
                        gap: '0.5rem',
                        justifyContent: 'flex-end',
                      }}
                    >
                      <button
                        type="button"
                        className="btn btn-secondary btn-sm min-h-11"
                        style={{ padding: '0.3rem 0.6rem' }}
                        onClick={onCancelEdit}
                      >
                        Cancelar
                      </button>
                      <button
                        type="button"
                        className="btn btn-primary btn-sm min-h-11"
                        style={{ padding: '0.3rem 0.6rem' }}
                        onClick={onUpdateLog}
                        disabled={updatingLog || !(Number(editingLog.quantity) > 0)}
                        aria-busy={updatingLog || undefined}
                      >
                        {updatingLog ? 'Guardando…' : 'Guardar'}
                      </button>
                    </div>
                  </div>
                ) : (
                  <SwipeableRow
                    onEdit={() => onEditLog(log)}
                    onDelete={() => log.id !== undefined && onDeleteLog(log.id)}
                  >
                    <div
                      style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                        padding: '0.75rem',
                      }}
                    >
                      <div>
                        <div style={{ fontWeight: 500, marginBottom: '0.15rem' }}>
                          {logName(log.product, meal.name)}
                        </div>
                        <div className="food-log-figures">
                          <span className="food-log-amount tabular-nums">
                            {amountText(log.quantity, logPortion(log))}
                          </span>
                          <MacroLine
                            kcal={log.kcal}
                            protein={log.protein}
                            carbs={log.carbs}
                            fat={log.fat}
                          />
                        </div>
                      </div>
                    </div>
                  </SwipeableRow>
                )}
              </div>
            ))
          )}
        </div>
      )}
    </div>
  );
};
