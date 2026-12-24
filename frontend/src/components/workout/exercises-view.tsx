import '@/styles/exercise-library.css';
import { useCallback, useState, useMemo } from 'react';
import { Plus } from 'lucide-react';
import { BASE_EXERCISES, EXERCISE_CATALOG } from '@/lib/workout/exercises';
import type { Equipment, Exercise, MuscleGroup } from '@/lib/workout/types';
import {
  useCustomExercises,
  useSaveCustomExercise,
  useUpdateCustomExercise,
  useDeleteCustomExercise,
  useRecentWorkouts,
  useWorkoutPreferencesActions,
  useUpdateWorkoutPreferences,
} from '@/lib/workout/api';

import { useExerciseFilters } from '@/hooks/workout/useExerciseFilters';
import { useProgressiveList } from '@/hooks/useProgressiveList';
import { ExerciseCardItem } from './exercises/ExerciseCardItem';
import { ExerciseFilterBar } from './exercises/ExerciseFilterBar';
import { CreateExerciseModal } from './exercises/CreateExerciseModal';
import { MergeExerciseModal } from './exercises/MergeExerciseModal';
import { DeleteExerciseModal } from './exercises/DeleteExerciseModal';
import { ChangeGifModal } from './exercises/ChangeGifModal';
import { RenameExerciseModal } from './exercises/RenameExerciseModal';
import { ExerciseVariantsTab } from './exercises/ExerciseVariantsTab';
import { ExercisesLoadingSkeleton } from './exercises/ExercisesLoadingSkeleton';
import { ExerciseDetailsModal } from './exercise-details-modal';
import { TabAction } from './tab-action';
import { QueryErrorNotice } from '../QueryErrorNotice';

const NO_EXERCISES: Exercise[] = [];
const NO_WORKOUTS: NonNullable<ReturnType<typeof useRecentWorkouts>['data']> = [];

export default function ExercisesView() {
  // Empty lists kept stable while the queries load: `data = []` is a new array every render.
  const own = useCustomExercises();
  const { data: customExercises = NO_EXERCISES } = own;
  // Failed once, the catalogue is shown without them: what is inside asks again as it appears, and going
  // back to the skeleton would start it all over for ever.
  const failed = own.data === undefined && own.errorUpdateCount > 0;
  const { data: recentWorkouts = NO_WORKOUTS } = useRecentWorkouts(180);
  const saveExerciseMutation = useSaveCustomExercise();
  const updateExerciseMutation = useUpdateCustomExercise();
  const deleteExerciseMutation = useDeleteCustomExercise();

  const { prefs, setExerciseAlias, addGlobalMachine, addGlobalGrip, setExerciseGif } =
    useWorkoutPreferencesActions();
  const { mutate: updatePrefs } = useUpdateWorkoutPreferences();

  // Memoised: a new {} or [] each render would refilter the whole catalogue on every keystroke.
  const hiddenEquipments = useMemo(() => prefs?.hiddenEquipments || [], [prefs?.hiddenEquipments]);
  const aliases = useMemo(() => prefs?.exerciseAliases || {}, [prefs?.exerciseAliases]);
  const customGifs = prefs?.exerciseGifs || {};
  const globalMachines = prefs?.globalMachines || [];
  const globalGrips = prefs?.globalGrips || [];

  const filterState = useExerciseFilters({
    customExercises,
    hiddenEquipments,
    aliases,
    recentWorkouts,
  });
  const { filter, filteredExercises, lastUsedMap, usageCountMap } = filterState;

  const [creating, setCreating] = useState(false);
  const [initialVariantName, setInitialVariantName] = useState<string | undefined>(undefined);
  const [editingExercise, setEditingExercise] = useState<Exercise | null>(null);
  const [deletingExercise, setDeletingExercise] = useState<Exercise | null>(null);
  const [mergingExercise, setMergingExercise] = useState<Exercise | null>(null);
  const [changeGifId, setChangeGifId] = useState<string | null>(null);
  const [renameTargetId, setRenameTargetId] = useState<string | null>(null);
  const [selectedExercise, setSelectedExercise] = useState<Exercise | null>(null);
  const [menuOpenId, setMenuOpenId] = useState<string | null>(null);
  // The details carry the name the athlete gave it, as the list does.
  const detailsExercise = useMemo(
    () =>
      selectedExercise && {
        ...selectedExercise,
        name: aliases[selectedExercise.id] || selectedExercise.name,
      },
    [selectedExercise, aliases],
  );
  // Up to ~1,600 rows with «Todos»: painted in batches as the list scrolls.
  const { visible, hasMore, sentinelRef } = useProgressiveList(filteredExercises);

  // Stable handlers, so the memoised rows do not all repaint on every keystroke.
  const toggleMenu = useCallback(
    (id: string) => setMenuOpenId((open) => (open === id ? null : id)),
    [],
  );
  const renameExercise = useCallback((e: Exercise) => setRenameTargetId(e.id), []);
  const changeGif = useCallback((e: Exercise) => setChangeGifId(e.id), []);
  const addVariant = useCallback(
    (e: Exercise) => {
      setInitialVariantName(`${aliases[e.id] || e.name} ()`);
      setCreating(true);
    },
    [aliases],
  );

  const allExercises = useMemo(
    () => [...BASE_EXERCISES, ...customExercises, ...EXERCISE_CATALOG],
    [customExercises],
  );

  const handleCreateOrUpdate = (payload: {
    name: string;
    muscle: MuscleGroup;
    equipment: Equipment;
    gifUrl?: string;
  }) => {
    if (editingExercise) {
      const changed = { ...editingExercise, ...payload };
      // Not saved: the form comes back with what was written.
      updateExerciseMutation.mutate(changed, {
        onError: () => setEditingExercise((open) => open ?? changed),
      });
      if (payload.gifUrl !== undefined) {
        setExerciseGif(editingExercise.id, payload.gifUrl);
      }
      setEditingExercise(null);
    } else {
      const tempId = Date.now().toString();
      saveExerciseMutation.mutate({ ...payload, id: tempId } as Exercise, {
        onSuccess: (saved: Exercise) => {
          // Still only on this device: its picture goes with it when it is sent (outbox.ts).
          if (payload.gifUrl && saved?.id !== tempId) {
            setExerciseGif(saved?.id || tempId, payload.gifUrl);
          }
        },
      });
      setCreating(false);
      // Where it can be seen: a new one is not among the basics.
      filterState.setFilter('custom');
    }
  };

  const handleDeleteConfirm = () => {
    if (deletingExercise) {
      deleteExerciseMutation.mutate(deletingExercise.id);
      setDeletingExercise(null);
    }
  };

  if (own.isLoading && !failed) return <ExercisesLoadingSkeleton />;

  const startCreating = () => {
    setInitialVariantName(undefined);
    setCreating(true);
  };

  return (
    <div className="flex flex-col gap-4">
      <TabAction>
        <button type="button" onClick={startCreating} className="btn btn-primary tab-action-btn">
          <Plus size={16} aria-hidden /> <span className="tab-action-label">Crear ejercicio</span>
        </button>
      </TabAction>

      {failed && <QueryErrorNotice retry={() => void own.refetch()} pending={own.isFetching} />}

      <section className="card ex-panel">
        <ExerciseFilterBar
          {...filterState}
          hiddenEquipments={hiddenEquipments}
          searchAction={
            <button
              type="button"
              onClick={startCreating}
              className="btn btn-primary wk-inline-action ex-search-add"
              aria-label="Crear ejercicio"
              title="Crear ejercicio"
            >
              <Plus size={18} aria-hidden />
            </button>
          }
        />

        {filter === 'variantes' ? (
          <ExerciseVariantsTab
            globalGrips={globalGrips}
            globalMachines={globalMachines}
            onAddGrip={addGlobalGrip}
            onRemoveGrip={(g) =>
              updatePrefs((current) => ({
                ...current,
                globalGrips: current.globalGrips.filter((x) => x !== g),
              }))
            }
            onAddMachine={addGlobalMachine}
            onRemoveMachine={(m) =>
              updatePrefs((current) => ({
                ...current,
                globalMachines: current.globalMachines.filter((x) => x !== m),
              }))
            }
          />
        ) : filteredExercises.length === 0 ? (
          filterState.filter === 'custom' && customExercises.length === 0 ? (
            <div className="picker-none">
              <button type="button" className="btn btn-primary" onClick={startCreating}>
                <Plus size={16} aria-hidden /> Crear ejercicio
              </button>
            </div>
          ) : (
            <p className="wk-empty">Ningún ejercicio coincide con la búsqueda.</p>
          )
        ) : (
          <ul className="ex-list">
            {visible.map((ex) => (
              <ExerciseCardItem
                key={ex.id}
                exercise={ex}
                alias={aliases[ex.id]}
                customGif={customGifs[ex.id]}
                lastUsedTimestamp={lastUsedMap.get(ex.id)}
                usageCount={usageCountMap.get(ex.id)}
                isMenuOpen={menuOpenId === ex.id}
                onToggleMenu={toggleMenu}
                onSelect={setSelectedExercise}
                onEdit={setEditingExercise}
                onRename={renameExercise}
                onAddVariant={addVariant}
                onChangeGif={changeGif}
                onMerge={setMergingExercise}
                onDelete={setDeletingExercise}
              />
            ))}
            {hasMore && <li ref={sentinelRef} aria-hidden="true" style={{ minHeight: 1 }} />}
          </ul>
        )}
      </section>

      <CreateExerciseModal
        isOpen={creating || !!editingExercise}
        onClose={() => {
          setCreating(false);
          setEditingExercise(null);
          setInitialVariantName(undefined);
        }}
        initialData={
          editingExercise
            ? {
                ...editingExercise,
                gifUrl: customGifs[editingExercise.id] || editingExercise.gifUrl,
              }
            : null
        }
        initialName={initialVariantName}
        hiddenEquipments={hiddenEquipments}
        onSubmit={handleCreateOrUpdate}
      />

      <MergeExerciseModal
        isOpen={!!mergingExercise}
        onClose={() => setMergingExercise(null)}
        sourceExercise={mergingExercise}
        allExercises={allExercises}
        history={recentWorkouts}
        customExercises={customExercises}
        hiddenEquipments={hiddenEquipments}
        customGifs={customGifs}
        aliases={aliases}
      />

      <DeleteExerciseModal
        isOpen={!!deletingExercise}
        onClose={() => setDeletingExercise(null)}
        exercise={deletingExercise}
        usageCount={deletingExercise ? usageCountMap.get(deletingExercise.id) : 0}
        onConfirm={handleDeleteConfirm}
      />

      <ChangeGifModal
        isOpen={!!changeGifId}
        onClose={() => setChangeGifId(null)}
        exerciseId={changeGifId}
        onSelectGif={(id, url) => {
          setExerciseGif(id, url);
          setChangeGifId(null);
        }}
      />

      <RenameExerciseModal
        isOpen={!!renameTargetId}
        onClose={() => setRenameTargetId(null)}
        exerciseId={renameTargetId}
        currentName={
          renameTargetId
            ? aliases[renameTargetId] ||
              allExercises.find((e) => e.id === renameTargetId)?.name ||
              ''
            : ''
        }
        onSave={(id, alias) => {
          setExerciseAlias(id, alias);
          setRenameTargetId(null);
        }}
      />

      <ExerciseDetailsModal exercise={detailsExercise} onClose={() => setSelectedExercise(null)} />
    </div>
  );
}
