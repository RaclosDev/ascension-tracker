import { HiddenEquipmentGroup } from '@/components/settings/SettingsExercisesSection';
import { useWorkoutPreferencesActions } from '@/lib/workout/api';
import { useWorkoutStore } from '@/lib/workout/store';

/** Equipment the coach never prescribes, so the program editor stops offering it. */
export function CoachExercisesSettings() {
  const { prefs, toggleHiddenEquipment } = useWorkoutPreferencesActions();
  const toggleLocal = useWorkoutStore((s) => s.toggleHiddenEquipment);
  return (
    <section className="card">
      <h2>Ejercicios</h2>
      <HiddenEquipmentGroup
        hiddenEquipments={prefs?.hiddenEquipments ?? []}
        onToggleHiddenEquipment={(eq) => {
          toggleLocal(eq);
          toggleHiddenEquipment(eq);
        }}
      />
    </section>
  );
}
