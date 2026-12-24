import { describe, it, expect } from 'vitest';
import {
  formatRestFriendly,
  formatRest,
  formatDuration,
  formatKg,
  matchVariant,
  missedLift,
  previousRun,
  previousSetLabel,
  previousFill,
  bestSetText,
} from './format';

describe('formatRestFriendly', () => {
  it('says seconds under a minute and m:ss from there on', () => {
    expect(formatRestFriendly(-10)).toBe('0 s');
    expect(formatRestFriendly(45)).toBe('45 s');
    expect(formatRestFriendly(60)).toBe('1:00');
    expect(formatRestFriendly(90)).toBe('1:30');
    expect(formatRestFriendly(315)).toBe('5:15');
  });
});

describe('formatRest', () => {
  it('formats MM:SS correctly', () => {
    expect(formatRest(0)).toBe('0:00');
    expect(formatRest(30)).toBe('0:30');
    expect(formatRest(60)).toBe('1:00');
    expect(formatRest(90)).toBe('1:30');
    expect(formatRest(120)).toBe('2:00');
  });
});

describe('formatDuration', () => {
  it('formats duration in mm:ss or hh:mm:ss', () => {
    expect(formatDuration(45000)).toBe('00:45');
    expect(formatDuration(75000)).toBe('01:15');
    expect(formatDuration(3661000)).toBe('1:01:01');
  });
});

describe('formatKg', () => {
  it('formats numbers with kg suffix', () => {
    expect(formatKg(50)).toContain('50');
    expect(formatKg(50)).toContain('kg');
  });
});

describe('matchVariant', () => {
  it('returns true when both variants are undefined or empty', () => {
    expect(matchVariant(undefined, undefined)).toBe(true);
    expect(matchVariant({}, {})).toBe(true);
    expect(matchVariant(undefined, { grip: '', machine: '' })).toBe(true);
    expect(
      matchVariant(
        { grip: null as unknown as string, machine: null as unknown as string },
        undefined,
      ),
    ).toBe(true);
  });

  it('matches regardless of case or surrounding whitespace', () => {
    expect(matchVariant({ grip: '  Prono  ' }, { grip: 'prono' })).toBe(true);
    expect(matchVariant({ machine: 'Hammer Strength' }, { machine: 'hammer strength' })).toBe(true);
  });

  it('matches backend DTO null values against frontend undefined/missing values', () => {
    const backendVariant = { grip: 'neutro', machine: null as unknown as string };
    const frontendVariant = { grip: 'Neutro' };
    expect(matchVariant(backendVariant, frontendVariant)).toBe(true);
  });

  it('returns false when grips or machines differ', () => {
    expect(matchVariant({ grip: 'prono' }, { grip: 'supino' })).toBe(false);
    expect(matchVariant({ machine: 'M1' }, { machine: 'M2' })).toBe(false);
  });
});

describe('previousSetLabel and previousFill with variants', () => {
  const history = [
    {
      id: 'w1',
      name: 'Torso',
      startedAt: 1000,
      finishedAt: 2000,
      exercises: [
        {
          id: 'ex1',
          exerciseId: 'bench-press',
          variant: { grip: 'neutro', machine: null as unknown as string },
          notes: '',
          sets: [
            { id: 's1', type: 'normal' as const, weight: '80', reps: '10', completed: true },
            { id: 's2', type: 'normal' as const, weight: '85', reps: '8', completed: true },
          ],
        },
      ],
    },
  ];

  it('correctly matches previous sets when backend returned null for machine', () => {
    const label = previousSetLabel('bench-press', { grip: 'Neutro' }, 0, history);
    expect(label).toBe('80 × 10');

    const fill = previousFill('bench-press', { grip: 'Neutro' }, 1, history);
    expect(fill).toEqual({ weight: '85', reps: '8' });
  });

  it('returns empty when variant does not match', () => {
    const label = previousSetLabel('bench-press', { grip: 'Prono' }, 0, history);
    expect(label).toBe('');
  });
});

describe('the last time of a set', () => {
  const set = (type: 'warmup' | 'normal', weight: string, reps: string) => ({
    type,
    weight,
    reps,
    completed: true,
  });
  const session = (id: string, sets: ReturnType<typeof set>[]) => ({
    id,
    name: 'Torso',
    startedAt: 1,
    finishedAt: 2,
    exercises: [{ exerciseId: 'press', sets }],
  });
  const warm = [set('warmup', '20', '10'), set('warmup', '40', '8'), set('warmup', '60', '5')];
  const history = [
    session('new', [...warm, set('normal', '82.5', '8'), set('normal', '82.5', '7')]),
    session('old', [...warm, ...Array.from({ length: 3 }, () => set('normal', '80', '8'))]),
  ];
  const both = (index: number, sessions = history, warmup = false) => {
    const { weight, reps } = previousFill('press', undefined, index, sessions, warmup);
    return [
      weight && `${weight} × ${reps}`,
      previousSetLabel('press', undefined, index, sessions, warmup),
    ];
  };

  it('follows the last working set when there were fewer, never a warm-up', () => {
    expect(both(1)).toEqual(['82.5 × 7', '82.5 × 7']);
    expect(both(2)).toEqual(['82.5 × 7', '82.5 × 7']);
  });

  it('takes a warm-up only when no working set was ever done', () => {
    const only = session('warm', warm);
    expect(both(0, [only, ...history])).toEqual(['82.5 × 8', '82.5 × 8']);
    expect(both(0, [only])).toEqual(['20 × 10', '20 × 10']);
  });

  it('gives a warm-up the kilos of a warm-up', () => {
    expect(both(2, history, true)).toEqual(['60 × 5', '60 × 5']);
    expect(both(3, history, true)).toEqual(['60 × 5', '60 × 5']);
    expect(both(0, [session('bare', [set('normal', '80', '8')])], true)).toEqual(['', '']);
  });

  /** «C40×8» a warm-up, «100×5» a working set, «-» in front when it was left without ticking. */
  const day = (text: string) =>
    session(
      text,
      text.split(' ').map((part) => {
        const [, undone, warmup, weight, reps] = /^(-?)(C?)([\d.]*)×(\d*)$/.exec(part)!;
        return { ...set(warmup ? 'warmup' : 'normal', weight, reps), completed: !undone };
      }),
    );

  it.each([
    // Last day first; then what sets 1, 2, 3 and 4 follow.
    ['all done', ['100×5 95×6 90×7', '80×8'], ['100 × 5', '95 × 6', '90 × 7', '90 × 7']],
    ['the last one undone', ['16×10 -16×10', '20×4 20×4'], ['16 × 10', '16 × 10']],
    ['undone and empty', ['16×10 -×', '20×4 20×4'], ['16 × 10', '16 × 10']],
    ['the first one undone', ['-90×5 80×8', '95×4'], ['80 × 8', '80 × 8']],
    ['one missed in the middle', ['80×8 92.5×0 85×6'], ['80 × 8', '80 × 8', '85 × 6']],
    ['kilos without repetitions', ['80×8 92.5×', '92.5×4 92.5×4'], ['80 × 8', '80 × 8']],
    ['never the warm-up that day', ['C8×15 16×10 -×'], ['16 × 10', '16 × 10', '16 × 10']],
    ['never the warm-up, missed', ['C40×8 100×5 110×0'], ['100 × 5', '100 × 5', '100 × 5']],
    ['a day with only warm-ups', ['C40×8 -100×5', '90×5'], ['90 × 5', '90 × 5']],
    ['a day with nothing done', ['-100×5 100×0', '90×5'], ['90 × 5', '90 × 5']],
    ['only warm-ups ever', ['C40×8 C60×5 -100×5'], ['40 × 8', '60 × 5', '60 × 5']],
    ['nothing ever done', ['-100×5', '100×0'], ['', '']],
    ['bodyweight or seconds', ['×60 -×45', '×90 ×90'], ['× 60', '× 60']],
  ])('%s', (_, days, expected) => {
    const past = days.map(day);
    expect(expected.map((_label, i) => both(i, past)[1])).toEqual(expected);
    expect(
      expected.map((_label, i) => {
        const { weight, reps } = previousFill('press', undefined, i, past);
        return reps && `${weight ? `${weight} ` : ''}× ${reps}`;
      }),
    ).toEqual(expected);
  });

  it.each([
    ['one undone', ['C20×10 -C40×8 100×5', 'C30×10 C50×8'], ['20 × 10', '20 × 10']],
    ['the first one undone', ['-C20×10 C40×8 100×5'], ['40 × 8', '40 × 8']],
    ['none done that day', ['-C20×10 100×5', 'C30×10'], ['30 × 10']],
    ['never a working set', ['100×5'], ['', '']],
  ])('warm-ups, %s', (_, days, expected) => {
    expect(expected.map((_label, i) => both(i, days.map(day), true)[1])).toEqual(expected);
  });

  it('does the same with a run', () => {
    const run = (distance: string, duration: string, completed = true) => ({
      ...set('normal', '', ''),
      distance,
      duration,
      completed,
    });
    const past = [
      session('new', [run('5', '25:00'), run('', '', false)]),
      session('old', [run('8', '50:00'), run('8', '50:00')]),
    ];
    expect([0, 1, 2].map((i) => previousRun('press', undefined, i, past))).toEqual([
      '5 km',
      '5 km',
      '5 km',
    ]);
    expect(previousFill('press', undefined, 1, past)).toMatchObject({
      distance: '5',
      duration: '25:00',
    });
  });
});

describe('missedLift', () => {
  it.each([
    [{ weight: '300', reps: '0' }, true],
    [{ weight: '300', reps: null }, true],
    [{ weight: '100', reps: '5' }, false],
    [{ weight: '', reps: '' }, false],
    [{ weight: '20', reps: '', distance: '2' }, false],
    [{ weight: '20', reps: '', duration: '10:00' }, false],
  ])('%j: %s', (set, missed) => {
    expect(missedLift(set)).toBe(missed);
  });
});

describe('bestSetText', () => {
  const set = (weight: string, reps: string, more: object = {}) => ({
    weight,
    reps,
    completed: true,
    ...more,
  });
  const run = (distance: string, duration: string) => set('', '', { distance, duration });
  it.each([
    ['', [set('180', '5'), set('180', '6'), set('180', '5')], '180 kg × 6'],
    ['', [set('200', '5', { type: 'warmup' }), set('100', '3')], '100 kg × 3'],
    [
      '',
      [set('20', '10', { type: 'warmup' }), set('100', '3', { completed: false })],
      '20 kg × 10',
    ],
    ['', [set('100', '0')], null],
    ['', [set('', '8'), set('', '12')], '12 reps'],
    ['s', [set('', '45'), set('', '60')], '60 s'],
    ['s', [set('10', '45'), set('10', '60')], '10 kg × 60 s'],
    ['min', [run('5', '28:00'), run('5', '25:00'), run('3', '12:00')], '5 km · 25:00'],
    ['min', [run('', '20:00'), run('', '30:00')], '30:00'],
    ['min', [run('5', ''), run('5', '25:00')], '5 km · 25:00'],
    ['', [], null],
  ] as const)('unit «%s»: %j is «%s»', (unit, sets, text) => {
    expect(bestSetText([...sets], unit)).toBe(text);
  });
});
