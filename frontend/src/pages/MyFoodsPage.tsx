import type { SavedFoodExtended } from '../components/food/FoodSearchResultsList';
import { FoodSheet } from '../components/food/FoodSheet';
import ErrorBoundary from '../components/ErrorBoundary';
import { QueryErrorNotice } from '../components/QueryErrorNotice';
import { useState, useEffect, useMemo, useRef, Suspense } from 'react';
import { lazyWithRetry } from '../utils/lazyWithRetry';
import { foodSearch } from '../utils/routePreload';
import { Skeleton } from '../components/ui/skeleton';
import { useProgressiveList } from '../hooks/useProgressiveList';
import { useMyFoodsData } from '../hooks/my-foods/useMyFoodsData';
import { useFoodFilters } from '../hooks/my-foods/useFoodFilters';
import { useFoodForms } from '../hooks/my-foods/useFoodForms';
import { useScannerAndOCR } from '../hooks/my-foods/useScannerAndOCR';
import { useAiAssistant } from '../hooks/my-foods/useAiAssistant';
import { useMealSelection } from '../hooks/my-foods/useMealSelection';

import { FoodFiltersBar } from '../components/my-foods/FoodFiltersBar';
import { BulkSelectionToolbar } from '../components/my-foods/BulkSelectionToolbar';
import FoodFormModal from '../components/my-foods/FoodFormModal';
import RecipeFormModal from '../components/my-foods/RecipeFormModal';
import MealSelectorModal from '../components/my-foods/MealSelectorModal';
import FoodCard from '../components/my-foods/FoodCard';
import RecipeCard from '../components/my-foods/RecipeCard';
import AiFoodModal from '../components/my-foods/AiFoodModal';

import {
  Barcode,
  Bookmark,
  Check,
  ChevronDown,
  CookingPot,
  Loader2,
  Pencil,
  Plus,
  Image as ImageIcon,
  Sparkles,
} from 'lucide-react';
import { Recipe, FoodLog, SavedFood } from '../types/api';
import { amountText, isFoodRegistered, logPortion, recentFood } from '../utils/nutritionHelpers';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { recipeAsFood } from '../hooks/food/useFoodSearchLists';
import { useLocalToday } from '../hooks/use-local-today';
import { foodSaved } from '../lib/nutrition/invalidateDiary';
import { mealIndexAt } from '../lib/nutrition/mealMoments';
import { byFullName, diaryEntry, foodOfLog, pickedSaved } from '../lib/nutrition/pickFood';
import { latestDiaryDay, nutritionDayQuery } from '../lib/queries';
import { formatNumber } from '../utils/formatNumber';
import '../styles/athlete-workout.css';
import '../styles/my-foods.css';
const BarcodeScanner = lazyWithRetry(() => import('../components/BarcodeScanner'), {
  piece: true,
});
const FoodSearchModal = lazyWithRetry(foodSearch);

function SectionHead({
  title,
  count,
  note,
  open,
  onToggle,
}: {
  title: string;
  count: number;
  note?: string;
  open: boolean;
  onToggle: () => void;
}) {
  return (
    <h2 className="mf-section-head">
      <button type="button" aria-expanded={open} onClick={onToggle}>
        <span className="wk-title">{title}</span>
        <span className="wk-note mf-section-note tabular-nums">
          {count}
          {note && ` · ${note}`}
        </span>
        <ChevronDown size={16} aria-hidden="true" className="mf-chevron" />
      </button>
    </h2>
  );
}

export default function MyFoodsPage() {
  const {
    recentFoods,
    savedFoods,
    recipes,
    isLoading,
    fetchData,
    isError,
    isFetching,
    deleteFoodsBulk,
    deleteRecipe,
    deleteSavedFood,
  } = useMyFoodsData();

  const [searchFilter, setSearchFilter] = useState('all');
  const [foodToLog, setFoodToLog] = useState<{
    food: SavedFoodExtended;
    amount?: number;
  } | null>(null);
  const [logToRepeat, setLogToRepeat] = useState<FoodLog | null>(null);
  const queryClient = useQueryClient();
  const today = useLocalToday();
  // The diary has already asked for its day: the meals come from there.
  const diary = useQuery({ ...nutritionDayQuery(today), enabled: !!(foodToLog || logToRepeat) });
  const diaryMeals = (diary.data ?? latestDiaryDay(queryClient))?.meals ?? [];
  const addButtonRef = useRef<HTMLButtonElement>(null);
  const filters = useFoodFilters(recentFoods, savedFoods, recipes);
  // Up to 500 of each: painted in batches as the page scrolls.
  const foodRows = useProgressiveList(filters.filteredFoods);
  const recipeRows = useProgressiveList(filters.filteredRecipes);
  const known = useMemo(
    () => byFullName([...(savedFoods as SavedFoodExtended[]), ...recipes.map(recipeAsFood)]),
    [savedFoods, recipes],
  );
  const forms = useFoodForms(fetchData, recipes);

  const [isActionMenuOpen, setIsActionMenuOpen] = useState(false);
  const ai = useAiAssistant(fetchData);

  const scanner = useScannerAndOCR(
    fetchData,
    setIsActionMenuOpen,
    forms.setEditingFoodId,
    forms.setFoodForm,
    forms.setIsFoodFormOpen,
    forms.isFoodFormOpen || forms.isRecipeFormOpen,
  );

  const meals = useMealSelection(savedFoods);

  useEffect(() => {
    (window as unknown as { __testScanBarcode?: (code: string) => void }).__testScanBarcode =
      scanner.handleScanBarcode;
    return () => {
      delete (window as unknown as { __testScanBarcode?: unknown }).__testScanBarcode;
    };
  }, [scanner.handleScanBarcode]);

  const [expandedSections, setExpandedSections] = useState({
    recent: true,
    foods: true,
    recipes: true,
  });
  const toggleSection = (sec: keyof typeof expandedSections) =>
    setExpandedSections((p) => ({ ...p, [sec]: !p[sec] }));

  // With nothing in it a section is noise: under «Todo» only what there is, or one way to start.
  const has = {
    foods: filters.filteredFoods.length > 0,
    recipes: filters.filteredRecipes.length > 0,
    recent: filters.filteredRecent.length > 0,
  };
  const showsSection = (section: keyof typeof has) =>
    searchFilter === section || (searchFilter === 'all' && has[section]);
  // Nothing saved nor logged yet: no filters nor second «+», only the way to start.
  const blank = !isError && !recentFoods.length && !savedFoods.length && !recipes.length;
  const nothing = searchFilter === 'all' && !has.foods && !has.recipes && !has.recent;

  const emptyText = (fallback: string) =>
    filters.searchQuery ? 'Nada coincide con la búsqueda.' : fallback;

  if (isLoading)
    return (
      <div className="mf-page">
        <Skeleton className="h-11 w-full mb-5" />
        <Skeleton className="h-[320px] w-full rounded-xl" />
      </div>
    );

  return (
    <div className="mf-page">
      {isError && <QueryErrorNotice retry={fetchData} pending={isFetching} />}
      <FoodFiltersBar
        blank={blank}
        searchQuery={filters.searchQuery}
        setSearchQuery={filters.setSearchQuery}
        searchFilter={searchFilter}
        setSearchFilter={setSearchFilter}
        viewMode={filters.viewMode}
        setViewMode={filters.setViewMode}
        totalResults={filters.totalResults}
        filteredRecentCount={filters.filteredRecent.length}
        filteredFoodsCount={filters.filteredFoods.length}
        filteredRecipesCount={filters.filteredRecipes.length}
        macroFilter={filters.macroFilter}
        setMacroFilter={filters.setMacroFilter}
        sortBy={filters.sortBy}
        setSortBy={filters.setSortBy}
        action={
          !blank && (
            <button
              ref={addButtonRef}
              type="button"
              aria-label={searchFilter === 'recipes' ? 'Crear receta' : 'Crear alimento'}
              title={searchFilter === 'recipes' ? 'Crear receta' : 'Crear alimento'}
              className="btn btn-primary mf-create-btn"
              onClick={() => {
                if (searchFilter === 'recipes') forms.openNewRecipeForm();
                else setIsActionMenuOpen(true);
              }}
            >
              <Plus size={20} aria-hidden="true" />
            </button>
          )
        }
      />

      <div className="mf-layout" data-filter={searchFilter}>
        {nothing && (
          <div className="card track-empty mf-nothing">
            {filters.searchQuery || filters.macroFilter !== 'all' ? (
              <p>Nada coincide con la búsqueda.</p>
            ) : (
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => setIsActionMenuOpen(true)}
              >
                <Plus size={18} aria-hidden="true" /> Crear alimento
              </button>
            )}
          </div>
        )}
        {showsSection('foods') && (
          <section className="card wk-panel mf-section mf-foods">
            <SectionHead
              title="Mis alimentos"
              count={filters.filteredFoods.length}
              note="valores por 100 g"
              open={expandedSections.foods}
              onToggle={() => toggleSection('foods')}
            />
            {expandedSections.foods && (
              <>
                <BulkSelectionToolbar
                  selectedCount={meals.selectedFoods.size}
                  onBulkDelete={async () => {
                    if (await deleteFoodsBulk(meals.selectedFoods)) meals.clearSelection();
                  }}
                  onClearSelection={meals.clearSelection}
                  onOpenMealSelector={meals.openMealSelector}
                />
                {filters.filteredFoods.length === 0 ? (
                  <p className="wk-empty">{emptyText('Aún no has guardado ningún alimento.')}</p>
                ) : (
                  <ul className="mf-list" data-view={filters.viewMode}>
                    {foodRows.visible.map((f: SavedFood) => (
                      <FoodCard
                        key={f.id}
                        food={f}
                        isSelected={f.id !== undefined && meals.selectedFoods.has(Number(f.id))}
                        onToggleSelect={meals.toggleFoodSelection}
                        onLog={(food) => setFoodToLog({ food: food as SavedFoodExtended })}
                        onEdit={(food) => forms.handleEditFood(food)}
                        onDelete={deleteSavedFood}
                        onDragStart={(e, d) => scanner.handleDragStart(e, d)}
                      />
                    ))}
                    {foodRows.hasMore && (
                      <li ref={foodRows.sentinelRef} aria-hidden="true" style={{ minHeight: 1 }} />
                    )}
                  </ul>
                )}
              </>
            )}
          </section>
        )}

        {showsSection('recipes') && (
          <section
            className="card wk-panel mf-section mf-recipes"
            data-drop={scanner.dragOverTarget === 'recipes' || undefined}
            onDragOver={(e) => scanner.handleDragOver(e, 'recipes')}
            onDragLeave={scanner.handleDragLeave}
            onDrop={scanner.handleDropOnRecipes}
          >
            <SectionHead
              title="Mis recetas"
              count={filters.filteredRecipes.length}
              open={expandedSections.recipes}
              onToggle={() => toggleSection('recipes')}
            />
            {expandedSections.recipes &&
              (filters.filteredRecipes.length === 0 ? (
                <p className="wk-empty">{emptyText('Aún no has guardado ninguna receta.')}</p>
              ) : (
                <ul className="mf-list">
                  {recipeRows.visible.map((r: Recipe) => (
                    <RecipeCard
                      key={r.id}
                      recipe={r}
                      onEdit={forms.handleEditRecipe}
                      onLog={(recipe) => setFoodToLog({ food: recipeAsFood(recipe) })}
                    />
                  ))}
                  {recipeRows.hasMore && (
                    <li ref={recipeRows.sentinelRef} aria-hidden="true" style={{ minHeight: 1 }} />
                  )}
                </ul>
              ))}
          </section>
        )}

        {showsSection('recent') && (
          <section className="card wk-panel mf-section mf-recent">
            <SectionHead
              title="Recientes"
              count={filters.filteredRecent.length}
              open={expandedSections.recent}
              onToggle={() => toggleSection('recent')}
            />
            {expandedSections.recent &&
              (filters.filteredRecent.length === 0 ? (
                <p className="wk-empty">
                  {emptyText('Lo que registres en el diario aparecerá aquí.')}
                </p>
              ) : (
                <ul className="mf-list">
                  {filters.filteredRecent.map((f: FoodLog) => {
                    const { name } = recentFood(f.product);
                    const registered = isFoodRegistered(name, savedFoods, recipes);
                    const food = foodOfLog(f, known);
                    const now = food ? diaryEntry(pickedSaved(food, f.quantity)) : f;
                    return (
                      <li key={f.id} className="mf-item">
                        <button
                          type="button"
                          className="mf-item-main"
                          onClick={() =>
                            food ? setFoodToLog({ food, amount: f.quantity }) : setLogToRepeat(f)
                          }
                        >
                          <span className="mf-item-text">
                            <span className="mf-item-name">{name}</span>
                            <span className="mf-item-meta tabular-nums">
                              {amountText(f.quantity, logPortion(now))} · {formatNumber(now.kcal)}{' '}
                              kcal
                            </span>
                          </span>
                        </button>
                        {registered ? (
                          <span className="icon-btn mf-icon-btn mf-saved" title="Guardado">
                            <Check size={18} aria-label="Guardado" />
                          </span>
                        ) : (
                          <button
                            type="button"
                            className="icon-btn mf-icon-btn"
                            title="Guardar en mis alimentos"
                            aria-label={`Guardar ${name} en mis alimentos`}
                            onClick={() => scanner.saveRecentAsFood({ ...f, product: name })}
                          >
                            <Bookmark size={18} aria-hidden="true" />
                          </button>
                        )}
                      </li>
                    );
                  })}
                </ul>
              ))}
          </section>
        )}
      </div>

      <FoodFormModal
        isOpen={forms.isFoodFormOpen}
        onClose={() => {
          forms.setIsFoodFormOpen(false);
          forms.setEditingFoodId(null);
        }}
        foodForm={forms.foodForm}
        updateFoodForm={forms.updateFoodForm}
        handleAddSavedFood={forms.handleAddSavedFood}
        saving={forms.saving}
        editingFoodId={forms.editingFoodId}
        handleDeleteFood={deleteSavedFood}
      />
      <RecipeFormModal
        isOpen={forms.isRecipeFormOpen}
        onClose={forms.closeRecipeForm}
        recipeForm={forms.recipeForm}
        touched={forms.recipeTouched}
        updateRecipeForm={forms.updateRecipeForm}
        handleAddRecipe={forms.handleAddRecipe}
        saving={forms.saving}
        editingRecipeId={forms.editingRecipeId}
        handleDeleteRecipe={async (id) => {
          if (await deleteRecipe(id)) forms.closeRecipeForm();
        }}
      />

      <Suspense fallback={null}>
        {(foodToLog || logToRepeat) && !diary.isLoading && (
          <FoodSearchModal
            isOpen
            initialFood={foodToLog?.food}
            initialAmount={foodToLog?.amount}
            initialLog={logToRepeat ?? undefined}
            meals={diaryMeals}
            mealIndex={mealIndexAt(diaryMeals)}
            date={today}
            onLogAdded={foodSaved(queryClient)}
            onClose={() => {
              setFoodToLog(null);
              setLogToRepeat(null);
            }}
          />
        )}
      </Suspense>

      <MealSelectorModal
        isOpen={meals.isMealSelectorOpen}
        onClose={() => meals.setIsMealSelectorOpen(false)}
        selectedFoods={meals.selectedFoods}
        savedFoods={savedFoods}
        bulkQuantities={meals.bulkQuantities}
        setBulkQuantities={meals.setBulkQuantities}
        mealSelectorDate={meals.mealSelectorDate}
        setMealSelectorDate={meals.setMealSelectorDate}
        handleBulkAddToMeal={meals.handleBulkAddToMeal}
      />

      <AiFoodModal
        isOpen={ai.isAiModalOpen}
        onClose={() => {
          ai.cancelListening();
          ai.setIsAiModalOpen(false);
        }}
        aiQuery={ai.aiQuery}
        setAiQuery={ai.setAiQuery}
        isListening={ai.isListening}
        toggleListening={ai.toggleListening}
        handleAiSubmit={ai.handleAiSubmit}
        pendingAiCount={ai.pendingAiCount}
      />

      {isActionMenuOpen && (
        <FoodSheet title="Crear alimento" onClose={() => setIsActionMenuOpen(false)}>
          <div className="mf-create">
            <button
              type="button"
              className="mf-create-option"
              onClick={() => {
                setIsActionMenuOpen(false);
                ai.setIsAiModalOpen(true);
              }}
            >
              <Sparkles size={20} aria-hidden="true" />
              Describirlo con IA
            </button>
            <button
              type="button"
              className="mf-create-option"
              onClick={() => {
                setIsActionMenuOpen(false);
                scanner.setIsScannerOpen(true);
              }}
            >
              <Barcode size={20} aria-hidden="true" />
              Escanear el código de barras
            </button>
            <button
              type="button"
              className="mf-create-option"
              onClick={() => {
                scanner.ocrFileRef.current?.click();
              }}
            >
              <ImageIcon size={20} aria-hidden="true" />
              Fotografiar la etiqueta
            </button>
            <button
              type="button"
              className="mf-create-option"
              onClick={() => {
                setIsActionMenuOpen(false);
                forms.openNewFoodForm();
              }}
            >
              <Pencil size={20} aria-hidden="true" />
              Rellenarlo a mano
            </button>
            <button
              type="button"
              className="mf-create-option"
              onClick={() => {
                setIsActionMenuOpen(false);
                forms.openNewRecipeForm();
              }}
            >
              <CookingPot size={20} aria-hidden="true" />
              Crear una receta
            </button>
          </div>
        </FoodSheet>
      )}

      {scanner.isScannerOpen && (
        <FoodSheet
          title="Escanear"
          onClose={() => scanner.setIsScannerOpen(false)}
          returnFocus={() => addButtonRef.current}
        >
          {scanner.lookupError && (
            <div className="mf-scan-error" role="alert">
              <p>{scanner.lookupError}</p>
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => {
                  scanner.setIsScannerOpen(false);
                  forms.openNewFoodForm();
                }}
              >
                <Plus size={18} aria-hidden="true" /> Crear alimento
              </button>
            </div>
          )}

          {scanner.isLookingUpCode ? (
            <div className="flex flex-col items-center justify-center py-10 gap-3">
              <Loader2 className="w-8 h-8 animate-spin text-[var(--accent-primary)]" />
              <p className="mf-scan-wait">Buscando el producto…</p>
            </div>
          ) : scanner.scannedProduct ? (
            <div className="mf-scan">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <h4 className="mf-scan-name">{scanner.scannedProduct.name}</h4>
                  {scanner.scannedProduct.brand && (
                    <p className="mf-scan-brand">{scanner.scannedProduct.brand}</p>
                  )}
                </div>
                {scanner.scannedProduct.imageUrl && (
                  <img
                    src={scanner.scannedProduct.imageUrl}
                    alt={scanner.scannedProduct.name}
                    className="w-16 h-16 object-cover rounded-lg"
                  />
                )}
              </div>

              <dl className="wk-stats mf-scan-facts" data-cols="4">
                <div>
                  <dt>Kcal</dt>
                  <dd className="tabular-nums">{scanner.scannedProduct.kcal}</dd>
                </div>
                <div>
                  <dt>Proteína</dt>
                  <dd className="tabular-nums">
                    {String(
                      Math.round((Number(scanner.scannedProduct.protein) || 0) * 10) / 10,
                    ).replace('.', ',')}{' '}
                    g
                  </dd>
                </div>
                <div>
                  <dt>Hidratos</dt>
                  <dd className="tabular-nums">
                    {String(
                      Math.round((Number(scanner.scannedProduct.carbs) || 0) * 10) / 10,
                    ).replace('.', ',')}{' '}
                    g
                  </dd>
                </div>
                <div>
                  <dt>Grasa</dt>
                  <dd className="tabular-nums">
                    {String(
                      Math.round((Number(scanner.scannedProduct.fat) || 0) * 10) / 10,
                    ).replace('.', ',')}{' '}
                    g
                  </dd>
                </div>
              </dl>

              <div className="flex gap-2 mt-2">
                <button
                  className="btn btn-primary flex-1 py-2 text-sm font-medium"
                  disabled={scanner.savingScan}
                  aria-busy={scanner.savingScan}
                  onClick={scanner.handleSaveScannedProduct}
                >
                  Guardar
                </button>
                <button
                  className="btn btn-secondary flex-1 py-2 text-sm font-medium"
                  onClick={scanner.handleEditScannedProduct}
                >
                  Editar
                </button>
              </div>
            </div>
          ) : (
            <ErrorBoundary piece>
              <Suspense
                fallback={
                  <div className="flex justify-center p-8">
                    <Skeleton className="w-12 h-12 rounded-full" />
                  </div>
                }
              >
                <BarcodeScanner onScanSuccess={scanner.handleScanBarcode} />
              </Suspense>
            </ErrorBoundary>
          )}
        </FoodSheet>
      )}

      <input
        type="file"
        accept="image/*"
        capture="environment"
        ref={scanner.ocrFileRef}
        className="hidden"
        onChange={scanner.handleOcrUpload}
      />
    </div>
  );
}
