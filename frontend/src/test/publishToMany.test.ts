import { beforeEach, describe, expect, it, vi } from 'vitest';
vi.mock('../api/client', () => ({ default: { get: vi.fn(), post: vi.fn() } }));
import api from '../api/client';
import { publishNutrition } from '../lib/coach/assignMany';
import { doneText } from '../lib/coach/exerciseHistory';
import type { NutritionTemplate } from '../lib/coach/nutritionTemplates';
import type { RecentSet } from '../lib/workout/types';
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
    mocked.get.mockResolvedValueOnce({ data: { id: 'vieja' } });
    await publishNutrition('a', content, []);
    mocked.get.mockResolvedValueOnce({ data: '' });
    await publishNutrition('b', content, []);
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
});
