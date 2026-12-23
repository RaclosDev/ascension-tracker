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
        Material disponible
      </h3>
      <div className="switch-list">
        {ALL_EQUIPMENTS.map((eq) => {
          const isHidden = hiddenEquipments.includes(eq);
          return (
            <label key={eq} className="switch-row">
              <span>{EQUIPMENT_LABELS[eq] ?? eq}</span>
              <input
                type="checkbox"
                className="switch"
                checked={!isHidden}
                onChange={() => onToggleHiddenEquipment(eq)}
                aria-label={`Material disponible: ${EQUIPMENT_LABELS[eq] ?? eq}`}
              />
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
      <SettingsSectionHeader title="Ejercicios" icon={ListFilter} />
      <div className="settings-card-body">
        <HiddenEquipmentGroup
          hiddenEquipments={hiddenEquipments}
          onToggleHiddenEquipment={onToggleHiddenEquipment}
        />
      </div>
    </div>
  );
}
