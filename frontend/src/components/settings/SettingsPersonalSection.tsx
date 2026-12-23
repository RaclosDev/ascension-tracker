import React from 'react';
import { User } from 'lucide-react';
import { keepFocus } from '../../utils/keepFocus';
import { SettingsSectionHeader } from './SettingsSectionHeader';
import { SettingsForm } from '../../pages/SettingsPage';
import { Select } from '@/components/ui/select';
import { DecimalInput } from '@/components/ui/decimal-input';
import { DatePicker } from '@/components/ui/date-picker';

const toFigure = (value: string | number | undefined) =>
  value === undefined || value === '' ? null : Number(value);

interface SettingsPersonalSectionProps {
  form: SettingsForm;
  setForm: React.Dispatch<React.SetStateAction<SettingsForm>>;
  onSave: () => void;
  isSaving?: boolean;
  /** What is wrong with each field, said under it. */
  wrong?: Partial<Record<string, string>>;
  /** There is something to save. */
  isDirty?: boolean;
}

export function SettingsPersonalSection({
  form,
  setForm,
  onSave,
  isSaving = false,
  isDirty = true,
  wrong = {},
}: SettingsPersonalSectionProps) {
  const isGaining =
    Number(form.goalWeight) && Number(form.startWeight)
      ? Number(form.goalWeight) > Number(form.startWeight)
      : false;

  return (
    <div className="card p-4 sm:p-6">
      <SettingsSectionHeader title="Datos personales" icon={User} />
      <div className="settings-card-body">
        <section className="settings-group" aria-labelledby="settings-personal-about">
          <h3 id="settings-personal-about" className="settings-group-title">
            Sobre ti
          </h3>
          <div className="settings-fields">
            <div className="form-group">
              <label htmlFor="settings-personal-section-sexo" className="form-label">
                Sexo
              </label>
              <Select
                id="settings-personal-section-sexo"
                className="form-input"
                value={form.sex || 'M'}
                onChange={(e) => setForm({ ...form, sex: e.target.value })}
                aria-label="Sexo"
              >
                <option value="M">Hombre</option>
                <option value="F">Mujer</option>
              </Select>
            </div>
            <div className="form-group">
              <label htmlFor="settings-personal-section-edad" className="form-label">
                Edad
              </label>
              <input
                id="settings-personal-section-edad"
                type="number"
                inputMode="numeric"
                className="form-input"
                value={form.age || ''}
                onChange={(e) => setForm({ ...form, age: e.target.value })}
                aria-label="Edad"
                aria-invalid={wrong.age ? true : undefined}
              />
              {wrong.age && <p className="food-field-error">{wrong.age}</p>}
            </div>
            <div className="form-group">
              <label htmlFor="settings-personal-section-altura-cm" className="form-label">
                Altura (cm)
              </label>
              <input
                id="settings-personal-section-altura-cm"
                type="number"
                inputMode="numeric"
                className="form-input"
                value={form.heightCm || ''}
                onChange={(e) => setForm({ ...form, heightCm: e.target.value })}
                aria-label="Altura en cm"
                aria-invalid={wrong.heightCm ? true : undefined}
              />
              {wrong.heightCm && <p className="food-field-error">{wrong.heightCm}</p>}
            </div>
            <div className="form-group">
              <label htmlFor="settings-personal-section-actividad" className="form-label">
                Actividad
              </label>
              <Select
                id="settings-personal-section-actividad"
                className="form-input"
                value={form.activityFactor || '1.2'}
                onChange={(e) => setForm({ ...form, activityFactor: e.target.value })}
                aria-label="Nivel de actividad"
              >
                <option value="1.2">Sedentario</option>
                <option value="1.375">Ligero</option>
                <option value="1.55">Moderado</option>
                <option value="1.725">Alto</option>
                <option value="1.9">Muy alto</option>
              </Select>
            </div>
          </div>
        </section>

        <section className="settings-group" aria-labelledby="settings-personal-goal">
          <h3 id="settings-personal-goal" className="settings-group-title">
            Objetivo de peso
          </h3>
          <div className="settings-fields">
            <div className="form-group">
              <label htmlFor="settings-personal-section-peso-inicial-kg" className="form-label">
                Peso inicial (kg)
              </label>
              <DecimalInput
                id="settings-personal-section-peso-inicial-kg"
                className="form-input"
                value={toFigure(form.startWeight)}
                onChange={(value) => setForm({ ...form, startWeight: value ?? '' })}
                aria-label="Peso inicial en kg"
                aria-invalid={wrong.startWeight ? true : undefined}
              />
              {wrong.startWeight && <p className="food-field-error">{wrong.startWeight}</p>}
            </div>
            <div className="form-group">
              <label htmlFor="settings-personal-section-peso-deseado-kg" className="form-label">
                Peso objetivo (kg)
              </label>
              <DecimalInput
                id="settings-personal-section-peso-deseado-kg"
                className="form-input"
                value={toFigure(form.goalWeight)}
                onChange={(value) => setForm({ ...form, goalWeight: value ?? '' })}
                aria-label="Peso objetivo en kg"
                aria-invalid={wrong.goalWeight ? true : undefined}
              />
              {wrong.goalWeight && <p className="food-field-error">{wrong.goalWeight}</p>}
            </div>
            <div className="form-group is-wide-narrow">
              <label htmlFor="settings-personal-section-ritmo" className="form-label">
                {isGaining ? 'Ganancia (kg/sem)' : 'Pérdida (kg/sem)'}
              </label>
              <DecimalInput
                id="settings-personal-section-ritmo"
                className="form-input"
                value={toFigure(form.weeklyGoal)}
                onChange={(value) => setForm({ ...form, weeklyGoal: value ?? '' })}
                aria-label={
                  isGaining
                    ? 'Objetivo semanal de ganancia en kg'
                    : 'Objetivo semanal de pérdida en kg'
                }
                aria-invalid={wrong.weeklyGoal ? true : undefined}
              />
              {wrong.weeklyGoal && <p className="food-field-error">{wrong.weeklyGoal}</p>}
            </div>
            <div className="form-group is-wide-narrow">
              <label htmlFor="settings-personal-section-fecha-de-inicio" className="form-label">
                Fecha de inicio
              </label>
              <DatePicker
                id="settings-personal-section-fecha-de-inicio"
                className="form-input"
                value={form.startDate || ''}
                onChange={(value) => setForm({ ...form, startDate: value })}
                aria-label="Fecha de inicio"
              />
            </div>
          </div>
        </section>
        <button
          className="btn btn-primary settings-save min-h-11"
          style={{ width: '100%', marginTop: '1.5rem' }}
          onMouseDown={keepFocus}
          onClick={onSave}
          disabled={isSaving || !isDirty}
        >
          {isSaving ? 'Guardando…' : 'Guardar cambios'}
        </button>
      </div>
    </div>
  );
}
