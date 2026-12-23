import { undoNotice } from '../undoNotice';
import { useMemo, useEffect } from 'react';
import {
  queryOptions,
  useQuery,
  useMutation,
  useQueryClient,
  infiniteQueryOptions,
  keepPreviousData,
  useInfiniteQuery,
  useIsMutating,
  useMutationState,
  type InfiniteData,
  type QueryClient,
  type QueryKey,
} from '@tanstack/react-query';
import api from '@/api/client';
import { CompletedWorkout, RecentWorkout, Template, Exercise } from './types';
import { invalidateDiary } from '../nutrition/invalidateDiary';
import { useWorkoutStore } from './store';
import { getWorkoutAccountRevision } from './accountIdentity';
import {
  postWorkout,
  sendPendingExercises,
  serverExerciseIds,
  refusal,
  withServerIds,
  workoutRefused,
} from './outbox';

export { refusal, workoutRefused };
import toast from 'react-hot-toast';

/** Nothing to show and nothing on its way: it is not the same as having no workouts. */
export const isUnavailable = (query: { data: unknown; isError: boolean; fetchStatus: string }) =>
  query.data === undefined && (query.isError || query.fetchStatus === 'paused');

export const workoutHistoryQuery = infiniteQueryOptions({
  queryKey: ['workoutHistory'],
  initialPageParam: 0,
  queryFn: async ({ pageParam = 0, signal }) => {
    const { data } = await api.get(`/workouts?page=${pageParam}&size=10`, { signal });
    return data;
  },
  getNextPageParam: (lastPage) => {
    if (lastPage.number + 1 < lastPage.totalPages) {
      return lastPage.number + 1;
    }
    return undefined;
  },
});
/** The whole history, or what is looked for in it; `exerciseIds` are the exercises the text names. */
export const useWorkoutHistory = (search?: { text: string; exerciseIds: string[] }) => {
  const all = useInfiniteQuery({ ...workoutHistoryQuery, enabled: !search });
  const found = useInfiniteQuery({
    queryKey: ['workoutHistory', 'search', search?.text, search?.exerciseIds] as const,
    enabled: !!search,
    initialPageParam: 0,
    queryFn: async ({ pageParam, signal }) => {
      const params = new URLSearchParams({ q: search!.text, page: String(pageParam) });
      for (const id of search!.exerciseIds) params.append('exercise', id);
      return (await api.get(`/workouts/search?${params}`, { signal })).data;
    },
    getNextPageParam: workoutHistoryQuery.getNextPageParam,
    placeholderData: keepPreviousData,
  });
  return search ? found : all;
};

/** Every exercise ever done, asked for once something is looked for in the history. */
export const useDoneExercises = (enabled: boolean) =>
  useQuery({
    queryKey: ['doneExercises'],
    queryFn: async ({ signal }) =>
      (await api.get<string[]>('/workouts/done-exercises', { signal })).data,
    enabled,
  });

export const recentWorkoutsQuery = queryOptions<RecentWorkout[], Error>({
  queryKey: ['recentWorkouts'],
  queryFn: async ({ signal }): Promise<RecentWorkout[]> => {
    const since = Date.now() - 365 * 24 * 60 * 60 * 1000; // the longest any screen shows; the server caps it
    const { data } = await api.get<RecentWorkout[]>(`/workouts/recent?since=${since}`, { signal });
    return data;
  },
});

export const useRecentWorkouts = (days: number = 60) => {
  const q = useQuery(recentWorkoutsQuery);

  const data = useMemo(() => {
    if (!q.data) return undefined;
    const since = Date.now() - days * 24 * 60 * 60 * 1000;
    return q.data.filter((w: RecentWorkout) => (w.startedAt ?? 0) >= since);
  }, [q.data, days]);

  return { ...q, data };
};

/** One workout, for when it is not among those the history has loaded. */
export const useWorkout = (id: string | null) =>
  useQuery({
    queryKey: ['workout', id],
    enabled: !!id,
    staleTime: 0,
    queryFn: async ({ signal }) =>
      (await api.get<CompletedWorkout>(`/workouts/${id}`, { signal })).data,
  }).data;

/** The longest span the server returns: records and hints all compare against the same year. */
export const RECORD_DAYS = 365;

const SAVE_WORKOUT_KEY = ['saveWorkout'];
const DELETE_WORKOUT_KEY = ['deleteWorkout'];
const TEMPLATES_KEY = ['workoutTemplates'];
const CUSTOM_EXERCISES_KEY = ['customExercises'];
const DELETE_TEMPLATE_KEY = ['deleteTemplate'];
const DELETE_EXERCISE_KEY = ['deleteCustomExercise'];
const PREFERENCES_KEY = ['saveWorkoutPreferences'];

/** An exercise created mid-session goes before the workout that uses it. */
const WORKOUT_WRITES = { id: 'workout-writes' };

/** The workout was changed on another device since it was opened here (409 from the server). */
export function workoutChangedElsewhere(error: unknown): boolean {
  const response = (error as { response?: { status?: number; data?: { code?: string } } } | null)
    ?.response;
  return response?.status === 409 && response.data?.code === 'WORKOUT_CHANGED';
}

type SaveResult = { queued: true } | { queued: false; saved: CompletedWorkout };

/**
 * Saving lives here, not in the screen that asked for it: the user may leave the screen (or come back to
 * it) before the server answers. A finished workout that does not get through is queued on the device
 * (outbox.ts) and the session closes all the same; an edit that does not get through stays open.
 */
export const useSaveWorkout = () => {
  const queryClient = useQueryClient();
  const mutation = useMutation({
    mutationKey: SAVE_WORKOUT_KEY,
    scope: WORKOUT_WRITES,
    onMutate: () => ({ active: useWorkoutStore.getState().active }),
    meta: { ownNotice: true },
    mutationFn: async (record: CompletedWorkout): Promise<SaveResult> => {
      const revision = getWorkoutAccountRevision();
      const workout = { ...record, exercises: withServerIds(record.exercises) };
      // If it's an existing workout with a valid id, use PUT
      if (workout.id && !workout.id.startsWith('temp') && workout.id.trim() !== '') {
        const { data } = await api.put<CompletedWorkout>(`/workouts/${workout.id}`, workout);
        return { queued: false, saved: data };
      }
      const usesPending = () => {
        const pending = useWorkoutStore.getState().pendingExercises;
        return workout.exercises.some((ex) => pending.some((p) => p.id === ex.exerciseId));
      };
      try {
        if (usesPending()) {
          await sendPendingExercises(() => revision !== getWorkoutAccountRevision());
          void queryClient.invalidateQueries({ queryKey: CUSTOM_EXERCISES_KEY });
          workout.exercises = withServerIds(workout.exercises);
          if (usesPending()) return { queued: true };
        }
        return { queued: false, saved: await postWorkout(workout) };
      } catch (error) {
        if (workoutRefused(error) || revision !== getWorkoutAccountRevision()) throw error;
        return { queued: true };
      }
    },
    onSuccess: (result, record, { active: saved }) => {
      const workout = { ...record, exercises: withServerIds(record.exercises) };
      const store = useWorkoutStore.getState();
      const active = store.active;
      if (
        active &&
        saved &&
        active.startedAt === saved.startedAt &&
        active.editingId === saved.editingId
      ) {
        // Sets added while the save waited for the network are not in what was sent: the session stays
        // open as an edit of the saved workout, so they are neither lost nor saved as a second one.
        const changed =
          JSON.stringify(withServerIds(active.exercises)) !==
            JSON.stringify(withServerIds(saved.exercises)) ||
          ![saved.name, workout.name].includes(active.name) ||
          ![saved.notes ?? '', workout.notes ?? ''].includes(active.notes ?? '');
        if (changed && result.queued) {
          // Nothing has been saved yet: the session goes on, with everything in it.
          toast.error('Sin conexión: el entreno sigue abierto con tus cambios.');
          return;
        }
        if (changed && !result.queued && result.saved?.id) {
          store.continueAsEdit({
            id: result.saved.id,
            startedAt: workout.startedAt,
            finishedAt: workout.finishedAt,
            version: result.saved.version ?? undefined,
          });
          toast('Has cambiado el entreno mientras se guardaba. Guarda también esos cambios.');
        } else {
          if (result.queued) store.queueWorkout(workout);
          store.clearActiveWorkout();
        }
      } else if (result.queued) store.queueWorkout(workout);
      if (result.queued) {
        // The list of pending workouts says it and stays: a notice over it said the same twice.
        return;
      }
      queryClient.invalidateQueries({ queryKey: ['workoutHistory'] });
      queryClient.invalidateQueries({ queryKey: ['recentWorkouts'] });
      // Home offers the prescribed session until this refresh says it is done, and the day's food
      // targets are now those of a training day.
      void invalidateDiary(queryClient);
      toast.success('Entrenamiento guardado');
    },
    onError: (error, workout) => {
      toast.error(
        workoutChangedElsewhere(error)
          ? 'Este entreno se ha cambiado en otro dispositivo.'
          : workoutRefused(error)
            ? `El servidor no ha aceptado el entrenamiento. ${refusal(error)}`
            : workout.id
              ? 'No se han podido guardar los cambios. Siguen aquí: inténtalo de nuevo con conexión.'
              : 'Error al guardar entrenamiento',
      );
    },
  });
  // A save started by another mounting of the screen still counts: it must not be sent twice.
  const saving = useIsMutating({ mutationKey: SAVE_WORKOUT_KEY }) > 0;
  return { ...mutation, isPending: mutation.isPending || saving };
};

type HistoryPage = { content: CompletedWorkout[]; number: number; totalPages: number };

/**
 * Borrar es optimista: el entreno sale del historial y de los recientes al momento. Si el servidor
 * falla, vuelve donde estaba y se avisa. Un segundo borrado del mismo entreno no sale mientras tanto.
 */
export const useDeleteWorkout = () => {
  const queryClient = useQueryClient();
  const refresh = () => {
    queryClient.invalidateQueries({ queryKey: ['workoutHistory'] });
    queryClient.invalidateQueries({ queryKey: ['recentWorkouts'] });
    void invalidateDiary(queryClient);
  };
  const mutation = useMutation<
    CompletedWorkout | null,
    Error,
    string,
    {
      history: [QueryKey, InfiniteData<HistoryPage> | undefined][];
      recent?: CompletedWorkout[];
    }
  >({
    mutationKey: DELETE_WORKOUT_KEY,
    mutationFn: async (id) => {
      // Whole, to put it back if it was a slip; without it, it is deleted all the same.
      const whole = await api
        .get<CompletedWorkout>(`/workouts/${id}`)
        .then(({ data }) => data)
        .catch(() => null);
      await api.delete(`/workouts/${id}`);
      return whole;
    },
    onMutate: async (id) => {
      await Promise.all([
        queryClient.cancelQueries({ queryKey: ['workoutHistory'] }),
        queryClient.cancelQueries({ queryKey: ['recentWorkouts'] }),
      ]);
      // The list and whatever was looked for in it.
      const history = queryClient.getQueriesData<InfiniteData<HistoryPage>>({
        queryKey: ['workoutHistory'],
      });
      const recent = queryClient.getQueryData<CompletedWorkout[]>(['recentWorkouts']);
      queryClient.setQueriesData<InfiniteData<HistoryPage>>(
        { queryKey: ['workoutHistory'] },
        (list) =>
          list && {
            ...list,
            pages: list.pages.map((page) => ({
              ...page,
              content: page.content.filter((w) => w.id !== id),
            })),
          },
      );
      if (recent)
        queryClient.setQueryData<CompletedWorkout[]>(
          ['recentWorkouts'],
          recent.filter((w) => w.id !== id),
        );
      return { history, recent };
    },
    onError: (_error, _id, context) => {
      for (const [key, list] of context?.history ?? []) queryClient.setQueryData(key, list);
      if (context?.recent) queryClient.setQueryData(['recentWorkouts'], context.recent);
      toast.error('No se pudo borrar el entrenamiento. Sigue en tu historial.');
    },
    onSuccess: (whole) => {
      if (!whole) toast.success('Entrenamiento eliminado');
      else
        undoNotice('Entrenamiento eliminado', async () => {
          await api.post('/workouts', whole);
          refresh();
        });
    },
    onSettled: refresh,
  });
  const pendingIds = useMutationState({
    filters: { mutationKey: DELETE_WORKOUT_KEY, status: 'pending' },
    select: (item) => item.state.variables as string | undefined,
  });
  const mutate = (id: string) => {
    if (pendingIds.includes(id)) return;
    mutation.mutate(id);
  };
  return { ...mutation, mutate };
};

export const useWorkoutTemplates = () => {
  return useQuery<Template[], Error>({
    queryKey: TEMPLATES_KEY,
    queryFn: async ({ signal }): Promise<Template[]> => {
      const { data } = await api.get('/workouts/templates', { signal });
      return data.map(
        (dto: {
          id: string;
          name: string;
          exercises?: { exerciseId: string; variant?: { grip?: string; machine?: string } }[];
          exerciseIds?: string[];
        }) => ({
          ...dto,
          exercises:
            dto.exercises ||
            (dto.exerciseIds ? dto.exerciseIds.map((id: string) => ({ exerciseId: id })) : []),
        }),
      );
    },
  });
};

/**
 * Cambio optimista sobre una lista en caché: se ve al momento, vuelve atrás con aviso si el servidor
 * falla y al final se confirma con el servidor.
 */
function optimisticList<T, V>(
  queryClient: QueryClient,
  queryKey: QueryKey,
  apply: (list: T[], vars: V) => T[],
  failMessage: string,
) {
  return {
    onMutate: async (vars: V) => {
      await queryClient.cancelQueries({ queryKey });
      const previous = queryClient.getQueryData<T[]>(queryKey);
      if (previous) queryClient.setQueryData<T[]>(queryKey, apply(previous, vars));
      return { previous };
    },
    onError: (_error: Error, _vars: V, context: { previous?: T[] } | undefined) => {
      if (context?.previous) queryClient.setQueryData(queryKey, context.previous);
      toast.error(failMessage);
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey }),
  };
}

const upsert = <T extends { id?: string }>(list: T[], item: T) =>
  list.some((x) => x.id === item.id)
    ? list.map((x) => (x.id === item.id ? item : x))
    : [...list, item];

/** Un borrado por elemento: el segundo toque sobre el mismo, mientras el primero va, no sale. */
function useDeleteOnce(mutationKey: QueryKey, mutation: { mutate: (id: string) => void }) {
  const pending = useMutationState({
    filters: { mutationKey, status: 'pending' },
    select: (item) => item.state.variables as string | undefined,
  });
  return (id: string) => {
    if (!pending.includes(id)) mutation.mutate(id);
  };
}

/** `existing`: a template already in the account, changed in its place instead of added. */
export type TemplateDraft = Template & { existing?: boolean };

export const useSaveTemplate = () => {
  const queryClient = useQueryClient();
  return useMutation({
    // After an exercise just created for it, whose real id only the server knows.
    scope: WORKOUT_WRITES,
    mutationFn: async ({ existing, ...template }: TemplateDraft) => {
      const body = { ...template, exercises: withServerIds(template.exercises) };
      const { data } = existing
        ? await api.put<Template>(`/workouts/templates/${template.id}`, body)
        : await api.post<Template>('/workouts/templates', body);
      return data;
    },
    ...optimisticList<Template, TemplateDraft>(
      queryClient,
      TEMPLATES_KEY,
      upsert,
      'No se pudo guardar la plantilla. Inténtalo de nuevo.',
    ),
    onSuccess: () => {
      toast.success('Plantilla guardada');
    },
  });
};

export const useDeleteTemplate = () => {
  const queryClient = useQueryClient();
  const mutation = useMutation({
    mutationKey: DELETE_TEMPLATE_KEY,
    mutationFn: async (id: string) => {
      await api.delete(`/workouts/templates/${id}`);
    },
    ...optimisticList<Template, string>(
      queryClient,
      TEMPLATES_KEY,
      (list, id) => list.filter((t) => t.id !== id),
      'No se pudo eliminar la plantilla. Sigue en tu lista.',
    ),
    onSuccess: () => {
      toast.success('Plantilla eliminada');
    },
  });
  return { ...mutation, mutate: useDeleteOnce(DELETE_TEMPLATE_KEY, mutation) };
};

const NONE: Exercise[] = [];
/** The athlete's own exercises and the ones their coach made for them: to put a name to what is logged. */
export function useNamedExercises(): Exercise[] {
  const own = useCustomExercises().data ?? NONE;
  const given =
    useQuery({
      queryKey: ['givenExercises'],
      queryFn: async ({ signal }) =>
        (await api.get<Exercise[]>('/workouts/given-exercises', { signal })).data,
      staleTime: 5 * 60_000,
    }).data ?? NONE;
  return useMemo(() => (given.length ? [...given, ...own] : own), [given, own]);
}

export const useCustomExercises = () => {
  const pending = useWorkoutStore((s) => s.pendingExercises);
  const query = useQuery<Exercise[], Error>({
    queryKey: CUSTOM_EXERCISES_KEY,
    queryFn: async ({ signal }): Promise<Exercise[]> => {
      const { data } = await api.get('/workouts/custom-exercises', { signal });
      return data.map((ex: Exercise) => ({ ...ex, custom: true }));
    },
  });
  // The ones made without a connection keep their name and place until the server has them.
  const data = useMemo(() => {
    if (pending.length === 0) return query.data;
    const known = query.data ?? [];
    return [...known, ...pending.filter((p) => !known.some((ex) => ex.id === p.id))];
  }, [query.data, pending]);
  return { ...query, data };
};

export const useSaveCustomExercise = () => {
  const queryClient = useQueryClient();
  return useMutation({
    scope: WORKOUT_WRITES,
    meta: { ownNotice: true },
    mutationFn: async (exercise: Exercise) => {
      const revision = getWorkoutAccountRevision();
      let data: Exercise;
      try {
        ({ data } = await api.post<Exercise>('/workouts/custom-exercises', exercise));
      } catch (error) {
        if (workoutRefused(error) || revision !== getWorkoutAccountRevision()) throw error;
        // Usable from now on, with its name, in this session and after closing the app.
        useWorkoutStore.getState().addPendingExercise(exercise);
        return exercise;
      }
      if (data?.id && data.id !== exercise.id) {
        serverExerciseIds.set(exercise.id, data.id);
        queryClient.setQueryData<Exercise[]>(CUSTOM_EXERCISES_KEY, (list) =>
          list?.map((x) => (x.id === exercise.id ? { ...x, ...data, custom: true } : x)),
        );
        useWorkoutStore.getState().replaceExerciseId(exercise.id, data.id);
      }
      return data;
    },
    ...optimisticList<Exercise, Exercise>(
      queryClient,
      CUSTOM_EXERCISES_KEY,
      (list, exercise) => upsert(list, { ...exercise, custom: true }),
      'No se pudo guardar el ejercicio. Inténtalo de nuevo.',
    ),
    onSuccess: (saved) => {
      const waiting = useWorkoutStore.getState().pendingExercises.some((ex) => ex.id === saved?.id);
      if (waiting)
        toast('Ejercicio guardado en este dispositivo. Se enviará al volver la conexión.');
      else toast.success('Ejercicio guardado');
    },
  });
};

export const useUpdateCustomExercise = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (exercise: Exercise) => {
      const { pendingExercises, addPendingExercise } = useWorkoutStore.getState();
      if (pendingExercises.some((ex) => ex.id === exercise.id)) {
        addPendingExercise(exercise);
        return exercise;
      }
      const { data } = await api.put(`/workouts/custom-exercises/${exercise.id}`, exercise);
      // What is planned with it reads its new name.
      void queryClient.invalidateQueries({ queryKey: ['coach'] });
      return data;
    },
    ...optimisticList<Exercise, Exercise>(
      queryClient,
      CUSTOM_EXERCISES_KEY,
      (list, exercise) => upsert(list, { ...exercise, custom: true }),
      'No se pudo actualizar el ejercicio. Se queda como estaba.',
    ),
    onSuccess: () => {
      toast.success('Ejercicio actualizado');
    },
  });
};

/** Where an own exercise is prescribed; if it cannot be asked, deleting goes on as if nowhere. */
export const exerciseUses = (id: string) =>
  api
    .get<{ weeks: number; templates: number }>(
      `/workouts/custom-exercises/${encodeURIComponent(id)}/uses`,
    )
    .then(({ data }) => data)
    .catch(() => ({ weeks: 0, templates: 0 }));

export const useDeleteCustomExercise = () => {
  const queryClient = useQueryClient();
  const mutation = useMutation({
    mutationKey: DELETE_EXERCISE_KEY,
    mutationFn: async (id: string) => {
      const { pendingExercises, removePendingExercise } = useWorkoutStore.getState();
      if (pendingExercises.some((ex) => ex.id === id)) {
        removePendingExercise(id);
        return;
      }
      await api.delete(`/workouts/custom-exercises/${id}`);
    },
    ...optimisticList<Exercise, string>(
      queryClient,
      CUSTOM_EXERCISES_KEY,
      (list, id) => list.filter((e) => e.id !== id),
      'No se pudo eliminar el ejercicio. Sigue en tu lista.',
    ),
    onSuccess: () => {
      toast.success('Ejercicio eliminado');
    },
  });
  return { ...mutation, mutate: useDeleteOnce(DELETE_EXERCISE_KEY, mutation) };
};

export interface WorkoutPreferences {
  globalMachines: string[];
  globalGrips: string[];
  exerciseAliases: Record<string, string>;
  exerciseVariants: Record<string, { grips?: string[]; machines?: string[] }>;
  hiddenEquipments: string[];
  exerciseGifs: Record<string, string>;
  restTimers?: Record<string, number>;
  restPreset?: number;
  /** What the athlete keeps written on an exercise: it is there every session. */
  exerciseNotes?: Record<string, string>;
}

const readPreferences = async (signal?: AbortSignal): Promise<WorkoutPreferences> => {
  const { data } = await api.get('/workout-preferences', { signal });
  return {
    globalMachines: data.globalMachines || [],
    globalGrips: data.globalGrips || [],
    exerciseAliases: data.exerciseAliases || {},
    exerciseVariants: data.exerciseVariants || {},
    hiddenEquipments: data.hiddenEquipments || [],
    exerciseGifs: data.exerciseGifs || {},
    restTimers: data.restTimers || {},
    restPreset: data.restPreset ?? 90,
    exerciseNotes: data.exerciseNotes || {},
  };
};

export const useWorkoutPreferences = () => {
  return useQuery<WorkoutPreferences, Error>({
    queryKey: ['workoutPreferences'],
    queryFn: ({ signal }) => readPreferences(signal),
  });
};

type PreferencesUpdate = WorkoutPreferences | ((current: WorkoutPreferences) => WorkoutPreferences);
interface PreferencesChange {
  update: PreferencesUpdate;
  revision: number;
  /** It is about the pinned notes: written over what the server has now, not over this device's copy. */
  notes?: boolean;
}

export const useUpdateWorkoutPreferences = () => {
  const queryClient = useQueryClient();
  const mutation = useMutation({
    mutationKey: PREFERENCES_KEY,
    scope: { id: 'workout-preferences' },
    mutationFn: async ({ update, revision, notes }: PreferencesChange) => {
      if (revision !== getWorkoutAccountRevision()) throw new Error('La cuenta ha cambiado');
      await queryClient.cancelQueries({ queryKey: ['workoutPreferences'] });
      const current = notes
        ? await readPreferences()
        : queryClient.getQueryData<WorkoutPreferences>(['workoutPreferences']);
      if (revision !== getWorkoutAccountRevision()) throw new Error('La cuenta ha cambiado');
      if (typeof update === 'function' && !current)
        throw new Error('Las preferencias aún no están disponibles');
      const prefs = typeof update === 'function' ? update(current!) : update;
      // Without them the server keeps its own: another device may have pinned one meanwhile.
      const { data } = await api.put<WorkoutPreferences>(
        '/workout-preferences',
        notes ? prefs : { ...prefs, exerciseNotes: undefined },
      );
      if (revision === getWorkoutAccountRevision())
        queryClient.setQueryData(['workoutPreferences'], data);
      return data;
    },
    onError: () => toast.error('No se han podido guardar las preferencias'),
  });
  return {
    ...mutation,
    mutate: (update: PreferencesUpdate) =>
      mutation.mutate({ update, revision: getWorkoutAccountRevision() }),
    mutateNotes: (update: PreferencesUpdate) =>
      mutation.mutateAsync({ update, revision: getWorkoutAccountRevision(), notes: true }),
  };
};

export const MAX_PINNED_NOTE = 200;
/** Two of them joined, when their exercises become one. */
const MAX_JOINED_NOTE = 500;

/** What the server said last time it was copied to the store; every exercise card runs that copy. */
let syncedPreferences: { prefs: WorkoutPreferences; revision: number } | null = null;

export const useWorkoutPreferencesActions = () => {
  const queryClient = useQueryClient();
  const { data: prefs } = useWorkoutPreferences();
  const { mutate: updatePrefs, mutateNotes } = useUpdateWorkoutPreferences();
  const syncFromPreferences = useWorkoutStore((s) => s.syncFromPreferences);

  useEffect(() => {
    const revision = getWorkoutAccountRevision();
    // Only fresh answers: copying an old one again undid the rest just chosen, still on its way.
    if (!prefs || (syncedPreferences?.prefs === prefs && syncedPreferences.revision === revision))
      return;
    if (queryClient.isMutating({ mutationKey: PREFERENCES_KEY }) === 0) {
      syncedPreferences = { prefs, revision };
      syncFromPreferences({
        restTimers: prefs.restTimers,
        restPreset: prefs.restPreset,
        hiddenEquipments: prefs.hiddenEquipments,
      });
    }
  }, [prefs, syncFromPreferences, queryClient]);

  const addGlobalMachine = (name: string) => {
    if (!prefs) return;
    updatePrefs((current) => ({
      ...current,
      globalMachines: Array.from(new Set([...current.globalMachines, name])),
    }));
  };

  const addGlobalGrip = (name: string) => {
    if (!prefs) return;
    updatePrefs((current) => ({
      ...current,
      globalGrips: Array.from(new Set([...current.globalGrips, name])),
    }));
  };

  const addExerciseVariant = (id: string, type: string, name: string) => {
    if (!prefs) return;
    const key = (type + 's') as 'grips' | 'machines';
    updatePrefs((current) => {
      const ev = current.exerciseVariants[id] || {};
      const list = ev[key] || [];
      return {
        ...current,
        exerciseVariants: {
          ...current.exerciseVariants,
          [id]: { ...ev, [key]: Array.from(new Set([...list, name])) },
        },
      };
    });
  };

  // Atomic update: avoids double-PUT race conditions between global and exercise-specific variants
  const addGripOption = (exerciseId: string, name: string) => {
    if (!prefs) return;
    const trimmed = name.trim();
    if (!trimmed) return;
    updatePrefs((current) => {
      const ev = current.exerciseVariants[exerciseId] || {};
      const list = ev.grips || [];
      return {
        ...current,
        globalGrips: Array.from(new Set([...current.globalGrips, trimmed])),
        exerciseVariants: {
          ...current.exerciseVariants,
          [exerciseId]: { ...ev, grips: Array.from(new Set([...list, trimmed])) },
        },
      };
    });
  };

  const addMachineOption = (exerciseId: string, name: string) => {
    if (!prefs) return;
    const trimmed = name.trim();
    if (!trimmed) return;
    updatePrefs((current) => {
      const ev = current.exerciseVariants[exerciseId] || {};
      const list = ev.machines || [];
      return {
        ...current,
        globalMachines: Array.from(new Set([...current.globalMachines, trimmed])),
        exerciseVariants: {
          ...current.exerciseVariants,
          [exerciseId]: { ...ev, machines: Array.from(new Set([...list, trimmed])) },
        },
      };
    });
  };

  const setExerciseRestTimerPref = (exerciseId: string, seconds: number) => {
    if (!prefs) return;
    updatePrefs((current) => ({
      ...current,
      restTimers: {
        ...(current.restTimers || {}),
        [exerciseId]: seconds,
      },
    }));
  };

  /** Goes after what is pinned there. False when it could not be kept: what was written must not be lost. */
  const pinExerciseNote = (exerciseId: string, note: string) =>
    updateNotes((notes) => ({
      ...notes,
      [exerciseId]: [notes[exerciseId], note.trim()]
        .filter(Boolean)
        .join(' · ')
        .slice(0, MAX_JOINED_NOTE),
    }));

  /** What was pinned, now off; null when it still is. */
  const unpinExerciseNote = async (exerciseId: string) => {
    let was = '';
    const off = await updateNotes((notes) => {
      const next = { ...notes };
      was = next[exerciseId] ?? '';
      delete next[exerciseId];
      return next;
    });
    return off ? was : null;
  };

  /** Two exercises become one: what was pinned on the first goes with it. */
  const movePinnedNote = (from: string, to: string) =>
    updateNotes(({ [from]: note, ...rest }) =>
      note
        ? { ...rest, [to]: [rest[to], note].filter(Boolean).join(' · ').slice(0, MAX_JOINED_NOTE) }
        : rest,
    );

  const updateNotes = async (
    change: (notes: Record<string, string>) => Record<string, string>,
  ): Promise<boolean> => {
    try {
      await mutateNotes((current) => ({
        ...current,
        exerciseNotes: change(current.exerciseNotes ?? {}),
      }));
      return true;
    } catch {
      return false; // The mutation has already said so.
    }
  };

  const setRestPresetPref = (seconds: number) => {
    if (!prefs) return;
    updatePrefs((current) => ({
      ...current,
      restPreset: seconds,
    }));
  };

  const setExerciseAlias = (id: string, name: string) => {
    if (!prefs) return;
    updatePrefs((current) => ({
      ...current,
      exerciseAliases: { ...current.exerciseAliases, [id]: name },
    }));
  };

  const setExerciseGif = (id: string, gifUrl: string) => {
    if (!prefs) return;
    updatePrefs((current) => ({
      ...current,
      exerciseGifs: { ...current.exerciseGifs, [id]: gifUrl },
    }));
  };

  const toggleHiddenEquipment = (equip: string) => {
    if (!prefs) return;
    updatePrefs((current) => {
      const arr = current.hiddenEquipments || [];
      const newArr = arr.includes(equip) ? arr.filter((e) => e !== equip) : [...arr, equip];
      return { ...current, hiddenEquipments: newArr };
    });
  };

  return {
    prefs,
    addGlobalMachine,
    addGlobalGrip,
    addExerciseVariant,
    addGripOption,
    addMachineOption,
    setExerciseRestTimerPref,
    setRestPresetPref,
    pinExerciseNote,
    unpinExerciseNote,
    movePinnedNote,
    setExerciseAlias,
    setExerciseGif,
    toggleHiddenEquipment,
  };
};

export const useImportWorkouts = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (payload: { customExercises?: Exercise[]; workouts: CompletedWorkout[] }) => {
      const { data } = await api.post('/workouts/import', payload);
      return data;
    },
    onSuccess: (data: {
      importedWorkouts: number;
      createdExercises: number;
      totalSets: number;
    }) => {
      queryClient.invalidateQueries({ queryKey: ['recentWorkouts'] });
      queryClient.invalidateQueries({ queryKey: ['workoutHistory'] });
      queryClient.invalidateQueries({ queryKey: ['customExercises'] });
      queryClient.invalidateQueries({ queryKey: ['doneExercises'] });
      toast.success(
        `Importados con éxito ${data.importedWorkouts} entrenamientos (${data.totalSets} series).`,
      );
    },
    onError: (err: unknown) => {
      const axiosError = err as {
        response?: { data?: { error?: string; message?: string } };
        message?: string;
      };
      const msg =
        axiosError.response?.data?.error ||
        axiosError.response?.data?.message ||
        axiosError.message ||
        'Error al importar entrenamientos';
      toast.error(msg);
    },
  });
};
