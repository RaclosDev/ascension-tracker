import { groupMealLogs } from '../utils/mealGroups';
import { QueryErrorNotice } from '../components/QueryErrorNotice';
import { Suspense, useRef, useMemo, type ReactNode } from 'react';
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
import { MealFoodGroup } from '../components/nutrition/MealFoodGroup';
import { useNutritionDiary } from '../hooks/nutrition/useNutritionDiary';
import { useAnyInView } from '../hooks/use-any-in-view';
import { invalidateDiary } from '../lib/nutrition/invalidateDiary';
import { mealIndexAt } from '../lib/nutrition/mealMoments';

const MyFoodsPage = lazyWithRetry(() => import('./MyFoodsPage'));
const FoodSearchModal = lazyWithRetry(() => import('../components/FoodSearchModal'));
const PlannedMealsCard = lazyWithRetry(() => import('../components/coach/PlannedMealsCard'));

const dayPlaceholder = <Skeleton className="h-[320px] w-full rounded-xl" />;
function AfterPlan({ date, children }: { date: string; children: ReactNode }) {
  return useMyNutritionPlan(date).isPending ? dayPlaceholder : <>{children}</>;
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

export default function NutritionPage() {
  const queryClient = useQueryClient();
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
    collapsedMeals,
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
    handleCopyFromYesterday,
    handleDeleteLog,
    handleEditLog,
    handleEditQuantityChange,
    handleUpdateLog,
    updatingLog,
    dayLoading,
    setEditingLog,
  } = useNutritionDiary();

  const mealGroups = useMemo(() => groupMealLogs(meals, foodLogs), [meals, foodLogs]);

  // The floating "+" only appears once every meal row's own buttons (planned or logged) are off screen,
  // so it can never sit on top of them.
  const mealsGridRef = useRef<HTMLDivElement>(null);
  const mealActionsInView = useAnyInView(
    mealsGridRef,
    '[data-meal-actions]',
    `${activeTab}-${loading}-${meals.length}`,
  );

  // The food search, opened on the meal of the hour: from the floating «+» or the day's card.
  const openAdd = () => {
    setSelectedMealIndex(mealIndexAt(meals));
    setSearchModalOpen(true);
  };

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
                consumed={consumed}
                macros={macros}
                onAdd={openAdd}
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
                {macros.coachName && (
                  <PlannedMealsCard
                    date={selectedDate}
                    dayType={macros.dayType}
                    meals={meals}
                    logs={foodLogs}
                  />
                )}

                <div className="pb-16 min-[1025px]:pb-8">
                  {/* Under the plan the log reads as what it is: what was eaten, to edit or add to. */}
                  {macros.coachName && (
                    <h2 className="card-title nutri-log-title">
                      Lo que has anotado
                      <small>Edita una comida o añade algo fuera de la pauta</small>
                    </h2>
                  )}
                  <div className="nutrition-meals-grid">
                    {meals.map((meal: Meal, index: number) => {
                      const logs = mealGroups.active[index];
                      const isCollapsed = collapsedMeals[index];

                      return (
                        <MealFoodGroup
                          key={meal.mealKey || meal.id || index}
                          meal={meal}
                          mealIndex={index}
                          logs={logs}
                          isCollapsed={isCollapsed}
                          isDragOver={dragOverMealIndex === index}
                          editingLog={editingLog}
                          editInputMode={editInputMode}
                          onToggleCollapse={toggleMealCollapse}
                          onCopyFromYesterday={handleCopyFromYesterday}
                          onOpenAddFoodModal={(mIdx) => {
                            setSelectedMealIndex(mIdx);
                            setSearchModalOpen(true);
                          }}
                          onDragStart={handleDragStart}
                          onDrag={handleDrag}
                          onDragOver={handleDragOver}
                          onDragLeave={handleDragLeave}
                          onDrop={handleDropOnMeal}
                          onEditLog={handleEditLog}
                          onDeleteLog={handleDeleteLog}
                          onEditInputModeChange={setEditInputMode}
                          onEditQuantityChange={handleEditQuantityChange}
                          onUpdateLog={handleUpdateLog}
                          updatingLog={updatingLog}
                          onCancelEdit={() => setEditingLog(null)}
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
                        isCollapsed={Boolean(collapsedMeals[-historicalIndex - 1])}
                        isDragOver={false}
                        editingLog={editingLog}
                        editInputMode={editInputMode}
                        onToggleCollapse={toggleMealCollapse}
                        onCopyFromYesterday={handleCopyFromYesterday}
                        onOpenAddFoodModal={() => {}}
                        onDragStart={handleDragStart}
                        onDrag={handleDrag}
                        onDragOver={() => {}}
                        onDragLeave={handleDragLeave}
                        onDrop={() => {}}
                        onEditLog={handleEditLog}
                        onDeleteLog={handleDeleteLog}
                        onEditInputModeChange={setEditInputMode}
                        onEditQuantityChange={handleEditQuantityChange}
                        onUpdateLog={handleUpdateLog}
                        updatingLog={updatingLog}
                        onCancelEdit={() => setEditingLog(null)}
                      />
                    ))}
                  </div>
                </div>
              </HoldForPlan>
            </div>
          </div>

          <Suspense fallback={null}>
            {searchModalOpen && (
              <FoodSearchModal
                isOpen={searchModalOpen}
                onClose={() => setSearchModalOpen(false)}
                mealIndex={selectedMealIndex}
                date={selectedDate}
                onLogAdded={() => {
                  void invalidateDiary(queryClient);
                }}
                meals={meals}
              />
            )}
          </Suspense>
        </>
      ) : null}
    </div>
  );
}
