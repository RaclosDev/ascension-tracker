import React from 'react';
import { showDecimal } from '../../utils/decimalText';
import { formatNumber } from '../../utils/formatNumber';
import { balancedMacros } from '../../utils/nutritionCalculators';
import { DecimalTextInput } from '../ui/decimal-input';
import toast from 'react-hot-toast';
import { Select } from '@/components/ui/select';
import type { MacroErrors } from '../../utils/macroGoals';

const parseSafeFloat = (val: unknown, fallback = 0) => {
  const parsed = parseFloat(String(val));
  return isNaN(parsed) ? fallback : parsed;
};

export interface MacroForm {
  macroStrategy: string;
  kcal: number | string;
  customProteinGrams: number | string;
  customFatGrams: number | string;
  customCarbsGrams: number | string;
  customProteinPct: number | string;
  customFatPct: number | string;
  customCarbsPct: number | string;
  startWeight?: number | string;
  goalWeight?: number | string;
  [key: string]: unknown;
}

interface MacroConfiguratorProps {
  form: MacroForm;
  setForm: (form: MacroForm | ((prev: MacroForm) => MacroForm)) => void;
  /** Peso actual del usuario (último registro). Si no hay registros, se usa startWeight como fallback. */
  initialStartWeight?: number | string;
  /** What is wrong with each figure, said under it. */
  wrong?: MacroErrors;
}

export default function MacroConfigurator({
  form,
  setForm,
  initialStartWeight,
  wrong = {},
}: MacroConfiguratorProps) {
  const customGramsData = React.useMemo(() => {
    const p = parseSafeFloat(form.customProteinGrams, 0);
    const f = parseSafeFloat(form.customFatGrams, 0);
    const c = parseSafeFloat(form.customCarbsGrams, 0);
    const totalK = Math.round(p * 4 + f * 9 + c * 4);
    const pP = totalK > 0 ? Math.round(((p * 4) / totalK) * 100) : 0;
    const fP = totalK > 0 ? Math.round(((f * 9) / totalK) * 100) : 0;
    const cP = totalK > 0 ? Math.round(((c * 4) / totalK) * 100) : 0;
    return { p, f, c, totalK, pP, fP, cP };
  }, [form.customProteinGrams, form.customFatGrams, form.customCarbsGrams]);

  const customPctData = React.useMemo(() => {
    const currentKcal = parseSafeFloat(form.kcal, 0);
    const pP = parseSafeFloat(form.customProteinPct, 0);
    const fP = parseSafeFloat(form.customFatPct, 0);
    const cP = parseSafeFloat(form.customCarbsPct, 0);
    const totalPct = Math.round((pP + fP + cP) * 10) / 10;
    const isExact = Math.abs(totalPct - 100) < 0.5;
    return { currentKcal, pP, fP, cP, totalPct, isExact };
  }, [form.kcal, form.customProteinPct, form.customFatPct, form.customCarbsPct]);

  const balancedData = React.useMemo(() => {
    const currentKcal = parseSafeFloat(form.kcal, 0);
    const w = parseSafeFloat(initialStartWeight ?? form.startWeight, 80);
    return balancedMacros(currentKcal, w);
  }, [form.kcal, form.startWeight, initialStartWeight]);

  return (
    <div>
      <h4 className="subsection-title">Estrategia general</h4>
      <div className="form-group" style={{ marginBottom: 'var(--space-md)' }}>
        <label htmlFor="macro-configurator-modo-de-calculo" className="form-label">
          Modo de cálculo
        </label>
        <Select
          id="macro-configurator-modo-de-calculo"
          className="form-input"
          value={form.macroStrategy || 'CUSTOM_GRAMS'}
          onChange={(e) => setForm({ ...form, macroStrategy: e.target.value })}
        >
          <option value="CUSTOM_GRAMS">Gramos Exactos (Recomendado )</option>
          <option value="CUSTOM_PCT">Porcentajes (%)</option>
          <option value="BALANCED">Balanceada automática</option>
        </Select>
      </div>

      {form.macroStrategy === 'CUSTOM_GRAMS' && (
        <div>
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(3, 1fr)',
              gap: 'var(--space-sm)',
              marginBottom: 'var(--space-md)',
            }}
          >
            <div className="form-group" style={{ marginBottom: 0 }}>
              <label
                htmlFor="macro-configurator-proteinas-g"
                className="form-label"
                style={{ fontSize: '0.8rem', color: 'var(--color-protein-light, #a78bfa)' }}
              >
                {' '}
                Proteínas (g)
              </label>
              <DecimalTextInput
                id="macro-configurator-proteinas-g"
                className="form-input"
                value={form.customProteinGrams}
                onChange={(next) => setForm({ ...form, customProteinGrams: next })}
                aria-invalid={wrong.customProteinGrams ? true : undefined}
              />
              {wrong.customProteinGrams && (
                <p className="food-field-error">{wrong.customProteinGrams}</p>
              )}
            </div>
            <div className="form-group" style={{ marginBottom: 0 }}>
              <label
                htmlFor="macro-configurator-grasas-g"
                className="form-label"
                style={{ fontSize: '0.8rem', color: 'var(--color-fat)' }}
              >
                {' '}
                Grasas (g)
              </label>
              <DecimalTextInput
                id="macro-configurator-grasas-g"
                className="form-input"
                value={form.customFatGrams}
                onChange={(next) => setForm({ ...form, customFatGrams: next })}
                aria-invalid={wrong.customFatGrams ? true : undefined}
              />
              {wrong.customFatGrams && <p className="food-field-error">{wrong.customFatGrams}</p>}
            </div>
            <div className="form-group" style={{ marginBottom: 0 }}>
              <label
                htmlFor="macro-configurator-hidratos-g"
                className="form-label"
                style={{ fontSize: '0.8rem', color: 'var(--color-warning)' }}
              >
                {' '}
                Hidratos (g)
              </label>
              <DecimalTextInput
                id="macro-configurator-hidratos-g"
                className="form-input"
                value={form.customCarbsGrams}
                onChange={(next) => setForm({ ...form, customCarbsGrams: next })}
                aria-invalid={wrong.customCarbsGrams ? true : undefined}
              />
              {wrong.customCarbsGrams && (
                <p className="food-field-error">{wrong.customCarbsGrams}</p>
              )}
            </div>
          </div>

          <div
            style={{
              background: 'rgba(255,255,255,0.03)',
              border: '1px solid var(--border-color)',
              borderRadius: '10px',
              padding: '12px',
              marginBottom: 'var(--space-md)',
            }}
          >
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                marginBottom: '6px',
              }}
            >
              <span style={{ fontSize: '0.85rem', color: 'var(--text-secondary)' }}>
                Calorías calculadas:
              </span>
              <span style={{ fontSize: '1.2rem', fontWeight: 700, color: 'var(--accent-color)' }}>
                {formatNumber(customGramsData.totalK)} kcal
              </span>
            </div>
            <div
              style={{
                display: 'flex',
                gap: '8px',
                fontSize: '0.75rem',
                color: 'var(--text-secondary)',
              }}
            >
              <span style={{ color: 'var(--color-protein-light, #a78bfa)' }}>
                P: {customGramsData.p} g ({customGramsData.pP} %)
              </span>
              <span></span>
              <span style={{ color: 'var(--color-fat)' }}>
                G: {customGramsData.f} g ({customGramsData.fP} %)
              </span>
              <span></span>
              <span style={{ color: 'var(--color-warning)' }}>
                H: {customGramsData.c} g ({customGramsData.cP} %)
              </span>
            </div>
            {wrong.total && (
              <p role="alert" className="food-field-error">
                {wrong.total}
              </p>
            )}
          </div>

          {/* Optional Helper: adjust carbs to target kcal */}
          <div
            style={{
              background: 'var(--accent-glow)',
              border: '1px dashed var(--border-accent)',
              borderRadius: '10px',
              padding: '10px',
              marginBottom: 'var(--space-md)',
            }}
          >
            <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
              <div style={{ flex: 1 }}>
                <label
                  htmlFor="macro-configurator-objetivo-especifico-de-kcal"
                  style={{ fontSize: '0.75rem', color: 'var(--text-secondary)', display: 'block' }}
                >
                  ¿Objetivo específico de kcal?
                </label>
                <DecimalTextInput
                  id="macro-configurator-objetivo-especifico-de-kcal"
                  className="form-input"
                  style={{ height: '44px', fontSize: '1rem' }}
                  value={form.kcal}
                  placeholder="2.000"
                  onChange={(next) => setForm({ ...form, kcal: next })}
                />
              </div>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                style={{
                  alignSelf: 'flex-end',
                  height: '32px',
                  whiteSpace: 'nowrap',
                  fontSize: '0.75rem',
                }}
                onClick={() => {
                  const target = parseSafeFloat(form.kcal, 0);
                  if (!target) {
                    toast.error('Escribe las calorías que quieres');
                    return;
                  }
                  const p = parseSafeFloat(form.customProteinGrams, 0);
                  const f = parseSafeFloat(form.customFatGrams, 0);
                  const rem = target - (p * 4 + f * 9);
                  if (rem <= 0) {
                    toast.error('Proteínas y grasas ya superan las calorías objetivo');
                    return;
                  }
                  const needed = Math.round(rem / 4);
                  setForm((prev) => ({ ...prev, customCarbsGrams: needed }));
                  toast.success(`Hidratos ajustados a ${needed} g`);
                }}
              >
                Cuadrar hidratos
              </button>
            </div>
          </div>
        </div>
      )}

      {form.macroStrategy === 'CUSTOM_PCT' && (
        <div>
          <div className="form-group" style={{ marginBottom: 'var(--space-md)' }}>
            <label htmlFor="macro-configurator-calorias-totales-objetivo" className="form-label">
              {' '}
              Calorías totales objetivo
            </label>
            <DecimalTextInput
              id="macro-configurator-calorias-totales-objetivo"
              className="form-input"
              value={form.kcal}
              onChange={(next) => setForm({ ...form, kcal: next })}
              aria-invalid={wrong.kcal ? true : undefined}
            />
            {wrong.kcal && <p className="food-field-error">{wrong.kcal}</p>}
          </div>

          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(3, 1fr)',
              gap: 'var(--space-sm)',
              marginBottom: 'var(--space-sm)',
            }}
          >
            <>
              <div className="form-group" style={{ marginBottom: 0 }}>
                <label
                  htmlFor="macro-configurator-proteinas"
                  className="form-label"
                  style={{ fontSize: '0.8rem', color: 'var(--color-protein-light, #a78bfa)' }}
                >
                  % Proteínas
                </label>
                <DecimalTextInput
                  id="macro-configurator-proteinas"
                  className="form-input"
                  value={form.customProteinPct}
                  onChange={(next) => setForm({ ...form, customProteinPct: next })}
                  aria-invalid={wrong.customProteinPct ? true : undefined}
                />
                {wrong.customProteinPct && (
                  <p className="food-field-error">{wrong.customProteinPct}</p>
                )}
                <span style={{ fontSize: '0.75rem', color: 'var(--text-secondary)' }}>
                  {' '}
                  {Math.round((customPctData.currentKcal * (customPctData.pP / 100)) / 4)} g
                </span>
              </div>
              <div className="form-group" style={{ marginBottom: 0 }}>
                <label
                  htmlFor="macro-configurator-grasas"
                  className="form-label"
                  style={{ fontSize: '0.8rem', color: 'var(--color-fat)' }}
                >
                  % Grasas
                </label>
                <DecimalTextInput
                  id="macro-configurator-grasas"
                  className="form-input"
                  value={form.customFatPct}
                  onChange={(next) => setForm({ ...form, customFatPct: next })}
                  aria-invalid={wrong.customFatPct ? true : undefined}
                />
                {wrong.customFatPct && <p className="food-field-error">{wrong.customFatPct}</p>}
                <span style={{ fontSize: '0.75rem', color: 'var(--text-secondary)' }}>
                  {' '}
                  {Math.round((customPctData.currentKcal * (customPctData.fP / 100)) / 9)} g
                </span>
              </div>
              <div className="form-group" style={{ marginBottom: 0 }}>
                <label
                  htmlFor="macro-configurator-hidratos"
                  className="form-label"
                  style={{ fontSize: '0.8rem', color: 'var(--color-warning)' }}
                >
                  % Hidratos
                </label>
                <DecimalTextInput
                  id="macro-configurator-hidratos"
                  className="form-input"
                  value={form.customCarbsPct}
                  onChange={(next) => setForm({ ...form, customCarbsPct: next })}
                  aria-invalid={wrong.customCarbsPct ? true : undefined}
                />
                {wrong.customCarbsPct && <p className="food-field-error">{wrong.customCarbsPct}</p>}
                <span style={{ fontSize: '0.75rem', color: 'var(--text-secondary)' }}>
                  {' '}
                  {Math.round((customPctData.currentKcal * (customPctData.cP / 100)) / 4)} g
                </span>
              </div>
            </>
          </div>

          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              padding: '8px 12px',
              borderRadius: '8px',
              background: customPctData.isExact
                ? 'rgba(34, 197, 94, 0.1)'
                : 'rgba(239, 68, 68, 0.1)',
              border: `1px solid ${customPctData.isExact ? 'rgba(34, 197, 94, 0.3)' : 'rgba(239, 68, 68, 0.3)'}`,
              marginBottom: 'var(--space-md)',
            }}
          >
            <span
              style={{
                fontSize: '0.85rem',
                fontWeight: 600,
                color: customPctData.isExact ? 'var(--color-success)' : 'var(--color-fat)',
              }}
            >
              {customPctData.isExact
                ? 'Suma: 100 %'
                : `Suma: ${showDecimal(customPctData.totalPct)} % (${customPctData.totalPct < 100 ? 'faltan' : 'sobran'} ${showDecimal(Math.abs(Math.round((100 - customPctData.totalPct) * 10) / 10))} %)`}
            </span>
            {!customPctData.isExact && (
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                style={{ fontSize: '0.75rem', padding: '4px 8px' }}
                onClick={() => {
                  const rem = Math.max(0, 100 - customPctData.pP - customPctData.fP);
                  setForm((prev) => ({ ...prev, customCarbsPct: rem }));
                  toast.success(`Hidratos fijados a ${showDecimal(rem)} %`);
                }}
              >
                Ajustar a 100 %
              </button>
            )}
          </div>
        </div>
      )}

      {form.macroStrategy === 'BALANCED' && (
        <div>
          <div className="form-group" style={{ marginBottom: 'var(--space-md)' }}>
            <label htmlFor="macro-configurator-calorias-totales-objetivo-2" className="form-label">
              {' '}
              Calorías totales objetivo
            </label>
            <DecimalTextInput
              id="macro-configurator-calorias-totales-objetivo-2"
              className="form-input"
              value={form.kcal}
              onChange={(next) => setForm({ ...form, kcal: next })}
              aria-invalid={wrong.kcal ? true : undefined}
            />
            {wrong.kcal && <p className="food-field-error">{wrong.kcal}</p>}
          </div>

          <div
            style={{
              background: 'rgba(255,255,255,0.03)',
              border: '1px solid var(--border-color)',
              borderRadius: '10px',
              padding: '12px',
              marginBottom: 'var(--space-md)',
            }}
          >
            <div style={{ fontWeight: 600, fontSize: '0.9rem', marginBottom: '8px' }}>
              Cálculo automático
            </div>
            <div
              style={{
                display: 'flex',
                flexDirection: 'column',
                gap: '6px',
                fontSize: '0.85rem',
                color: 'var(--text-secondary)',
              }}
            >
              <div>
                {' '}
                <strong>Proteínas:</strong> {balancedData.bP} g (2 g ×{' '}
                {formatNumber(parseSafeFloat(initialStartWeight ?? form.startWeight, 80), 1)} kg)
              </div>
              <div>
                {' '}
                <strong>Grasas:</strong> {balancedData.bF} g (22 %)
              </div>
              <div>
                {' '}
                <strong>Hidratos:</strong> {balancedData.bC} g (el resto)
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
