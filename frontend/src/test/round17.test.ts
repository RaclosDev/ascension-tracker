import { beforeEach, describe, expect, it } from 'vitest';
import { foodQuery, matchFoods } from '@/lib/foodSearch';
import { sessionName } from '@/lib/workout/sessionName';
import { useWorkoutStore } from '@/lib/workout/store';
import { alertHref } from '@/lib/coach/tasks';
import { trainingText, type ReviewSignal } from '@/lib/coach/weekReview';
import type { ClientStatus } from '@/lib/coach/clientStatus';

describe('buscador de alimentos', () => {
  const foods = ['Arroz blanco (cocido)', 'Arroz integral', 'Plátano', 'Arroz'];
  const find = (text: string) => matchFoods(foods, (f) => f, foodQuery(text));

  it('encuentra las palabras sueltas, en cualquier orden y sin tildes', () => {
    expect(find('arroz cocido')).toEqual(['Arroz blanco (cocido)']);
    expect(find('blanco arroz')).toEqual(['Arroz blanco (cocido)']);
    expect(find('platano')).toEqual(['Plátano']);
    expect(find('arroz con pollo')).toEqual([]);
  });

  it('una errata solo se perdona aparte', () => {
    expect(find('plátno')).toEqual([]);
    expect(foodQuery('plátno').close('Plátano')).toBe(true);
    expect(foodQuery('pan').close('Pavo')).toBe(false);
  });
});

describe('nombre de un entreno sin título', () => {
  const name = (id: string) => ({ a: 'Press de banca', b: 'Remo' })[id];
  it('dice qué se hizo, y el título del usuario manda', () => {
    const exercises = [{ exerciseId: 'a' }, { exerciseId: 'b' }];
    expect(sessionName({ name: 'Entrenamiento', exercises }, name)).toBe('Press de banca y 1 más');
    expect(sessionName({ name: 'Torso', exercises }, name)).toBe('Torso');
    expect(sessionName({ name: '', exercises: [{ exerciseId: 'x' }] }, name)).toBe('Entrenamiento');
  });
});

describe('el peso escrito pasa a las series siguientes', () => {
  const set = (id: string, weight: string, more = {}) => ({
    id,
    type: 'normal' as const,
    weight,
    reps: '5',
    completed: false,
    ...more,
  });
  const weights = () =>
    useWorkoutStore.getState().active!.exercises[0].sets.map((s: { weight: string }) => s.weight);
  const load = (sets: unknown[], coachSetPlan = {}) =>
    useWorkoutStore.setState({
      active: { name: '', exercises: [{ id: 'r', exerciseId: 'a', sets }], coachSetPlan },
    } as never);
  beforeEach(() => useWorkoutStore.setState({ active: null } as never));

  it('solo a las de después, sin marcar, del mismo tipo y con el peso de partida', () => {
    load([
      set('0', '80'),
      set('1', '95'),
      set('2', '80'),
      set('3', '80', { completed: true }),
      set('4', '80', { type: 'drop' }),
      set('5', '60'),
    ]);
    useWorkoutStore.getState().carryWeight('r', '1', '80');
    expect(weights()).toEqual(['80', '95', '95', '80', '80', '60']);
  });

  it('no toca lo que pauta el entrenador ni parte de una casilla vacía', () => {
    load([set('0', '95'), set('1', '80')], { '1': {} });
    useWorkoutStore.getState().carryWeight('r', '0', '80');
    expect(weights()).toEqual(['95', '80']);
    load([set('0', '95'), set('1', '')]);
    useWorkoutStore.getState().carryWeight('r', '0', '');
    expect(weights()).toEqual(['95', '']);
  });
});

describe('alertas del entrenador', () => {
  const href = (id: string, section: string) => `/a/${id}?seccion=${section}&lista=x`;
  const signal = (reason: ReviewSignal['reason']): ReviewSignal => ({
    reason,
    level: 'RED',
    value: 3,
  });
  const to = (reason: ReviewSignal['reason'], status?: Partial<ClientStatus>) =>
    alertHref('l', signal(reason), href, { week: '2026-12-14', status: status as ClientStatus });

  it('abren la semana de la que hablan', () => {
    expect(to('KCAL_OFF')).toBe('/a/l?seccion=nutricion&lista=x&semana=2026-12-14');
    expect(to('FEW_WORKOUTS')).toBe('/a/l?seccion=semana&lista=x&vista=revision&semana=2026-12-14');
  });

  it('sin registrar nada lleva a lo último que hizo, sea un entreno o el seguimiento', () => {
    expect(to('NOT_LOGGING', { lastActivity: '2026-12-18', lastWorkout: '2026-12-18' })).toContain(
      '/l/entrenos?semana=2026-12-14',
    );
    expect(to('NOT_LOGGING', { lastActivity: '2026-12-20', lastCheckin: '2026-12-20' })).toContain(
      'seccion=revisiones',
    );
  });

  it('lo que entrena por su cuenta no cuenta como pautado', () => {
    expect(trainingText({ done: 4, planned: 1, free: 3 })).toBe('1 de 1 · 3 libres');
    expect(trainingText({ done: 2, planned: 3 })).toBe('2 de 3');
  });
});
