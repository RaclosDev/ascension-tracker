import toast from 'react-hot-toast';
import { create } from 'zustand';
import { plannedRest, restRowOf, roundGoesOn } from './supersets';
import { freshGroups, groupNumbers, joinNext, moveRow, removeRow, split } from './supersetGroups';
import { persist, createJSONStorage } from 'zustand/middleware';
import { useSyncExternalStore } from 'react';
import { workoutStorage, UNBOUND_WORKOUT_KEY, onRemoteWorkoutChange } from './storage';
import { uid } from '@/lib/utils';
import { cleanSet, previousFill, matchVariant, clockOf } from './format';
import {
  scheduleServerRestTimer,
  cancelServerRestTimer,
  dismissRestNotifications,
} from './notifications';
import type {
  ActiveWorkout,
  CompletedWorkout,
  Exercise,
  PendingWorkout,
  RecentWorkout,
  ProgramOrigin,
  ProgramPlanItem,
  Tab,
  Template,
  WorkoutExercise,
  WorkoutSet,
} from './types';
import { defaultSets } from './types';

/** A set coming from the server: bodyweight and cardio sets carry null fields that the editor handles as text. */
function withoutNulls(set: WorkoutSet): WorkoutSet {
  const copy: Record<string, unknown> = { ...set };
  for (const key of ['weight', 'reps', 'distance', 'duration', 'rpe', 'rir']) {
    if (copy[key] === null) copy[key] = '';
  }
  // Saved as 0, a set without weight is an empty box here, like the ones never filled in.
  if (Number(copy.weight) === 0) copy.weight = '';
  return copy as unknown as WorkoutSet;
}

function blankSet(fill?: {
  weight: string;
  reps: string;
  distance?: string;
  duration?: string;
}): WorkoutSet {
  return {
    id: uid(),
    type: 'normal',
    weight: Number(fill?.weight) === 0 ? '' : (fill?.weight ?? ''),
    reps: Number(fill?.reps) === 0 ? '' : (fill?.reps ?? ''),
    ...(fill?.distance ? { distance: fill.distance } : {}),
    ...(fill?.duration ? { duration: fill.duration } : {}),
    completed: false,
  };
}

/** A prescribed program day as the workout store needs it to start a session. */
export interface PrescribedDay {
  id: string;
  name: string;
  exercises: {
    exerciseId: string;
    name?: string | null;
    variant?: { grip?: string; machine?: string };
    sets: number;
    reps?: number | null;
    targets?: {
      weight: number | null;
      reps: number | null;
      repsMax?: number | null;
      type: 'normal' | 'warmup';
      label?: string;
      effort?: { kind: string; value: number } | null;
      /** The top set: back-offs set as a share of it follow what the athlete lifts. */
      top?: boolean;
      fromTop?: { percent: number; increment: number } | null;
    }[];
    /** Counted in minutes and kilometres instead of repetitions and kilos. */
    cardio?: { distance: string };
    protocol?: string;
    restSeconds?: number | null;
    /** Exercises with the same number are done in turns. */
    supersetGroup?: number | null;
    notes: string;
  }[];
}

/** Everything an edited workout can change, to tell whether it did. */
export const editSignature = ({
  name,
  notes,
  startedAt,
  editingFinishedAt,
  exercises,
}: ActiveWorkout) => JSON.stringify([name, notes ?? '', startedAt, editingFinishedAt, exercises]);

/** A back-off's kilos from the top set's, rounded to the coach's step; blank until the top set has some. */
export function backOffKilos(top: string, share: { percent: number; increment: number }) {
  const kilos = Number(top.replace(',', '.'));
  if (!top.trim() || !Number.isFinite(kilos) || kilos <= 0) return '';
  const step = share.increment > 0 ? share.increment : 2.5;
  return String(Math.round((kilos * share.percent) / 100 / step) * step);
}

/** Done as prescribed only when every exercise, in order, got exactly its prescribed completed sets. */
export function programOrigin(
  plan: ProgramPlanItem[],
  exercises: WorkoutExercise[],
): ProgramOrigin {
  const same =
    plan.length === exercises.length &&
    plan.every(
      (item, i) =>
        exercises[i].exerciseId === item.exerciseId &&
        exercises[i].sets.filter((s) => s.completed).length === item.sets,
    );
  return same ? 'PRESCRIBED' : 'PRESCRIBED_MODIFIED';
}

export type ExerciseSelection = {
  exerciseId: string;
  variant?: { grip?: string; machine?: string };
  sets?: number | null;
  supersetGroup?: number | null;
};

/**
 * A template only keeps how many sets: which of them were warm-ups is read from the last time the
 * exercise was done with that many.
 */
function warmupsOf({ exerciseId, variant, sets }: ExerciseSelection, history: RecentWorkout[]) {
  if (!sets) return [];
  const last = history
    .flatMap((session) => session.exercises)
    .find(
      (ex) =>
        ex.exerciseId === exerciseId &&
        ex.sets.length === sets &&
        matchVariant(ex.variant, variant),
    );
  return (last?.sets ?? []).map((set) => set.type === 'warmup');
}

function exercisesFromIds(
  selections: (ExerciseSelection | string)[],
  history: RecentWorkout[],
): WorkoutExercise[] {
  const turns = freshGroups();
  return selections.map((sel) => {
    const obj: ExerciseSelection = typeof sel === 'string' ? { exerciseId: sel } : sel;
    const warmups = warmupsOf(obj, history);
    return {
      id: uid(),
      exerciseId: obj.exerciseId,
      variant: obj.variant,
      ...turns(obj.supersetGroup),
      notes: '',
      sets: Array.from({ length: obj.sets ?? defaultSets(obj.exerciseId) }, (_, i) => {
        const warmup = warmups[i] ?? false;
        const before = warmups.slice(0, i).filter(Boolean).length;
        const index = warmup ? before : i - before;
        return {
          ...blankSet(previousFill(obj.exerciseId, obj.variant, index, history, warmup)),
          type: warmup ? ('warmup' as const) : ('normal' as const),
        };
      }),
    };
  });
}

interface WorkoutState {
  tab: Tab;
  active: ActiveWorkout | null;
  restUntil: number | null;
  /** Seconds the running rest lasts in all, for its progress bar. */
  restTotal: number | null;
  /** The set that started the running rest: unticking it stops the clock. */
  restSetId: string | null;
  restPreset: number;
  restTimers: Record<string, number>;
  pickerOpen: boolean;
  /** The exercise being changed for another: the picker is choosing its replacement. */
  swapRowId: string | null;
  detailId: string | null;
  /** The sheet to choose how to start: Inicio can open it too. */
  startOpen: boolean;
  settings: { showRpe: boolean };
  hiddenEquipments: string[];
  /** Finished workouts waiting to reach the server (see outbox.ts). */
  outbox: PendingWorkout[];
  /** Of those, the one finished a moment ago and on its way: it has its own notice. Not persisted. */
  justFinished: string | null;
  /** Exercises created without a connection; the server gives them their real id. */
  pendingExercises: Exercise[];

  setTab: (tab: Tab) => void;
  setPickerOpen: (open: boolean) => void;
  openSwap: (exerciseRowId: string) => void;
  /** Puts another exercise in its place: same position, same sets; what is done stays as done. */
  /** Answers the new row when the sets already done stayed with the exercise they were of. */
  swapExercise: (
    selection: ExerciseSelection,
    history: RecentWorkout[],
    /** Counted in something else (repetitions, seconds, minutes): no figure of the old one stands. */
    otherUnit?: boolean,
  ) => string | null;
  /** Those sets were of the other exercise after all: they go to its row and theirs disappears. */
  moveDoneSets: (from: string, to: string) => void;
  /** Puts back an exercise just taken out, where it was. */
  restoreExercise: (row: WorkoutExercise, index: number, partners: string[]) => void;
  setDetailId: (id: string | null) => void;
  setStartOpen: (open: boolean) => void;
  setSettings: (settings: { showRpe: boolean }) => void;

  startEmpty: (name?: string) => void;
  startFromTemplate: (tpl: Template, history: RecentWorkout[]) => void;
  startFromProgramDay: (day: PrescribedDay) => void;
  startFromHistory: (w: RecentWorkout) => void;
  editWorkout: (w: CompletedWorkout) => void;

  setWorkoutName: (name: string) => void;
  /** Keeps what was typed in the finishing summary when it closes without saving. */
  setWorkoutDraft: (draft: { name: string; notes: string }) => void;
  setRestPreset: (s: number) => void;
  setExerciseRestTimer: (exerciseId: string, seconds: number) => void;

  addExercises: (selections: (ExerciseSelection | string)[], history: RecentWorkout[]) => void;
  removeExercise: (id: string) => void;
  setWorkoutNotes: (notes: string) => void;
  setExerciseNotes: (id: string, notes: string) => void;
  moveExercise: (id: string, dir: -1 | 1) => void;
  /** In turns with the exercise after it, or on its own again. */
  setSuperset: (id: string, action: 'join' | 'split') => void;

  addSet: (exerciseRowId: string, history: RecentWorkout[]) => void;
  removeSet: (exerciseRowId: string, setId: string) => void;
  updateSet: (exerciseRowId: string, setId: string, patch: Partial<WorkoutSet>) => void;
  /** The kilos just written in a set reach the ones after it that were still at `from`. */
  carryWeight: (exerciseRowId: string, setId: string, from: string) => void;
  toggleSet: (exerciseRowId: string, setId: string) => void;

  skipRest: () => void;
  adjustRest: (deltaSec: number) => void;

  finishWorkout: (
    customName?: string,
    customDurationMs?: number,
    customStartedAt?: number,
  ) => CompletedWorkout | null;
  setWorkoutDate: (startedAt: number, finishedAt?: number) => void;
  cancelEditWorkout: () => void;
  clearActiveWorkout: () => void;
  /** The session changed while it was being saved: it goes on as an edit of the saved workout. */
  continueAsEdit: (saved: {
    id: string;
    startedAt: number;
    finishedAt: number;
    version?: number;
  }) => void;
  /** The athlete chose to keep their edit over the one made elsewhere. */
  forgetEditingVersion: () => void;
  replaceExerciseId: (from: string, to: string) => void;
  /** Answers with the id it waits under. */
  queueWorkout: (record: CompletedWorkout) => string;
  removePendingWorkout: (clientSessionId: string) => void;
  refusePendingWorkout: (clientSessionId: string, reason: string | undefined) => void;
  /** Opens a pending workout again to correct it; it leaves the queue. */
  reopenPendingWorkout: (clientSessionId: string) => void;
  addPendingExercise: (exercise: Exercise) => void;
  removePendingExercise: (id: string) => void;
  discardWorkout: () => void;
  saveAsTemplate: (name?: string) => Template | null;

  toggleHiddenEquipment: (equip: string) => void;
  updateExerciseVariant: (id: string, variant: { grip?: string; machine?: string }) => void;
  syncFromPreferences: (prefs: {
    restTimers?: Record<string, number>;
    restPreset?: number;
    hiddenEquipments?: string[];
  }) => void;
}

function patchActive(
  active: ActiveWorkout | null,
  exerciseRowId: string,
  fn: (ex: WorkoutExercise) => WorkoutExercise,
): ActiveWorkout | null {
  if (!active) return active;
  return {
    ...active,
    exercises: active.exercises.map((ex) => (ex.id === exerciseRowId ? fn(ex) : ex)),
  };
}

const withExerciseId = (exercises: WorkoutExercise[], from: string, to: string) =>
  exercises.map((ex) => (ex.exerciseId === from ? { ...ex, exerciseId: to } : ex));

/** One session at a time: starting or opening another never replaces what the one under way holds. */
function busy(active: ActiveWorkout | null) {
  if (!active || (!active.editingId && !active.exercises.length && !active.notes)) return false;
  toast.error('Termina el entreno actual primero', { id: 'workout-under-way' });
  return true;
}

/** The empty set a changed exercise starts with when all of the old one were done; with those, it is not needed. */
let fillerSet: string | null = null;

export const useWorkoutStore = create<WorkoutState>()(
  persist(
    (set, get) => ({
      tab: 'home',
      active: null,
      restUntil: null,
      restTotal: null,
      restSetId: null,
      restPreset: 90,
      restTimers: {},
      pickerOpen: false,
      swapRowId: null,
      detailId: null,
      startOpen: false,
      settings: { showRpe: false },
      hiddenEquipments: [],
      outbox: [],
      justFinished: null,
      pendingExercises: [],

      setTab: (tab) => set({ tab, startOpen: false }),
      setPickerOpen: (pickerOpen) => set({ pickerOpen, swapRowId: null }),
      openSwap: (swapRowId) => set({ swapRowId, pickerOpen: true }),
      swapExercise: (selection, history, otherUnit = false) => {
        const { active, swapRowId } = get();
        const row = active?.exercises.find((ex) => ex.id === swapRowId);
        if (!active || !swapRowId || !row) return null;
        const filled = (s: WorkoutSet, i: number, sets: WorkoutSet[]): WorkoutSet => {
          const warmup = s.type === 'warmup';
          const last = previousFill(
            selection.exerciseId,
            selection.variant,
            sets.slice(0, i).filter((set) => (set.type === 'warmup') === warmup).length,
            history,
            warmup,
          );
          // A new id too: the coach's target for that set was in the other unit.
          if (otherUnit) return { ...blankSet(last), type: s.type };
          // The kilos were for the other exercise; the reps, time or distance asked for still stand.
          // Back to the one the coach planned, its kilos are the ones to lift again.
          const asked =
            active.coachExerciseIds?.[row.id] === selection.exerciseId
              ? active.coachSetPlan?.[s.id]?.weight
              : '';
          const distance = s.distance || last.distance;
          const duration = s.duration || last.duration;
          return {
            ...s,
            weight: asked || last.weight,
            reps: s.reps || last.reps,
            ...(distance ? { distance } : {}),
            ...(duration ? { duration } : {}),
          };
        };
        const done = row.sets.filter((s) => s.completed);
        // Correcting a session already saved, the exercise was another one: its sets go with it.
        if (done.length && !active.editingId) {
          const left = row.sets.filter((s) => !s.completed);
          const id = uid();
          const next: WorkoutExercise = {
            id,
            exerciseId: selection.exerciseId,
            variant: selection.variant,
            ...(row.supersetId && { supersetId: row.supersetId }),
            notes: '',
            sets: (left.length ? left : [blankSet()]).map(filled),
          };
          fillerSet = left.length ? null : next.sets[0].id;
          const rest = active.coachRest?.[row.id];
          const protocol = active.coachExerciseProtocols?.[row.id];
          const planned = active.coachExerciseIds?.[row.id];
          const note = active.coachExerciseNotes?.[row.id];
          set({
            active: {
              ...active,
              exercises: active.exercises.flatMap((ex) =>
                ex.id === row.id ? [{ ...ex, sets: done }, next] : [ex],
              ),
              ...(rest && { coachRest: { ...active.coachRest, [id]: rest } }),
              ...(protocol && {
                coachExerciseProtocols: { ...active.coachExerciseProtocols, [id]: protocol },
              }),
              ...(planned && { coachExerciseIds: { ...active.coachExerciseIds, [id]: planned } }),
              ...(planned &&
                note && { coachExerciseNotes: { ...active.coachExerciseNotes, [id]: note } }),
            },
            pickerOpen: false,
            swapRowId: null,
          });
          return id;
        }
        set({
          active: patchActive(active, swapRowId, (ex) => ({
            ...ex,
            exerciseId: selection.exerciseId,
            variant: selection.variant,
            sets: ex.sets.map((s, i, all) => (s.completed ? s : filled(s, i, all))),
          })),
          pickerOpen: false,
          swapRowId: null,
        });
        return null;
      },
      moveDoneSets: (from, to) => {
        const active = get().active;
        const old = active?.exercises.find((ex) => ex.id === from);
        if (!active || !old || !active.exercises.some((ex) => ex.id === to)) return;
        set({
          active: {
            ...active,
            exercises: active.exercises
              .filter((ex) => ex.id !== from)
              .map((ex) =>
                ex.id === to
                  ? {
                      ...ex,
                      notes: ex.notes || old.notes,
                      sets: [
                        ...old.sets,
                        ...ex.sets.filter((set) => set.completed || set.id !== fillerSet),
                      ],
                    }
                  : ex,
              ),
          },
        });
      },
      restoreExercise: (row, index, partners) => {
        const active = get().active;
        if (!active || active.exercises.some((ex) => ex.id === row.id)) return;
        // Left alone when it went, whoever did turns with it has them again.
        const exercises = active.exercises.map((ex) =>
          partners.includes(ex.id) && !ex.supersetId ? { ...ex, supersetId: row.supersetId } : ex,
        );
        exercises.splice(index, 0, row);
        set({ active: { ...active, exercises } });
      },
      setDetailId: (detailId) => set({ detailId }),
      setStartOpen: (startOpen) => set({ startOpen }),
      setSettings: (settings) => set({ settings }),

      startEmpty: (name?: string) => {
        if (busy(get().active)) return;
        set({
          active: {
            name: name?.trim() || 'Entrenamiento',
            clientSessionId: uid(),
            startedAt: Date.now(),
            notes: '',
            exercises: [],
          },
          restUntil: null,
          tab: 'train',
          pickerOpen: true,
        });
      },

      startFromTemplate: (tpl, history) => {
        if (!tpl || busy(get().active)) return;
        set({
          active: {
            name: tpl.name,
            clientSessionId: uid(),
            startedAt: Date.now(),
            exercises: exercisesFromIds(
              tpl.exercises.map(({ exerciseId, variant, sets, supersetGroup }) => ({
                exerciseId,
                variant,
                sets,
                supersetGroup,
              })),
              history,
            ),
          },
          restUntil: null,
          tab: 'train',
        });
      },

      startFromProgramDay: (day) => {
        if (busy(get().active)) return;
        const coachSetTargets: Record<string, string> = {};
        const coachExerciseNotes: Record<string, string> = {};
        const coachExerciseIds: Record<string, string> = {};
        const coachExerciseProtocols: Record<string, string> = {};
        const coachExerciseNames: Record<string, string> = {};
        const coachSetPlan: NonNullable<ActiveWorkout['coachSetPlan']> = {};
        const coachRest: Record<string, number> = {};
        const exercises = day.exercises.map((exercise) => {
          const id = uid();
          coachExerciseIds[id] = exercise.exerciseId;
          if (exercise.notes) coachExerciseNotes[id] = exercise.notes;
          if (exercise.name) coachExerciseNames[id] = exercise.name;
          if (exercise.protocol) coachExerciseProtocols[id] = exercise.protocol;
          if (exercise.restSeconds) coachRest[id] = exercise.restSeconds;
          const labels = (exercise.targets ?? []).slice(0, exercise.sets).map((t) => t.label);
          const varies = labels.some((label) => label !== labels[0]);
          const sets = Array.from({ length: exercise.sets }, (_, index) => {
            const target = exercise.targets?.[index];
            const reps = target?.reps ?? exercise.reps;
            const set = blankSet({
              weight: target?.weight != null ? String(target.weight) : '',
              reps: reps != null && !exercise.cardio ? String(reps) : '',
              ...(exercise.cardio
                ? {
                    distance: exercise.cardio.distance.replace(',', '.'),
                    duration: reps != null ? clockOf(reps) : '',
                  }
                : {}),
            });
            if (target?.label) {
              coachSetTargets[set.id] = target.label;
              coachSetPlan[set.id] = {
                weight: set.weight,
                reps: set.reps,
                repsMax: exercise.cardio ? null : (target.repsMax ?? null),
                varies,
                effort: target.effort ?? null,
                ...(target.top ? { top: true } : {}),
                ...(target.fromTop ? { fromTop: target.fromTop } : {}),
              };
            }
            return {
              ...set,
              type: target?.type ?? 'normal',
              ...(target?.effort?.kind === 'RIR' ? { rir: '' } : {}),
            };
          });
          // A top set that comes with its kilos already gives its back-offs theirs.
          const topWeight = sets.find((set) => coachSetPlan[set.id]?.top)?.weight ?? '';
          return {
            id,
            exerciseId: exercise.exerciseId,
            variant: exercise.variant,
            ...(exercise.supersetGroup != null && {
              supersetId: `superset_${exercise.supersetGroup}`,
            }),
            notes: '',
            sets: sets.map((set) => {
              const share = coachSetPlan[set.id]?.fromTop;
              return share && !set.weight
                ? { ...set, weight: backOffKilos(topWeight, share) }
                : set;
            }),
          };
        });
        set({
          active: {
            name: day.name,
            clientSessionId: uid(),
            startedAt: Date.now(),
            notes: '',
            programDayId: day.id,
            programPlan: day.exercises.map((e) => ({ exerciseId: e.exerciseId, sets: e.sets })),
            exercises,
            coachSetTargets,
            coachExerciseNotes,
            coachExerciseIds,
            coachExerciseProtocols,
            coachExerciseNames,
            coachSetPlan,
            coachRest,
          },
          restUntil: null,
          tab: 'train',
        });
      },

      editWorkout: (w: import('./types').CompletedWorkout) => {
        if (!w || busy(get().active)) return;
        const active: ActiveWorkout = {
          name: w.name,
          startedAt: w.startedAt,
          editingId: w.id,
          editingVersion: w.version ?? undefined,
          editingFinishedAt: w.finishedAt,
          notes: w.notes,
          programDayId: w.programDayId ?? undefined,
          programOrigin: w.programOrigin ?? undefined,
          exercises: w.exercises.map((ex: import('./types').WorkoutExercise) => ({
            ...ex,
            sets: ex.sets.map((s: import('./types').WorkoutSet) => withoutNulls(s)),
          })),
        };
        set({
          active: { ...active, editingFrom: editSignature(active) },
          restUntil: null,
          tab: 'train',
          detailId: null,
        });
      },

      startFromHistory: (w: import('./types').RecentWorkout) => {
        if (!w || busy(get().active)) return;
        const turns = freshGroups();
        set({
          active: {
            name: w.name,
            clientSessionId: uid(),
            startedAt: Date.now(),
            exercises: w.exercises.map((ex: import('./types').RecentExercise) => ({
              id: uid(),
              exerciseId: ex.exerciseId,
              variant: ex.variant,
              ...turns(ex.supersetId),
              notes: '',
              sets: ex.sets.map((s: import('./types').RecentSet) => {
                const { distance, duration } = s as Partial<WorkoutSet>;
                return {
                  ...blankSet({ weight: s.weight ?? '', reps: s.reps ?? '' }),
                  type: s.type ?? 'normal',
                  ...(distance ? { distance } : {}),
                  ...(duration ? { duration } : {}),
                };
              }),
            })),
          },
          restUntil: null,
          tab: 'train',
          detailId: null,
        });
      },

      setWorkoutName: (name) => {
        const active = get().active;
        if (!active) return;
        set({ active: { ...active, name } });
      },

      setWorkoutDraft: ({ name, notes }) => {
        const active = get().active;
        if (!active) return;
        set({ active: { ...active, name: name.trim() || active.name, notes: notes.trim() } });
      },

      setRestPreset: (restPreset) => set({ restPreset }),

      setExerciseRestTimer: (exerciseId, seconds) => {
        set((state) => {
          // Once the athlete picks a rest, theirs replaces the coach's for that exercise.
          const coachRest = { ...state.active?.coachRest };
          for (const ex of state.active?.exercises ?? [])
            if (ex.exerciseId === exerciseId) coachRest[ex.id] = seconds;
          return {
            restTimers: { ...state.restTimers, [exerciseId]: seconds },
            active: state.active?.coachRest ? { ...state.active, coachRest } : state.active,
          };
        });
      },

      syncFromPreferences: (prefs) => {
        if (!prefs) return;
        set((state) => ({
          restTimers: { ...state.restTimers, ...prefs.restTimers },
          restPreset: prefs.restPreset ?? state.restPreset,
          hiddenEquipments: prefs.hiddenEquipments ?? state.hiddenEquipments,
        }));
      },

      addExercises: (selections, history) => {
        const active = get().active;
        if (!active) return;

        // Don't add if exactly same exerciseId + variant is already present
        const isDuplicate = (s: ExerciseSelection | string) => {
          const sel = typeof s === 'string' ? { exerciseId: s } : s;
          return active.exercises.some(
            (e) => e.exerciseId === sel.exerciseId && matchVariant(e.variant, sel.variant),
          );
        };

        const next = selections.filter((sel) => !isDuplicate(sel));
        if (next.length === 0) return;
        set({
          active: {
            ...active,
            exercises: [...active.exercises, ...exercisesFromIds(next, history)],
          },
        });
      },

      removeExercise: (id) => {
        const active = get().active;
        if (!active) return;
        set({
          active: {
            ...active,
            exercises: removeRow(
              active.exercises,
              active.exercises.findIndex((e) => e.id === id),
            ),
          },
        });
      },

      setWorkoutNotes: (notes) => {
        const active = get().active;
        if (active) set({ active: { ...active, notes } });
      },

      setExerciseNotes: (id, notes) => {
        set({
          active: patchActive(get().active, id, (ex) => ({ ...ex, notes })),
        });
      },

      updateExerciseVariant: (id, variant) => {
        set({
          active: patchActive(get().active, id, (ex) => ({ ...ex, variant })),
        });
      },

      moveExercise: (id, dir) => {
        const active = get().active;
        if (!active) return;
        const idx = active.exercises.findIndex((e) => e.id === id);
        set({ active: { ...active, exercises: moveRow(active.exercises, idx, dir) } });
      },

      setSuperset: (id, action) => {
        const active = get().active;
        if (!active) return;
        const idx = active.exercises.findIndex((e) => e.id === id);
        const change = action === 'join' ? joinNext : split;
        set({ active: { ...active, exercises: change(active.exercises, idx) } });
      },

      addSet: (exerciseRowId, history) => {
        set({
          active: patchActive(get().active, exerciseRowId, (ex) => {
            // After the warm-ups comes a working set: theirs are not its kilos.
            const working = ex.sets.filter((s) => s.type !== 'warmup');
            const known = previousFill(ex.exerciseId, ex.variant, working.length, history);
            const last =
              working.at(-1) ?? (known.weight || known.reps ? undefined : ex.sets.at(-1));
            return {
              ...ex,
              sets: [...ex.sets, blankSet(last ? { weight: last.weight, reps: last.reps } : known)],
            };
          }),
        });
      },

      removeSet: (exerciseRowId, setId) => {
        set({
          active: patchActive(get().active, exerciseRowId, (ex) => ({
            ...ex,
            sets: ex.sets.length <= 1 ? ex.sets : ex.sets.filter((s) => s.id !== setId),
          })),
        });
      },

      updateSet: (exerciseRowId, setId, patch) => {
        const active = get().active;
        const plan = active?.coachSetPlan ?? {};
        set({
          active: patchActive(active, exerciseRowId, (ex) => {
            const before = ex.sets.find((s) => s.id === setId);
            const sets = ex.sets.map((s) => (s.id === setId ? { ...s, ...patch } : s));
            if (!before || patch.weight === undefined || !plan[setId]?.top) return { ...ex, sets };
            // The coach set the back-offs as a share of the top set: they follow its kilos,
            // unless the athlete already typed their own.
            return {
              ...ex,
              sets: sets.map((s) => {
                const share = plan[s.id]?.fromTop;
                if (!share || s.completed) return s;
                const untouched =
                  s.weight === '' || s.weight === backOffKilos(before.weight, share);
                return untouched ? { ...s, weight: backOffKilos(patch.weight ?? '', share) } : s;
              }),
            };
          }),
        });
      },

      carryWeight: (exerciseRowId, setId, from) => {
        const active = get().active;
        const row = active?.exercises.find((ex) => ex.id === exerciseRowId);
        const at = row?.sets.findIndex((s) => s.id === setId) ?? -1;
        const source = row?.sets[at];
        if (!active || !source?.weight || !from || source.weight === from) return;
        const follows = (s: WorkoutSet, i: number) =>
          i > at &&
          !s.completed &&
          s.type === source.type &&
          s.weight === from &&
          !active.coachSetPlan?.[s.id];
        if (!row!.sets.some(follows)) return;
        set({
          active: patchActive(active, exerciseRowId, (ex) => ({
            ...ex,
            sets: ex.sets.map((s, i) => (follows(s, i) ? { ...s, weight: source.weight } : s)),
          })),
        });
      },

      toggleSet: (exerciseRowId, setId) => {
        const { active, restTimers, restPreset, restSetId } = get();
        if (!active) return;
        let completing = false;
        let exerciseId = '';
        const next = patchActive(active, exerciseRowId, (ex) => {
          exerciseId = ex.exerciseId;
          return {
            ...ex,
            sets: ex.sets.map((s) => {
              if (s.id !== setId) return s;
              completing = !s.completed;
              return { ...s, completed: !s.completed };
            }),
          };
        });
        // A coach's session with every set ticked is over: there is nothing left to rest for.
        const over =
          !!active.coachSetPlan &&
          !!next &&
          next.exercises.every((ex) => ex.sets.every((s) => s.completed));
        // Correcting a workout already saved is not training: no rest, no bell.
        if (active.editingId || !completing || over) {
          set({ active: next });
          if (over || (!completing && restSetId === setId)) get().skipRest();
          return;
        }
        const row = next?.exercises.find((ex) => ex.id === exerciseRowId);
        const warmup = row?.sets.find((s) => s.id === setId)?.type === 'warmup';
        if (next && row && !warmup && roundGoesOn(next.exercises, row)) {
          set({ active: next });
          get().skipRest();
          return;
        }
        const rests = next && row ? restRowOf(next.exercises, row).exerciseId : exerciseId;
        const delay = plannedRest(next, row) ?? restTimers[rests] ?? restPreset;
        set({
          active: next,
          restUntil: Date.now() + delay * 1000,
          restTotal: delay,
          restSetId: setId,
        });
        scheduleServerRestTimer(delay);
      },

      skipRest: () => {
        set({ restUntil: null, restSetId: null });
        cancelServerRestTimer();
      },

      adjustRest: (deltaSec) => {
        const until = get().restUntil;
        if (!until) return;
        const next = Math.max(Date.now() + 1000, until + deltaSec * 1000);
        const newDelay = Math.max(1, Math.ceil((next - Date.now()) / 1000));
        const total = get().restTotal;
        set({
          restUntil: next,
          restTotal: total === null ? null : Math.max(newDelay, total + deltaSec),
        });
        scheduleServerRestTimer(newDelay);
      },
      finishWorkout: (customName?: string, customDurationMs?: number, customStartedAt?: number) => {
        let active = get().active;
        if (!active) return null;
        if (!active.editingId && !active.clientSessionId) {
          // A session started before the app gave them an id: it gets it now and keeps it.
          active = { ...active, clientSessionId: uid() };
          set({ active });
        }
        const hasWork = active.exercises.some((e) => e.sets.some((s) => s.completed));
        if (!hasWork) return null;

        // Cancel pending rest timer and notifications immediately upon completing session
        cancelServerRestTimer();
        dismissRestNotifications();
        set({ restUntil: null });

        const finalStartedAt = customStartedAt !== undefined ? customStartedAt : active.startedAt;
        const duration =
          customDurationMs !== undefined
            ? customDurationMs
            : active.editingFinishedAt && active.startedAt
              ? Math.max(60000, active.editingFinishedAt - active.startedAt)
              : Math.max(60000, Date.now() - active.startedAt);
        const finalFinishedAt = finalStartedAt + duration;

        const record: CompletedWorkout = {
          id: active.editingId || '',
          name: customName?.trim() || active.name.trim() || 'Entrenamiento',
          startedAt: finalStartedAt,
          finishedAt: finalFinishedAt,
          exercises: active.exercises.map((ex) => ({ ...ex, sets: ex.sets.map(cleanSet) })),
        };

        if (active.clientSessionId && !active.editingId)
          record.clientSessionId = active.clientSessionId;
        if (active.editingId && active.editingVersion !== undefined)
          record.version = active.editingVersion;

        if (active.notes) {
          record.notes = active.notes;
        }
        if (active.programDayId) {
          record.programDayId = active.programDayId;
          record.programOrigin = active.programPlan
            ? programOrigin(active.programPlan, active.exercises)
            : active.programOrigin;
        }

        // Active state in IndexedDB/memory is preserved until server confirms save
        return record;
      },

      setWorkoutDate: (startedAt: number, finishedAt?: number) => {
        const active = get().active;
        if (!active) return;
        const currentDuration =
          active.editingFinishedAt && active.startedAt
            ? Math.max(60000, active.editingFinishedAt - active.startedAt)
            : Math.max(60000, Date.now() - active.startedAt);
        const newFinishedAt = finishedAt ?? startedAt + currentDuration;
        set({
          active: {
            ...active,
            startedAt,
            editingFinishedAt:
              active.editingId || active.editingFinishedAt ? newFinishedAt : undefined,
          },
        });
      },

      cancelEditWorkout: () => {
        cancelServerRestTimer();
        dismissRestNotifications();
        set({ active: null, restUntil: null, tab: 'history', detailId: null });
      },

      clearActiveWorkout: () => {
        const active = get().active;
        cancelServerRestTimer();
        dismissRestNotifications();
        set({
          active: null,
          restUntil: null,
          tab: active?.editingId ? 'history' : 'home',
          detailId: null,
        });
      },

      continueAsEdit: ({ id, startedAt, finishedAt, version }) => {
        const active = get().active;
        if (!active) return;
        get().skipRest();
        set({
          active: {
            ...active,
            editingId: id,
            editingVersion: version,
            startedAt,
            editingFinishedAt: finishedAt,
          },
        });
      },

      forgetEditingVersion: () =>
        set((state) => ({
          active: state.active && { ...state.active, editingVersion: undefined },
        })),

      replaceExerciseId: (from, to) => {
        set((state) => ({
          active: state.active && {
            ...state.active,
            exercises: withExerciseId(state.active.exercises, from, to),
            ...(state.active.coachExerciseIds && {
              coachExerciseIds: Object.fromEntries(
                Object.entries(state.active.coachExerciseIds).map(([row, id]) => [
                  row,
                  id === from ? to : id,
                ]),
              ),
            }),
          },
          outbox: state.outbox.map((item) => ({
            ...item,
            record: { ...item.record, exercises: withExerciseId(item.record.exercises, from, to) },
          })),
          // Merged into one with a rest of its own, that one stands.
          restTimers:
            from in state.restTimers && !(to in state.restTimers)
              ? { ...state.restTimers, [to]: state.restTimers[from] }
              : state.restTimers,
        }));
      },

      queueWorkout: (record) => {
        const clientSessionId = record.clientSessionId || uid();
        set((state) => ({
          outbox: [
            ...state.outbox.filter((item) => item.record.clientSessionId !== clientSessionId),
            { record: { ...record, clientSessionId } },
          ],
        }));
        return clientSessionId;
      },

      removePendingWorkout: (id) =>
        set((state) => ({
          outbox: state.outbox.filter((item) => item.record.clientSessionId !== id),
        })),

      refusePendingWorkout: (id, reason) =>
        set((state) => ({
          outbox: state.outbox.map((item) =>
            item.record.clientSessionId === id ? { ...item, refused: reason } : item,
          ),
        })),

      reopenPendingWorkout: (id) => {
        const { active, outbox } = get();
        const item = outbox.find((entry) => entry.record.clientSessionId === id);
        if (!item || active) return;
        const { record } = item;
        set({
          active: {
            clientSessionId: id,
            name: record.name,
            startedAt: record.startedAt,
            // Its own end, not now: the session was over when it was first saved.
            editingFinishedAt: record.finishedAt,
            notes: record.notes,
            programDayId: record.programDayId ?? undefined,
            programOrigin: record.programOrigin ?? undefined,
            exercises: record.exercises.map((ex) => ({ ...ex, sets: ex.sets.map(withoutNulls) })),
          },
          outbox: outbox.filter((entry) => entry !== item),
          restUntil: null,
          tab: 'train',
        });
      },

      addPendingExercise: (exercise) =>
        set((state) => ({
          pendingExercises: [
            ...state.pendingExercises.filter((ex) => ex.id !== exercise.id),
            { ...exercise, custom: true },
          ],
        })),

      removePendingExercise: (id) =>
        set((state) => ({
          pendingExercises: state.pendingExercises.filter((ex) => ex.id !== id),
        })),

      toggleHiddenEquipment: (equip) => {
        set((state) => {
          const arr = state.hiddenEquipments || [];
          const next = arr.includes(equip) ? arr.filter((e) => e !== equip) : [...arr, equip];
          return { hiddenEquipments: next };
        });
      },

      discardWorkout: () => {
        const active = get().active;
        cancelServerRestTimer();
        dismissRestNotifications();
        set({ active: null, restUntil: null, tab: active?.editingId ? 'history' : 'home' });
      },

      saveAsTemplate: (name) => {
        const active = get().active;
        if (!active || active.exercises.length === 0) return null;
        const groups = groupNumbers(active.exercises);
        const tpl: Template = {
          id: uid(),
          name: name?.trim() || active.name.trim() || 'Plantilla',
          exercises: active.exercises.map((e, i) => ({
            exerciseId: e.exerciseId,
            variant: e.variant,
            sets: Math.min(50, Math.max(1, e.sets.length)),
            supersetGroup: groups[i],
          })),
        };
        return tpl;
      },
    }),
    {
      name: UNBOUND_WORKOUT_KEY,
      skipHydration: true,
      storage: createJSONStorage(() => workoutStorage),
      partialize: (s) => ({
        active: s.active,
        restUntil: s.restUntil,
        restTotal: s.restTotal,
        restPreset: s.restPreset,
        restTimers: s.restTimers,
        tab: s.tab,
        settings: s.settings,
        hiddenEquipments: s.hiddenEquipments,
        outbox: s.outbox,
        pendingExercises: s.pendingExercises,
      }),
      version: 1,

      migrate: (persistedState: unknown) => {
        const state =
          persistedState && typeof persistedState === 'object'
            ? (persistedState as Partial<WorkoutState>)
            : {};
        return {
          tab: state.tab ?? 'home',
          active: state.active ?? null,
          restUntil: state.restUntil ?? null,
          restTotal: state.restTotal ?? null,
          restPreset: typeof state.restPreset === 'number' ? state.restPreset : 90,
          restTimers: state.restTimers ?? {},
          pickerOpen: false,
          startOpen: false,
          detailId: null,
          settings: {
            showRpe: false,
            ...(state.settings ?? {}),
          },
          hiddenEquipments: Array.isArray(state.hiddenEquipments) ? state.hiddenEquipments : [],
          outbox: Array.isArray(state.outbox) ? state.outbox : [],
          pendingExercises: Array.isArray(state.pendingExercises) ? state.pendingExercises : [],
        } as WorkoutState;
      },
    },
  ),
);

// Another tab saved this account's session: follow it instead of overwriting it with a stale copy.
onRemoteWorkoutChange(async (name) => {
  if (useWorkoutStore.persist.getOptions().name !== name) return;
  const before = useWorkoutStore.getState().active;
  await useWorkoutStore.persist.rehydrate();
  if (before && !useWorkoutStore.getState().active) whenSeen(closedElsewhere);
});

const closedElsewhere = () => {
  if (!useWorkoutStore.getState().active) toast('El entreno se ha cerrado en otra pestaña');
};

/** Now, or once this tab is looked at again: a notice in a hidden one is gone before anybody reads it. */
function whenSeen(say: () => void) {
  if (!document.hidden) return say();
  const onVisible = () => {
    if (document.hidden) return;
    document.removeEventListener('visibilitychange', onVisible);
    say();
  };
  document.addEventListener('visibilitychange', onVisible);
}

const subscribeHydration = (listener: () => void) => {
  const unsubscribeStart = useWorkoutStore.persist.onHydrate(listener);
  const unsubscribeFinish = useWorkoutStore.persist.onFinishHydration(listener);
  return () => {
    unsubscribeStart();
    unsubscribeFinish();
  };
};

export const useWorkoutHydrated = () =>
  useSyncExternalStore(subscribeHydration, useWorkoutStore.persist.hasHydrated, () => false);
