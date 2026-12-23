import { collectExerciseVariants } from '../../utils/exerciseHistoryVariants';
import { useDeferredValue, useMemo, useState } from 'react';
import { Check, Search, X, Plus, Dumbbell } from 'lucide-react';
import { ExercisePickerList } from './ExercisePickerList';
import { EXERCISE_CATALOG, BASE_EXERCISES } from '@/lib/workout/exercises';
import { useWorkoutStore } from '@/lib/workout/store';
import { searchExercises } from '@/lib/workout/exerciseSearch';
import { MUSCLE_LABEL, type Equipment, type Exercise, type MuscleGroup } from '@/lib/workout/types';
import { equipmentLabel, EQUIPMENT_OPTIONS, MUSCLE_OPTIONS } from '@/lib/workout/equipmentOptions';
import { useExerciseCatalog } from '@/lib/workout/catalog-query';
import {
  useRecentWorkouts,
  useCustomExercises,
  useSaveCustomExercise,
  useWorkoutPreferencesActions,
} from '@/lib/workout/api';
import { Select } from '@/components/ui/select';
import { NameTaken, useNameTaken } from './exercises/NameTaken';
import { doseUnit } from '@/lib/workout/hold';
import { useSheetDismiss } from '@/hooks/use-sheet-dismiss';
import '@/styles/workout-sheets.css';
import { haptics } from '@/lib/haptics';
import { undoNotice } from '@/lib/undoNotice';
import { useExerciseMap } from '@/lib/workout/use-exercise-map';
import { ExerciseStill } from '@/components/workout/ExerciseStill';

export type PickedExercise = {
  exerciseId: string;
  variant?: { grip?: string; machine?: string };
};

interface PickerProps<Row extends PickedExercise> {
  title?: string;
  /** What is already there: it shows ticked instead of offering to add it again. */
  inUse: Row[];
  /** The exercise being changed for another. */
  insteadOf?: string;
  onPick: (exercise: PickedExercise) => void;
  /** Takes out one added here by a wrong tap. */
  onUnpick: (row: Row) => void;
  onClose: () => void;
}

/** One for the whole sort: `localeCompare` sets itself up again for every pair. */
const byName = new Intl.Collator('es');

/** What nearly every plan has: the first thing to see for someone with no history yet. */
const COMMON_EXERCISES = [
  'base-pecho-press-de-pecho-plano-barra',
  'base-cuadriceps-sentadilla-libre-barra',
  'base-lumbares-peso-muerto-tradicional-barra',
  'base-dorsales-dominadas-peso-corporal',
  'base-hombros-press-militar-barra',
  'base-espalda_alta-remo-con-barra-barra',
  'base-dorsales-jalon-al-pecho-polea',
  'base-pecho-press-inclinado-mancuernas',
  'base-cuadriceps-prensa-de-piernas-maquina',
  'base-femorales-peso-muerto-rumano-barra',
  'base-hombros-elevaciones-laterales-mancuernas',
  'base-biceps-curl-de-biceps-mancuernas',
  'base-triceps-extension-polea',
  'base-abdominales-plancha-peso-corporal',
];

/** The picker of the running session: adds to it, or changes one of its exercises for another. */
export function SessionExercisePicker() {
  const open = useWorkoutStore((s) => s.pickerOpen);
  const swapRowId = useWorkoutStore((s) => s.swapRowId);
  const exercises = useWorkoutStore((s) => s.active?.exercises);
  const setPickerOpen = useWorkoutStore((s) => s.setPickerOpen);
  const addExercises = useWorkoutStore((s) => s.addExercises);
  const swapExercise = useWorkoutStore((s) => s.swapExercise);
  const moveDoneSets = useWorkoutStore((s) => s.moveDoneSets);
  const removeExercise = useWorkoutStore((s) => s.removeExercise);
  const names = useExerciseMap();
  const { data: history = [] } = useRecentWorkouts(180);
  const swap = (exercise: PickedExercise) => {
    const from = exercises?.find((e) => e.id === swapRowId);
    const unit = (id: string) => {
      const known = names.get(id);
      return doseUnit({ exerciseId: id, exerciseName: known?.name, muscle: known?.muscle });
    };
    const added = swapExercise(
      exercise,
      history,
      !!from && unit(from.exerciseId) !== unit(exercise.exerciseId),
    );
    if (!from || !added) return;
    undoNotice(
      `Lo ya hecho se queda en ${names.get(from.exerciseId)?.name ?? 'el anterior'}`,
      async () => moveDoneSets(from.id, added),
      'Pasarlo también',
    );
  };
  if (!open || !exercises) return null;
  return (
    <ExercisePicker
      title={swapRowId ? 'Cambiar ejercicio' : undefined}
      inUse={exercises}
      insteadOf={exercises.find((e) => e.id === swapRowId)?.exerciseId}
      onPick={(exercise) => (swapRowId ? swap(exercise) : addExercises([exercise], history))}
      onUnpick={(row) => removeExercise(row.id)}
      onClose={() => setPickerOpen(false)}
    />
  );
}

export function ExercisePicker<Row extends PickedExercise>({
  title = 'Añadir ejercicios',
  inUse,
  insteadOf,
  onPick,
  onUnpick,
  onClose,
}: PickerProps<Row>) {
  useSheetDismiss(onClose);
  const { data: catalogExercises } = useExerciseCatalog();
  const { prefs, addGripOption, addMachineOption } = useWorkoutPreferencesActions();
  const globalMachines = prefs?.globalMachines || [];
  const globalGrips = prefs?.globalGrips || [];
  const exerciseVariants = useMemo(() => prefs?.exerciseVariants || {}, [prefs?.exerciseVariants]);

  const { data: customExercisesData } = useCustomExercises();
  const customExercises = useMemo(() => customExercisesData || [], [customExercisesData]);
  const saveExerciseMutation = useSaveCustomExercise();
  const aliases = useMemo(() => prefs?.exerciseAliases || {}, [prefs?.exerciseAliases]);
  const customGifs = prefs?.exerciseGifs || {};
  const hiddenEquipments = useMemo(() => prefs?.hiddenEquipments || [], [prefs?.hiddenEquipments]);
  const { data: recentWorkouts = [] } = useRecentWorkouts(180);
  const history = recentWorkouts;
  // What is taken back from the notice is no longer added.
  const [atFirst] = useState(inUse.length);
  const added = inUse.length - atFirst;
  /** Added since it opened: a second tap takes it out. What was there before is only marked. */
  const fresh = inUse.slice(atFirst);
  const unpick = (row: Row | undefined) => {
    if (!row) return;
    haptics.light();
    onUnpick(row);
  };
  const pick = (exercise: PickedExercise) => {
    haptics.light();
    onPick(exercise);
  };

  const [tab, setTab] = useState<'base' | 'all' | 'custom'>('base');
  const [query, setQuery] = useState('');
  // The box answers each key at once; the list follows in a render React can drop for the next key.
  const deferredQuery = useDeferredValue(query);
  const [filterMuscle, setFilterMuscle] = useState<MuscleGroup | 'ALL'>('ALL');
  const [filterEquip, setFilterEquip] = useState<Equipment | 'ALL'>('ALL');

  const [creating, setCreating] = useState(false);
  const [newName, setNewName] = useState('');
  const nameTaken = useNameTaken(newName) === 'own';
  const [newMuscle, setNewMuscle] = useState<MuscleGroup>('pecho');
  const [newEquip, setNewEquip] = useState<Equipment>('barra');

  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [selectedGrip, setSelectedGrip] = useState<string | undefined>();
  const [selectedMachine, setSelectedMachine] = useState<string | undefined>();

  const { grips: historicalGrips, machines } = useMemo(
    () => collectExerciseVariants(history, expandedId),
    [history, expandedId],
  );
  const historicalMachines = useMemo(
    () => (machines.length ? machines : ['Hammer Strength', 'Technogym', 'Technogym Discos']),
    [machines],
  );

  const customGripsArray = useMemo(() => {
    return expandedId ? exerciseVariants[expandedId]?.grips || [] : [];
  }, [expandedId, exerciseVariants]);

  const customMachinesArray = useMemo(() => {
    return expandedId ? exerciseVariants[expandedId]?.machines || [] : [];
  }, [expandedId, exerciseVariants]);

  const finalHistoricalGrips = useMemo(() => {
    return Array.from(new Set([...historicalGrips, ...customGripsArray]));
  }, [historicalGrips, customGripsArray]);

  const finalHistoricalMachines = useMemo(() => {
    return Array.from(new Set([...historicalMachines, ...customMachinesArray]));
  }, [historicalMachines, customMachinesArray]);

  const handleAddGrip = (val: string) => {
    if (!expandedId) return;
    addGripOption(expandedId, val);
  };
  const handleAddMachine = (val: string) => {
    if (!expandedId) return;
    addMachineOption(expandedId, val);
  };

  const getVariantKey = (
    exerciseId: string,
    variant?: { grip?: string | null; machine?: string | null },
  ) => {
    const g = (variant?.grip || '').trim().toLowerCase();
    const m = (variant?.machine || '').trim().toLowerCase();
    return `${exerciseId}::${g}::${m}`;
  };

  const alreadyStrs = useMemo(
    () => new Set(inUse.map((e) => getVariantKey(e.exerciseId, e.variant))),
    [inUse],
  );

  /** Changing one exercise for another: those for the same muscle go first. */
  const wanted = useMemo(
    () =>
      insteadOf
        ? [...customExercises, ...(catalogExercises ?? EXERCISE_CATALOG), ...BASE_EXERCISES].find(
            (ex) => ex.id === insteadOf,
          )?.muscle
        : undefined,
    [insteadOf, customExercises, catalogExercises],
  );

  const recentExercises = useMemo(() => {
    const all = [...customExercises, ...(catalogExercises ?? EXERCISE_CATALOG), ...BASE_EXERCISES];
    const exMap = new Map(all.map((ex) => [ex.id, ex]));

    const l = new Map<
      string,
      {
        exId: string;
        variant?: { grip?: string; machine?: string };
        timestamp: number;
        nameStr: string;
        strKey: string;
        ex: Exercise;
      }
    >();

    for (const w of history) {
      for (const ex of w.exercises) {
        const baseEx = exMap.get(ex.exerciseId);
        if (!baseEx) continue;
        if (hiddenEquipments.includes(baseEx.equipment)) continue;

        const strKey = getVariantKey(ex.exerciseId, ex.variant);

        const current = l.get(strKey)?.timestamp || 0;
        if (w.startedAt > current) {
          let nameStr = aliases[ex.exerciseId] || baseEx.name;
          if (ex.variant?.grip || ex.variant?.machine) {
            const vars = [ex.variant.machine, ex.variant.grip].filter(Boolean);
            nameStr += ` (${vars.join(' - ')})`;
          }
          l.set(strKey, {
            exId: ex.exerciseId,
            variant: ex.variant,
            timestamp: w.startedAt,
            nameStr,
            strKey,
            ex: baseEx,
          });
        }
      }
    }
    return Array.from(l.values())
      .filter((r) => !wanted || (r.ex.muscle === wanted && r.exId !== insteadOf))
      .sort((a, b) => b.timestamp - a.timestamp)
      .slice(0, 8);
  }, [history, customExercises, aliases, hiddenEquipments, catalogExercises, wanted, insteadOf]);

  const groupedList = useMemo(() => {
    const catalog = catalogExercises ?? EXERCISE_CATALOG;
    const searching = deferredQuery.trim().length > 0;
    // Searching looks everywhere: not finding their own exercise, the athlete would make it again.
    const all =
      tab === 'base' && !searching
        ? BASE_EXERCISES
        : tab === 'custom'
          ? customExercises
          : [...customExercises, ...BASE_EXERCISES, ...catalog];
    const candidates = all
      .filter((ex) => !hiddenEquipments.includes(ex.equipment))
      .filter((ex) => filterMuscle === 'ALL' || ex.muscle === filterMuscle)
      .filter((ex) => filterEquip === 'ALL' || ex.equipment === filterEquip);
    const place = new Map(BASE_EXERCISES.map((ex, i) => [ex.id, i]));
    // Equal matches: the basics first.
    const filtered = searchExercises(candidates, deferredQuery, {
      aliases,
      ...(searching && {
        tieBreak: (a: Exercise, b: Exercise) => Number(place.has(b.id)) - Number(place.has(a.id)),
      }),
    });

    const groups = new Map<string, Exercise[]>();
    for (const ex of filtered) {
      const dName = aliases[ex.id] || ex.name;
      const baseName = dName
        .replace(/\s*\(.*$/, '')
        .trim()
        .toLowerCase();
      if (!groups.has(baseName)) groups.set(baseName, []);
      groups.get(baseName)!.push(ex);
    }

    const list = Array.from(groups.values());
    // While searching, the best match goes first.
    if (searching) return list;
    // Otherwise what most people train, then alphabetical. The basics come already in that order
    // within each muscle.
    const muscle = filterMuscle === 'ALL' ? wanted : filterMuscle;
    const rank = ({ id, muscle: own }: Exercise) => {
      if (muscle) return own === muscle ? (place.get(id) ?? 1_000) : 2_000;
      const common = COMMON_EXERCISES.indexOf(id);
      return common < 0 ? 2_000 : common;
    };
    return list.sort(
      (a, b) =>
        rank(a[0]) - rank(b[0]) ||
        byName.compare(aliases[a[0].id] || a[0].name, aliases[b[0].id] || b[0].name),
    );
  }, [
    tab,
    customExercises,
    filterMuscle,
    filterEquip,
    deferredQuery,
    aliases,
    hiddenEquipments,
    catalogExercises,
    wanted,
  ]);

  /** With what was being searched for already as its name. */
  function startCreate() {
    setNewName(query.trim());
    setCreating(true);
  }

  function toggleExpand(exId: string) {
    if (expandedId === exId) {
      setExpandedId(null);
    } else {
      setExpandedId(exId);
      setSelectedGrip(undefined);
      setSelectedMachine(undefined);
    }
  }

  function handleAddVariant(exId: string) {
    const variant: { grip?: string; machine?: string } = {};
    if (selectedGrip) variant.grip = selectedGrip;
    if (selectedMachine) variant.machine = selectedMachine;

    pick({ exerciseId: exId, variant: Object.keys(variant).length > 0 ? variant : undefined });
    setExpandedId(null);
  }

  // En «Propios» solo salen los propios: el recién creado tiene que verse el primero.
  const showRecents =
    tab !== 'custom' &&
    recentExercises.length > 0 &&
    !query &&
    filterMuscle === 'ALL' &&
    filterEquip === 'ALL';

  // Already a line above, in «Recientes».
  const recentIds = new Set(recentExercises.map((r) => r.strKey));
  const withoutRecents = groupedList.filter(
    (group) => group.length > 1 || !recentIds.has(getVariantKey(group[0].id)),
  );

  return (
    <>
      <div className="workout-sheet-overlay" aria-hidden="true" onClick={onClose} />
      <div className="workout-sheet picker-sheet" role="dialog" aria-label={title}>
        <div className="workout-sheet-handle" />
        <div className="workout-sheet-header">
          <h2 className="workout-sheet-title">{title}</h2>
          <button className="workout-sheet-close" onClick={onClose} aria-label="Cerrar">
            <X size={22} />
          </button>
        </div>

        <div className="picker-tabs segmented" role="group" aria-label="Catálogo">
          {(['base', 'all', 'custom'] as const).map((t) => (
            <button
              key={t}
              type="button"
              className="picker-tab segmented-option"
              aria-pressed={(query.trim() && tab === 'base' ? 'all' : tab) === t}
              onClick={() => {
                setTab(t);
                setExpandedId(null);
              }}
            >
              {t === 'base' ? 'Básicos' : t === 'all' ? 'Todos' : 'Propios'}
            </button>
          ))}
        </div>

        <div className="picker-controls">
          <div className="picker-search-wrapper">
            <Search size={16} className="picker-search-icon" />
            <input
              type="search"
              enterKeyHint="search"
              autoCapitalize="none"
              autoCorrect="off"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Buscar press, sentadilla"
              className="picker-search-input"
            />
          </div>

          <div className="picker-filters">
            <Select
              value={filterMuscle}
              onChange={(e) =>
                setFilterMuscle(e.target.value as import('@/lib/workout/types').MuscleGroup | 'ALL')
              }
              className="form-input picker-filter"
            >
              <option value="ALL">Músculo</option>
              {MUSCLE_OPTIONS.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.label}
                </option>
              ))}
            </Select>
            <Select
              value={filterEquip}
              onChange={(e) =>
                setFilterEquip(e.target.value as import('@/lib/workout/types').Equipment | 'ALL')
              }
              className="form-input picker-filter"
            >
              <option value="ALL">Material</option>
              {EQUIPMENT_OPTIONS.filter((eq) => !hiddenEquipments.includes(eq.id)).map((eq) => (
                <option key={eq.id} value={eq.id}>
                  {eq.label}
                </option>
              ))}
            </Select>
          </div>
        </div>

        <div className="picker-scroll">
          {showRecents && (
            <section aria-labelledby="picker-recents-title">
              <h3 id="picker-recents-title" className="picker-section-label">
                Recientes
              </h3>
              <ul className="picker-recents">
                {recentExercises.map((r) => {
                  const mine = fresh.find(
                    (e) => getVariantKey(e.exerciseId, e.variant) === r.strKey,
                  );
                  const thumb =
                    customGifs[r.exId] !== 'none' && (customGifs[r.exId] || r.ex.gifUrl);
                  return (
                    <li key={r.strKey}>
                      <button
                        type="button"
                        className="picker-exercise-item"
                        aria-label={
                          mine
                            ? `Quitar ${r.nameStr}`
                            : alreadyStrs.has(r.strKey)
                              ? `${r.nameStr}, ya añadido`
                              : `Añadir ${r.nameStr}`
                        }
                        disabled={!mine && alreadyStrs.has(r.strKey)}
                        onClick={() =>
                          mine ? unpick(mine) : pick({ exerciseId: r.exId, variant: r.variant })
                        }
                      >
                        <ExerciseStill
                          src={thumb}
                          fallback={
                            <div className="picker-exercise-thumb-placeholder">
                              <Dumbbell size={18} />
                            </div>
                          }
                          className="picker-exercise-thumb"
                        />
                        <div className="picker-exercise-info">
                          <div className="picker-exercise-name">
                            {r.nameStr}
                            {r.ex.custom && <span className="picker-custom-badge">Propio</span>}
                          </div>
                          <div className="picker-exercise-meta">
                            {MUSCLE_LABEL[r.ex.muscle as keyof typeof MUSCLE_LABEL]} ·{' '}
                            {equipmentLabel(r.ex.equipment)}
                          </div>
                        </div>
                        <span
                          className="picker-recent-add"
                          data-added={alreadyStrs.has(r.strKey) || undefined}
                          aria-hidden="true"
                        >
                          {alreadyStrs.has(r.strKey) ? <Check size={16} /> : <Plus size={16} />}
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ul>
              <h3 className="picker-section-label">Catálogo</h3>
            </section>
          )}

          {/* Exercise List */}
          <ExercisePickerList
            groupedList={showRecents ? withoutRecents : groupedList}
            aliases={aliases}
            customGifs={customGifs}
            inUse={inUse}
            fresh={fresh}
            onRemove={(id) => unpick(fresh.find((e) => e.exerciseId === id))}
            onAdd={(id) => pick({ exerciseId: id })}
            onCreate={startCreate}
            query={deferredQuery.trim()}
            expandedId={expandedId}
            toggleExpand={toggleExpand}
            selectedGrip={selectedGrip}
            setSelectedGrip={setSelectedGrip}
            selectedMachine={selectedMachine}
            setSelectedMachine={setSelectedMachine}
            finalHistoricalGrips={finalHistoricalGrips}
            finalHistoricalMachines={finalHistoricalMachines}
            globalGrips={globalGrips}
            globalMachines={globalMachines}
            handleAddGrip={handleAddGrip}
            handleAddMachine={handleAddMachine}
            handleAddVariant={handleAddVariant}
          />
        </div>

        <div className="picker-create-section">
          {creating ? (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
              <input
                type="text"
                enterKeyHint="done"
                autoCapitalize="sentences"
                className="picker-search-input"
                style={{ paddingLeft: '0.75rem' }}
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                placeholder="Nombre del ejercicio"
                autoFocus
              />
              <NameTaken name={newName} />
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.5rem' }}>
                <Select
                  value={newMuscle}
                  onChange={(e) => setNewMuscle(e.target.value as MuscleGroup)}
                  className="form-input"
                  style={{ padding: '0.5rem', fontSize: '0.85rem' }}
                >
                  {MUSCLE_OPTIONS.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.label}
                    </option>
                  ))}
                </Select>
                <Select
                  value={newEquip}
                  onChange={(e) => setNewEquip(e.target.value as Equipment)}
                  className="form-input"
                  style={{ padding: '0.5rem', fontSize: '0.85rem' }}
                >
                  {EQUIPMENT_OPTIONS.map((eq) => (
                    <option key={eq.id} value={eq.id}>
                      {eq.label}
                    </option>
                  ))}
                </Select>
              </div>
              <div style={{ display: 'flex', gap: '0.5rem' }}>
                <button
                  onClick={() => setCreating(false)}
                  className="workout-secondary-btn"
                  style={{ flex: 1 }}
                >
                  Cancelar
                </button>
                <button
                  className="btn btn-primary"
                  style={{ flex: 1, borderRadius: '12px' }}
                  disabled={!newName.trim() || nameTaken}
                  onClick={() => {
                    const id = crypto.randomUUID();
                    saveExerciseMutation.mutate({
                      id,
                      custom: true,
                      name: newName.trim(),
                      muscle: newMuscle,
                      equipment: newEquip,
                    });
                    pick({ exerciseId: id });
                    setNewName('');
                    setQuery('');
                    setCreating(false);
                  }}
                >
                  Crear
                </button>
              </div>
            </div>
          ) : (
            <div className="picker-foot">
              {/* With nothing found, the list already offers to create it by its name. */}
              {!(query && groupedList.length === 0) && (
                <button type="button" onClick={startCreate} className="picker-create-btn">
                  <Plus size={16} />
                  Crear ejercicio
                </button>
              )}
              {added > 0 && (
                <button type="button" onClick={onClose} className="btn btn-primary picker-done">
                  <Check size={18} aria-hidden="true" />
                  Listo · {added}
                </button>
              )}
            </div>
          )}
        </div>
      </div>
    </>
  );
}
