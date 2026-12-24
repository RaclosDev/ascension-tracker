import { Select } from '@/components/ui/select';
import { SetAdjustmentBar } from './SetAdjustmentBar';
import React, { useState, useRef, useEffect } from 'react';
import { Check, Trash2 } from 'lucide-react';
import {
  cleanDecimal,
  cleanDuration,
  cleanEffort,
  isPrSet,
  missedLift,
  previousRun,
  previousSetLabel,
  matchVariant,
  clockMinutes,
} from '@/lib/workout/format';
import { initAudioAndNotifications } from '@/lib/workout/notifications';
import { haptics } from '@/lib/haptics';
import { showDecimal } from '@/utils/decimalText';
import { isSwapped, withoutLoad } from '@/lib/workout/coachPlan';
import { useWorkoutStore } from '@/lib/workout/store';
import {
  SET_TYPE_LABEL,
  type WorkoutExercise,
  type WorkoutSet,
  type RecentWorkout,
} from '@/lib/workout/types';
import '@/styles/workout-live.css';
import toast from 'react-hot-toast';
import { useSwipe } from '@/hooks/use-swipe';
import { formatNumber } from '@/utils/formatNumber';

const MAX_KG = 1500;
const MAX_REPS = 200;
const MAX_SECONDS = 999;
const MAX_KMH = 100;

export interface SwipeableSetRowProps {
  s?: WorkoutSet;
  setId?: string;
  rowId?: string;
  exerciseId?: string;
  variant?: WorkoutExercise['variant'];
  i: number;
  workingIndex: number;
  /** Its place among the sets of its kind (warm-up or working), to find the same one last time. */
  previousIndex: number;
  /** The exercise's only set cannot be deleted: the exercise is removed instead. */
  only: boolean;
  showRpe: boolean;
  /** One kind per exercise: the column header says which, so each set is a single box. */
  effortKind?: 'RPE' | 'RIR';
  isCardio: boolean;
  /** Done with a bar, dumbbells, a machine…: its kilos are worth asking for. */
  loaded?: boolean;
  /** Held for a time: the box is seconds, not repetitions. */
  hold?: boolean;
  cols: string;
  recentWorkouts: RecentWorkout[];
  activeStepper?: { setId: string; field: 'weight' | 'reps' } | null;
  setActiveStepper?: React.Dispatch<
    React.SetStateAction<{ setId: string; field: 'weight' | 'reps' } | null>
  >;
}

export const SwipeableSetRow = React.memo(
  function SwipeableSetRow({
    s: propSet,
    setId,
    rowId: propRowId,
    exerciseId: propExerciseId,
    variant: propVariant,
    i,
    workingIndex,
    previousIndex,
    only,
    showRpe,
    effortKind = 'RPE',
    isCardio,
    loaded = false,
    hold = false,
    cols,
    recentWorkouts,
    activeStepper,
    setActiveStepper,
  }: SwipeableSetRowProps) {
    const rowId = propRowId ?? '';
    const effectiveSetId = setId ?? propSet?.id ?? '';
    const exerciseId = propExerciseId ?? '';
    const variant = propVariant;

    // Consumo granular por fila/serie
    const storeSet = useWorkoutStore((state) =>
      state.active?.exercises
        .find((e) => e.id === rowId)
        ?.sets.find((set) => set.id === effectiveSetId),
    );
    const s = storeSet ?? propSet;
    const swapped = useWorkoutStore((state) =>
      isSwapped(
        state.active,
        state.active?.exercises.find((e) => e.id === rowId),
      ),
    );
    const plannedTarget = useWorkoutStore(
      (state) => state.active?.coachSetTargets?.[effectiveSetId],
    );
    const planned = useWorkoutStore((state) => state.active?.coachSetPlan?.[effectiveSetId]);
    const coachTarget = swapped ? withoutLoad(plannedTarget) : plannedTarget;
    const coachPlan = swapped && planned ? { ...planned, weight: '' } : planned;

    // «60×8» of the set just above: what to suggest when there is no last time to copy.
    const above = useWorkoutStore((state) => {
      const sets = state.active?.exercises.find((e) => e.id === rowId)?.sets ?? [];
      const at = sets.findIndex((set) => set.id === effectiveSetId);
      const before = sets
        .slice(0, Math.max(0, at))
        .reverse()
        .filter((set) => (set.type === 'warmup') === (sets[at].type === 'warmup'));
      const weight = before.find((set) => set.weight)?.weight;
      const reps = before.find((set) => set.reps)?.reps;
      return weight || reps ? `${weight ?? ''}×${reps ?? ''}` : '';
    });
    const repsRef = useRef<HTMLInputElement>(null);
    const weightRef = useRef<HTMLInputElement>(null);
    /** The kilos as they were when the box was opened. */
    const openedAt = useRef('');
    const askedWeight = useRef(false);
    const afterComma = useRef(false);

    const updateSet = useWorkoutStore((s) => s.updateSet);
    const carryWeight = useWorkoutStore((s) => s.carryWeight);
    const toggleSet = useWorkoutStore((s) => s.toggleSet);
    const removeSet = useWorkoutStore((s) => s.removeSet);

    const { holder, swiped, handlers } = useSwipe(only);
    const [deleteFocused, setDeleteFocused] = useState(false);
    /** The last key went past the limit and was not taken: the box says so. */
    const [slipped, setSlipped] = useState(false);
    /** Ticked with 0 repetitions: that box is the one to correct. */
    const [noReps, setNoReps] = useState(false);
    const [repsSlipped, setRepsSlipped] = useState(false);
    const blurTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);

    useEffect(() => {
      return () => {
        if (blurTimeoutRef.current) clearTimeout(blurTimeoutRef.current);
      };
    }, []);

    if (!s) return null;

    const last = isCardio
      ? previousRun(exerciseId, variant, previousIndex, recentWorkouts, s.type === 'warmup')
      : previousSetLabel(exerciseId, variant, previousIndex, recentWorkouts, s.type === 'warmup');
    const prev = coachTarget || isCardio ? '' : last;
    // With the load left to the athlete, the kilos box suggests what was lifted last time.
    const lastWeight = (last.split('×')[0] || above.split('×')[0])?.trim() ?? '';
    /** What the empty boxes suggest in grey, and what ticking the set takes from them. */
    const hint = prev || (coachTarget || isCardio ? '' : above);
    const [hintWeight = '', hintReps = ''] = hint.split('×').map((part) => part.trim());
    const pr =
      s.completed && !missedLift(s) && isPrSet(exerciseId, variant, s.weight, recentWorkouts);
    // Nobody does 500 km in half an hour, not even cycling: one of the two is a slip.
    const tooFast = isCardio && Number(s.distance) > (clockMinutes(s.duration) / 60) * MAX_KMH;
    const typeLabel = SET_TYPE_LABEL[s.type] || String(workingIndex + 1);

    const isWeightStepperOpen =
      !isCardio &&
      !s.completed &&
      activeStepper?.setId === effectiveSetId &&
      activeStepper?.field === 'weight';
    const isRepsStepperOpen =
      !isCardio &&
      !s.completed &&
      activeStepper?.setId === effectiveSetId &&
      activeStepper?.field === 'reps';

    /** Once per opening: 80 written again further down on purpose is not carried over. */
    const carry = () => {
      if (!isCardio) carryWeight(rowId, s.id, openedAt.current);
      openedAt.current = '';
    };

    const adjustWeight = (delta: number) => {
      haptics.step();
      const currentStr = String(s.weight || '')
        .replace(',', '.')
        .trim();
      let baseNum = parseFloat(currentStr);
      if (Number.isNaN(baseNum) || !Number.isFinite(baseNum)) {
        const prevWeight = parseFloat(hintWeight);
        baseNum = !Number.isNaN(prevWeight) ? prevWeight : 0;
      }
      const nextVal = Math.max(0, Math.round((baseNum + delta) * 100) / 100);
      updateSet(rowId, s.id, { weight: nextVal.toString() });
    };

    const adjustReps = (delta: number) => {
      haptics.step();
      const currentStr = String(s.reps || '')
        .replace(/[^\d]/g, '')
        .trim();
      let baseNum = parseInt(currentStr, 10);
      if (Number.isNaN(baseNum)) {
        const prevReps = parseInt(hintReps.replace(/[^\d]/g, ''), 10);
        baseNum = !Number.isNaN(prevReps) ? prevReps : 0;
      }
      const nextVal = Math.max(0, baseNum + delta);
      updateSet(rowId, s.id, { reps: nextVal.toString() });
    };

    // Equal sets are already read in the exercise's protocol line; a set says its target only
    // when the sets differ or when what was done is not what was prescribed.
    const offPlan =
      !!coachPlan &&
      // No kilos prescribed («5 reps a RPE 8»): the load is the athlete's call, never a deviation.
      ((coachPlan.weight !== '' && Number(s.weight || 0) !== Number(coachPlan.weight || 0)) ||
        Number(s.reps || 0) < Number(coachPlan.reps || 0) ||
        // Sessions started before the plan kept its range cannot tell more reps from a deviation.
        (coachPlan.repsMax !== undefined &&
          Number(s.reps || 0) > Math.max(Number(coachPlan.reps || 0), coachPlan.repsMax ?? 0)));
    const setEffort = (text: string) => {
      const clean = text.replace(',', '.').replace(/[^\d.]/g, '');
      const value = clean !== '' && Number(clean) > 10 ? '10' : clean;
      updateSet(
        rowId,
        s.id,
        effortKind === 'RIR' ? { rir: value, rpe: undefined } : { rpe: value, rir: undefined },
      );
    };
    // The kilos, reps and effort are already in the boxes: a set only says what they cannot, its
    // role (top set, back-off) under its number, and in words only once done differently.
    const showTarget = !!coachTarget && (!coachPlan || (s.completed && offPlan));
    const range =
      coachPlan?.repsMax != null && coachPlan.repsMax > Number(coachPlan.reps || 0)
        ? `${coachPlan.reps}–${coachPlan.repsMax}`
        : '';
    const role = coachPlan?.top
      ? 'Top'
      : coachPlan?.fromTop
        ? `−${formatNumber(100 - coachPlan.fromTop.percent)} %`
        : // The line of the exercise already says it when every set has the same one.
          coachPlan?.varies || !last
          ? range
          : '';

    return (
      <div className="set-row-wrapper" style={{ position: 'relative' }}>
        {tooFast && (
          <p role="alert" className="food-field-error">
            Esos datos no cuadran. Revísalos.
          </p>
        )}
        {showTarget && (
          <p className="workout-coach-target">
            <strong>{s.completed && offPlan ? 'Distinto de lo pautado' : 'Pautado'}</strong> ·{' '}
            {coachTarget}
          </p>
        )}
        {/* Swipeable row; the trash button stays within the row height */}
        <div ref={holder} className="set-swipe">
          <div
            {...(only ? {} : handlers)}
            className={`set-row ${s.completed ? 'completed' : ''}`}
            style={{
              gridTemplateColumns: cols,
              background: s.completed
                ? 'rgba(var(--accent-primary-rgb, 11, 95, 116), 0.05)'
                : 'var(--bg-card)',
              position: 'relative',
              zIndex: 1,
            }}
          >
            {/* Set number + previous info */}
            <div
              style={{
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                gap: '0.05rem',
              }}
            >
              <span
                className={`set-type-btn ${s.type === 'warmup' ? 'warmup' : s.type === 'failure' ? 'failure' : ''}`}
              >
                {typeLabel}
                <Select
                  className="set-type-pick"
                  aria-label={`Tipo de la serie ${i + 1}`}
                  value={s.type}
                  onChange={(e) => {
                    updateSet(rowId, s.id, { type: e.target.value as WorkoutSet['type'] });
                    haptics.light();
                  }}
                >
                  <option value="normal">Normal</option>
                  <option value="warmup">Calentamiento</option>
                  <option value="drop">Descendente</option>
                  <option value="failure">Al fallo</option>
                </Select>
              </span>
              {role && (
                <span
                  className="set-role"
                  data-range={role === range || undefined}
                  title={role === range ? 'Repeticiones pautadas' : undefined}
                >
                  {role}
                </span>
              )}
              {pr ? (
                <span className="set-pr">Récord</span>
              ) : last !== '' ? (
                <span className="set-prev" title="La última vez">
                  {last
                    .replace(/(\d)\.(\d)/g, '$1,$2')
                    .replace(/\s*×\s*/, '×')
                    // Bodyweight: only the repetitions say something.
                    .replace(/^0?×/, '×')}
                </span>
              ) : null}
            </div>

            <input
              ref={weightRef}
              inputMode="decimal"
              aria-label={`${isCardio ? 'Distancia' : 'Peso'} de la serie ${i + 1}`}
              value={showDecimal(isCardio ? s.distance : s.weight)}
              // A set already done shows what was saved, never a suggestion that was not.
              placeholder={
                s.completed
                  ? '–'
                  : coachTarget
                    ? coachPlan && !coachPlan.weight
                      ? showDecimal(lastWeight) || '–'
                      : '–'
                    : showDecimal(Number(hintWeight) === 0 ? '' : hintWeight) || '–'
              }
              onFocus={(e) => {
                if (blurTimeoutRef.current) clearTimeout(blurTimeoutRef.current);
                if (!s.completed) {
                  setActiveStepper?.({ setId: effectiveSetId, field: 'weight' });
                }
                openedAt.current = s.weight;
                e.currentTarget.select();
              }}
              onClick={(e) => {
                if (blurTimeoutRef.current) clearTimeout(blurTimeoutRef.current);
                if (!s.completed) {
                  setActiveStepper?.({ setId: effectiveSetId, field: 'weight' });
                }
                e.currentTarget.select();
              }}
              onChange={(e) => {
                // Beyond this it is a slip of the finger, not a load.
                const slip = Number.parseFloat(e.target.value) > MAX_KG;
                setSlipped(slip);
                if (slip) {
                  toast.error(`Como mucho, 1.500 ${isCardio ? 'km' : 'kg'}`, { id: 'set-limit' });
                  return;
                }
                if (isCardio) {
                  updateSet(rowId, s.id, { distance: e.target.value.replace(',', '.') });
                } else {
                  updateSet(rowId, s.id, {
                    weight: e.target.value.replace(',', '.').replace('-', ''),
                  });
                }
              }}
              onBlur={(e) => {
                blurTimeoutRef.current = setTimeout(() => {
                  setActiveStepper?.((curr) => (curr?.setId === effectiveSetId ? null : curr));
                }, 300);
                const val = e.target.value.replace(',', '.');
                const typed = cleanDecimal(val);
                // Without weight there is one way to write it: the empty box, which reads «–».
                const clean = !isCardio && Number(typed) === 0 ? '' : typed;
                setSlipped(false);
                if (clean !== val)
                  updateSet(rowId, s.id, isCardio ? { distance: clean } : { weight: clean });
                carry();
              }}
              aria-invalid={slipped || undefined}
              className={`set-input ${s.completed ? 'completed' : ''}`}
            />
            <input
              ref={repsRef}
              inputMode="numeric"
              pattern="[0-9]*"
              aria-label={`${isCardio ? 'Duración' : 'Repeticiones'} de la serie ${i + 1}`}
              value={isCardio ? s.duration || '' : s.reps || ''}
              placeholder={
                s.completed ? '' : coachTarget ? undefined : hintReps.replace(/[^\d]/g, '') || '–'
              }
              onFocus={(e) => {
                if (blurTimeoutRef.current) clearTimeout(blurTimeoutRef.current);
                if (!s.completed) {
                  setActiveStepper?.({ setId: effectiveSetId, field: 'reps' });
                }
                e.currentTarget.select();
              }}
              onClick={(e) => {
                if (blurTimeoutRef.current) clearTimeout(blurTimeoutRef.current);
                if (!s.completed) {
                  setActiveStepper?.({ setId: effectiveSetId, field: 'reps' });
                }
                e.currentTarget.select();
              }}
              onChange={(e) => {
                if (isCardio) {
                  updateSet(rowId, s.id, { duration: e.target.value });
                } else {
                  const typed = e.target.value;
                  // «8,5» is not 85: what comes after a comma is let go until something is deleted.
                  if (typed.length < (s.reps ?? '').length) afterComma.current = false;
                  else if (afterComma.current) return;
                  if (/[.,]/.test(typed)) {
                    afterComma.current = true;
                    toast.error(hold ? 'Segundos enteros' : 'Repeticiones enteras', {
                      id: 'set-limit',
                    });
                  }
                  const reps = typed.replace(/[.,].*/, '').replace(/[^\d]/g, '');
                  const max = hold ? MAX_SECONDS : MAX_REPS;
                  setNoReps(false);
                  if (Number(reps) <= max) updateSet(rowId, s.id, { reps });
                  setRepsSlipped(Number(reps) > max);
                  if (Number(reps) > max)
                    toast.error(`Como mucho, ${max} ${hold ? 'segundos' : 'repeticiones'}`, {
                      id: 'set-limit',
                    });
                }
              }}
              onBlur={() => {
                afterComma.current = false;
                setRepsSlipped(false);
                blurTimeoutRef.current = setTimeout(() => {
                  setActiveStepper?.((curr) => (curr?.setId === effectiveSetId ? null : curr));
                }, 300);
                // Done with 0 repetitions is not done: it goes back to be filled in.
                if (!isCardio && s.completed && !coachTarget && !(Number(s.reps) > 0)) {
                  toggleSet(rowId, s.id);
                  setNoReps(true);
                }
                if (isCardio) {
                  const clean = cleanDuration(s.duration ?? '');
                  if (clean !== (s.duration ?? '')) updateSet(rowId, s.id, { duration: clean });
                }
              }}
              aria-invalid={repsSlipped || noReps || undefined}
              className={`set-input ${s.completed ? 'completed' : ''}`}
            />

            {showRpe && (
              <input
                inputMode="decimal"
                aria-label={`${effortKind} de la serie ${i + 1}${effortKind === 'RPE' ? ', del 1 al 10' : ', repeticiones que te quedaban'} (opcional)`}
                value={showDecimal(effortKind === 'RIR' ? s.rir : s.rpe)}
                placeholder={
                  coachPlan?.effort?.kind === effortKind ? showDecimal(coachPlan.effort.value) : ''
                }
                onFocus={(e) => e.currentTarget.select()}
                onChange={(e) => setEffort(e.target.value)}
                onBlur={(e) => {
                  const val = e.target.value.replace(',', '.');
                  const clean = cleanEffort(effortKind, val);
                  if (clean !== val) setEffort(clean);
                }}
                className={`set-input ${s.completed ? 'completed' : ''}`}
              />
            )}

            {!only && (
              <button
                type="button"
                className="desktop-row-delete-btn"
                title="Eliminar serie"
                aria-label={`Borrar serie ${i + 1}`}
                onClick={(e) => {
                  e.stopPropagation();
                  haptics.warning();
                  setActiveStepper?.(null);
                  removeSet(rowId, s.id);
                }}
              >
                <Trash2 size={15} />
              </button>
            )}

            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                initAudioAndNotifications();
                setActiveStepper?.(null);
                // Boxes left untouched: ticking takes what they suggest in grey, so the set does not
                // count as done with nothing. With a coach only the load they left open is suggested.
                if (!s.completed) {
                  const patch: Partial<WorkoutSet> = {};
                  if (!isCardio) {
                    const weight = coachTarget
                      ? coachPlan && !coachPlan.weight
                        ? lastWeight
                        : ''
                      : hintWeight;
                    if (!s.weight && weight) patch.weight = weight.replace(',', '.');
                    if (!s.reps && hintReps) patch.reps = hintReps.replace(/[^\d]/g, '');
                  }
                  // Nothing done and nothing to suggest: it asks for the figure instead.
                  // A 0 is a set not done, unless it is a missed attempt of what the coach asked for.
                  const empty = isCardio
                    ? !s.duration && !s.distance
                    : !(Number(s.reps || patch.reps) > 0) && !(coachTarget && s.reps);
                  if (empty) {
                    setNoReps(!isCardio && !!s.reps);
                    repsRef.current?.focus();
                    return;
                  }
                  // A bar without kilos is usually forgotten: it asks once, and a second tap accepts it.
                  if (loaded && !s.weight && !patch.weight && !askedWeight.current) {
                    askedWeight.current = true;
                    if (patch.reps) updateSet(rowId, s.id, patch);
                    weightRef.current?.focus();
                    return;
                  }
                  if (patch.weight || patch.reps) updateSet(rowId, s.id, patch);
                }
                // Safari keeps the box open while a button is pressed: it has not said its last word yet.
                carry();
                toggleSet(rowId, s.id);
                if (!s.completed) {
                  haptics.success();
                } else {
                  haptics.light();
                }
              }}
              aria-label={s.completed ? 'Desmarcar serie' : 'Completar serie'}
              className={`set-check-btn ${s.completed ? 'checked' : ''}`}
              style={
                s.completed
                  ? {
                      background: 'var(--accent-primary)',
                      borderColor: 'var(--accent-primary)',
                      color: 'var(--accent-text, #ffffff)',
                    }
                  : undefined
              }
            >
              <Check size={16} strokeWidth={s.completed ? 3 : 2} />
            </button>
          </div>

          {/* Accessible delete button, pinned to the row height */}
          {!only && (
            <button
              type="button"
              className="set-swipe-delete"
              aria-label={`Eliminar serie ${i + 1}`}
              onFocus={() => setDeleteFocused(true)}
              onBlur={() => setDeleteFocused(false)}
              onClick={(e) => {
                e.stopPropagation();
                haptics.warning();
                setActiveStepper?.(null);
                removeSet(rowId, s.id);
              }}
              style={{
                position: 'absolute',
                top: 0,
                right: 0,
                bottom: 0,
                width: '72px',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                background: 'var(--color-danger)',
                border: 'none',
                borderRadius: '0 8px 8px 0',
                cursor: 'pointer',
                opacity: deleteFocused ? 1 : undefined,
                pointerEvents: swiped || deleteFocused ? 'auto' : 'none',
                zIndex: deleteFocused ? 10 : 0,
                outline: deleteFocused ? '2px solid var(--accent-primary, #ffffff)' : 'none',
                outlineOffset: '-2px',
              }}
            >
              <Trash2 size={18} color="var(--danger-text)" />
            </button>
          )}
        </div>

        {isWeightStepperOpen && (
          <SetAdjustmentBar
            label="Kg"
            negative={[-5, -2.5, -1.25]}
            positive={[1.25, 2.5, 5]}
            onAdjust={adjustWeight}
            onInteract={() => {
              if (blurTimeoutRef.current) clearTimeout(blurTimeoutRef.current);
            }}
          />
        )}
        {isRepsStepperOpen && (
          <SetAdjustmentBar
            label="Reps"
            negative={[-2, -1]}
            positive={[1, 2, 5]}
            onAdjust={adjustReps}
            onInteract={() => {
              if (blurTimeoutRef.current) clearTimeout(blurTimeoutRef.current);
            }}
          />
        )}
      </div>
    );
  },
  (prev, next) => {
    const prevActive =
      prev.activeStepper && prev.activeStepper.setId === prev.setId
        ? prev.activeStepper.field
        : null;
    const nextActive =
      next.activeStepper && next.activeStepper.setId === next.setId
        ? next.activeStepper.field
        : null;
    if (prevActive !== nextActive) return false;

    return (
      prev.setId === next.setId &&
      prev.rowId === next.rowId &&
      prev.i === next.i &&
      prev.workingIndex === next.workingIndex &&
      prev.previousIndex === next.previousIndex &&
      prev.only === next.only &&
      prev.showRpe === next.showRpe &&
      prev.effortKind === next.effortKind &&
      prev.loaded === next.loaded &&
      prev.hold === next.hold &&
      prev.isCardio === next.isCardio &&
      prev.cols === next.cols &&
      prev.exerciseId === next.exerciseId &&
      matchVariant(prev.variant, next.variant) &&
      prev.recentWorkouts === next.recentWorkouts
    );
  },
);
