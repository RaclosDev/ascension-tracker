import '../../styles/food-sheet.css';
import { MacroLine } from './MacroLine';
import { MealSubtotal } from './MealSubtotal';
import React, { useMemo } from 'react';
import { ChevronDown, CloudUpload, Copy, Plus, X } from 'lucide-react';
import { bringBack, takeBack } from '../../lib/pendingWrites';
import { undoNotice } from '../../lib/undoNotice';
import { formatNumber } from '../../utils/formatNumber';
import { MealIcon } from '../MealIcon';
import { FoodLog, Macros, Meal } from '../../types/api';
import { amountText, logName, logPortion } from '../../utils/nutritionHelpers';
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
  onToggleCollapse: (index: number, e?: React.MouseEvent | React.KeyboardEvent) => void;
  /** Yesterday had something in this meal. */
  canCopy?: boolean;
  onCopyFromYesterday: (e: React.MouseEvent<HTMLButtonElement>, index: number) => void;
  /** Yesterday being empty, the same button offers the days before. */
  onCopyFromAnotherDay?: (index: number) => void;
  onOpenAddFoodModal: (mealIndex: number) => void;
  onDragStart: (e: React.DragEvent<HTMLDivElement>, log: FoodLog) => void;
  onDrag: (e: React.DragEvent<HTMLDivElement>) => void;
  onDragOver: (e: React.DragEvent<HTMLDivElement>, index: number) => void;
  onDragLeave: () => void;
  onDrop: (e: React.DragEvent<HTMLDivElement>, index: number) => void;
  onEditLog: (log: FoodLog) => void;
  onDeleteLog: (id: number | string) => void;
}

export const MealFoodGroup: React.FC<MealFoodGroupProps> = ({
  historical = false,
  meal,
  mealIndex,
  logs,
  planned,
  isCollapsed,
  isDragOver,
  onToggleCollapse,
  canCopy = true,
  onCopyFromYesterday,
  onCopyFromAnotherDay,
  onOpenAddFoodModal,
  onDragStart,
  onDrag,
  onDragOver,
  onDragLeave,
  onDrop,
  onEditLog,
  onDeleteLog,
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
      data-logged={logs.length > 0 || undefined}
      style={{
        border: isDragOver ? '2px dashed var(--color-carbs)' : undefined,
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
          <span style={{ marginRight: 'var(--space-xs)' }}>
            <MealIcon
              iconString={meal.icon || meal.name}
              className="w-5 h-5 inline-block text-[var(--text-secondary)]"
            />
          </span>{' '}
          {meal.name}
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
              data-copy-meal={mealIndex}
              title={canCopy ? 'Copiar comida de ayer' : 'Copiar comida de otro día'}
              aria-label={`Copiar comida ${meal.name} de ${canCopy ? 'ayer' : 'otro día'}`}
              onClick={(e) =>
                canCopy ? onCopyFromYesterday(e, mealIndex) : onCopyFromAnotherDay?.(mealIndex)
              }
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

      {/* One food is its own total: adding it up would print the same line twice. */}
      {logs.length > (isCollapsed ? 0 : 1) && (
        <MealSubtotal mealSubtotal={mealSubtotal} isCollapsed={isCollapsed} />
      )}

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
            logs.map((log: FoodLog) =>
              log.sending ? (
                <div key={log.pending} className="food-log-open food-log-sending">
                  <FoodLogText log={log} mealName={meal.name} />
                </div>
              ) : log.pending ? (
                <div key={log.pending} className="food-log-waiting">
                  <CloudUpload size={18} aria-label="Pendiente de enviar" />
                  <span className="food-log-name">
                    {logName(log.product, meal.name)}
                    <small>{amountText(log.quantity, logPortion(log))}</small>
                  </span>
                  <span className="tabular-nums">{formatNumber(Number(log.kcal))} kcal</span>
                  <button
                    type="button"
                    className="icon-btn"
                    aria-label={`Quitar ${log.product}`}
                    onClick={() => {
                      const id = log.pending!;
                      takeBack(id);
                      undoNotice('Alimento quitado', async () => bringBack(id));
                    }}
                  >
                    <X size={18} aria-hidden="true" />
                  </button>
                </div>
              ) : (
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
                  <SwipeableRow
                    onEdit={() => onEditLog(log)}
                    onDelete={() => log.id !== undefined && onDeleteLog(log.id)}
                  >
                    <button type="button" className="food-log-open" onClick={() => onEditLog(log)}>
                      <FoodLogText log={log} mealName={meal.name} />
                    </button>
                  </SwipeableRow>
                </div>
              ),
            )
          )}
        </div>
      )}
      {planned}
    </div>
  );
};

function FoodLogText({ log, mealName }: { log: FoodLog; mealName: string }) {
  return (
    <>
      <span className="food-log-top">
        <span className="food-log-name">{logName(log.product, mealName)}</span>
        <span className="food-log-amount tabular-nums">
          {amountText(log.quantity, logPortion(log))}
        </span>
      </span>
      <MacroLine kcal={log.kcal} protein={log.protein} carbs={log.carbs} fat={log.fat} />
    </>
  );
}
