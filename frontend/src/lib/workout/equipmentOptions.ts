import { MUSCLE_LABEL, type Equipment, type MuscleGroup } from './types';

export interface EquipmentOption {
  id: Equipment;
  label: string;
}

export interface MuscleOption {
  id: MuscleGroup;
  label: string;
}

const RAW_EQUIPMENT_OPTIONS: readonly EquipmentOption[] = [
  { id: 'banda', label: 'Banda elástica' },
  { id: 'barra', label: 'Barra' },
  { id: 'kettlebell', label: 'Kettlebell' },
  { id: 'mancuernas', label: 'Mancuernas' },
  { id: 'maquina', label: 'Máquina' },
  { id: 'multipower', label: 'Multipower (Smith)' },
  { id: 'peso corporal', label: 'Peso corporal' },
  { id: 'polea', label: 'Polea' },
];

export const EQUIPMENT_OPTIONS: readonly EquipmentOption[] = [...RAW_EQUIPMENT_OPTIONS].sort(
  (a, b) => a.label.localeCompare(b.label, 'es'),
);

/** «maquina» → «Máquina»: el material como se escribe, no como se guarda. */
export const equipmentLabel = (id: string): string =>
  RAW_EQUIPMENT_OPTIONS.find((option) => option.id === id)?.label ?? id;

export const MUSCLE_OPTIONS: readonly MuscleOption[] = (
  Object.entries(MUSCLE_LABEL) as [MuscleGroup, string][]
)
  .map(([id, label]) => ({ id, label }))
  .sort((a, b) => a.label.localeCompare(b.label, 'es'));
