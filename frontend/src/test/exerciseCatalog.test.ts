import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { searchExercises } from '@/lib/workout/exerciseSearch';
import { EQUIPMENT_OPTIONS } from '@/lib/workout/equipmentOptions';
import { MUSCLE_LABEL, type Exercise } from '@/lib/workout/types';

const PUBLIC = path.resolve(process.cwd(), 'public');
const read = (file: string): Exercise[] =>
  JSON.parse(readFileSync(path.join(PUBLIC, file), 'utf8'));
const base = read('exercises-base.json');
const catalog = read('exercises.json');
const all = [...base, ...catalog];
const listed = all.filter((ex) => !ex.hidden && !ex.duplicateOf);

const failing = (list: Exercise[], ok: (ex: Exercise) => boolean) =>
  list.filter((ex) => !ok(ex)).map((ex) => `${ex.id} ${ex.name}`);

describe('exercise catalogue', () => {
  it('has unique ids and known muscles and equipment', () => {
    expect(new Set(all.map((ex) => ex.id)).size).toBe(all.length);
    expect(failing(all, (ex) => ex.muscle in MUSCLE_LABEL)).toEqual([]);
    const equipment = new Set<string>(EQUIPMENT_OPTIONS.map((option) => option.id));
    expect(failing(all, (ex) => equipment.has(ex.equipment))).toEqual([]);
  });

  it('rates known muscles from 1 to 10, the main one at the top', () => {
    expect(
      failing(all, (ex) => {
        const rated = Object.entries(ex.synergists ?? {});
        return (
          rated.length > 0 &&
          rated.every(([muscle, n]) => muscle in MUSCLE_LABEL && n >= 1 && n <= 10) &&
          ex.synergists?.[ex.muscle] === Math.max(...rated.map(([, n]) => n))
        );
      }),
    ).toEqual([]);
  });

  it('gives every exercise a picture that exists', () => {
    expect(
      failing(all, ({ gifUrl }) =>
        gifUrl?.startsWith('/')
          ? existsSync(path.join(PUBLIC, gifUrl))
          : !!gifUrl?.startsWith('https://raw.githubusercontent.com/'),
      ),
    ).toEqual([]);
  });

  it('names every listed exercise once and in more than one way', () => {
    const names = listed.map((ex) => ex.name.toLowerCase());
    expect(names.filter((name, i) => names.indexOf(name) !== i)).toEqual([]);
    expect(failing(listed, (ex) => (ex.searchTerms?.length ?? 0) > 0)).toEqual([]);
  });

  it.each([
    ['press banca', 'Press de Banca con Barra'],
    ['lagartijas', 'Flexiones'],
    ['hip trust', 'Hip Thrust con Barra'],
    ['bulgara', 'Sentadilla Búlgara con Mancuernas'],
    ['desplantes caminando', 'Zancadas Caminando'],
    ['peso muerto rumano', 'Peso Muerto Rumano con Barra'],
    ['pantorrillas', 'Elevación de Gemelos de Pie en Máquina'],
    ['trx row', 'Remo Invertido con TRX'],
    ['caminadora', 'Correr en Cinta'],
    ['rompecraneos', 'Rompecráneos con Barra'],
    ['goblet', 'Sentadilla Copa (Goblet) con Mancuernas'],
    ['farmer walk', 'Paseo del Granjero'],
    ['pecho a barra', 'Dominada Pecho a Barra'],
    ['abductores', 'Abductores en Máquina'],
    ['face pull', 'Face Pull en Polea'],
    ['jalon al pecho', 'Jalón al Pecho en Polea'],
  ])('finds «%s»', (query, name) => {
    expect(
      searchExercises(all, query)
        .slice(0, 3)
        .map((ex) => ex.name),
    ).toContain(name);
  });
});
