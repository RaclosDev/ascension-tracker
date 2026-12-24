import { ExerciseActionsMenu } from './ExerciseActionsMenu';
import React, { useState, useRef, useEffect } from 'react';
import { Check, ChevronDown, Pin, Plus, Timer } from 'lucide-react';
import { doseUnit } from '@/lib/workout/hold';
import { useExerciseMap } from '@/lib/workout/use-exercise-map';
import { formatVariant, formatRestFriendly, setDone } from '@/lib/workout/format';
import { haptics } from '@/lib/haptics';
import { undoNotice } from '@/lib/undoNotice';
import { isSwapped, withoutLoad } from '@/lib/workout/coachPlan';
import { useWorkoutStore } from '@/lib/workout/store';
import { supersetActions } from '@/lib/workout/supersetGroups';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { VariantSelector } from './variant-selector';
import {
  MAX_PINNED_NOTE,
  RECORD_DAYS,
  useRecentWorkouts,
  useWorkoutPreferencesActions,
} from '@/lib/workout/api';
import { MUSCLE_LABEL, type WorkoutExercise } from '@/lib/workout/types';

import { SwipeableSetRow } from './swipeable-set-row';
import { Select } from '@/components/ui/select';
import { ExerciseStill } from '@/components/workout/ExerciseStill';
import { partnersOf, plannedRest, restRowOf } from '@/lib/workout/supersets';
import { readCollapsed, writeCollapsed } from '@/lib/workout/collapsed';

/** Exercises done with kilos: a set ticked without them is asked for once. */
const LOADED = new Set(['barra', 'mancuernas', 'maquina', 'multipower', 'polea', 'kettlebell']);

export interface ExerciseCardProps {
  rowId?: string;
  row?: WorkoutExercise;
  index: number;
  total: number;
}

/** «2 de calentamiento · 4 efectivas»: what a set-by-set prescription asks for, at a glance. */
function setCount(row: WorkoutExercise, planned: number) {
  const warm = row.sets.slice(0, planned).filter((set) => set.type === 'warmup').length;
  const work = planned - warm;
  return [
    warm > 0 && `${warm} de calentamiento`,
    `${work} ${work === 1 ? 'serie efectiva' : 'series efectivas'}`,
  ]
    .filter(Boolean)
    .join(' · ');
}

export const ExerciseCard = React.memo(function ExerciseCard({
  rowId,
  row: propRow,
  index,
  total,
}: ExerciseCardProps) {
  const targetId = rowId ?? propRow?.id;
  const storeRow = useWorkoutStore((s) => s.active?.exercises.find((e) => e.id === targetId));
  const row = storeRow ?? propRow;

  const recent = useRecentWorkouts(RECORD_DAYS).data;
  const editing = useWorkoutStore((s) => s.active?.editingId);
  const editedAt = useWorkoutStore((s) => (s.active?.editingId ? s.active.startedAt : null));
  // A past workout being edited is set against the ones before it, never against itself.
  const recentWorkouts = React.useMemo(
    () =>
      editing && editedAt
        ? (recent ?? []).filter((w) => w.id !== editing && w.startedAt < editedAt)
        : (recent ?? []),
    [recent, editing, editedAt],
  );
  const addSet = useWorkoutStore((s) => s.addSet);
  const removeExercise = useWorkoutStore((s) => s.removeExercise);
  const openSwap = useWorkoutStore((s) => s.openSwap);
  const setExerciseNotes = useWorkoutStore((s) => s.setExerciseNotes);
  const moveExercise = useWorkoutStore((s) => s.moveExercise);
  const restTimers = useWorkoutStore((s) => s.restTimers);
  const restPreset = useWorkoutStore((s) => s.restPreset);
  const setExerciseRestTimer = useWorkoutStore((s) => s.setExerciseRestTimer);
  const updateExerciseVariant = useWorkoutStore((s) => s.updateExerciseVariant);
  const {
    prefs,
    addGripOption,
    addMachineOption,
    setExerciseRestTimerPref,
    pinExerciseNote,
    unpinExerciseNote,
  } = useWorkoutPreferencesActions();
  const globalMachines = prefs?.globalMachines || [];
  const globalGrips = prefs?.globalGrips || [];
  const exerciseVariants = React.useMemo(
    () => prefs?.exerciseVariants || {},
    [prefs?.exerciseVariants],
  );
  const customGifs = prefs?.exerciseGifs || {};
  const [editingVariant, setEditingVariant] = useState(false);
  const [confirmRemoveOpen, setConfirmRemoveOpen] = useState(false);

  const [activeStepper, setActiveStepper] = useState<{
    setId: string;
    field: 'weight' | 'reps';
  } | null>(null);

  const catalog = useExerciseMap();
  const meta = row ? catalog.get(row.exerciseId) : undefined;
  const rowExerciseId = row?.exerciseId;

  const historicalMachines = React.useMemo(() => {
    if (!rowExerciseId) return [];
    const machines = new Set<string>();
    for (const w of recentWorkouts) {
      for (const ex of w.exercises) {
        if (ex.exerciseId === rowExerciseId && ex.variant?.machine) {
          machines.add(ex.variant.machine);
        }
      }
    }
    const arr = Array.from(machines).sort();
    if (
      arr.length === 0 &&
      (meta?.equipment === 'maquina' ||
        meta?.equipment === 'polea' ||
        meta?.equipment === 'multipower')
    ) {
      return ['Hammer Strength', 'Technogym', 'Technogym Discos'];
    }
    return arr;
  }, [rowExerciseId, recentWorkouts, meta]);

  const historicalGrips = React.useMemo(() => {
    if (!rowExerciseId) return [];
    const grips = new Set<string>();
    for (const w of recentWorkouts) {
      for (const ex of w.exercises) {
        if (ex.exerciseId === rowExerciseId && ex.variant?.grip) {
          grips.add(ex.variant.grip);
        }
      }
    }
    return Array.from(grips).sort();
  }, [rowExerciseId, recentWorkouts]);

  const customGripsArray = React.useMemo(() => {
    return rowExerciseId ? exerciseVariants[rowExerciseId]?.grips || [] : [];
  }, [rowExerciseId, exerciseVariants]);

  const customMachinesArray = React.useMemo(() => {
    return rowExerciseId ? exerciseVariants[rowExerciseId]?.machines || [] : [];
  }, [rowExerciseId, exerciseVariants]);

  const finalHistoricalGrips = React.useMemo(() => {
    return Array.from(new Set([...historicalGrips, ...customGripsArray]));
  }, [historicalGrips, customGripsArray]);

  const finalHistoricalMachines = React.useMemo(() => {
    return Array.from(new Set([...historicalMachines, ...customMachinesArray]));
  }, [historicalMachines, customMachinesArray]);

  const settings = useWorkoutStore((s) => s.settings);
  const prescribed = useWorkoutStore((state) => !!state.active?.programDayId);
  const swapped = useWorkoutStore((state) => isSwapped(state.active, row));
  const coachNotes = useWorkoutStore((state) =>
    swapped ? undefined : state.active?.coachExerciseNotes?.[row?.id ?? ''],
  );
  const restoreExercise = useWorkoutStore((s) => s.restoreExercise);
  const setSuperset = useWorkoutStore((s) => s.setSuperset);
  const superset = useWorkoutStore((s) => supersetActions(s.active?.exercises ?? [], index));
  const coachRest = useWorkoutStore((state) => plannedRest(state.active, row));
  const inTurns = useWorkoutStore(
    (s) => !!row && !!s.active && partnersOf(s.active.exercises, row).length > 0,
  );
  // One rest for the round, shown where it ends.
  const restsHere = useWorkoutStore(
    (s) => !row || !s.active || restRowOf(s.active.exercises, row).id === row.id,
  );
  const coachName = useWorkoutStore((state) => state.active?.coachExerciseNames?.[row?.id ?? '']);
  const name = meta?.name ?? coachName ?? 'Ejercicio eliminado';
  const editingPast = useWorkoutStore((s) => Boolean(s.active?.editingId));
  const plannedProtocol = useWorkoutStore(
    (state) => state.active?.coachExerciseProtocols?.[row?.id ?? ''],
  );
  // A coach's session asks for effort only when its exercise carries an RPE or RIR target: someone
  // trained without one does not get an effort column to fill in. Once saved the target is not here to
  // ask, so correcting one always offers the column.
  const prescribedEffort =
    prescribed && (editingPast || /\b(RPE|RIR)\b/.test(plannedProtocol ?? ''));
  const showRpe =
    (settings?.showRpe ?? false) ||
    prescribedEffort ||
    !!row?.sets.some((set) => set.rir || set.rpe);
  const unit = doseUnit({
    exerciseId: row?.exerciseId ?? '',
    exerciseName: meta?.name,
    muscle: meta?.muscle,
  });
  const isCardio = unit === 'min';
  const coachEffortKind = useWorkoutStore((state) =>
    row?.sets.map((set) => state.active?.coachSetPlan?.[set.id]?.effort?.kind).find(Boolean),
  );
  const effortKind: 'RPE' | 'RIR' =
    coachEffortKind === 'RIR' || coachEffortKind === 'RPE'
      ? coachEffortKind
      : row?.sets.some((set) => set.rir || (set.rir != null && set.rpe == null))
        ? 'RIR'
        : 'RPE';
  const updateSet = useWorkoutStore((s) => s.updateSet);
  const switchEffort = () => {
    if (!row) return;
    haptics.light();
    for (const set of row.sets)
      updateSet(
        row.id,
        set.id,
        effortKind === 'RPE' ? { rir: '', rpe: undefined } : { rpe: '', rir: undefined },
      );
  };
  const [noteOpen, setNoteOpen] = useState(false);
  const [pinning, setPinning] = useState(false);
  /** The session's note as it is now: it may have been written on while the pin was being saved. */
  const noteNow = (rowId: string) =>
    useWorkoutStore.getState().active?.exercises.find((e) => e.id === rowId)?.notes ?? '';
  const pinnedNote = (rowExerciseId && !editingPast && prefs?.exerciseNotes?.[rowExerciseId]) || '';
  // Sets that differ (warm-ups, a top set and its back-offs) are read in the rows themselves: the
  // protocol then says only how many of each, not a paragraph of every load.
  const plannedSets = useWorkoutStore(
    (state) => row?.sets.filter((set) => state.active?.coachSetPlan?.[set.id]).length ?? 0,
  );
  // Counted in something else, nothing of the plan is left.
  const coachProtocol = !swapped
    ? plannedProtocol
    : plannedSets
      ? withoutLoad(plannedProtocol)
      : undefined;
  const varies = useWorkoutStore(
    (state) => !!row?.sets.some((set) => state.active?.coachSetPlan?.[set.id]?.varies),
  );

  // Compact columns: set#(with prev below), kg, reps, [rpe], check
  const cols = showRpe
    ? '50px minmax(0,1fr) minmax(0,1fr) minmax(0,0.8fr) var(--set-bin,) 44px'
    : '50px minmax(0,1fr) minmax(0,1fr) var(--set-bin,) 44px';

  const allDone = Boolean(row && row.sets.length > 0 && row.sets.every((s) => s.completed));
  const doneCount = row ? row.sets.filter(setDone).length : 0;
  // Folding survives a reload of the app; an exercise already finished starts folded.
  const startedAt = useWorkoutStore((state) => state.active?.startedAt);
  const [collapsed, setCollapsedState] = useState(
    () => (row && readCollapsed(startedAt, row.id)) ?? allDone,
  );
  const setCollapsed = (value: boolean) => {
    setCollapsedState(value);
    if (row) writeCollapsed(startedAt, row.id, value);
  };

  // Auto-collapse when all sets completed
  const prevAllDone = useRef(allDone);
  useEffect(() => {
    if (allDone && !prevAllDone.current) {
      setCollapsedState(true);
      if (row) writeCollapsed(startedAt, row.id, true);
    }
    prevAllDone.current = allDone;
  }, [allDone, row, startedAt]);

  if (!row) return null;
  const hasVariant = !!(row.variant && (row.variant.grip || row.variant.machine));

  const handleAddGrip = (val: string) => {
    addGripOption(row.exerciseId, val);
  };
  const handleAddMachine = (val: string) => {
    addMachineOption(row.exerciseId, val);
  };

  return (
    <article className="card" style={{ padding: 0, overflow: 'hidden' }}>
      <div
        className="exercise-card-header"
        onClick={() => setCollapsed(!collapsed)}
        style={{ cursor: 'pointer' }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', minWidth: 0, flex: 1 }}>
          {meta && customGifs[meta.id] !== 'none' && (
            <ExerciseStill
              src={customGifs[meta.id] || meta.gifUrl}
              className="exercise-card-thumb"
              fallback={null}
            />
          )}
          <div style={{ minWidth: 0 }}>
            <h3 className="exercise-card-name">
              <span className="exercise-card-name-text" title={meta?.name}>
                {name}
              </span>
            </h3>
            <div className="exercise-card-meta">
              <span>{meta ? MUSCLE_LABEL[meta.muscle] : ''}</span>
              <span className="exercise-card-meta-dot">•</span>
              {inTurns && <span className="exercise-card-turns">Superserie</span>}
              {/* A finished workout being corrected has nothing left to rest. */}
              {!editingPast && restsHere && (
                <div
                  className="exercise-card-rest-pill"
                  onClick={(e) => e.stopPropagation()}
                  title="Tiempo de descanso"
                >
                  <Timer size={12} className="exercise-card-rest-icon" />
                  <Select
                    value={coachRest ?? restTimers[row.exerciseId] ?? restPreset}
                    onChange={(e) => {
                      const val = Number(e.target.value);
                      setExerciseRestTimer(row.exerciseId, val);
                      setExerciseRestTimerPref(row.exerciseId, val);
                    }}
                    className="exercise-card-rest-select"
                    aria-label="Tiempo de descanso para este ejercicio"
                  >
                    {[
                      ...new Set([
                        30,
                        60,
                        90,
                        120,
                        150,
                        180,
                        240,
                        300,
                        ...(coachRest ? [coachRest] : []),
                      ]),
                    ]
                      .sort((a, b) => a - b)
                      .map((s) => (
                        <option key={s} value={s}>
                          {formatRestFriendly(s)}
                        </option>
                      ))}
                  </Select>
                </div>
              )}
              {hasVariant && (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    setEditingVariant(!editingVariant);
                  }}
                  className="exercise-card-variant-badge"
                >
                  {formatVariant(row.variant).replace(/[()]/g, '')}
                </button>
              )}
            </div>
          </div>
        </div>
        <div className="exercise-card-actions" onClick={(e) => e.stopPropagation()}>
          <ExerciseActionsMenu
            index={index}
            total={total}
            onMove={(delta) => moveExercise(row.id, delta)}
            superset={superset}
            onSuperset={(action) => setSuperset(row.id, action)}
            variantOpen={editingVariant}
            onSwap={() => openSwap(row.id)}
            onNote={
              row.notes || noteOpen
                ? undefined
                : () => {
                    setCollapsed(false);
                    setNoteOpen(true);
                  }
            }
            noteLabel={coachProtocol || coachNotes ? 'Nota para tu entrenador' : 'Añadir nota'}
            onVariant={
              hasVariant
                ? undefined
                : () => {
                    setCollapsed(false);
                    setEditingVariant((open) => !open);
                  }
            }
            onRemove={() => {
              if (row.sets.some((set) => set.completed)) setConfirmRemoveOpen(true);
              else {
                haptics.warning();
                const all = useWorkoutStore.getState().active?.exercises ?? [];
                const partners = partnersOf(all, row).map((ex) => ex.id);
                removeExercise(row.id);
                undoNotice(`${name}: quitado`, async () => restoreExercise(row, index, partners));
              }
            }}
          />
          <button
            type="button"
            aria-label={collapsed ? 'Expandir ejercicio' : 'Colapsar ejercicio'}
            onClick={() => {
              haptics.medium();
              setCollapsed(!collapsed);
            }}
            className="exercise-card-action-btn"
          >
            <ChevronDown
              size={18}
              style={{
                color: 'var(--text-muted)',
                transform: collapsed ? 'none' : 'rotate(180deg)',
                transition: 'transform 0.2s ease',
              }}
            />
          </button>
        </div>
      </div>

      {collapsed ? (
        <div className="exercise-card-summary">
          <Check
            size={14}
            style={{ color: allDone ? 'var(--color-success, #10b981)' : 'var(--text-muted)' }}
          />
          <span>
            {doneCount}/{row.sets.length} series completadas
          </span>
        </div>
      ) : (
        <>
          {editingVariant && (
            <div
              style={{
                background: 'var(--bg-elevated)',
                borderTop: '1px solid var(--border-subtle)',
                padding: '0.75rem',
                display: 'flex',
                flexDirection: 'column',
                gap: '0.75rem',
              }}
            >
              <div>
                <div
                  style={{
                    fontSize: '0.75rem',
                    color: 'var(--text-secondary)',
                    marginBottom: '0.4rem',
                    fontWeight: 600,
                  }}
                >
                  AGARRE
                </div>
                <VariantSelector
                  type="grip"
                  value={row.variant?.grip}
                  onChange={(val) => updateExerciseVariant(row.id, { ...row.variant, grip: val })}
                  historicalOptions={finalHistoricalGrips}
                  globalOptions={globalGrips}
                  onAddOption={handleAddGrip}
                />
              </div>

              <div>
                <div
                  style={{
                    fontSize: '0.75rem',
                    color: 'var(--text-secondary)',
                    marginBottom: '0.4rem',
                    fontWeight: 600,
                  }}
                >
                  MÁQUINA / VARIANTE
                </div>
                <VariantSelector
                  type="machine"
                  value={row.variant?.machine}
                  onChange={(val) =>
                    updateExerciseVariant(row.id, { ...row.variant, machine: val })
                  }
                  historicalOptions={finalHistoricalMachines}
                  globalOptions={globalMachines}
                  onAddOption={handleAddMachine}
                />
              </div>
              <button
                type="button"
                className="btn btn-secondary exercise-card-variant-done"
                onClick={() => setEditingVariant(false)}
              >
                Listo
              </button>
            </div>
          )}

          {(coachProtocol || coachNotes) && (
            <div className="workout-coach-plan">
              {coachProtocol && (
                <strong>
                  {varies
                    ? setCount(row, plannedSets)
                    : coachProtocol?.replace(/ (?=kg\)|%)/g, '\u00a0')}
                </strong>
              )}
              {coachNotes && <p>{coachNotes}</p>}
            </div>
          )}

          {pinnedNote && (
            <div className="exercise-card-pinned">
              <p>{pinnedNote}</p>
              <button
                type="button"
                aria-label="Dejar de fijar la nota"
                title="Dejar de fijar"
                disabled={pinning}
                onClick={() => {
                  haptics.light();
                  // Back to this session's note, where it can be corrected and pinned again.
                  setPinning(true);
                  void unpinExerciseNote(row.exerciseId).then((was) => {
                    setPinning(false);
                    if (was == null) return;
                    const note = [was, noteNow(row.id)].filter(Boolean).join(' · ');
                    setExerciseNotes(row.id, note);
                  });
                }}
              >
                <Pin size={18} fill="currentColor" aria-hidden />
              </button>
            </div>
          )}

          {(row.notes || noteOpen) && (
            <div className="exercise-card-note">
              <textarea
                rows={1}
                enterKeyHint="done"
                onKeyDown={(e) => {
                  if (e.key !== 'Enter' || e.nativeEvent.isComposing) return;
                  e.preventDefault();
                  e.currentTarget.blur();
                }}
                value={row.notes}
                // Emptying a note to write another must not take the box away mid-typing.
                onFocus={() => setNoteOpen(true)}
                onChange={(e) => setExerciseNotes(row.id, e.target.value)}
                onBlur={() => setNoteOpen(false)}
                autoFocus={noteOpen && !row.notes}
                placeholder={
                  coachProtocol || coachNotes ? 'Nota para tu entrenador' : 'Notas del ejercicio'
                }
                aria-label={
                  coachProtocol || coachNotes
                    ? 'Nota para tu entrenador sobre este ejercicio'
                    : 'Notas de este ejercicio'
                }
                className="form-input"
              />
              {prefs &&
                // The one already pinned is not seen while a past session is edited.
                !editingPast &&
                row.notes.trim() &&
                pinnedNote.length + row.notes.trim().length + 3 <= MAX_PINNED_NOTE && (
                  <button
                    type="button"
                    aria-label="Fijar la nota en este ejercicio"
                    title="Fijar para todas las sesiones"
                    disabled={pinning}
                    // The box must not close before the tap gets here.
                    onPointerDown={(e) => e.preventDefault()}
                    onClick={() => {
                      haptics.light();
                      const written = row.notes;
                      setPinning(true);
                      void pinExerciseNote(row.exerciseId, written).then((pinned) => {
                        setPinning(false);
                        if (!pinned) return;
                        const now = noteNow(row.id);
                        if (!now.startsWith(written)) return;
                        setExerciseNotes(row.id, now.slice(written.length).trimStart());
                        if (now === written) setNoteOpen(false);
                      });
                    }}
                  >
                    <Pin size={18} aria-hidden />
                  </button>
                )}
            </div>
          )}

          {/* Sets */}
          <div style={{ padding: '0.25rem 0.5rem 0.75rem' }}>
            <div className="set-grid-header" style={{ gridTemplateColumns: cols }}>
              <span>#</span>
              <span>{isCardio ? 'Km' : 'Kg'}</span>
              <span>{isCardio ? 'Min' : unit === 's' ? 'Seg' : 'Reps'}</span>
              {showRpe &&
                (coachEffortKind ? (
                  <span>{effortKind}</span>
                ) : (
                  <button
                    type="button"
                    className="set-grid-effort"
                    onClick={switchEffort}
                    aria-label={`Esfuerzo en ${effortKind}; cambiar a ${effortKind === 'RPE' ? 'RIR' : 'RPE'}`}
                  >
                    {effortKind}
                    <ChevronDown size={12} aria-hidden="true" />
                  </button>
                ))}
              <span />
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.2rem' }}>
              {row.sets.map((s, i) => {
                const before = row.sets.slice(0, i);
                const normalCount = before.filter((set) => set.type === 'normal').length;
                const previousIndex = before.filter(
                  (set) => (set.type === 'warmup') === (s.type === 'warmup'),
                ).length;
                return (
                  <SwipeableSetRow
                    key={s.id}
                    s={s}
                    setId={s.id}
                    rowId={row.id}
                    exerciseId={row.exerciseId}
                    variant={row.variant}
                    i={i}
                    workingIndex={normalCount}
                    previousIndex={previousIndex}
                    only={row.sets.length === 1}
                    showRpe={showRpe}
                    effortKind={effortKind}
                    isCardio={isCardio}
                    loaded={!!meta && !isCardio && LOADED.has(meta.equipment)}
                    hold={unit === 's'}
                    cols={cols}
                    recentWorkouts={recentWorkouts}
                    activeStepper={activeStepper}
                    setActiveStepper={setActiveStepper}
                  />
                );
              })}
            </div>

            <button
              onClick={() => {
                haptics.light();
                addSet(row.id, recentWorkouts);
              }}
              className="add-set-btn btn-press"
            >
              <Plus size={16} />
              Añadir serie
            </button>
          </div>
        </>
      )}

      <AlertDialog open={confirmRemoveOpen} onOpenChange={setConfirmRemoveOpen}>
        <AlertDialogContent
          className="card"
          style={{
            maxWidth: '380px',
            background: 'var(--bg-card)',
            border: '1px solid var(--border-medium)',
            borderRadius: '16px',
            padding: '1.25rem',
          }}
        >
          <AlertDialogHeader>
            <AlertDialogTitle
              style={{ fontSize: '1.15rem', fontWeight: 700, color: 'var(--text-primary)' }}
            >
              ¿Quitar {meta?.name || 'ejercicio'}?
            </AlertDialogTitle>
            <AlertDialogDescription style={{ color: 'var(--text-secondary)', fontSize: '0.85rem' }}>
              Ya has completado series en este ejercicio. Si lo quitas ahora, esas series se
              descartarán de la sesión actual.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter
            style={{
              marginTop: '1rem',
              display: 'flex',
              gap: '0.5rem',
              justifyContent: 'flex-end',
            }}
          >
            <AlertDialogCancel className="btn btn-secondary">Cancelar</AlertDialogCancel>
            <AlertDialogAction
              className="btn btn-danger btn-press"
              onClick={() => {
                haptics.warning();
                if (row) removeExercise(row.id);
              }}
            >
              Quitar
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </article>
  );
});
