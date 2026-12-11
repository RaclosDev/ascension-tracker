import { ListFilter } from 'lucide-react';
import { SettingsSectionHeader } from './SettingsSectionHeader';

const ALL_EQUIPMENTS = [
  'barra',
  'mancuernas',
  'maquina',
  'multipower',
  'polea',
  'banda',
  'kettlebell',
  'peso corporal',
];

const EQUIPMENT_LABELS: Record<string, string> = {
  barra: 'Barra',
  mancuernas: 'Mancuernas',
  maquina: 'Máquina',
  multipower: 'Multipower (Smith)',
  polea: 'Polea',
  banda: 'Banda elástica',
  kettlebell: 'Kettlebell',
  'peso corporal': 'Peso corporal',
};

interface HiddenEquipmentProps {
  hiddenEquipments: string[];
  onToggleHiddenEquipment: (eq: string) => void;
}

/** Equipment the user doesn't have: its exercises leave every list and search. */
export function HiddenEquipmentGroup({
  hiddenEquipments,
  onToggleHiddenEquipment,
}: HiddenEquipmentProps) {
  return (
    <section className="settings-group" aria-labelledby="settings-exercises-equipment">
      <h3 id="settings-exercises-equipment" className="settings-group-title">
        Ocultar material no disponible
      </h3>
      <p className="settings-group-hint" style={{ marginBottom: '0.75rem' }}>
        Los ejercicios que usen estos materiales no aparecerán en las listas ni en las búsquedas,
        también al preparar programas.
      </p>
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.75rem' }}>
        {ALL_EQUIPMENTS.map((eq) => {
          const isHidden = hiddenEquipments.includes(eq);
          return (
            <label
              key={eq}
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '0.5rem',
                minHeight: '44px',
                fontSize: '0.85rem',
                color: isHidden ? 'var(--text-muted)' : 'var(--text-primary)',
                textDecoration: isHidden ? 'line-through' : 'none',
                cursor: 'pointer',
              }}
            >
              <input
                type="checkbox"
                checked={isHidden}
                onChange={() => onToggleHiddenEquipment(eq)}
                aria-label={`Ocultar material ${eq}`}
              />
              {EQUIPMENT_LABELS[eq] ?? eq}
            </label>
          );
        })}
      </div>
    </section>
  );
}

interface SettingsExercisesSectionProps {
  hiddenEquipments: string[];
  onToggleHiddenEquipment: (eq: string) => void;
}

export function SettingsExercisesSection({
  hiddenEquipments,
  onToggleHiddenEquipment,
}: SettingsExercisesSectionProps) {
  return (
    <div className="card p-4 sm:p-6">
      <SettingsSectionHeader
        title="Ejercicios"
        icon={ListFilter}
        description="Qué ejercicios te ofrece la app al buscar y al elegir."
      />
      <div className="settings-card-body">
        <HiddenEquipmentGroup
          hiddenEquipments={hiddenEquipments}
          onToggleHiddenEquipment={onToggleHiddenEquipment}
        />
      </div>
    </div>
  );
}
