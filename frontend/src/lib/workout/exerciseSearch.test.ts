import { describe, expect, it } from 'vitest';
import { isListed, scoreExercise, searchExercises } from './exerciseSearch';
import type { Exercise } from './types';

const ex = (id: string, name: string, extra: Partial<Exercise> = {}): Exercise => ({
  id,
  name,
  muscle: 'pecho',
  equipment: 'barra',
  ...extra,
});

const catalog: Exercise[] = [
  ex('bench', 'Press de Banca con Barra', { searchTerms: ['bench press', 'banca'] }),
  ex('incline', 'Press Inclinado con Barra'),
  ex('face', 'Face Pull en Polea', {
    muscle: 'hombros',
    equipment: 'polea',
    nameEn: 'Cable standing rear delt row (with rope)',
    searchTerms: ['face pull', 'jalon a la cara'],
  }),
  ex('supine', 'Dominadas Supinas', { muscle: 'dorsales', equipment: 'peso corporal' }),
  ex('handstand', 'Pino', { muscle: 'triceps', equipment: 'peso corporal' }),
  ex('lunge', 'Zancadas con Mancuernas', { muscle: 'cuadriceps', equipment: 'mancuernas' }),
  ex('band-curl', 'Curl de Bíceps con Banda', { muscle: 'biceps', equipment: 'banda' }),
  ex('rare', 'Barbell guillotine bench press', { hidden: true }),
  ex('copy', 'Barbell bench press', { hidden: true, duplicateOf: 'bench' }),
];

const names = (query: string) => searchExercises(catalog, query).map((e) => e.id);

describe('searchExercises', () => {
  it('lists only common exercises before anything is typed', () => {
    expect(names('')).not.toContain('rare');
    expect(names('')).not.toContain('copy');
    expect(isListed(catalog[0])).toBe(true);
  });

  it('finds exercises by synonym, English name and typos', () => {
    expect(names('face pull')[0]).toBe('face');
    expect(names('facepool')[0]).toBe('face');
    expect(names('rear delt row')[0]).toBe('face');
    expect(names('bench press')[0]).toBe('bench');
  });

  it('puts the exact name first and never offers duplicates', () => {
    expect(names('banca')[0]).toBe('bench');
    expect(names('barbell bench press')).not.toContain('copy');
  });

  it('shows rare entries only when their name is searched', () => {
    expect(names('guillotine')).toEqual(['rare']);
    expect(names('pecho')).not.toContain('rare');
  });

  it('matches whole word starts, not letters inside a word', () => {
    expect(names('pino')).toEqual(['handstand']);
  });

  it('understands regional words and extra words it does not know', () => {
    expect(names('estocadas')[0]).toBe('lunge');
    expect(names('press banca con pausa')[0]).toBe('bench');
  });

  it('never reads an equipment word as a typo', () => {
    expect(names('banda')).toEqual(['band-curl']);
  });

  it('answers a muscle with its exercises, the usual ones first', () => {
    const list: Exercise[] = [
      ex('pulldown', 'Jalón al Pecho en Polea', { muscle: 'dorsales', equipment: 'polea' }),
      ex('fly', 'Aperturas con Mancuernas', { equipment: 'mancuernas' }),
      ex('bench', 'Press de Banca con Barra', { rank: 1 }),
      ex('stretch', 'Estiramiento de Pecho'),
      ex('rare', 'Chest dip', { hidden: true }),
    ];
    expect(searchExercises(list, 'pecho').map((e) => e.id)).toEqual(['bench', 'fly', 'stretch']);
    expect(searchExercises(list, 'chest').map((e) => e.id)).toEqual(['bench', 'fly', 'stretch']);
  });

  it('keeps the exercise when only the technique is not in its name', () => {
    expect(names('banca excentrica')[0]).toBe('bench');
  });

  it('shows nothing rather than half matches', () => {
    expect(names('viking press')).toEqual([]);
  });

  it('scores a missing match as zero', () => {
    expect(scoreExercise(catalog[0], 'sentadilla')).toBe(0);
  });
});
