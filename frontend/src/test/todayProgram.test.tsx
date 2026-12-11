import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

vi.mock('idb-keyval', () => ({
  get: vi.fn().mockResolvedValue(null),
  set: vi.fn().mockResolvedValue(undefined),
  del: vi.fn().mockResolvedValue(undefined),
}));
vi.mock('../lib/workout/notifications', () => ({
  scheduleServerRestTimer: vi.fn(),
  cancelServerRestTimer: vi.fn(),
  dismissRestNotifications: vi.fn(),
}));
vi.mock('../api/client', () => ({
  default: { get: vi.fn(), post: vi.fn(), patch: vi.fn(), delete: vi.fn() },
}));
vi.mock('react-hot-toast', () => ({ default: { success: vi.fn(), error: vi.fn() } }));

import api from '../api/client';
import { TodayProgramCard } from '../components/workout/TodayProgramCard';
import {
  localIsoDate,
  prescriptionText,
  toPrescribedDay,
  type TodayPlan,
} from '../lib/coach/today';
import { backOffKilos, programOrigin, useWorkoutStore } from '../lib/workout/store';
import type { ProgramExercise, SetTarget } from '../lib/coach/coachPrograms';

const mockedApi = vi.mocked(api);

const bench: ProgramExercise = {
  exerciseId: 'bench-press',
  exerciseName: 'Press banca',
  sets: 2,
  repsMin: 6,
  repsMax: 8,
  targetRpe: 8,
  targetRir: null,
  restSeconds: 120,
  loadHint: null,
  supersetGroup: null,
  notes: null,
};

const plan = (overrides: Partial<TodayPlan> = {}): TodayPlan => ({
  assignmentId: 'a1',
  programId: 'p1',
  programName: 'Fuerza',
  coachName: 'Laura',
  startDate: '2026-11-02',
  weeks: 4,
  phase: 'ACTIVE',
  week: 1,
  dayIndex: 4,
  day: { id: 'd1', week: 1, dayIndex: 4, name: 'Torso', notes: null, exercises: [bench] },
  completedWorkoutId: null,
  otherDays: [],
  ...overrides,
});

/** A summary line, whole: it is drawn in pieces so a narrow phone only breaks it between them. */
const line = (text: string) => (_: string, element: Element | null) =>
  !!element?.className.toString().startsWith('today-program-') && element.textContent === text;

function renderCard() {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={queryClient}>
      <TodayProgramCard exerciseName={(id) => id} />
    </QueryClientProvider>,
  );
}

describe('Hoy: programa pautado', () => {
  beforeEach(() => {
    useWorkoutStore.setState({ active: null, restUntil: null });
    mockedApi.get.mockReset();
  });
  afterEach(cleanup);

  it('describes the targets of an exercise in one line', () => {
    expect(prescriptionText(bench)).toBe('6–8 reps · RPE 8 · descanso 2:00');
    expect(
      prescriptionText({ ...bench, repsMin: 10, repsMax: 10, targetRpe: null, restSeconds: 45 }),
    ).toBe('10 reps · descanso 45 s');
  });

  it('asks for the device date and starts the prescribed day preloaded', async () => {
    mockedApi.get.mockResolvedValue({ data: [plan()] });
    renderCard();

    expect(await screen.findByRole('heading', { name: 'Torso' })).toBeTruthy();
    expect(screen.getByText('Hoy · jueves')).toBeTruthy();
    expect(mockedApi.get).toHaveBeenCalledWith('/coaching/today', {
      params: { date: localIsoDate() },
    });
    expect(screen.getByText(/de Laura/)).toBeTruthy();
    expect(screen.getByText('Semana 1 de 4')).toBeTruthy();
    // The card sums each exercise up; the full dose waits in the session.
    expect(screen.getByText(line('2 series de 6–8 @8'))).toBeTruthy();
    expect(screen.getByText(line('Carga a tu elección'))).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: /Empezar entreno pautado/ }));
    const active = useWorkoutStore.getState().active!;
    expect(active.name).toBe('Torso');
    expect(active.programDayId).toBe('d1');
    expect(active.exercises).toHaveLength(1);
    expect(active.exercises[0].sets).toHaveLength(2);
    expect(active.exercises[0].sets[0].reps).toBe('6');
    expect(active.exercises[0].notes).toBe('');
    expect(active.coachExerciseNotes?.[active.exercises[0].id]).toBeUndefined();
    expect(active.coachExerciseProtocols?.[active.exercises[0].id]).toBe('2 × 6–8 · RPE 8');
    expect(active.coachRest?.[active.exercises[0].id]).toBe(120);
    expect(active.coachSetPlan?.[active.exercises[0].sets[0].id]).toEqual({
      weight: '',
      reps: '6',
      repsMax: 8,
      varies: false,
      effort: { kind: 'RPE', value: 8 },
    });
  });

  it('shows a done day and a rest day, and keeps next week out while one is running', async () => {
    mockedApi.get.mockResolvedValue({
      data: [
        plan({ completedWorkoutId: 'w1' }),
        plan({ assignmentId: 'a2', day: null }),
        plan({ assignmentId: 'a3', phase: 'UPCOMING', week: null, dayIndex: null, day: null }),
      ],
    });
    renderCard();

    expect(await screen.findByText(/Ya has registrado el entreno de hoy/)).toBeTruthy();
    expect(screen.getByText('Hoy es día de descanso.')).toBeTruthy();
    expect(screen.queryByText(/Empieza el/)).toBeNull();
    expect(screen.queryByRole('button', { name: /Empezar entreno pautado/ })).toBeNull();
  });

  it('shows only the running week, not the one after it', async () => {
    mockedApi.get.mockResolvedValue({
      data: [
        plan({
          assignmentId: 'future',
          programName: 'Semana próxima',
          phase: 'UPCOMING',
          day: null,
        }),
        plan({ programName: 'Semana actual' }),
      ],
    });
    renderCard();
    await screen.findByText(/Semana actual/);
    const cards = screen.getAllByRole('article');
    expect(cards).toHaveLength(1);
    expect(cards[0].textContent).not.toContain('Semana próxima');
    expect(screen.queryByText(/Empieza el/)).toBeNull();
  });

  it('lets the client move another day of the week to today', async () => {
    const legs = {
      id: 'd2',
      week: 1,
      dayIndex: 2,
      name: 'Pierna',
      notes: null,
      exercises: [bench],
    };
    mockedApi.get.mockResolvedValue({ data: [plan({ day: null, otherDays: [legs] })] });
    renderCard();

    expect(await screen.findByText('Hoy es día de descanso.')).toBeTruthy();
    fireEvent.click(screen.getByText('Hacer otro día de esta semana'));
    fireEvent.click(screen.getByRole('button', { name: 'Empezar Pierna (martes)' }));
    const active = useWorkoutStore.getState().active!;
    expect(active.name).toBe('Pierna');
    expect(active.programDayId).toBe('d2');
  });

  it('sums each exercise up as a lifter writes it', async () => {
    const kg = (amount: number) => ({
      lift: null,
      mode: 'KG' as const,
      unit: 'TOTAL' as const,
      amount,
      increment: null,
      resolvedKg: null,
      referenceKg: null,
      referenceDate: null,
    });
    const set = (reps: number, amount: number, extra: Partial<SetTarget> = {}): SetTarget => ({
      kind: 'WORK',
      reps,
      rpe: null,
      rir: null,
      load: kg(amount),
      ...extra,
    });
    const exercise = (name: string, sets: SetTarget[], notes: string | null = null) => ({
      ...bench,
      exerciseId: name,
      exerciseName: name,
      sets: sets.length,
      notes,
      prescription: { load: null, sets },
    });
    mockedApi.get.mockResolvedValue({
      data: [
        plan({
          day: {
            ...plan().day!,
            exercises: [
              exercise(
                'Banca',
                [
                  set(3, 97.5, { kind: 'TOP', rpe: 8 }),
                  set(5, 85, { kind: 'BACKOFF' }),
                  set(5, 85, { kind: 'BACKOFF' }),
                ],
                'Pausa de 1 s en el pecho.',
              ),
              exercise('Frontal', [
                set(4, 100, { rpe: 7 }),
                set(4, 100, { rpe: 7 }),
                set(4, 105, { rpe: 8 }),
              ]),
              exercise('Remo', [
                set(8, 77.5, { repsMax: 10, rir: 2 }),
                set(8, 77.5, { repsMax: 10, rir: 1 }),
                set(12, 60, { repsMax: 15, rir: 1 }),
              ]),
            ],
          },
        }),
      ],
    });
    renderCard();

    expect(await screen.findByText(line('Top 97,5 kg × 3 @8 · pausa 1 s'))).toBeTruthy();
    expect(screen.getByText(line('+ 2 series de 5 con 85 kg'))).toBeTruthy();
    expect(screen.getByText(line('3 series de 4 · 100 kg @7'))).toBeTruthy();
    expect(screen.getByText(line('La última sube a 105 kg @8'))).toBeTruthy();
    expect(screen.getByText(line('2 series de 8–10 · 77,5 kg · RIR 1–2'))).toBeTruthy();
    expect(screen.getByText(line('Y una última de 12–15 con 60 kg · RIR 1'))).toBeTruthy();
  });

  it('renders nothing without assigned programs', async () => {
    mockedApi.get.mockResolvedValue({ data: [] });
    const { container } = renderCard();
    await vi.waitFor(() => expect(mockedApi.get).toHaveBeenCalled());
    expect(container.textContent).toBe('');
  });

  it('marks the workout as modified when the client changes the prescription', () => {
    useWorkoutStore.getState().startFromProgramDay(toPrescribedDay(plan().day!));
    const store = useWorkoutStore.getState();
    const ex = store.active!.exercises[0];
    store.toggleSet(ex.id, ex.sets[0].id);
    store.toggleSet(ex.id, ex.sets[1].id);
    let record = useWorkoutStore.getState().finishWorkout()!;
    expect(record.programDayId).toBe('d1');
    expect(record.programOrigin).toBe('PRESCRIBED');

    useWorkoutStore.getState().toggleSet(ex.id, ex.sets[1].id);
    record = useWorkoutStore.getState().finishWorkout()!;
    expect(record.programOrigin).toBe('PRESCRIBED_MODIFIED');

    expect(programOrigin([{ exerciseId: 'a', sets: 1 }], [])).toBe('PRESCRIBED_MODIFIED');
  });

  it('fills the back-offs from the top set the athlete lifts, until they type their own', () => {
    const topAndBack: ProgramExercise = {
      ...bench,
      sets: 3,
      prescription: {
        load: null,
        sets: [
          {
            kind: 'TOP',
            reps: 3,
            rpe: 8,
            rir: null,
            load: { mode: 'KG', amount: 140, unit: 'TOTAL' },
          },
          ...[0, 1].map(() => ({
            kind: 'BACKOFF' as const,
            reps: 5,
            rpe: null,
            rir: null,
            load: {
              mode: 'PERCENT_TOP' as const,
              amount: 90,
              unit: 'TOTAL' as const,
              increment: 2.5,
            },
          })),
        ],
      },
    };
    const day = toPrescribedDay(plan({ day: { ...plan().day!, exercises: [topAndBack] } }).day!);
    expect(day.exercises[0].targets![1].label).toContain('top set −10 %');
    useWorkoutStore.getState().startFromProgramDay(day);
    const ex = useWorkoutStore.getState().active!.exercises[0];
    expect(ex.sets.map((s) => s.weight)).toEqual(['140', '125', '125']);

    useWorkoutStore.getState().updateSet(ex.id, ex.sets[0].id, { weight: '150' });
    expect(useWorkoutStore.getState().active!.exercises[0].sets.map((s) => s.weight)).toEqual([
      '150',
      '135',
      '135',
    ]);
    // The athlete's own kilos on a back-off stay when the top set changes again.
    useWorkoutStore.getState().updateSet(ex.id, ex.sets[2].id, { weight: '130' });
    useWorkoutStore.getState().updateSet(ex.id, ex.sets[0].id, { weight: '145' });
    expect(useWorkoutStore.getState().active!.exercises[0].sets.map((s) => s.weight)).toEqual([
      '145',
      '130',
      '130',
    ]);
    expect(backOffKilos('', { percent: 90, increment: 2.5 })).toBe('');
  });

  it('keeps an own workout unlinked', () => {
    useWorkoutStore.getState().startEmpty('Libre');
    expect(useWorkoutStore.getState().active!.programDayId).toBeUndefined();
  });
});
