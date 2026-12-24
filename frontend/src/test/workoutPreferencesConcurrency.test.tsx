import { act, renderHook, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import { expect, it, vi } from 'vitest';
import api from '../api/client';
import { useWorkoutPreferencesActions, type WorkoutPreferences } from '../lib/workout/api';
import { useWorkoutStore } from '../lib/workout/store';

vi.mock('../api/client', () => ({ default: { get: vi.fn(), put: vi.fn() } }));
vi.mock('../lib/workout/notifications', () => ({
  scheduleServerRestTimer: vi.fn(),
  cancelServerRestTimer: vi.fn(),
  dismissRestNotifications: vi.fn(),
}));

it('serializes preference writes and combines rapid changes using the latest committed state', async () => {
  const prefs: WorkoutPreferences = {
    globalMachines: [],
    globalGrips: [],
    exerciseAliases: {},
    exerciseVariants: {},
    hiddenEquipments: [],
    exerciseGifs: {},
    restTimers: {},
    restPreset: 90,
  };
  let saved = prefs;
  let release: (() => void) | undefined;
  vi.mocked(api.get).mockImplementation(async () => ({ data: saved }));
  vi.mocked(api.put).mockImplementation(async (_url, body: unknown) => {
    if (vi.mocked(api.put).mock.calls.length === 1)
      await new Promise<void>((resolve) => {
        release = resolve;
      });
    saved = body as WorkoutPreferences;
    return { data: saved };
  });
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={client}>{children}</QueryClientProvider>
  );
  const { result } = renderHook(() => useWorkoutPreferencesActions(), { wrapper });
  await waitFor(() => expect(result.current.prefs).toBeDefined());
  act(() => {
    result.current.addGlobalGrip('Prono');
    result.current.addGlobalMachine('Cable');
  });
  await waitFor(() => expect(api.put).toHaveBeenCalled());
  expect(api.put).toHaveBeenCalledTimes(1);
  await act(async () => {
    release?.();
  });
  await waitFor(() => expect(api.put).toHaveBeenCalledTimes(2));
  expect(saved.globalGrips).toEqual(['Prono']);
  expect(saved.globalMachines).toEqual(['Cable']);
});

it('pins a note, joins it on a merge and says when it could not be kept', async () => {
  let saved: Partial<WorkoutPreferences> = { exerciseNotes: { fly: 'Codos altos' } };
  vi.mocked(api.get).mockImplementation(async () => ({ data: saved }));
  vi.mocked(api.put).mockImplementation(async (_url, body: unknown) => ({
    data: (saved = body as WorkoutPreferences),
  }));
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={client}>{children}</QueryClientProvider>
  );
  const { result } = renderHook(() => useWorkoutPreferencesActions(), { wrapper });
  await waitFor(() => expect(result.current.prefs).toBeDefined());

  expect(await act(() => result.current.pinExerciseNote('press', ' Asiento en 4 '))).toBe(true);
  expect(saved.exerciseNotes).toEqual({ fly: 'Codos altos', press: 'Asiento en 4' });
  await act(() => result.current.movePinnedNote('fly', 'press'));
  expect(saved.exerciseNotes).toEqual({ press: 'Asiento en 4 · Codos altos' });

  // Pinned from another device meanwhile: neither a rest change nor another pin takes it off.
  saved = { ...saved, exerciseNotes: { ...saved.exerciseNotes, row: 'Agarre neutro' } };
  vi.mocked(api.put).mockClear();
  act(() => result.current.setExerciseRestTimerPref('press', 120));
  await waitFor(() => expect(api.put).toHaveBeenCalled());
  expect(vi.mocked(api.put).mock.calls[0][1]).toMatchObject({ exerciseNotes: undefined });
  saved = { exerciseNotes: { press: 'Asiento en 4 · Codos altos', row: 'Agarre neutro' } };
  await act(() => result.current.pinExerciseNote('fly', 'Codos'));
  expect(saved.exerciseNotes).toMatchObject({ row: 'Agarre neutro', fly: 'Codos' });
  await act(() => result.current.unpinExerciseNote('fly'));
  expect(await act(() => result.current.unpinExerciseNote('row'))).toBe('Agarre neutro');

  vi.mocked(api.put).mockRejectedValueOnce(new Error('sin red'));
  expect(await act(() => result.current.unpinExerciseNote('press'))).toBeNull();
  expect(saved.exerciseNotes).toEqual({ press: 'Asiento en 4 · Codos altos' });
});

it('changes only its own over what another device has saved meanwhile', async () => {
  const seen = {
    restPreset: 90,
    hiddenEquipments: [] as string[],
    restTimers: { press: 60 },
    globalGrips: ['Prono'],
    globalMachines: ['Cable'],
    exerciseAliases: { press: 'Banca' },
    exerciseVariants: { press: { grips: ['Prono'] } },
  };
  let saved: Partial<WorkoutPreferences> = seen;
  vi.mocked(api.get).mockImplementation(async () => ({ data: saved }));
  vi.mocked(api.put).mockImplementation(async (_url, body: unknown) => ({
    data: (saved = body as WorkoutPreferences),
  }));
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={client}>{children}</QueryClientProvider>
  );
  const { result } = renderHook(() => useWorkoutPreferencesActions(), { wrapper });
  await waitFor(() => expect(result.current.prefs).toBeDefined());

  // The other device, after this one had read.
  saved = {
    restPreset: 150,
    hiddenEquipments: ['barra', 'banda'],
    restTimers: { press: 60, row: 45 },
    globalGrips: ['Prono', 'Neutro'],
    globalMachines: ['Cable', 'Hammer'],
    exerciseAliases: { press: 'Banca', row: 'Remo' },
    exerciseVariants: { press: { grips: ['Prono'] }, row: { machines: ['Hammer'] } },
  };
  act(() => {
    result.current.toggleHiddenEquipment('polea');
    // Hidden there already: hiding it here too must not bring it back.
    result.current.toggleHiddenEquipment('banda');
    result.current.setExerciseRestTimerPref('press', 120);
    result.current.addGripOption('press', 'Supino');
    result.current.addMachineOption('press', 'Multipower');
    result.current.setExerciseAlias('fly', 'Aperturas');
  });
  await waitFor(() => expect(client.isMutating()).toBe(0));
  await waitFor(() => expect(saved.exerciseAliases).toHaveProperty('fly'));
  expect(saved).toMatchObject({
    restPreset: 150,
    hiddenEquipments: ['barra', 'polea', 'banda'],
    restTimers: { press: 120, row: 45 },
    globalGrips: ['Prono', 'Neutro', 'Supino'],
    globalMachines: ['Cable', 'Hammer', 'Multipower'],
    exerciseAliases: { press: 'Banca', row: 'Remo', fly: 'Aperturas' },
    exerciseVariants: {
      press: { grips: ['Prono', 'Supino'], machines: ['Multipower'] },
      row: { machines: ['Hammer'] },
    },
  });
  // And what came from there is what this device uses from now on.
  await waitFor(() =>
    expect(useWorkoutStore.getState()).toMatchObject({
      restPreset: 150,
      hiddenEquipments: ['barra', 'polea', 'banda'],
    }),
  );

  // Two quick taps on the same switch leave it as it was.
  act(() => {
    result.current.toggleHiddenEquipment('maquina');
    result.current.toggleHiddenEquipment('maquina');
  });
  await waitFor(() => expect(client.isMutating()).toBe(0));
  expect(saved.hiddenEquipments).toEqual(['barra', 'polea', 'banda']);
});
