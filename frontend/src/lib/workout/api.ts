import { useMemo, useEffect } from 'react';
import {
  useQuery,
  useMutation,
  useQueryClient,
  useInfiniteQuery,
  useIsMutating,
  useMutationState,
  type InfiniteData,
  type QueryClient,
  type QueryKey,
} from '@tanstack/react-query';
import api from '@/api/client';
import { CompletedWorkout, RecentWorkout, Template, Exercise } from './types';
import { useWorkoutStore } from './store';
import { getWorkoutAccountRevision } from './accountIdentity';
import toast from 'react-hot-toast';

export const useWorkoutHistory = () => {
  return useInfiniteQuery({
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
};

export const useRecentWorkouts = (days: number = 60) => {
  const q = useQuery<RecentWorkout[], Error>({
    queryKey: ['recentWorkouts'],
    queryFn: async ({ signal }): Promise<RecentWorkout[]> => {
      const since = Date.now() - 365 * 24 * 60 * 60 * 1000; // the longest any screen shows; the server caps it
      const { data } = await api.get<RecentWorkout[]>(`/workouts/recent?since=${since}`, {
        signal,
      });
      return data;
    },
  });

  const data = useMemo(() => {
    if (!q.data) return undefined;
    const since = Date.now() - days * 24 * 60 * 60 * 1000;
    return q.data.filter((w: RecentWorkout) => (w.startedAt ?? 0) >= since);
  }, [q.data, days]);

  return { ...q, data };
};

const SAVE_WORKOUT_KEY = ['saveWorkout'];
const DELETE_WORKOUT_KEY = ['deleteWorkout'];
const TEMPLATES_KEY = ['workoutTemplates'];
const CUSTOM_EXERCISES_KEY = ['customExercises'];
const DELETE_TEMPLATE_KEY = ['deleteTemplate'];
const DELETE_EXERCISE_KEY = ['deleteCustomExercise'];

/**
 * Saving lives here, not in the screen that asked for it: offline the request waits paused, and the user
 * may leave the screen (or come back to it) before the network returns. The session is closed by this
 * mutation's own success, once it knows the session it saved is still the one that is open.
 */
export const useSaveWorkout = () => {
  const queryClient = useQueryClient();
  const mutation = useMutation({
    mutationKey: SAVE_WORKOUT_KEY,
    onMutate: () => {
      const active = useWorkoutStore.getState().active;
      return { startedAt: active?.startedAt, editingId: active?.editingId };
    },
    mutationFn: async (workout: CompletedWorkout) => {
      // If it's an existing workout with a valid id, use PUT
      if (workout.id && !workout.id.startsWith('temp') && workout.id.trim() !== '') {
        const { data } = await api.put(`/workouts/${workout.id}`, workout);
        return data;
      }
      const { data } = await api.post('/workouts', workout);
      return data;
    },
    onSuccess: (_data, _workout, saved) => {
      const store = useWorkoutStore.getState();
      const active = store.active;
      if (
        active &&
        saved &&
        active.startedAt === saved.startedAt &&
        active.editingId === saved.editingId
      ) {
        store.clearActiveWorkout();
      }
      queryClient.invalidateQueries({ queryKey: ['workoutHistory'] });
      queryClient.invalidateQueries({ queryKey: ['recentWorkouts'] });
      // Home offers the prescribed session until this refresh says it is done.
      queryClient.invalidateQueries({ queryKey: ['coaching', 'today'] });
      toast.success('Entrenamiento guardado');
    },
    onError: () => {
      toast.error('Error al guardar entrenamiento');
    },
  });
  // A save started by another mounting of the screen still counts: it must not be sent twice.
  const saving = useIsMutating({ mutationKey: SAVE_WORKOUT_KEY }) > 0;
  const waitingForNetwork = useMutationState({
    filters: { mutationKey: SAVE_WORKOUT_KEY, status: 'pending' },
    select: (item) => item.state.isPaused,
  }).some(Boolean);
  return { ...mutation, isPending: mutation.isPending || saving, isPaused: waitingForNetwork };
};

type HistoryPage = { content: CompletedWorkout[]; number: number; totalPages: number };

/**
 * Borrar es optimista: el entreno sale del historial y de los recientes al momento. Si el servidor
 * falla, vuelve donde estaba y se avisa. Un segundo borrado del mismo entreno no sale mientras tanto.
 */
export const useDeleteWorkout = () => {
  const queryClient = useQueryClient();
  const mutation = useMutation<
    void,
    Error,
    string,
    {
      history?: InfiniteData<HistoryPage>;
      recent?: CompletedWorkout[];
    }
  >({
    mutationKey: DELETE_WORKOUT_KEY,
    mutationFn: async (id) => {
      await api.delete(`/workouts/${id}`);
    },
    onMutate: async (id) => {
      await Promise.all([
        queryClient.cancelQueries({ queryKey: ['workoutHistory'] }),
        queryClient.cancelQueries({ queryKey: ['recentWorkouts'] }),
      ]);
      const history = queryClient.getQueryData<InfiniteData<HistoryPage>>(['workoutHistory']);
      const recent = queryClient.getQueryData<CompletedWorkout[]>(['recentWorkouts']);
      if (history)
        queryClient.setQueryData<InfiniteData<HistoryPage>>(['workoutHistory'], {
          ...history,
          pages: history.pages.map((page) => ({
            ...page,
            content: page.content.filter((w) => w.id !== id),
          })),
        });
      if (recent)
        queryClient.setQueryData<CompletedWorkout[]>(
          ['recentWorkouts'],
          recent.filter((w) => w.id !== id),
        );
      return { history, recent };
    },
    onError: (_error, _id, context) => {
      if (context?.history) queryClient.setQueryData(['workoutHistory'], context.history);
      if (context?.recent) queryClient.setQueryData(['recentWorkouts'], context.recent);
      toast.error('No se pudo borrar el entrenamiento. Sigue en tu historial.');
    },
    onSuccess: () => {
      toast.success('Entrenamiento eliminado');
    },
    onSettled: () => {
      queryClient.invalidateQueries({ queryKey: ['workoutHistory'] });
      queryClient.invalidateQueries({ queryKey: ['recentWorkouts'] });
      queryClient.invalidateQueries({ queryKey: ['coaching', 'today'] });
    },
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

export const useSaveTemplate = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (template: Template) => {
      const { data } = await api.post('/workouts/templates', template);
      return data;
    },
    ...optimisticList<Template, Template>(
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

export const useCustomExercises = () => {
  return useQuery<Exercise[], Error>({
    queryKey: CUSTOM_EXERCISES_KEY,
    queryFn: async ({ signal }): Promise<Exercise[]> => {
      const { data } = await api.get('/workouts/custom-exercises', { signal });
      return data.map((ex: Exercise) => ({ ...ex, custom: true }));
    },
  });
};

export const useSaveCustomExercise = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (exercise: Exercise) => {
      const { data } = await api.post('/workouts/custom-exercises', exercise);
      return data;
    },
    ...optimisticList<Exercise, Exercise>(
      queryClient,
      CUSTOM_EXERCISES_KEY,
      (list, exercise) => upsert(list, { ...exercise, custom: true }),
      'No se pudo guardar el ejercicio. Inténtalo de nuevo.',
    ),
    onSuccess: () => {
      toast.success('Ejercicio guardado');
    },
  });
};

export const useUpdateCustomExercise = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (exercise: Exercise) => {
      const { data } = await api.put(`/workouts/custom-exercises/${exercise.id}`, exercise);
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

export const useDeleteCustomExercise = () => {
  const queryClient = useQueryClient();
  const mutation = useMutation({
    mutationKey: DELETE_EXERCISE_KEY,
    mutationFn: async (id: string) => {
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
}

export const useWorkoutPreferences = () => {
  return useQuery<WorkoutPreferences, Error>({
    queryKey: ['workoutPreferences'],
    queryFn: async ({ signal }): Promise<WorkoutPreferences> => {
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
      };
    },
  });
};

type PreferencesUpdate = WorkoutPreferences | ((current: WorkoutPreferences) => WorkoutPreferences);

export const useUpdateWorkoutPreferences = () => {
  const queryClient = useQueryClient();
  const mutation = useMutation({
    scope: { id: 'workout-preferences' },
    mutationFn: async ({ update, revision }: { update: PreferencesUpdate; revision: number }) => {
      if (revision !== getWorkoutAccountRevision()) throw new Error('La cuenta ha cambiado');
      await queryClient.cancelQueries({ queryKey: ['workoutPreferences'] });
      const current = queryClient.getQueryData<WorkoutPreferences>(['workoutPreferences']);
      if (typeof update === 'function' && !current)
        throw new Error('Las preferencias aún no están disponibles');
      const prefs = typeof update === 'function' ? update(current!) : update;
      const { data } = await api.put<WorkoutPreferences>('/workout-preferences', prefs);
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
    mutateAsync: (update: PreferencesUpdate) =>
      mutation.mutateAsync({ update, revision: getWorkoutAccountRevision() }),
  };
};

export const useWorkoutPreferencesActions = () => {
  const { data: prefs } = useWorkoutPreferences();
  const { mutate: updatePrefs } = useUpdateWorkoutPreferences();
  const syncFromPreferences = useWorkoutStore((s) => s.syncFromPreferences);

  useEffect(() => {
    if (prefs) {
      syncFromPreferences({
        restTimers: prefs.restTimers,
        restPreset: prefs.restPreset,
        hiddenEquipments: prefs.hiddenEquipments,
      });
    }
  }, [prefs, syncFromPreferences]);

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
