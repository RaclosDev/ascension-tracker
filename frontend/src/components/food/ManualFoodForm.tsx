import React, { useRef, useState } from 'react';
import api from '../../api/client';
import toast from 'react-hot-toast';
import { getLocalDateString } from '../../utils/dateHelper';
import { readDecimal, showDecimal } from '../../utils/decimalText';
import { QuantityInput } from './QuantityInput';

const BASE_GRAMS = 100;

interface ManualFoodFormProps {
  manualForm: {
    name: string;
    brand: string;
    kcal: string;
    protein: string;
    carbs: string;
    fat: string;
  };
  updateManualForm: (field: string, value: string) => void;
  quantity: number | string;
  setQuantity: (qty: number) => void;
  ocrLoading: boolean;
  date?: string;
  selectedMealIndex: number | string;
  selectedMealKey?: string;
  onLogAdded?: () => void;
  onCustomAdd?: (foodObj: {
    product: string;
    quantity: number;
    kcal: number;
    protein: number;
    carbs: number;
    fat: number;
    [key: string]: unknown;
  }) => void;
  onClose: () => void;
}

export default function ManualFoodForm({
  manualForm,
  updateManualForm,
  quantity,
  setQuantity,
  ocrLoading,
  date,
  selectedMealIndex,
  selectedMealKey,
  onLogAdded,
  onCustomAdd,
  onClose,
}: ManualFoodFormProps) {
  const submitting = useRef(false);
  const [pending, setPending] = useState(false);
  // Con campos numéricos el navegador rechazaba las kcal calculadas (23,2) por no ser un entero.
  const typeAmount = (field: string, text: string) => {
    const value = readDecimal(text);
    if (value !== null) updateManualForm(field, value);
  };
  const handleManualSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting.current) return;
    if (!manualForm.name.trim()) {
      toast.error('El nombre del alimento es obligatorio');
      return;
    }

    const qty = Number(quantity);
    if (!Number.isFinite(qty) || qty <= 0) {
      toast.error('Indica una cantidad positiva en gramos.');
      return;
    }
    const factor = qty / BASE_GRAMS;
    const kcalPer100 = Number(manualForm.kcal || '0');
    const pPer100 = Number(manualForm.protein || '0');
    const cPer100 = Number(manualForm.carbs || '0');
    const fPer100 = Number(manualForm.fat || '0');

    if (
      ![kcalPer100, pPer100, cPer100, fPer100].every(
        (value) => Number.isFinite(value) && value >= 0,
      )
    ) {
      toast.error('Los valores nutricionales deben ser positivos o cero.');
      return;
    }
    const productName =
      manualForm.name.trim() + (manualForm.brand.trim() ? ` (${manualForm.brand.trim()})` : '');

    const effectiveDate = date || getLocalDateString();
    const logEntry = {
      date: effectiveDate,
      mealIndex: Number(selectedMealIndex) || 0,
      mealKey: selectedMealKey,
      product: productName,
      quantity: qty,
      kcal: Number((kcalPer100 * factor).toFixed(1)),
      protein: Number((pPer100 * factor).toFixed(1)),
      carbs: Number((cPer100 * factor).toFixed(1)),
      fat: Number((fPer100 * factor).toFixed(1)),
    };

    if (onCustomAdd) {
      onCustomAdd(logEntry);
      onClose();
      return;
    }

    submitting.current = true;
    setPending(true);
    try {
      await api.post('/nutrition/logs', logEntry);

      const myFoodDto = {
        name: manualForm.name.trim(),
        brand: manualForm.brand.trim() || '',
        kcalPer100g: kcalPer100,
        proteinPer100g: pPer100,
        carbsPer100g: cPer100,
        fatPer100g: fPer100,
        servingSize: null,
        servingLabel: null,
      };
      try {
        await api.post('/nutrition/my-foods', myFoodDto);
        toast.success('Alimento guardado y a\u00f1adido a tus alimentos');
      } catch {
        toast.error('Registro guardado en el diario, pero no se pudo guardar en Mis alimentos.');
      }
      if (onLogAdded) onLogAdded();
      onClose();
    } catch (err: unknown) {
      console.error(
        'Error al guardar el alimento manualmente:',
        err instanceof Error ? err.message : String(err),
      );
      const errorMessage =
        (err as { response?: { data?: { message?: string } }; message?: string })?.response?.data
          ?.message ||
        (err as Error).message ||
        'Error al guardar el alimento';
      toast.error(errorMessage);
    } finally {
      submitting.current = false;
      setPending(false);
    }
  };

  return (
    <form
      onSubmit={handleManualSubmit}
      style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}
    >
      <div className="form-group">
        <label className="form-label" htmlFor="food-name">
          Nombre del alimento <span style={{ color: 'red' }}>*</span>
        </label>
        <input
          id="food-name"
          type="text"
          className="form-input"
          placeholder="Ej. Pechuga de pollo, Manzana…"
          value={manualForm.name}
          onChange={(e) => updateManualForm('name', e.target.value)}
          autoFocus
          required
        />
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '1rem' }}>
        <div className="form-group">
          <label className="form-label" htmlFor="food-portion">
            Porción consumida (g)
          </label>
          <QuantityInput
            id="food-portion"
            className="form-input"
            value={Number(quantity) || 0}
            onValueChange={setQuantity}
          />
        </div>
        <div className="form-group">
          <label className="form-label" htmlFor="food-kcal">
            Calorías (por 100 g)
          </label>
          <input
            id="food-kcal"
            inputMode="decimal"
            className="form-input"
            placeholder="0"
            value={showDecimal(manualForm.kcal)}
            onChange={(e) => typeAmount('kcal', e.target.value)}
          />
        </div>
      </div>

      {ocrLoading && (
        <div
          style={{
            padding: '0.75rem',
            background: 'var(--accent-glow)',
            border: '1px solid var(--accent-primary)',
            borderRadius: '10px',
            color: 'var(--accent-primary-light)',
            fontSize: '0.85rem',
            display: 'flex',
            alignItems: 'center',
            gap: '0.5rem',
            marginBottom: '1rem',
            animation: 'pulse 2s infinite',
          }}
        >
          <div
            className="spinner"
            style={{
              width: '16px',
              height: '16px',
              borderWidth: '2px',
              borderColor: 'var(--accent-primary) transparent var(--accent-primary) transparent',
            }}
          ></div>
          Extrayendo macros de la etiqueta…
        </div>
      )}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(3, 1fr)',
          gap: '0.5rem',
          marginBottom: '1.5rem',
          opacity: ocrLoading ? 0.5 : 1,
          pointerEvents: ocrLoading ? 'none' : 'auto',
          transition: 'opacity 0.3s',
        }}
      >
        <div className="form-group">
          <label
            className="form-label"
            htmlFor="food-protein"
            style={{ color: 'var(--color-protein)', fontSize: '0.8rem' }}
          >
            Proteína (g/100 g)
          </label>
          <input
            id="food-protein"
            inputMode="decimal"
            className="form-input"
            placeholder="0,0"
            value={showDecimal(manualForm.protein)}
            onChange={(e) => typeAmount('protein', e.target.value)}
          />
        </div>
        <div className="form-group">
          <label
            className="form-label"
            htmlFor="food-carbs"
            style={{ color: 'var(--color-carbs)', fontSize: '0.8rem' }}
          >
            Hidratos (g/100 g)
          </label>
          <input
            id="food-carbs"
            inputMode="decimal"
            className="form-input"
            placeholder="0,0"
            value={showDecimal(manualForm.carbs)}
            onChange={(e) => typeAmount('carbs', e.target.value)}
          />
        </div>
        <div className="form-group">
          <label
            className="form-label"
            htmlFor="food-fat"
            style={{ color: 'var(--color-fat)', fontSize: '0.8rem' }}
          >
            Grasas (g/100 g)
          </label>
          <input
            id="food-fat"
            inputMode="decimal"
            className="form-input"
            placeholder="0,0"
            value={showDecimal(manualForm.fat)}
            onChange={(e) => typeAmount('fat', e.target.value)}
          />
        </div>
      </div>

      <div style={{ display: 'flex', gap: '0.75rem', justifyContent: 'flex-end' }}>
        <button type="button" className="btn btn-secondary" onClick={onClose}>
          Cancelar
        </button>
        <button type="submit" disabled={pending} aria-busy={pending} className="btn btn-primary">
          Guardar alimento
        </button>
      </div>
    </form>
  );
}
