import { afterEach, describe, expect, it } from 'vitest';
import { nutritionDraft, nutritionProblem, nutritionRequest } from '../lib/coach/nutritionDraft';
import { setClientTerm, who } from '../lib/coach/who';
import { contactMessage } from '../lib/coach/weekReview';
import { doseText, protocolText } from '../lib/coach/prescription';
import type { ProgramExercise } from '../lib/coach/coachPrograms';

describe('the nutrition editor says what is missing', () => {
  const draft = () => ({
    ...nutritionDraft(null),
    training: { protein: '150', carbs: '250', fat: '70' },
    rest: { protein: '150', carbs: '', fat: '70' },
  });

  it('names the empty field instead of greying the button out in silence', () => {
    expect(nutritionProblem(draft())).toBe('Faltan los hidratos en el día de descanso.');
  });

  it('names a meal by its place in the day when the coach leaves it blank', () => {
    const value = {
      ...draft(),
      rest: { protein: '150', carbs: '200', fat: '70' },
      meals: [
        {
          id: '1',
          dayType: 'TRAINING' as const,
          slotName: '',
          recipeId: 'r1',
          deletedName: null,
          servings: '1',
        },
        {
          id: '2',
          dayType: 'TRAINING' as const,
          slotName: ' ',
          recipeId: null,
          deletedName: null,
          servings: '1',
        },
      ],
    };
    expect(nutritionProblem(value)).toBe('Elige la receta de «Comida» (día de entreno).');
    value.meals[1].recipeId = 'r2';
    expect(nutritionProblem(value)).toBeNull();
    expect(nutritionRequest(value)?.meals.map((meal) => meal.slotName)).toEqual([
      'Desayuno',
      'Comida',
    ]);
  });
});

describe('the word a coach uses for the people they train', () => {
  afterEach(() => setClientTerm(null));

  it('is «atleta» until they choose and follows their choice after', () => {
    expect(`Invitar ${who.one}`).toBe('Invitar atleta');
    setClientTerm('PACIENTE');
    expect(`${who.Many} · ${who.many}`).toBe('Pacientes · pacientes');
  });
});

describe('the weekly review', () => {
  it('writes a first message after the reason, also for calories', () => {
    expect(contactMessage('Marta', { reason: 'KCAL_OFF', level: 'RED', value: -33 })).toContain(
      'un 33 % por debajo',
    );
  });
});

describe('a back-off taken from the top set', () => {
  it('reads as lighter than the top set, never as a percentage of the max', () => {
    const exercise = {
      exerciseId: 'deadlift',
      exerciseName: 'Peso muerto',
      sets: 3,
      repsMin: 3,
      repsMax: 3,
      targetRpe: null,
      targetRir: null,
      restSeconds: null,
      loadHint: null,
      supersetGroup: null,
      notes: null,
      prescription: {
        load: null,
        sets: [
          {
            kind: 'TOP',
            reps: 3,
            rpe: 8,
            rir: null,
            load: { mode: 'PERCENT_TM', amount: 87, unit: 'TOTAL', lift: 'deadlift' },
          },
          ...[0, 1].map(() => ({
            kind: 'BACKOFF' as const,
            reps: 3,
            rpe: null,
            rir: null,
            load: { mode: 'PERCENT_TOP' as const, amount: 90, unit: 'TOTAL' as const },
          })),
        ],
      },
    } as ProgramExercise;
    const text = protocolText(exercise);
    expect(text).toContain('top set −10 %');
    expect(text).not.toContain('90 %');
    expect(doseText(exercise)).toBe('1 × 3 top + 2 × 3 back-off');
  });
});
