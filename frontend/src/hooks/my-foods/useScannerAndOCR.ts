import { useState, useRef, useEffect } from 'react';
import api from '../../api/client';
import { apiErrorMessage } from '../../lib/coach/api';
import toast from 'react-hot-toast';
import { offerNotice } from '../../lib/undoNotice';
import { shrinkAiImage } from '../../utils/aiImage';
import {
  isPlainAmount,
  isServing,
  logPortion,
  GRAMS_PER_SERVING,
} from '../../utils/nutritionHelpers';
import { getSanitizedKcal, extractPortions, unitPortion } from '../../utils/portionHelper';
import type { FoodLog } from '../../types/api';
import type { DragFoodData } from '../../components/my-foods/FoodCard';

type ScannedProductType = {
  name: string;
  brand?: string;
  kcal: number;
  protein: number;
  carbs: number;
  fat: number;
  servingSize?: number | null;
  servingLabel?: string | null;
  imageUrl?: string;
  barcode?: string;
};

// Simplified type for what scanner updates in the form
export interface ScannedFoodFormUpdate {
  name: string;
  brand: string;
  protein: string;
  carbs: string;
  fat: string;
  kcal: string;
  servingSize: string;
  servingLabel: string;
}

export function useScannerAndOCR(
  fetchData: () => unknown,
  setIsActionMenuOpen: (v: boolean) => void,
  setEditingFoodId: (v: string | null) => void,
  setFoodForm: (form: ScannedFoodFormUpdate) => void,
  setIsFoodFormOpen: (v: boolean) => void,
  /** Something else is being written down. */
  formOpen = false,
) {
  const busy = useRef(formOpen);
  useEffect(() => {
    busy.current = formOpen;
  }, [formOpen]);
  // The second tap of a double one comes before the screen says it is saved.
  const saving = useRef(new Set<string>());
  const [savingScan, setSavingScan] = useState(false);
  const ocrFileRef = useRef<HTMLInputElement>(null);
  const barcodeRequest = useRef<AbortController | null>(null);
  const ocrRequest = useRef<AbortController | null>(null);
  const ocrFile = useRef<File | null>(null);
  useEffect(
    () => () => {
      barcodeRequest.current?.abort();
      ocrRequest.current?.abort();
    },
    [],
  );

  const [isScannerOpen, setScannerOpen] = useState(false);
  const [isLookingUpCode, setIsLookingUpCode] = useState(false);
  const [scannedProduct, setScannedProduct] = useState<ScannedProductType | null>(null);
  const [lookupError, setLookupError] = useState<string | null>(null);

  /** Al cerrar se suelta el producto y el aviso: la próxima vez se abre la cámara. */
  const setIsScannerOpen = (open: boolean) => {
    setScannerOpen(open);
    if (open) return;
    barcodeRequest.current?.abort();
    setIsLookingUpCode(false);
    setScannedProduct(null);
    setLookupError(null);
  };

  const [dragOverTarget, setDragOverTarget] = useState<string | null>(null);

  const handleOcrUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (ocrFile.current === file) return;
    ocrFile.current = file;
    ocrRequest.current?.abort();
    const controller = new AbortController();
    ocrRequest.current = controller;
    e.target.value = '';
    setIsActionMenuOpen(false);

    const loadingToast = toast.loading('Analizando etiqueta nutricional con IA…', {
      duration: 15000,
    });

    try {
      const image = await shrinkAiImage(file);
      if (!image || controller.signal.aborted) return;
      const formData = new FormData();
      formData.append('image', image, file.name);

      const { data } = await api.post('/nutrition/ai/ocr', formData, {
        headers: { 'Content-Type': 'multipart/form-data' },
        timeout: 45000,
        signal: controller.signal,
      });
      if (controller.signal.aborted) return;

      toast.dismiss(loadingToast);
      const form = {
        name: data.name || '',
        brand: data.brand || '',
        protein: data.proteinPer100g !== undefined ? String(data.proteinPer100g) : '',
        carbs: data.carbsPer100g !== undefined ? String(data.carbsPer100g) : '',
        fat: data.fatPer100g !== undefined ? String(data.fatPer100g) : '',
        kcal: data.kcalPer100g !== undefined ? String(data.kcalPer100g) : '',
        servingSize:
          data.servingSize !== undefined && data.servingSize !== null
            ? String(data.servingSize)
            : '',
        servingLabel: data.servingLabel || '',
      };
      const open = () => {
        setEditingFoodId(null);
        setFoodForm(form);
        setIsFoodFormOpen(true);
      };
      // What was opened meanwhile is not taken away.
      if (busy.current) return void offerNotice('Etiqueta leída', 'Abrir', open);
      toast.success('¡Datos extraídos correctamente!');
      open();
    } catch (err: unknown) {
      if (controller.signal.aborted) return;
      toast.dismiss(loadingToast);
      toast.error(
        apiErrorMessage(err, 'No se ha podido leer la etiqueta. Inténtalo de nuevo con conexión.'),
      );
    } finally {
      toast.dismiss(loadingToast);
      if (ocrRequest.current === controller) ocrFile.current = null;
    }
  };

  const handleScanBarcode = async (decodedText: string) => {
    let code = (decodedText || '').trim();
    if (!code) return;
    barcodeRequest.current?.abort();
    const controller = new AbortController();
    barcodeRequest.current = controller;
    setIsLookingUpCode(false);
    setLookupError(null);

    const urlBarcodeMatch = code.match(/\/product\/(\d+)/i) || code.match(/[?&]code=(\d+)/i);
    if (urlBarcodeMatch) code = urlBarcodeMatch[1];

    if (code.startsWith('{') && code.endsWith('}')) {
      try {
        const parsed = JSON.parse(code);
        if (parsed.name) {
          setScannedProduct({
            name: parsed.name,
            brand: parsed.brand || '',
            kcal: parsed.kcal || parsed.kcalPer100g || 0,
            protein: parsed.protein || parsed.proteinPer100g || 0,
            carbs: parsed.carbs || parsed.carbsPer100g || 0,
            fat: parsed.fat || parsed.fatPer100g || 0,
            servingSize: parsed.servingSize || undefined,
            servingLabel: parsed.servingLabel || undefined,
            barcode: code,
          });
          return;
        }
      } catch {
        /* ignore */
      }
    }

    setIsLookingUpCode(true);
    setLookupError(null);
    setScannedProduct(null);

    try {
      const res = await api.get(`/food-external/barcode?code=${encodeURIComponent(code)}`, {
        signal: controller.signal,
      });
      if (controller.signal.aborted) return;
      if (res.status === 200) {
        const data = res.data;
        const p = data.product;
        if (p && (p.product_name || p.product_name_es)) {
          const name = p.product_name || p.product_name_es || 'Alimento';
          const brand = p.brands ? p.brands.split(',')[0].trim() : '';
          const nut = p.nutriments || {};
          // Solo una unidad («4 x 125 g») es una ración: el envase entero no.
          const unit = unitPortion(extractPortions(p));
          const servingName = String(p.serving_size || '');

          setScannedProduct({
            name,
            brand,
            kcal: getSanitizedKcal(nut),
            protein: Number(nut['proteins_100g'] ?? nut['proteins'] ?? 0) || 0,
            carbs: Number(nut['carbohydrates_100g'] ?? nut['carbohydrates'] ?? 0) || 0,
            fat: Number(nut['fat_100g'] ?? nut['fat'] ?? 0) || 0,
            servingSize: unit
              ? unit.amount
              : p.serving_quantity
                ? Number(p.serving_quantity)
                : undefined,
            servingLabel: unit ? 'ud' : isPlainAmount(servingName) ? 'ración' : servingName || null,
            imageUrl: p.image_front_small_url || p.image_url || null,
            barcode: code,
          });
          return;
        }
      }
      setLookupError(`No se encontró ningún producto para el código "${code}".`);
    } catch {
      if (controller.signal.aborted) return;
      setLookupError('No se ha podido consultar el código.');
    } finally {
      if (!controller.signal.aborted) setIsLookingUpCode(false);
    }
  };

  const handleSaveScannedProduct = async () => {
    if (!scannedProduct || saving.current.has('scan')) return;
    const dto = {
      name: scannedProduct.name,
      brand: scannedProduct.brand || '',
      kcalPer100g: Number(scannedProduct.kcal) || 0,
      proteinPer100g: Number(scannedProduct.protein) || 0,
      carbsPer100g: Number(scannedProduct.carbs) || 0,
      fatPer100g: Number(scannedProduct.fat) || 0,
      servingSize: scannedProduct.servingSize ? Number(scannedProduct.servingSize) : null,
      servingLabel: scannedProduct.servingLabel || null,
    };

    saving.current.add('scan');
    setSavingScan(true);
    try {
      await api.post('/nutrition/my-foods', dto);
      toast.success(`"${scannedProduct.name}" añadido a Mis alimentos`);
      setIsScannerOpen(false);
      fetchData();
    } catch (error) {
      toast.error(apiErrorMessage(error, 'No se ha podido guardar el alimento'));
    } finally {
      saving.current.delete('scan');
      setSavingScan(false);
    }
  };

  const handleEditScannedProduct = () => {
    if (!scannedProduct) return;
    setFoodForm({
      name: scannedProduct.name || '',
      brand: scannedProduct.brand || '',
      kcal: String(scannedProduct.kcal || ''),
      protein: String(scannedProduct.protein || ''),
      carbs: String(scannedProduct.carbs || ''),
      fat: String(scannedProduct.fat || ''),
      servingSize: String(scannedProduct.servingSize || ''),
      servingLabel: scannedProduct.servingLabel || '',
    });
    setEditingFoodId(null);
    setIsFoodFormOpen(true);
    setIsScannerOpen(false);
  };

  const handleDragStart = (e: React.DragEvent, foodData: DragFoodData) => {
    e.dataTransfer.setData('application/json', JSON.stringify(foodData));
    e.dataTransfer.effectAllowed = 'copy';
  };

  const handleDragOver = (e: React.DragEvent, target: string) => {
    e.preventDefault();
    e.dataTransfer.dropEffect = 'copy';
    setDragOverTarget(target);
  };

  const handleDragLeave = () => setDragOverTarget(null);

  const handleDropOnRecipes = async (e: React.DragEvent) => {
    e.preventDefault();
    setDragOverTarget(null);
    try {
      const data = JSON.parse(e.dataTransfer.getData('application/json'));
      await api.post('/nutrition/recipes', {
        name: data.name,
        description: '',
        totalKcal: data.kcal,
        totalProtein: data.protein,
        totalCarbs: data.carbs,
        totalFat: data.fat,
      });
      toast.success(`"${data.name}" añadido a Mis recetas`);
      fetchData();
    } catch (error) {
      toast.error(apiErrorMessage(error, 'No se ha podido añadir la receta'));
    }
  };

  const saveRecentAsFood = async (f: FoodLog) => {
    const q = f.quantity || 100;
    const match = f.product?.match(/^(.+?)\s*\((.+?)\)$/);
    const name = match ? match[1].trim() : f.product;
    const brand = match ? match[2].trim() : '';
    if (saving.current.has(f.product)) return;
    saving.current.add(f.product);
    try {
      // A recipe is counted in servings: per 100 g its figures would be false.
      if (isServing(logPortion(f))) {
        const servings = q / GRAMS_PER_SERVING;
        const one = (value?: number) => Math.round(((value || 0) / servings) * 10) / 10;
        await api.post('/nutrition/recipes', {
          name,
          description: '',
          totalKcal: one(f.kcal),
          totalProtein: one(f.protein),
          totalCarbs: one(f.carbs),
          totalFat: one(f.fat),
          servings: 1,
        });
        toast.success(`"${name}" añadida a Mis recetas`);
        await fetchData();
        return;
      }
      await api.post('/nutrition/my-foods', {
        name,
        brand,
        kcalPer100g: Math.round(((f.kcal || 0) / q) * 100 * 10) / 10,
        proteinPer100g: Math.round(((f.protein || 0) / q) * 100 * 10) / 10,
        carbsPer100g: Math.round(((f.carbs || 0) / q) * 100 * 10) / 10,
        fatPer100g: Math.round(((f.fat || 0) / q) * 100 * 10) / 10,
      });
      toast.success(`"${name}" añadido a Mis alimentos`);
      // Until it is read again its mark is still there to be tapped.
      await fetchData();
    } catch (error) {
      toast.error(apiErrorMessage(error, 'No se ha podido guardar el alimento'));
    } finally {
      saving.current.delete(f.product);
    }
  };

  return {
    ocrFileRef,
    isScannerOpen,
    setIsScannerOpen,
    isLookingUpCode,
    scannedProduct,
    savingScan,
    lookupError,
    dragOverTarget,
    setDragOverTarget,
    handleOcrUpload,
    handleScanBarcode,
    handleSaveScannedProduct,
    handleEditScannedProduct,
    handleDragStart,
    handleDragOver,
    handleDragLeave,
    handleDropOnRecipes,
    saveRecentAsFood,
  };
}
