import { beforeEach, expect, it } from 'vitest';
import type { RecentWorkout } from '@/lib/workout/types';
import { useWorkoutStore } from '@/lib/workout/store';
import type { WorkoutExercise, WorkoutSet } from '@/lib/workout/types';

const set = (id: string, completed: boolean, weight = '95'): WorkoutSet => ({
  id,
  type: 'normal',
  weight,
  reps: '6',
  completed,
});
const row = (id: string, sets: WorkoutSet[], supersetId?: string): WorkoutExercise => ({
  id,
  exerciseId: `ex-${id}`,
  notes: '',
  sets,
  ...(supersetId && { supersetId }),
});
const start = (exercises: WorkoutExercise[], editingId?: string) =>
  useWorkoutStore.setState({
    active: { name: 'A', startedAt: 1, notes: '', exercises, ...(editingId && { editingId }) },
    swapRowId: 'a',
  });
const now = () => useWorkoutStore.getState().active!.exercises;
const swap = () => useWorkoutStore.getState().swapExercise({ exerciseId: 'curl' }, []);

beforeEach(() => useWorkoutStore.setState({ active: null, swapRowId: null }));

it('leaves the sets already done with the exercise they were of', () => {
  start([row('a', [set('1', true), set('2', false)])]);
  const added = swap();
  expect(now().map((ex) => [ex.exerciseId, ex.sets.map((s) => s.id)])).toEqual([
    ['ex-a', ['1']],
    ['curl', ['2']],
  ]);
  expect(now()[1].sets[0].weight).toBe('');
  useWorkoutStore.getState().moveDoneSets('a', added!);
  expect(now().map((ex) => [ex.exerciseId, ex.sets.map((s) => s.id)])).toEqual([
    ['curl', ['1', '2']],
  ]);
});

it('changes it whole with nothing done, or when correcting a saved session', () => {
  start([row('a', [set('1', false)])]);
  expect(swap()).toBeNull();
  expect(now().map((ex) => ex.exerciseId)).toEqual(['curl']);
  start([row('a', [set('1', true)])], 'w1');
  expect(swap()).toBeNull();
  expect(now()[0]).toMatchObject({ exerciseId: 'curl', sets: [{ id: '1', weight: '95' }] });
});

it('takes the figures of last time when the new one is counted in something else', () => {
  const past = (exerciseId: string, extra: object) => ({
    id: exerciseId,
    name: 'A',
    startedAt: 1,
    finishedAt: 2,
    exercises: [
      { exerciseId, sets: [{ ...set('x', true, ''), reps: '', ...extra }] as WorkoutSet[] },
    ],
  });
  start([row('a', [set('1', false)])]);
  const { swapExercise } = useWorkoutStore.getState();
  swapExercise({ exerciseId: 'plancha' }, [past('plancha', { reps: '60' })], true);
  expect(now()[0].sets[0]).toMatchObject({ weight: '', reps: '60' });
  // The coach's target was for that set, in the other unit.
  expect(now()[0].sets[0].id).not.toBe('1');

  useWorkoutStore.setState({ swapRowId: 'a' });
  swapExercise(
    { exerciseId: 'correr' },
    [past('correr', { distance: '5', duration: '25:00' })],
    true,
  );
  expect(now()[0].sets[0]).toMatchObject({ reps: '', distance: '5', duration: '25:00' });

  useWorkoutStore.setState({ swapRowId: 'a' });
  swapExercise({ exerciseId: 'press' }, [], true);
  expect(now()[0].sets[0]).toMatchObject({ weight: '', reps: '' });
  expect(now()[0].sets[0].distance).toBeUndefined();
});

it('puts back an exercise taken out, with whoever it did turns with', () => {
  const [a, b] = [row('a', [set('1', false)], 's'), row('b', [set('2', false)], 's')];
  start([a, b]);
  useWorkoutStore.getState().removeExercise('a');
  expect(now()[0].supersetId).toBeUndefined();
  useWorkoutStore.getState().restoreExercise(a, 0, ['b']);
  expect(now()).toEqual([a, b]);
});

it('moving the sets leaves no empty one behind and keeps the note', () => {
  start([{ ...row('a', [set('1', true)]), notes: 'Codo' }]);
  const added = swap();
  expect(now()[1].sets).toHaveLength(1);
  useWorkoutStore.getState().moveDoneSets('a', added!);
  expect(now()).toHaveLength(1);
  expect(now()[0]).toMatchObject({ exerciseId: 'curl', notes: 'Codo', sets: [{ id: '1' }] });
  expect(now()[0].sets).toHaveLength(1);
});

it('never gives a working set the kilos of a warm-up, adding a set or changing the exercise', () => {
  const past = (type: string, weight: string) => ({ type, weight, reps: '5', completed: true });
  const history = ['press', 'dips'].map((exerciseId) => ({
    exercises: [
      { exerciseId, sets: [past('warmup', '20'), past('normal', '80'), past('normal', '82.5')] },
    ],
  })) as unknown as RecentWorkout[];
  const blank = { weight: '20', reps: '5', completed: false };
  useWorkoutStore.setState({
    active: {
      name: 'Torso',
      startedAt: 1,
      exercises: [
        {
          id: 'row',
          exerciseId: 'press',
          notes: '',
          sets: [{ ...blank, id: 'a', type: 'warmup' }],
        },
      ],
    },
    swapRowId: 'row',
  });
  const kilos = () =>
    useWorkoutStore.getState().active?.exercises[0].sets.map((s) => [s.type, s.weight]);
  useWorkoutStore.getState().addSet('row', history);
  expect(kilos()).toEqual([
    ['warmup', '20'],
    ['normal', '80'],
  ]);
  useWorkoutStore.getState().addSet('row', history);
  useWorkoutStore.getState().addSet('row', history);
  useWorkoutStore.getState().swapExercise({ exerciseId: 'dips' }, history);
  expect(kilos()).toEqual([
    ['warmup', '20'],
    ['normal', '80'],
    ['normal', '82.5'],
    ['normal', '82.5'],
  ]);
});
