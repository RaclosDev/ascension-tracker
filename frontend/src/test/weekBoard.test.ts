import { rowsOf, withRows } from '@/lib/coach/prescription';
import { describe, expect, it } from 'vitest';
import {
  MAX_EXERCISES_PER_DAY,
  type Program,
  type ProgramExercise,
} from '@/lib/coach/coachPrograms';
import {
  renameDays,
  restoreDays,
  sendDay,
  sendExercise,
  firstLines,
  kilosDiff,
  weekDiff,
  weekText,
  weekVolume,
} from '@/lib/coach/weekBoard';

const exercise = (exerciseId: string, sets = 3): ProgramExercise => ({
  exerciseId,
  exerciseName: exerciseId,
  sets,
  repsMin: 8,
  repsMax: 10,
  targetRpe: null,
  targetRir: 2,
  restSeconds: 120,
  loadHint: null,
  supersetGroup: null,
  notes: null,
  prescription: { load: { mode: 'KG', amount: 50, unit: 'TOTAL' } } as never,
});

const week = (...days: [number, string, ProgramExercise[]][]): Program => ({
  id: null,
  name: 'Semana',
  notes: null,
  weeks: 1,
  days: days.map(([dayIndex, name, exercises]) => ({
    week: 1,
    dayIndex,
    name,
    notes: null,
    exercises,
  })),
});

const names = (program: Program, dayIndex: number) =>
  program.days.find((day) => day.dayIndex === dayIndex)?.exercises.map((e) => e.exerciseId);

describe('weekBoard', () => {
  const base = week(
    [1, 'Torso', [exercise('press'), exercise('remo')]],
    [3, 'Pierna', [exercise('sentadilla')]],
  );

  it('names a day after its first competition lift and drops the name with the lift', () => {
    const bench = exercise('base-pecho-press-de-pecho-plano-barra');
    const empty = week([1, 'Día 1', []]);
    const added = renameDays(empty, week([1, 'Día 1', [bench]]));
    expect(added.days[0].name).toBe('Press de banca');
    const swapped = renameDays(added, week([1, added.days[0].name, [exercise('curl')]]));
    expect(swapped.days[0].name).toBe('Día 1');
    const own = renameDays(week([1, 'Pesado', [bench]]), week([1, 'Pesado', []]));
    expect(own.days[0].name).toBe('Pesado');
  });

  it('does not compare the kilos of weeks that are still without them', () => {
    const bare = { ...exercise('press'), prescription: null as never };
    const last = week([1, 'Torso', [bare, exercise('remo', 1)]]);
    expect(weekVolume(base, last, () => undefined).tonnageBefore).toBeNull();
  });

  it('copies a day onto a rest day and keeps the original', () => {
    const next = sendDay(base, 1, 5, false, 'replace')!;
    expect(names(next, 5)).toEqual(['press', 'remo']);
    expect(names(next, 1)).toEqual(['press', 'remo']);
    expect(next.days.map((day) => day.dayIndex)).toEqual([1, 3, 5]);
  });

  it('moves a day replacing or merging with the session already there', () => {
    const replaced = sendDay(base, 1, 3, true, 'replace')!;
    expect(replaced.days.map((day) => day.dayIndex)).toEqual([3]);
    expect(names(replaced, 3)).toEqual(['press', 'remo']);
    const merged = sendDay(base, 1, 3, false, 'merge')!;
    expect(names(merged, 3)).toEqual(['sentadilla', 'press', 'remo']);
    expect(merged.days.find((day) => day.dayIndex === 3)?.name).toBe('Pierna');
  });

  it('refuses a merge that would not fit in one day', () => {
    const full = week(
      [1, 'A', [exercise('press')]],
      [2, 'B', Array.from({ length: MAX_EXERCISES_PER_DAY }, (_, i) => exercise(`e${i}`))],
    );
    expect(sendDay(full, 1, 2, false, 'merge')).toBeNull();
    expect(sendExercise(full, 1, 0, 2, false)).toBeNull();
    expect(sendExercise(full, 2, 0, 2, false)).toBeNull();
  });

  it('sends one exercise to another day, creating the session when it was a rest day', () => {
    const moved = sendExercise(base, 1, 0, 4, true)!;
    expect(names(moved, 1)).toEqual(['remo']);
    expect(names(moved, 4)).toEqual(['press']);
    const copied = sendExercise(base, 1, 1, 3, false, 0)!;
    expect(names(copied, 3)).toEqual(['remo', 'sentadilla']);
    expect(names(copied, 1)).toEqual(['press', 'remo']);
  });

  it('reorders or duplicates inside the same day', () => {
    expect(names(sendExercise(base, 1, 0, 1, true, 1)!, 1)).toEqual(['remo', 'press']);
    expect(names(sendExercise(base, 1, 0, 1, false)!, 1)).toEqual(['press', 'press', 'remo']);
    expect(sendExercise(base, 1, 9, 2, true)).toBe(base);
  });

  it('counts work sets per muscle group and flags a jump over last week', () => {
    const muscleOf = (id: string) => (id === 'sentadilla' ? undefined : ('chest' as never));
    const last = week([1, 'Torso', [exercise('press', 4)]]);
    const volume = weekVolume(base, last, muscleOf);
    expect(volume.sets).toBe(9);
    expect(volume.tonnage).toBe(9 * 8 * 50);
    expect(volume.tonnageBefore).toBe(4 * 8 * 50);
    expect(volume.groups[0]).toMatchObject({ sets: 6, before: 4, jump: true });
    expect(volume.groups[1]).toMatchObject({
      id: 'other',
      label: 'Otros',
      sets: 3,
      before: 0,
      jump: false,
    });
    expect(weekVolume(base, null, muscleOf).groups[0].before).toBeNull();
  });

  it('writes the week as text', () => {
    const text = weekText(base, '2026-11-23');
    expect(text).toContain('Semana · semana del 23/11/2026');
    expect(text).toContain('Lunes 23/11 · Torso');
    expect(text).toContain('Miércoles 25/11 · Pierna');
    expect(text).toMatch(/1\. press: .+ · descanso /);
  });

  it('counts supersets, variants and notes as changes, but not a renumbered superset', () => {
    const pair = (group: number | null) =>
      ['press', 'remo'].map((id) => ({ ...exercise(id), supersetGroup: group }));
    const with1 = week([1, 'Torso', pair(1)]).days;
    expect(weekDiff(week([1, 'Torso', pair(null)]).days, with1)).toEqual([
      'press: en superserie',
      'remo: en superserie',
    ]);
    expect(weekDiff(with1, week([1, 'Torso', pair(2)]).days)).toEqual([]);
    expect(
      weekDiff(
        with1,
        week([1, 'Torso', [{ ...pair(1)[0], variantGrip: 'neutro' }, pair(1)[1]]]).days,
      ),
    ).toEqual(['press: otra variante']);
    expect(weekDiff(with1, [{ ...with1[0], notes: 'Con calma' }])).toEqual(['Lunes: otra nota']);
  });

  it('says what each exercise asked for and what it asks for now', () => {
    const next = week(
      [1, 'Torso', [exercise('press', 4), { ...exercise('remo'), restSeconds: 180 }]],
      [5, 'Brazo', [exercise('curl')]],
    );
    const lines = weekDiff(base.days, next.days);
    expect(lines[0]).toBe('press: 3 × 8–10 → 4 × 8–10');
    expect(lines[1]).toMatch(/^remo: descanso .+ → .+/);
    expect(lines.slice(2)).toEqual(['Viernes: sesión nueva', 'Miércoles: sin sesión']);
    expect(weekDiff(base.days, week([1, 'Torso', [exercise('fondos')]]).days)).toEqual([
      'fondos: nuevo',
      'press: quitado',
      'remo: quitado',
      'Miércoles: sin sesión',
    ]);
  });

  it('shows four lines and counts the rest', () => {
    expect(firstLines(['a', 'b', 'c', 'd', 'e'])).toBe('a\nb\nc\nd\ne');
    expect(firstLines(['a', 'b', 'c', 'd', 'e', 'f'])).toBe('a\nb\nc\nd\ny 2 cambios más');
  });

  it('says the kilos another training max moves, over every week given at once', () => {
    const at = (amount: number, resolvedKg?: number, lift = 'squat') =>
      week([
        1,
        'A',
        [
          {
            ...exercise(lift),
            prescription: {
              load: { mode: 'PERCENT_TM', amount, unit: 'TOTAL', lift, resolvedKg },
            } as never,
          },
        ],
      ]).days;
    const maxOf = (lift: string) => (lift === 'squat' ? 150 : null);
    expect(kilosDiff([{ before: at(70, 97.5), after: at(70) }], maxOf)).toEqual([
      'Sentadilla: 97,5 → 105 kg (TM 150)',
    ]);
    expect(
      kilosDiff(
        [
          { before: at(70, 97.5), after: at(70) },
          { before: at(80, 112.5), after: at(80) },
        ],
        maxOf,
      ),
    ).toEqual(['Sentadilla: 97,5–112,5 → 105–120 kg (TM 150)']);
    // Told apart by what is asked: with other repetitions, set by set, or on another day.
    const touched = (dayIndex: number) =>
      at(70).map((day) => ({
        ...day,
        dayIndex,
        exercises: day.exercises.map((e) => withRows(e, [...rowsOf(e), rowsOf(e)[0]])),
      }));
    for (const dayIndex of [1, 4])
      expect(kilosDiff([{ before: at(70, 97.5), after: touched(dayIndex) }], maxOf)).toEqual([
        'Sentadilla: 97,5 → 105 kg (TM 150)',
      ]);
    // The same kilos, another percentage or a lift without a maximum say nothing here.
    for (const [before, after] of [
      [at(70, 105), at(70)],
      [at(70, 97.5), at(75)],
      [at(70, 97.5, 'bench'), at(70, undefined, 'bench')],
      [[], at(70)],
    ])
      expect(kilosDiff([{ before, after }], maxOf)).toEqual([]);
  });
  it('does not count the kilos the server works out as a change', () => {
    const load = { mode: 'PERCENT_TM', amount: 80, unit: 'TOTAL', lift: 'squat' };
    const day = (extra: object) =>
      week([
        1,
        'A',
        [{ ...exercise('squat'), prescription: { load: { ...load, ...extra } } as never }],
      ]).days;
    const resolved = {
      increment: 2.5,
      resolvedKg: 120,
      referenceKg: 150,
      referenceDate: '2026-12-23',
    };
    expect(weekDiff(day({}), day(resolved))).toEqual([]);
    expect(weekDiff(day({}), day({ amount: 85 }))).toEqual(['squat: 80 % → 85 %']);
  });

  it('takes back a move without what was written elsewhere, and not over later edits', () => {
    const moved = sendDay(base, 1, 5, true, 'replace')!;
    const note = (p: Program, day: number) => ({
      ...p,
      days: p.days.map((d) => (d.dayIndex === day ? { ...d, notes: 'Nueva' } : d)),
    });
    const back = restoreDays(note(moved, 3), base, moved, [1, 5])!;
    expect(back.days.map((d) => [d.dayIndex, d.notes])).toEqual([
      [1, null],
      [3, 'Nueva'],
    ]);
    expect(restoreDays(note(moved, 5), base, moved, [1, 5])).toBeNull();
  });
});
