import { describe, it, expect } from 'vitest';
import {
  parseCsvRows,
  parseHevyDate,
  parseSetType,
  inferExerciseMetadata,
  parseHevyCsv,
} from './import';
import { readFileSync } from 'node:fs';
import { HEVY_CATALOG_IDS } from './hevyNames';
import { Exercise } from './types';

describe('parseCsvRows', () => {
  it('parses basic CSV lines correctly', () => {
    const csv = 'title,weight,reps\nBench,100,5\nSquat,140,3';
    const rows = parseCsvRows(csv);
    expect(rows).toEqual([
      ['title', 'weight', 'reps'],
      ['Bench', '100', '5'],
      ['Squat', '140', '3'],
    ]);
  });

  it('handles quotes with commas inside cells', () => {
    const csv = 'title,date,notes\n"Torso, pecho","12 ene 2024, 18:30","Buena sesión, con ganas"';
    const rows = parseCsvRows(csv);
    expect(rows).toEqual([
      ['title', 'date', 'notes'],
      ['Torso, pecho', '12 ene 2024, 18:30', 'Buena sesión, con ganas'],
    ]);
  });

  it('handles escaped quotes inside quoted cells', () => {
    const csv = 'title,description\nBench,"Press con ""pausa"""';
    const rows = parseCsvRows(csv);
    expect(rows).toEqual([
      ['title', 'description'],
      ['Bench', 'Press con "pausa"'],
    ]);
  });

  it('handles CRLF line endings without trailing empty rows', () => {
    const csv = 'a,b\r\n1,2\r\n3,4\r\n\r\n';
    const rows = parseCsvRows(csv);
    expect(rows).toEqual([
      ['a', 'b'],
      ['1', '2'],
      ['3', '4'],
    ]);
  });
});

describe('parseHevyDate', () => {
  it.each([
    '',
    'not a date',
    '12 invented 2024, 18:00',
    '31 feb 2024, 18:00',
    '2024-02-31 18:00:00',
  ])('rejects invalid dates instead of silently assigning today: %s', (value) => {
    expect(() => parseHevyDate(value)).toThrow(/fecha/i);
  });
  it('parses Spanish month formats correctly', () => {
    const ts = parseHevyDate('12 ene 2024, 18:30');
    const d = new Date(ts);
    expect(d.getFullYear()).toBe(2024);
    expect(d.getMonth()).toBe(0); // enero
    expect(d.getDate()).toBe(12);
    expect(d.getHours()).toBe(18);
    expect(d.getMinutes()).toBe(30);
  });

  it('parses English month formats correctly', () => {
    const ts = parseHevyDate('15 Aug 2024, 09:15');
    const d = new Date(ts);
    expect(d.getFullYear()).toBe(2024);
    expect(d.getMonth()).toBe(7); // august
    expect(d.getDate()).toBe(15);
    expect(d.getHours()).toBe(9);
    expect(d.getMinutes()).toBe(15);
  });

  it('parses ISO date string', () => {
    const ts = parseHevyDate('2024-05-20 10:00:00');
    const d = new Date(ts);
    expect(d.getFullYear()).toBe(2024);
    expect(d.getMonth()).toBe(4); // mayo
    expect(d.getDate()).toBe(20);
  });
});

describe('parseSetType', () => {
  it('maps various set type strings', () => {
    expect(parseSetType('warmup')).toBe('warmup');
    expect(parseSetType('WarmUp')).toBe('warmup');
    expect(parseSetType('drop')).toBe('drop');
    expect(parseSetType('dropset')).toBe('drop');
    expect(parseSetType('failure')).toBe('failure');
    expect(parseSetType('normal')).toBe('normal');
    expect(parseSetType('')).toBe('normal');
    expect(parseSetType('unknown')).toBe('normal');
  });
});

describe('inferExerciseMetadata', () => {
  it('infers equipment and muscle based on exercise name', () => {
    expect(inferExerciseMetadata('Press Banca con Barra')).toEqual({
      muscle: 'pecho',
      equipment: 'barra',
    });
    expect(inferExerciseMetadata('Sentadilla Hack Multipower')).toEqual({
      muscle: 'cuadriceps',
      equipment: 'maquina',
    });
    expect(inferExerciseMetadata('Curl de Bíceps en Polea')).toEqual({
      muscle: 'biceps',
      equipment: 'polea',
    });
    expect(inferExerciseMetadata('Elevaciones Laterales Mancuernas')).toEqual({
      muscle: 'hombros',
      equipment: 'mancuernas',
    });
  });
});

describe('parseHevyCsv', () => {
  const sampleCsv = `title,start_time,end_time,description,exercise_title,superset_id,exercise_notes,set_type,weight_kg,reps,distance_km,duration_seconds,rpe
"Push Day","10 ene 2024, 18:00","10 ene 2024, 19:15","Entreno intenso","Bench Press",,"RPE alto",normal,80,10,,,8.5
"Push Day","10 ene 2024, 18:00","10 ene 2024, 19:15","Entreno intenso","Bench Press",,"RPE alto",normal,85,8,,,9
"Push Day","10 ene 2024, 18:00","10 ene 2024, 19:15","Entreno intenso","Sentadilla Hack Especial",1,,normal,100,10,,,
"Leg Day","12 ene 2024, 17:00","12 ene 2024, 18:00","Día de piernas","Sentadilla Hack Especial",,,"warmup",60,12,,,
`;

  it('groups workouts, identifies exercises and creates custom exercises when not found', () => {
    const mockCatalog: Exercise[] = [
      { id: 'bench-press', name: 'Bench Press', muscle: 'pecho', equipment: 'barra' },
    ];
    const existingCustom: Exercise[] = [];
    const result = parseHevyCsv(sampleCsv, mockCatalog, existingCustom);

    expect(result.workouts.length).toBe(2);
    expect(result.workouts[0].name).toBe('Push Day');
    expect(result.workouts[0].exercises.length).toBe(2);
    expect(result.workouts[0].exercises[0].sets.length).toBe(2);
    expect(result.workouts[0].exercises[1].sets.length).toBe(1);

    expect(result.workouts[1].name).toBe('Leg Day');
    expect(result.workouts[1].exercises.length).toBe(1);

    expect(result.totalSets).toBe(4);
    // Bench press should match catalog, while "Sentadilla Hack Especial" creates 1 new custom exercise
    expect(result.newCustomExercises.length).toBe(1);
    expect(result.newCustomExercises[0].name).toBe('Sentadilla Hack Especial');
    expect(result.newCustomExercises[0].muscle).toBe('cuadriceps');
    expect(result.newCustomExercises[0].equipment).toBe('maquina');
  });

  it('throws error if header is invalid', () => {
    expect(() => parseHevyCsv('colA,colB\n1,2')).toThrow(/Formato CSV de Hevy no reconocido/);
  });

  it('keeps titles and notes as they were written: they are shown as text and never go to a spreadsheet', () => {
    const maliciousCsv = `
"title","start_time","end_time","description","exercise_title","superset_id","exercise_notes","set_type","weight_kg","reps","distance_km","duration_seconds","rpe"
"=CMD|'/C calc'!A1","10 ene 2024, 10:00","10 ene 2024, 11:00","+2+5+cmd","Bench Press",,"@dangerous_notes","normal",100,5,,,
`;
    const result = parseHevyCsv(
      maliciousCsv,
      [{ id: 'bench-press', name: 'Bench Press', muscle: 'pecho', equipment: 'barra' }],
      [],
    );
    expect(result.workouts.length).toBe(1);
    expect(result.workouts[0]?.name).toBe("=CMD|'/C calc'!A1");
    expect(result.workouts[0]?.notes).toBe('+2+5+cmd');
    expect(result.workouts[0]?.exercises[0]?.notes).toBe('@dangerous_notes');
  });
});

describe('a file of Hevy', () => {
  const read = (file: string): Exercise[] =>
    JSON.parse(readFileSync(`public/${file}`, 'utf8')) as Exercise[];
  const base = read('exercises-base.json');
  const catalog = read('exercises.json');
  const header =
    'title,start_time,end_time,description,exercise_title,superset_id,exercise_notes,set_type,weight_kg,reps,distance_km,duration_seconds,rpe';
  const file = (rows: string[], head = header) =>
    parseHevyCsv(
      [head, ...rows.map((row) => `"Día","12 dic 2025, 18:30","12 dic 2025, 19:32",,${row}`)].join(
        '\n',
      ),
      catalog,
      [],
      base,
    );
  const only = (row: string, head?: string) => {
    const parsed = file([row], head);
    return { ...parsed.workouts[0].exercises[0], created: parsed.newCustomExercises, parsed };
  };

  it('points every known name to an exercise that is offered', () => {
    const offered = new Set(
      [...base, ...catalog].filter((ex) => !ex.hidden && !ex.duplicateOf).map((ex) => ex.id),
    );
    expect(HEVY_CATALOG_IDS.filter((id) => !offered.has(id))).toEqual([]);
  });

  it.each([
    ['Bench Press (Barbell)', 'base-pecho-press-de-pecho-plano-barra'],
    ['Press de Banca (Barra)', 'base-pecho-press-de-pecho-plano-barra'],
    ['Extensión de Pierna (Máquina)', 'base-cuadriceps-extensiones-de-cuadriceps-maquina'],
    ['Curl de Bíceps (Mancuernas)', 'base-biceps-curl-de-biceps-mancuernas'],
  ])('finds «%s» in the catalogue', (name, id) => {
    const exercise = only(`"${name}",,,normal,82.5,8,,,8.5`);
    expect(exercise.exerciseId).toBe(id);
    expect(exercise.created).toEqual([]);
    expect(exercise.sets[0]).toMatchObject({ weight: '82.5', reps: '8', duration: '', rpe: '8.5' });
  });

  it('writes the time as the app does: a clock for cardio, seconds for what is held', () => {
    expect(only('Running,,,normal,,,5.2,2100,')).toMatchObject({
      exerciseId: 'ex-0685',
      sets: [{ distance: '5.2', duration: '35:00', reps: '' }],
    });
    expect(only('Plancha,,,normal,,,,95,')).toMatchObject({
      exerciseId: 'base-abdominales-plancha-peso-corporal',
      sets: [{ reps: '95', duration: '' }],
    });
    expect(only('Dead Hang,,,normal,,,,45,')).toMatchObject({
      sets: [{ reps: '45', duration: '' }],
      created: [{ measure: 'SECONDS' }],
    });
  });

  it('keeps a lift missed with 0 repetitions apart from one left empty', () => {
    const reps = (row: string) => only(row).sets[0].reps;
    expect(reps('Squat (Barbell),,,normal,300,0,,,')).toBe('0');
    expect(reps('Squat (Barbell),,,normal,300,,,,')).toBe('');
    expect(reps('Plancha,,,normal,,0,,45,')).toBe('45');
  });

  it('keeps the repetitions of one the catalogue counts in minutes', () => {
    expect(only('Burpee,,,normal,,20,,,')).toMatchObject({
      sets: [{ reps: '20' }],
      created: [{ name: 'Burpee', measure: 'REPS' }],
    });
  });

  it('does not make up the muscle of one it does not know', () => {
    expect(only('Turkish Get Up Special,,,normal,16,5,,,').created[0].muscle).toBeNull();
  });

  it('turns pounds and miles into kilos and kilometres', () => {
    const imperial = header.replace('weight_kg', 'weight_lbs').replace('km', 'miles');
    expect(only('Bench Press (Barbell),,,normal,225,5,,,', imperial).sets[0].weight).toBe('102.06');
    expect(only('Running,,,normal,,,3.1,1800,', imperial).sets[0].distance).toBe('4.99');
  });

  it('reads the unit each row brings when the file has both columns', () => {
    const both = `${header},weight_lbs,distance_miles`;
    const parsed = file(
      [
        'Bench Press (Barbell),,,normal,80,5,,,,,',
        'Bench Press (Barbell),,,normal,,5,,,,100,',
        'Running,,,normal,,,,1800,,,3.1',
      ],
      both,
    );
    expect(parsed.workouts[0].exercises[0].sets.map((set) => set.weight)).toEqual(['80', '45.36']);
    expect(parsed.workouts[0].exercises[1].sets[0].distance).toBe('4.99');
  });

  it.each([
    ['with an inch mark inside a cell', 'Box Jump 24" (alto),,,normal,,5,,,'],
    [
      'with quotes, commas and line breaks in the notes',
      'Raro,,"Dijo ""más"",\ny otra",normal,,5,,,',
    ],
  ])('keeps every row %s', (_, row) => {
    const parsed = file([row, 'Bench Press (Barbell),,,normal,80,8,,,', 'Plancha,,,normal,,,,60,']);
    expect(parsed.totalSets).toBe(3);
    expect(parsed.workouts[0].exercises).toHaveLength(3);
  });

  it.each([
    ['inside a quoted cell', 'Plancha,,"Notas sin'],
    ['before its last cells', 'Plancha,,,normal,8'],
  ])('refuses a file cut short %s, instead of saving half a workout', (_, row) => {
    expect(() => file(['Bench Press (Barbell),,,normal,80,8,,,', row])).toThrow(/cortado/);
  });

  it('reads the mark some programs put at the start, and CRLF', () => {
    const row = '"Día","12 dic 2025, 18:30","12 dic 2025, 19:32",,Plancha,,,normal,,,,60,';
    expect(parseHevyCsv(`\uFEFF${header}\r\n${row}\r\n`, catalog, [], base).totalSets).toBe(1);
  });

  it.each([
    ['', /vacío/],
    [header, /vacío/],
    [`${header.replaceAll(',', ';')}\na;b;c`, /no reconocido/],
    [`${header}\n"Día","12 mai 2025, 18:30",,,Plancha,,,normal,,,,60,`, /Fecha/],
  ])('says what is wrong with a file it cannot read', (text, reason) => {
    expect(() => parseHevyCsv(text, catalog, [], base)).toThrow(reason);
  });

  it('counts every set of a long history once, also across a change of hour', () => {
    const months = ['ene', 'mar', 'oct', 'dic'];
    const rows = Array.from(
      { length: 4000 },
      (_, i) =>
        `"Día","${(i % 28) + 1} ${months[Math.floor(i / 28) % 4]} ${1990 + Math.floor(i / 112)}, 02:30","${(i % 28) + 1} ${months[Math.floor(i / 28) % 4]} ${1990 + Math.floor(i / 112)}, 04:30",,Bench Press (Barbell),,,normal,80,8,,,`,
    );
    const parsed = parseHevyCsv([header, ...rows].join('\n'), catalog, [], base);
    expect(parsed.workouts).toHaveLength(4000);
    expect(parsed.totalSets).toBe(4000);
  });

  it('says when the file has no weights', () => {
    const without = header.replace('weight_kg', 'other');
    expect(only('Plancha,,,normal,,,,95,', without).parsed.withoutWeights).toBe(true);
    expect(only('Plancha,,,normal,,,,95,').parsed.withoutWeights).toBe(false);
  });
});
