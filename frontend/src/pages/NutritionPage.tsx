import { groupMealLogs } from '../utils/mealGroups';
import { QueryErrorNotice } from '../components/QueryErrorNotice';
import { startTransition, Suspense, useRef, useMemo, useState, type ReactNode } from 'react';
import { lazyWithRetry } from '../utils/lazyWithRetry';
import { useQueryClient } from '@tanstack/react-query';
import { Meal } from '../types/api';
import { Plus } from 'lucide-react';
import '../styles/athlete-nutrition.css';
import { SegmentedControl } from '../components/ui/segmented-control';
import { Skeleton } from '../components/ui/skeleton';
import { useMyNutritionPlan } from '../lib/coach/nutritionPlan';
import MacroSummaryHeader, { DayNav } from '../components/nutrition/MacroSummaryHeader';
import { NutritionDaySkeleton } from '../components/nutrition/NutritionDaySkeleton';
import { LogEditSheet } from '../components/nutrition/LogEditSheet';
import { CopyDaySheet } from '../components/nutrition/CopyDaySheet';
import { MealFoodGroup } from '../components/nutrition/MealFoodGroup';
import { useNutritionDiary } from '../hooks/nutrition/useNutritionDiary';
import { useAnyInView } from '../hooks/use-any-in-view';
import { useWarmCode } from '../hooks/use-warm-code';
import { useShortcut } from '../hooks/use-shortcut';
import { foodSearch } from '../utils/routePreload';
import { foodSaved } from '../lib/nutrition/invalidateDiary';
import { mealIndexAt } from '../lib/nutrition/mealMoments';

const MyFoodsPage = lazyWithRetry(() => import('./MyFoodsPage'));
const FoodSearchModal = lazyWithRetry(foodSearch);
const PlannedDishes = lazyWithRetry(() => import('../components/coach/PlannedDishes'));

const dayPlaceholder = <Skeleton className="h-[320px] w-full rounded-xl" />;
function AfterPlan({ date, children }: { date: string; children: ReactNode }) {
  return useMyNutritionPlan(date).isLoading ? dayPlaceholder : <>{children}</>;
}
/** Holds the day back until the coach's plan (and the card's code) are in, when there is one. */
function HoldForPlan({
  wait,
  date,
  children,
}: {
  wait: boolean;
  date: string;
  children: ReactNode;
}) {
  if (!wait) return <>{children}</>;
  return (
    <Suspense fallback={dayPlaceholder}>
      <AfterPlan date={date}>{children}</AfterPlan>
    </Suspense>
  );
}

const OPENS = [foodSearch];

export default function NutritionPage() {
  useWarmCode(OPENS);
  const queryClient = useQueryClient();
  const [copyingInto, setCopyingInto] = useState<number | null>(null);
  const {
    selectedDate,
    setSelectedDate,
    searchModalOpen,
    setSearchModalOpen,
    selectedMealIndex,
    setSelectedMealIndex,
    editingLog,
    editInputMode,
    setEditInputMode,
    isMealCollapsed,
    dragOverMealIndex,
    activeTab,
    setActiveTab,
    foodLogs,
    macros,
    meals,
    settings,
    loading,
    fetchData,
    isError,
    isFetching,
    consumed,
    toggleMealCollapse,
    handleDragStart,
    handleDrag,
    handleDragOver,
    handleDragLeave,
    handleDropOnMeal,
    copyMeal,
    handleCopyFromYesterday,
    canCopy,
    handleDeleteLog,
    handleEditLog,
    handleEditQuantityChange,
    handleEditKcal,
    handleUpdateLog,
    dayLoading,
    unread,
    setEditingLog,
  } = useNutritionDiary();

  // The same request the planned dishes make: it is asked for once.
  const coachPlan = useMyNutritionPlan(selectedDate);
  const mealGroups = useMemo(() => groupMealLogs(meals, foodLogs), [meals, foodLogs]);

  const editingMeal =
    editingLog &&
    (meals.find((_, index) => mealGroups.active[index].some((log) => log.id === editingLog.id)) ??
      mealGroups.historical.find((group) => group.logs.some((log) => log.id === editingLog.id))
        ?.meal);

  // The floating "+" only appears once every meal row's own buttons (planned or logged) are off screen,
  // so it can never sit on top of them.
  const mealsGridRef = useRef<HTMLDivElement>(null);
  const mealActionsInView = useAnyInView(
    mealsGridRef,
    '[data-meal-actions]',
    `${activeTab}-${loading}-${meals.length}`,
  );

  // The food search, opened on the meal of the hour: from the floating «+».
  const openAdd = () => {
    setSelectedMealIndex(mealIndexAt(meals));
    startTransition(() => setSearchModalOpen(true));
  };

  useShortcut(!loading && !!macros && !!settings, openAdd);

  const tabs = (
    <SegmentedControl
      options={[
        { label: 'Diario', value: 'diary' },
        { label: 'Mis alimentos', value: 'foods' },
      ]}
      value={activeTab}
      onChange={(value) => {
        if (value === 'diary' || value === 'foods') setActiveTab(value);
      }}
      className="mb-6"
    />
  );

  if (activeTab === 'diary' && loading) {
    return (
      <div>
        <h1 className="page-title-desktop">Nutrición</h1>
        {tabs}
        <NutritionDaySkeleton date={selectedDate} onDateChange={setSelectedDate} />
      </div>
    );
  }

  return (
    <div>
      <h1 className="page-title-desktop">Nutrición</h1>
      {tabs}
      {/* Sin el día no hay tarjeta que lleve la fecha: se deja sola, para poder ir a otro. */}
      {activeTab === 'diary' && isError && !(macros && settings) && (
        <div className="card day-totals mb-4">
          <DayNav date={selectedDate} onDateChange={setSelectedDate} />
        </div>
      )}
      {activeTab === 'diary' && isError && (
        <QueryErrorNotice retry={fetchData} pending={isFetching} />
      )}

      {activeTab === 'foods' ? (
        <Suspense
          fallback={
            <div className="mf-page">
              <Skeleton className="h-11 w-full mb-5" />
              <Skeleton className="h-[320px] w-full rounded-xl" />
            </div>
          }
        >
          <MyFoodsPage />
        </Suspense>
      ) : macros && settings ? (
        <>
          <button
            type="button"
            className={`fixed z-40 min-[1025px]:hidden rounded-full w-14 h-14 flex items-center justify-center bg-[var(--accent-primary)] text-[var(--accent-text)] shadow-xl hover:scale-105 active:scale-95 transition-[color,background-color,border-color,opacity,transform,filter] duration-200 motion-reduce:transition-none ${
              mealActionsInView ? 'opacity-0 scale-90 pointer-events-none' : 'opacity-100'
            }`}
            style={{
              bottom: 'calc(env(safe-area-inset-bottom, 12px) + 88px)',
              right: '1rem',
            }}
            inert={mealActionsInView}
            onClick={openAdd}
            aria-label="Añadir alimento"
          >
            <Plus size={26} strokeWidth={2.5} />
          </button>

          <div className="nutri-layout">
            <aside className="nutri-aside">
              <MacroSummaryHeader
                date={selectedDate}
                onDateChange={setSelectedDate}
                loadingDay={dayLoading}
                unread={unread}
                consumed={consumed}
                macros={macros}
                coachNotes={coachPlan.data?.notes?.trim()}
              />
            </aside>
            {/* Al cambiar de día, las comidas esperan atenuadas y sin tocar hasta que llega el nuevo. */}
            <div
              className="nutri-main"
              ref={mealsGridRef}
              aria-busy={dayLoading || undefined}
              inert={dayLoading}
            >
              {/* With a coach the planned meals arrive a moment later: the day waits for them and
                  both are drawn at once, instead of the meals dropping under the card. */}
              <HoldForPlan wait={!!macros.coachName} date={selectedDate}>
                <div className="pb-16 min-[1025px]:pb-8">
                  <div className="nutrition-meals-grid">
                    {meals.map((meal: Meal, index: number) => {
                      const logs = mealGroups.active[index];
                      const isCollapsed = isMealCollapsed(index, logs.length);

                      return (
                        <MealFoodGroup
                          key={meal.mealKey || meal.id || index}
                          meal={meal}
                          mealIndex={index}
                          logs={logs}
                          planned={
                            macros.coachName && (
                              <PlannedDishes
                                date={selectedDate}
                                dayType={macros.dayType}
                                meals={meals}
                                mealIndex={index}
                                logs={foodLogs}
                              />
                            )
                          }
                          isCollapsed={isCollapsed}
                          isDragOver={dragOverMealIndex === index}
                          onToggleCollapse={(i, e) => toggleMealCollapse(i, logs.length, e)}
                          canCopy={canCopy(meal, index)}
                          onCopyFromYesterday={async (e, i) => {
                            if ((await handleCopyFromYesterday(e, i)) === 'nothing')
                              setCopyingInto(i);
                          }}
                          onCopyFromAnotherDay={setCopyingInto}
                          onOpenAddFoodModal={(mIdx) => {
                            setSelectedMealIndex(mIdx);
                            startTransition(() => setSearchModalOpen(true));
                          }}
                          onDragStart={handleDragStart}
                          onDrag={handleDrag}
                          onDragOver={handleDragOver}
                          onDragLeave={handleDragLeave}
                          onDrop={handleDropOnMeal}
                          onEditLog={handleEditLog}
                          onDeleteLog={handleDeleteLog}
                        />
                      );
                    })}
                    {mealGroups.historical.map((group, historicalIndex) => (
                      <MealFoodGroup
                        key={group.key}
                        historical
                        meal={group.meal}
                        mealIndex={-historicalIndex - 1}
                        logs={group.logs}
                        isCollapsed={isMealCollapsed(-historicalIndex - 1, group.logs.length)}
                        isDragOver={false}
                        onToggleCollapse={(index, e) =>
                          toggleMealCollapse(index, group.logs.length, e)
                        }
                        onCopyFromYesterday={handleCopyFromYesterday}
                        onOpenAddFoodModal={() => {}}
                        onDragStart={handleDragStart}
                        onDrag={handleDrag}
                        onDragOver={() => {}}
                        onDragLeave={handleDragLeave}
                        onDrop={() => {}}
                        onEditLog={handleEditLog}
                        onDeleteLog={handleDeleteLog}
                      />
                    ))}
                  </div>
                </div>
              </HoldForPlan>
            </div>
          </div>

          {editingLog && (
            <LogEditSheet
              log={editingLog}
              mealName={editingMeal?.name ?? ''}
              meals={meals}
              onMealChange={(mealIndex) =>
                setEditingLog({
                  ...editingLog,
                  mealIndex,
                  mealKey: meals[mealIndex]?.mealKey,
                  mealName: meals[mealIndex]?.name,
                  mealIcon: meals[mealIndex]?.icon,
                })
              }
              mode={editInputMode}
              onModeChange={setEditInputMode}
              onQuantityChange={handleEditQuantityChange}
              onKcalChange={handleEditKcal}
              onSave={handleUpdateLog}
              onDelete={() => {
                const id = editingLog.id ?? editingLog.pending;
                if (id !== undefined) handleDeleteLog(id);
                setEditingLog(null);
              }}
              onClose={() => setEditingLog(null)}
            />
          )}
          {copyingInto !== null && meals[copyingInto] && (
            <CopyDaySheet
              date={selectedDate}
              meals={meals}
              mealIndex={copyingInto}
              onCopy={(source, whole) => {
                setCopyingInto(null);
                void copyMeal(source, whole ? 'all' : copyingInto);
              }}
              onClose={() => setCopyingInto(null)}
            />
          )}
          <Suspense fallback={null}>
            {searchModalOpen && (
              <FoodSearchModal
                isOpen={searchModalOpen}
                onClose={() => setSearchModalOpen(false)}
                mealIndex={selectedMealIndex}
                date={selectedDate}
                onCopyDay={(index) => {
                  setSearchModalOpen(false);
                  setCopyingInto(index);
                }}
                onLogAdded={foodSaved(queryClient)}
                meals={meals}
              />
            )}
          </Suspense>
        </>
      ) : null}
    </div>
  );
}
