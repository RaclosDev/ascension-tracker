import { FoodSearchHeader } from './food/FoodSearchHeader';
import { ModalFrame } from './ui/ModalFrame';
import { QueryErrorNotice } from './QueryErrorNotice';
import { useFoodSearchLists } from '../hooks/food/useFoodSearchLists';
import { updateManualFoodForm } from '../utils/manualFoodForm';
import ErrorBoundary from './ErrorBoundary';
import { findSavedFoodForScan } from '../utils/scannedFood';
import { getSanitizedKcal } from '../utils/portionHelper';
import { validAmount } from '../utils/nutritionHelpers';
import { useFoodAiEntry } from '../hooks/food/useFoodAiEntry';
import { useState, useRef, useEffect, useEffectEvent, ChangeEvent, Suspense } from 'react';
import '../styles/food-sheet.css';
import { lazyWithRetry } from '../utils/lazyWithRetry';
import { shrinkAiImage } from '../utils/aiImage';
import toast from 'react-hot-toast';
import { logFood } from '../lib/nutrition/logFood';
import { diaryEntry, type Picked } from '../lib/nutrition/pickFood';
import api from '../api/client';
import { apiErrorMessage } from '../lib/coach/api';
import { useSpeechToText } from '../hooks/useSpeechToText';

import { useExternalFoodSearch } from '../hooks/food/useExternalFoodSearch';
import { AiFoodAssistantView } from './food/AiFoodAssistantView';
import { useFoodSelection } from '../hooks/food/useFoodSelection';
import { Select } from '@/components/ui/select';
const BarcodeScanner = lazyWithRetry(() => import('./BarcodeScanner'), { piece: true });
import ManualFoodForm from './food/ManualFoodForm';
import { QuickKcalForm } from './food/QuickKcalForm';
import { confirmLeave } from '../hooks/use-leave-guard';
import { FoodPortionEditor } from './food/FoodPortionEditor';
import { FoodSearchResultsList, SavedFoodExtended } from './food/FoodSearchResultsList';

import { Camera, Mic, ImageIcon, Barcode } from 'lucide-react';
import { Skeleton } from './ui/skeleton';
import { FoodLog, Meal } from '../types/api';

/** The day's meals while the user's own are not known. */
const MEALS = ['Desayuno', 'Comida', 'Cena', 'Snacks / Otros'];
const BLANK_FOOD = { name: '', brand: '', kcal: '', protein: '', carbs: '', fat: '' };

export default function FoodSearchModal({
  isOpen,
  onClose,
  mealIndex,
  date,
  onLogAdded,
  meals = [],
  onCustomAdd,
  onCopyDay,
  initialFood,
  initialAmount,
  initialLog,
}: {
  isOpen?: boolean;
  onClose?: () => void;
  mealIndex?: number;
  date?: string;
  onLogAdded?: (saved?: FoodLog[]) => void;
  meals?: Meal[];
  onCustomAdd?: (foodObj: Partial<FoodLog>) => void;
  /** Goes on to bring this meal from another day. */
  onCopyDay?: (mealIndex: number) => void;
  /** Opens straight on how much of this food, without the search. */
  initialFood?: SavedFoodExtended;
  /** What was had of it the last time. */
  initialAmount?: number;
  /** The same, with one logged before. */
  initialLog?: FoodLog;
}) {
  const [activeOverlay, setActiveOverlay] = useState<
    'none' | 'scanner' | 'ai' | 'manual' | 'quick'
  >('none');
  const [query, setQuery] = useState('');
  const [offResults, setOffResults] = useState<Array<Record<string, unknown>>>([]);
  const {
    selectedProduct,
    setSelectedProduct,
    quantity,
    setQuantity,
    inputMode,
    setInputMode,
    handleSelectOff,
    handleSelectRecent,
    handleSelectSaved,
  } = useFoodSelection();
  const [selectedMealIndex, setSelectedMealIndex] = useState(mealIndex ?? 0);
  const [selectedMealKey, setSelectedMealKey] = useState(meals[mealIndex ?? 0]?.mealKey);
  const pickInitialFood = useEffectEvent(() => {
    if (initialFood) handleSelectSaved(initialFood, initialAmount);
    else if (initialLog) handleSelectRecent(initialLog);
  });
  const straight = !!(initialFood || initialLog);
  const syncMealIdentity = useEffectEvent(() => setSelectedMealKey(meals[mealIndex ?? 0]?.mealKey));
  const selectMeal = (index: number) => {
    setSelectedMealIndex(index);
    setSelectedMealKey(meals[index]?.mealKey);
  };
  const displayedMealIndex = selectedMealKey
    ? meals.findIndex((meal) => meal.mealKey === selectedMealKey)
    : selectedMealIndex;
  const lists = useFoodSearchLists(isOpen, displayedMealIndex);
  const { isError, isFetching, refetch } = lists;
  // While adding one after another nothing moves: the next tap would land on another food.
  const [held, setHeld] = useState<Pick<typeof lists, 'recentLogs' | 'savedFoods'> | null>(null);
  const { recentLogs, savedFoods } = held ?? lists;
  const mealLabel =
    meals[displayedMealIndex]?.name ||
    (meals.length ? null : MEALS[displayedMealIndex]) ||
    `Comida ${displayedMealIndex + 1}`;
  const [ocrLoading, setOcrLoading] = useState(false);
  const labelRequest = useRef<AbortController | null>(null);
  const dishPhotoInputRef = useRef<HTMLInputElement | null>(null);

  const {
    search: searchExternal,
    searching,
    searched,
    cancel: cancelSearch,
  } = useExternalFoodSearch(query, setOffResults);
  const scanRequest = useRef(0);
  const [lookingUpCode, setLookingUpCode] = useState(false);

  // Lo encontrado es de la consulta anterior: al cambiar el texto se retira, y lo que aún venía se corta.
  const handleQueryChange = (val: string) => {
    setQuery(val);
    setHeld(null);
    setOffResults([]);
    cancelSearch();
    scanRequest.current++;
    setLookingUpCode(false);
  };

  const { isListening, toggleListening, stopListening, cancelListening, corrected } =
    useSpeechToText({
      onTranscript: handleQueryChange,
      lang: 'es-ES',
    });

  const {
    selectedImage,
    setSelectedImage,
    fileInputRef,
    handleImageChange,
    aiSubmitting,
    aiElapsedSeconds,
    getAiStatusText,
    submitAiPrompt,
  } = useFoodAiEntry({
    query,
    setQuery,
    selectedMealIndex,
    selectedMealKey,
    date,
    stopListening,
    onLogAdded,
    onClose,
    onScreen: !!isOpen && activeOverlay === 'ai' && !selectedProduct,
  });

  useEffect(() => {
    if (!isOpen && isListening) {
      cancelListening();
    }
  }, [isOpen, isListening, cancelListening]);

  useEffect(() => {
    if (mealIndex !== undefined && mealIndex !== null) {
      setSelectedMealIndex(mealIndex);
      syncMealIdentity();
    }
  }, [mealIndex]);

  const [manualForm, setManualForm] = useState(BLANK_FOOD);
  /** What it had without the user writing anything, and whether there is something in «Solo kcal». */
  const manualOpened = useRef(BLANK_FOOD);
  const quickWritten = useRef(false);

  const updateManualForm = (field: string, value: string) =>
    setManualForm((previous) => updateManualFoodForm(previous, field, value));

  useEffect(() => {
    if (isOpen) {
      setQuery('');
      setHeld(null);
      setSelectedImage(null);
      if (fileInputRef.current) {
        fileInputRef.current.value = '';
      }
      setOffResults([]);
      setSelectedProduct(null);
      setQuantity(100);
      pickInitialFood();
      setActiveOverlay('none');
      setSelectedMealIndex(mealIndex !== undefined && mealIndex !== null ? mealIndex : 0);
      syncMealIdentity();
      setManualForm(BLANK_FOOD);
    }
  }, [isOpen, mealIndex, setSelectedProduct, setQuantity, setSelectedImage, fileInputRef]);

  if (!isOpen) return null;

  /** Something written by hand that is not kept anywhere: going back to the search loses it too. */
  const unsavedForm = () =>
    activeOverlay === 'manual'
      ? (Object.keys(manualForm) as (keyof typeof manualForm)[]).some(
          (field) => manualForm[field] !== manualOpened.current[field],
        )
      : activeOverlay === 'quick' && quickWritten.current;
  const close = async () => {
    const unsent = activeOverlay === 'ai' && !aiSubmitting && (!!query.trim() || !!selectedImage);
    if (!(unsavedForm() || unsent) || (await confirmLeave())) onClose?.();
  };

  // «Detectar automáticamente» solo la entiende la IA: fuera de ella hace falta una comida.
  const closeOverlay = () => {
    cancelListening();
    labelRequest.current?.abort();
    // What is on its way comes back if it fails.
    if (!aiSubmitting) setSelectedImage(null);
    setActiveOverlay('none');
    if (selectedMealIndex === -1) selectMeal(mealIndex ?? 0);
  };

  /** A food to write down, with nothing left from another one. */
  const openManual = (known: Partial<typeof BLANK_FOOD> = {}) => {
    manualOpened.current = { ...BLANK_FOOD, ...known };
    setManualForm(manualOpened.current);
    setQuantity(100);
    setActiveOverlay('manual');
  };

  const handleOcrUpload = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    e.target.value = '';
    labelRequest.current?.abort();
    const request = new AbortController();
    labelRequest.current = request;
    setOcrLoading(true);
    openManual();
    toast('Analizando la etiqueta con IA… (puedes ir poniendo el nombre)', { duration: 4000 });

    try {
      const image = await shrinkAiImage(file);
      if (!image || request.signal.aborted) return;
      const formData = new FormData();
      formData.append('image', image, file.name);

      const res = await api.post('/nutrition/ai/ocr', formData, {
        headers: { 'Content-Type': 'multipart/form-data' },
        timeout: 45000,
        signal: request.signal,
      });
      if (request.signal.aborted) return;
      const data = res.data;
      const read = (value: number | null | undefined) => (value == null ? '' : String(value));

      setManualForm((prev) => ({
        ...prev,
        name: prev.name || data.name || '',
        brand: prev.brand || data.brand || '',
        kcal: read(data.kcalPer100g),
        protein: read(data.proteinPer100g),
        carbs: read(data.carbsPer100g),
        fat: read(data.fatPer100g),
      }));

      toast.success('¡Macros extraídos correctamente!');
    } catch (err: unknown) {
      if (request.signal.aborted) return;
      console.error(
        'Error al analizar etiqueta OCR:',
        err instanceof Error ? err.message : String(err),
      );
      toast.error(apiErrorMessage(err, 'No se ha podido leer la etiqueta'));
    } finally {
      if (labelRequest.current === request) setOcrLoading(false);
    }
  };

  const handleScanSuccess = async (decodedText: string) => {
    setActiveOverlay('none');
    handleQueryChange(decodedText);
    const request = scanRequest.current;
    setLookingUpCode(true);

    try {
      const res = await api.get(`/food-external/barcode?code=${encodeURIComponent(decodedText)}`);
      if (request !== scanRequest.current) return;
      if (res.data) {
        const data = res.data;
        if (data.product) {
          const offName = String(
            data.product.product_name || data.product.product_name_es || '',
          ).trim();
          const offBrand = String(data.product.brands || '');

          // Without a name nothing can be told apart from another food: the user names it.
          if (!offName) {
            const nutriments = (data.product.nutriments || {}) as Record<string, unknown>;
            const text = (value: unknown) =>
              value == null || value === '' || !(Number(value) >= 0) ? '' : String(Number(value));
            const kcal = getSanitizedKcal(nutriments);
            const per100 = (key: string) => text(nutriments[`${key}_100g`] ?? nutriments[key]);
            setOffResults([]);
            openManual({
              brand: offBrand,
              kcal: kcal > 0 ? String(kcal) : '',
              protein: per100('proteins'),
              carbs: per100('carbohydrates'),
              fat: per100('fat'),
            });
            toast(
              `El producto ${decodedText} no tiene nombre en Open Food Facts. Ponle uno para guardarlo.`,
            );
            return;
          }

          const savedMatch = findSavedFoodForScan(
            savedFoods as SavedFoodExtended[],
            offName,
            offBrand,
          );
          if (savedMatch) {
            setQuery('');
            handleSelectSaved(savedMatch);
          } else {
            setOffResults([data.product]);
          }
          return;
        }
      }
      toast('No se ha encontrado ningún producto con ese código');
      setQuery('');
    } catch (err) {
      if (request !== scanRequest.current) return;
      console.error(
        'Error al consultar código de barras:',
        err instanceof Error ? err.message : String(err),
      );
      toast.error('No se ha podido consultar el código de barras');
      setQuery('');
    } finally {
      if (request === scanRequest.current) setLookingUpCode(false);
    }
  };

  const inThisMeal = {
    date,
    mealIndex: Number(selectedMealIndex) || 0,
    mealKey: selectedMealKey,
  };

  /** Straight to the diary with the amount of the row; the search stays, for the next one. */
  const quickAdd = (picked: Picked) => {
    // Not while still on their way: they would stay empty.
    if (recentLogs.length || savedFoods.length)
      setHeld((before) => before ?? { recentLogs, savedFoods });
    logFood(
      { ...inThisMeal, ...diaryEntry(picked) },
      `${picked.product.name} · ${mealLabel}`,
      onLogAdded,
    );
  };

  const handleConfirmAdd = () => {
    if (!selectedProduct || !validAmount(quantity)) return;

    const logEntry = {
      ...inThisMeal,
      ...diaryEntry({ product: selectedProduct, quantity: Number(quantity) }),
    };

    if (onCustomAdd) {
      onCustomAdd(logEntry);
      if (onClose) onClose();
      return;
    }

    logFood(logEntry, `Añadido a ${mealLabel}`, onLogAdded);
    setSelectedProduct(null);
    setQuery('');
    setOffResults([]);
    onClose?.();
  };

  const title = selectedProduct
    ? onCustomAdd
      ? 'Añadir ingrediente'
      : 'A\u00f1adir registro'
    : activeOverlay === 'scanner'
      ? 'Escanear c\u00f3digo'
      : activeOverlay === 'ai'
        ? 'Asistente IA'
        : activeOverlay === 'manual'
          ? 'Crear alimento'
          : activeOverlay === 'quick'
            ? 'Solo kcal'
            : 'Buscar alimento';
  const mealSelect = (withAuto: boolean) => (
    <div style={{ marginBottom: '1rem' }}>
      <Select
        className="form-input"
        aria-label="Comida del registro"
        value={displayedMealIndex}
        onChange={(e) => selectMeal(Number(e.target.value))}
      >
        {withAuto && <option value={-1}>Detectar automáticamente (IA)</option>}
        {meals.length > 0 ? (
          meals.map((m, idx) => (
            <option key={m.id || idx} value={idx}>
              {m.name || `Comida ${idx + 1}`}
            </option>
          ))
        ) : (
          <>
            {MEALS.map((name, index) => (
              <option key={name} value={index}>
                {name}
              </option>
            ))}
          </>
        )}
      </Select>
    </div>
  );
  return (
    <ModalFrame
      open={Boolean(isOpen)}
      onClose={() => void close()}
      title={title}
      className="food-search-fullscreen"
    >
      <FoodSearchHeader
        title={title}
        canGoBack={!straight && Boolean(selectedProduct || activeOverlay !== 'none')}
        onBack={async () => {
          if (unsavedForm() && !(await confirmLeave())) return;
          setSelectedProduct(null);
          closeOverlay();
        }}
        onClose={
          !selectedProduct && (activeOverlay === 'scanner' || activeOverlay === 'ai')
            ? undefined
            : () => void close()
        }
      />

      <div className="food-search-body">
        {isError && <QueryErrorNotice retry={refetch} pending={isFetching} />}
        {selectedProduct && straight && mealSelect(false)}
        {selectedProduct ? (
          <FoodPortionEditor
            selectedProduct={selectedProduct}
            quantity={quantity}
            setQuantity={setQuantity}
            inputMode={inputMode}
            setInputMode={setInputMode}
            onConfirmAdd={handleConfirmAdd}
            confirmLabel={onCustomAdd ? 'Añadir a la receta' : `Añadir a ${mealLabel}`}
          />
        ) : activeOverlay === 'manual' ? (
          <ManualFoodForm
            manualForm={manualForm}
            updateManualForm={updateManualForm}
            quantity={quantity}
            setQuantity={setQuantity}
            ocrLoading={ocrLoading}
            date={date}
            selectedMealIndex={selectedMealIndex}
            selectedMealKey={selectedMealKey}
            onLogAdded={onLogAdded}
            onCustomAdd={onCustomAdd}
            mealLabel={mealLabel}
            onClose={() => onClose?.()}
          />
        ) : activeOverlay === 'quick' ? (
          <QuickKcalForm
            meal={inThisMeal}
            mealLabel={mealLabel}
            onLogAdded={onLogAdded}
            onWritten={(written) => (quickWritten.current = written)}
            onClose={() => onClose?.()}
          />
        ) : activeOverlay === 'scanner' ? (
          <ErrorBoundary piece>
            <Suspense
              fallback={
                <Skeleton className="w-full h-64 rounded-lg flex flex-col items-center justify-center border border-border">
                  <div className="w-12 h-12 border-4 border-muted-foreground/30 rounded-full border-t-muted-foreground animate-spin mb-4"></div>
                  <span className="text-muted-foreground text-sm">Iniciando cámara…</span>
                </Skeleton>
              }
            >
              <BarcodeScanner onScanSuccess={handleScanSuccess} />
            </Suspense>
          </ErrorBoundary>
        ) : activeOverlay === 'ai' ? (
          <>
            {mealSelect(true)}
            <AiFoodAssistantView
              query={query}
              setQuery={(text) => {
                corrected(text);
                handleQueryChange(text);
              }}
              selectedImage={selectedImage}
              setSelectedImage={setSelectedImage}
              fileInputRef={fileInputRef}
              handleImageChange={handleImageChange}
              isListening={isListening}
              toggleListening={toggleListening}
              stopListening={stopListening}
              aiSubmitting={aiSubmitting}
              aiElapsedSeconds={aiElapsedSeconds}
              getAiStatusText={getAiStatusText}
              onSubmit={submitAiPrompt}
            />
          </>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', height: '100%' }}>
            {/* Una receta no va a ninguna comida del diario: solo pide el ingrediente. */}
            {!onCustomAdd && mealSelect(false)}
            <form
              onSubmit={searchExternal}
              style={{ display: 'flex', gap: '0.5rem', marginBottom: '0.75rem' }}
            >
              <input
                type="search"
                enterKeyHint="search"
                autoCapitalize="none"
                autoCorrect="off"
                className="form-input"
                placeholder="Busca comida, marca…"
                value={query}
                onChange={(e) => handleQueryChange(e.target.value)}
                style={{
                  flex: 1,
                  minWidth: 0,
                  paddingRight: '1rem',
                  paddingLeft: '1rem',
                  height: '50px',
                  fontSize: '1rem',
                  borderRadius: '12px',
                }}
              />
            </form>
            <input
              type="file"
              accept="image/*"
              capture="environment"
              ref={fileInputRef}
              style={{ display: 'none' }}
              onChange={handleOcrUpload}
            />
            <input
              type="file"
              accept="image/*"
              ref={dishPhotoInputRef}
              style={{ display: 'none' }}
              onChange={(e) => {
                if (!e.target.files?.length) return;
                void handleImageChange(e);
                e.target.value = '';
                setActiveOverlay('ai');
              }}
            />
            {/* Writing is already a way in: the others come back with the box empty. */}
            <div className="food-search-tools" hidden={!!query.trim()}>
              {/* La IA apunta en el diario: en una receta no serviría. */}
              {!onCustomAdd && (
                <>
                  <button
                    type="button"
                    onClick={() => dishPhotoInputRef.current?.click()}
                    aria-label="Foto del plato"
                    className="food-search-tool-btn food-search-tool-btn--ai"
                  >
                    <Camera size={20} aria-hidden="true" />
                    <span>Foto</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setActiveOverlay('ai')}
                    aria-label="Describir o dictar"
                    className="food-search-tool-btn"
                  >
                    <Mic size={20} aria-hidden="true" />
                    <span>Voz o texto</span>
                  </button>
                </>
              )}
              <button
                type="button"
                onClick={() => setActiveOverlay('scanner')}
                aria-label="Código de barras"
                className="food-search-tool-btn"
              >
                <Barcode size={20} aria-hidden="true" />
                <span>Código</span>
              </button>
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                aria-label="Foto de etiqueta"
                className="food-search-tool-btn"
              >
                <ImageIcon size={20} aria-hidden="true" />
                <span>Etiqueta</span>
              </button>
            </div>
            <FoodSearchResultsList
              query={query}
              savedFoods={savedFoods}
              recentLogs={recentLogs}
              offResults={offResults}
              searching={searching || lookingUpCode}
              onSearch={searched === query.trim() ? undefined : () => void searchExternal()}
              nothingFound={searched === query.trim() && !!searched && offResults.length === 0}
              onSelectRecent={handleSelectRecent}
              onSelectSaved={handleSelectSaved}
              onSelectOff={handleSelectOff}
              onQuickAdd={onCustomAdd ? undefined : quickAdd}
              onCopyDay={
                onCopyDay && meals[displayedMealIndex]
                  ? () => onCopyDay(displayedMealIndex)
                  : undefined
              }
              onOpenQuick={onCustomAdd ? undefined : () => setActiveOverlay('quick')}
              onOpenManual={() => openManual({ name: query })}
            />
          </div>
        )}
      </div>
    </ModalFrame>
  );
}
