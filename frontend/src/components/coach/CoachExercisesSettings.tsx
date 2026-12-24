import { useState } from 'react';
import { Pencil, Plus, Trash2 } from 'lucide-react';
import toast from 'react-hot-toast';
import { QueryErrorNotice } from '@/components/QueryErrorNotice';
import { HiddenEquipmentGroup } from '@/components/settings/SettingsExercisesSection';
import { CreateExerciseModal } from '@/components/workout/exercises/CreateExerciseModal';
import {
  exerciseUses,
  isUnavailable,
  useCustomExercises,
  useDeleteCustomExercise,
  useSaveCustomExercise,
  useUpdateCustomExercise,
  useWorkoutPreferencesActions,
} from '@/lib/workout/api';
import { confirmAction } from '@/lib/confirmation';
import { equipmentLabel } from '@/lib/workout/equipmentOptions';
import { ExerciseStill } from '@/components/workout/ExerciseStill';
import { useWorkoutStore } from '@/lib/workout/store';
import { MUSCLE_LABEL, type Exercise } from '@/lib/workout/types';
import '@/styles/exercise-search.css';

/** The exercises the coach made, to correct a name or take one out. */
function OwnExercises({ hiddenEquipments }: { hiddenEquipments: string[] }) {
  const exercises = useCustomExercises();
  const { data: own = [] } = exercises;
  const create = useSaveCustomExercise();
  const update = useUpdateCustomExercise();
  const remove = useDeleteCustomExercise();
  /** The one open in the form; «new» while making one. */
  const [open, setOpen] = useState<Exercise | 'new' | null>(null);
  const failed = { onError: () => toast.error('No se ha podido guardar el ejercicio') };
  return (
    <section className="settings-group" aria-labelledby="coach-own-exercises">
      <div className="own-ex-head">
        <h3 id="coach-own-exercises" className="settings-group-title">
          Mis ejercicios
        </h3>
        <button type="button" className="btn btn-secondary" onClick={() => setOpen('new')}>
          <Plus size={16} aria-hidden /> Crear
        </button>
      </div>
      {isUnavailable(exercises) && (
        <QueryErrorNotice retry={() => void exercises.refetch()} pending={exercises.isFetching} />
      )}
      {own.length > 0 && (
        <ul className="own-ex">
          {[...own]
            .sort((a, b) => a.name.localeCompare(b.name, 'es'))
            .map((exercise) => (
              <li key={exercise.id}>
                <span className="exs-thumb" aria-hidden="true">
                  <ExerciseStill src={exercise.gifUrl} size={15} />
                </span>
                <span className="exs-name">
                  {exercise.name}
                  <small>
                    {MUSCLE_LABEL[exercise.muscle]} · {equipmentLabel(exercise.equipment)}
                  </small>
                </span>
                <button
                  type="button"
                  className="set-icon"
                  aria-label={`Editar ${exercise.name}`}
                  title="Editar"
                  onClick={() => setOpen(exercise)}
                >
                  <Pencil size={16} aria-hidden />
                </button>
                <button
                  type="button"
                  className="set-icon"
                  aria-label={`Borrar ${exercise.name}`}
                  title="Borrar"
                  onClick={async () => {
                    const { weeks, templates } = await exerciseUses(exercise.id);
                    const used = [
                      weeks > 0 && `${weeks} ${weeks === 1 ? 'semana' : 'semanas'}`,
                      templates > 0 &&
                        `${templates} ${templates === 1 ? 'plantilla' : 'plantillas'}`,
                    ].filter(Boolean);
                    if (
                      await confirmAction({
                        title: 'Borrar ejercicio',
                        description: used.length
                          ? `«${exercise.name}» está pautado en ${used.join(' y ')}. Ahí se queda; deja de salir en el buscador.`
                          : `¿Borrar «${exercise.name}»? No se puede deshacer.`,
                        confirmLabel: 'Borrar',
                        destructive: true,
                      })
                    )
                      remove.mutate(exercise.id);
                  }}
                >
                  <Trash2 size={16} aria-hidden />
                </button>
              </li>
            ))}
        </ul>
      )}
      {open && (
        <CreateExerciseModal
          isOpen
          onClose={() => setOpen(null)}
          initialData={open === 'new' ? null : open}
          hiddenEquipments={hiddenEquipments}
          onSubmit={(made) => {
            if (open === 'new')
              create.mutate({ ...made, id: Date.now().toString() } as Exercise, failed);
            else update.mutate({ ...open, ...made }, failed);
            setOpen(null);
          }}
        />
      )}
    </section>
  );
}

/** The coach's own exercises, and the equipment they never prescribe. */
export function CoachExercisesSettings() {
  const { prefs, toggleHiddenEquipment } = useWorkoutPreferencesActions();
  const hidden = useWorkoutStore((s) => s.hiddenEquipments);
  return (
    <section className="card">
      <OwnExercises hiddenEquipments={prefs?.hiddenEquipments ?? []} />
      <HiddenEquipmentGroup
        hiddenEquipments={hidden}
        onToggleHiddenEquipment={toggleHiddenEquipment}
      />
    </section>
  );
}
