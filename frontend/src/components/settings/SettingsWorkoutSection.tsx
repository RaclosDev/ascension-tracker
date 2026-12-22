import '../../styles/food-sheet.css';
import React from 'react';
import { Dumbbell, UploadCloud } from 'lucide-react';
import { SettingsSectionHeader } from './SettingsSectionHeader';
import { formatRestFriendly } from '../../lib/workout/format';

const MAX_REST = 3600;

interface SettingsWorkoutSectionProps {
  restPreset: number;
  onRestPresetChange: (val: number) => void;
  workoutSettings?: { showRpe: boolean };
  onWorkoutSettingsChange: (settings: { showRpe: boolean }) => void;
  onOpenHevyModal: () => void;
}

export function SettingsWorkoutSection({
  restPreset,
  onRestPresetChange,
  workoutSettings,
  onWorkoutSettingsChange,
  onOpenHevyModal,
}: SettingsWorkoutSectionProps) {
  const [localRest, setLocalRest] = React.useState(String(restPreset));
  const tooLong = Number(localRest) > MAX_REST;

  React.useEffect(() => {
    setLocalRest(String(restPreset));
  }, [restPreset]);

  return (
    <div className="card p-4 sm:p-6">
      <SettingsSectionHeader title="Entrenamiento" icon={Dumbbell} />
      <div className="settings-card-body">
        <section className="settings-group" aria-labelledby="settings-workout-session">
          <h3 id="settings-workout-session" className="sr-only">
            Durante la sesión
          </h3>
          <div className="settings-rows">
            <div className="form-group settings-row">
              <div className="settings-row-text">
                <span className="form-label">Descanso entre series</span>
              </div>
              <div className="settings-row-control">
                <input
                  type="number"
                  inputMode="numeric"
                  className="form-input"
                  style={{ width: '80px', textAlign: 'center', fontWeight: 600 }}
                  value={localRest}
                  onChange={(e) => {
                    const val = e.target.value;
                    setLocalRest(val);
                    if (val !== '') {
                      const parsed = parseInt(val, 10);
                      if (!Number.isNaN(parsed) && parsed >= 5 && parsed <= MAX_REST) {
                        onRestPresetChange(parsed);
                      }
                    }
                  }}
                  onBlur={() => {
                    const parsed = parseInt(localRest, 10);
                    if (Number.isNaN(parsed) || parsed < 5 || parsed > MAX_REST) {
                      setLocalRest(String(restPreset >= 5 ? restPreset : 90));
                      onRestPresetChange(restPreset >= 5 ? restPreset : 90);
                    }
                  }}
                  min="5"
                  max={MAX_REST}
                  aria-invalid={tooLong || undefined}
                  step="15"
                  aria-label="Descanso base en segundos"
                />
                <span
                  style={{
                    fontSize: '0.85rem',
                    color: 'var(--text-secondary)',
                    fontWeight: 600,
                  }}
                >
                  seg ({formatRestFriendly(restPreset)})
                </span>
              </div>
              {tooLong && (
                <p role="alert" className="food-field-error" style={{ flexBasis: '100%' }}>
                  Como mucho, una hora (3.600 segundos)
                </p>
              )}
            </div>

            <div className="form-group settings-row">
              <div className="settings-row-text">
                <span className="form-label">Anotar el esfuerzo (RPE)</span>
              </div>
              <label className="flex items-center justify-center min-w-11 min-h-11 cursor-pointer">
                <input
                  type="checkbox"
                  className="switch"
                  checked={workoutSettings?.showRpe ?? false}
                  onChange={(e) =>
                    onWorkoutSettingsChange({ ...workoutSettings, showRpe: e.target.checked })
                  }
                  aria-label="Mostrar RPE en entrenamientos"
                />
              </label>
            </div>
          </div>
        </section>

        <section className="settings-group" aria-labelledby="settings-workout-hevy">
          {/* No es un encabezado: el diálogo de importación ya se titula igual. */}
          <p id="settings-workout-hevy" className="settings-group-title">
            Importar desde Hevy
          </p>
          <p className="settings-group-hint" style={{ marginBottom: 'var(--space-md)' }}>
            Con el archivo workout_data.csv que exporta Hevy.
          </p>
          <button
            type="button"
            onClick={onOpenHevyModal}
            className="btn btn-secondary min-h-11"
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '0.5rem',
              padding: '0.6rem 1.2rem',
              fontSize: '0.875rem',
              fontWeight: 600,
            }}
            aria-label="Abrir modal para importar entrenamientos desde Hevy"
          >
            <UploadCloud size={18} />
            Importar CSV de Hevy
          </button>
        </section>
      </div>
    </div>
  );
}
