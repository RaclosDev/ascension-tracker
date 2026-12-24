import { beforeEach, describe, expect, it, vi } from 'vitest';
vi.mock('../api/client', () => ({ default: { get: vi.fn(), post: vi.fn() } }));
import api from '../api/client';
import { publishNutrition } from '../lib/coach/assignMany';
import { doneText } from '../lib/coach/exerciseHistory';
import type { NutritionTemplate } from '../lib/coach/nutritionTemplates';
import type { RecentSet, RecentWorkout } from '../lib/workout/types';
import { useWorkoutStore } from '../lib/workout/store';

const mocked = vi.mocked(api);
const content: NutritionTemplate['content'] = {
  training: { protein: 180, carbs: 300, fat: 70, kcal: 2550 },
  rest: { protein: 180, carbs: 150, fat: 80, kcal: 2040 },
  notes: null,
  meals: [],
};

describe('publicar una pauta de la biblioteca a varios', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    mocked.post.mockResolvedValue({ data: {} });
  });

  it('replaces the plan each athlete has, or gives the first one', async () => {
    await publishNutrition('a', content, [], 'vieja');
    await publishNutrition('b', content, [], null);
    expect(mocked.post.mock.calls.map(([url, body]) => [url, body])).toEqual([
      [
        '/coach/clients/a/nutrition-plan/publish',
        expect.objectContaining({ expectedPlanId: 'vieja' }),
      ],
      [
        '/coach/clients/b/nutrition-plan/publish',
        expect.objectContaining({ expectedPlanId: null }),
      ],
    ]);
  });
});

describe('series', () => {
  const set = (reps: string) =>
    ({ type: 'normal', completed: true, weight: '92.5', reps }) as unknown as RecentSet;

  it('reads as a count when equal and as a list when not', () => {
    expect(doneText(['5', '5', '5'].map(set))).toBe('3 × 5 · 92,5 kg');
    expect(doneText(['4', '4', '4', '3'].map(set))).toBe('4/4/4/3 · 92,5 kg');
  });

  it('a template keeps how many sets each exercise had', () => {
    const { startFromTemplate, saveAsTemplate } = useWorkoutStore.getState();
    startFromTemplate(
      {
        id: 't',
        name: 'Torso',
        exercises: [{ exerciseId: 'press', sets: 5 }, { exerciseId: 'remo' }],
      },
      [],
    );
    const { active } = useWorkoutStore.getState();
    expect(active?.exercises.map((e) => e.sets.length)).toEqual([5, 3]);
    expect(saveAsTemplate('Torso')?.exercises.map((e) => e.sets)).toEqual([5, 3]);
  });

  it('a template opens with the warm-ups of the last time it was done with as many sets', () => {
    const last = (types: string[]) =>
      ({
        exercises: [
          {
            exerciseId: 'press',
            sets: types.map((type, i) => ({ ...set('5'), type, weight: String(20 * (i + 1)) })),
          },
        ],
      }) as unknown as RecentWorkout;
    const open = (sets: number) => {
      useWorkoutStore.setState({ active: null });
      useWorkoutStore
        .getState()
        .startFromTemplate({ id: 't', name: 'T', exercises: [{ exerciseId: 'press', sets }] }, [
          last(['warmup', 'normal', 'normal']),
        ]);
      return useWorkoutStore.getState().active?.exercises[0].sets.map((s) => [s.type, s.weight]);
    };
    expect(open(3)).toEqual([
      ['warmup', '20'],
      ['normal', '40'],
      ['normal', '60'],
    ]);
    expect(open(2)).toEqual([
      ['normal', '40'],
      ['normal', '60'],
    ]);
  });
});
