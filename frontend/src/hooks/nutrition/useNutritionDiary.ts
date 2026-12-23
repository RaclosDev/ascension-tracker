import React, { useState, useEffect, useMemo, useRef, useEffectEvent } from 'react';
import { keepPreviousData, useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import api from '../../api/client';
import toast from 'react-hot-toast';
import { undoNotice } from '../../lib/undoNotice';
import { FoodLog, Macros, Meal } from '../../types/api';
import { EditingLog } from '../../types/nutrition';
import { addDaysToDateString } from '../../utils/dateHelper';
import { apiErrorMessage } from '../../lib/coach/api';
import { logPortion } from '../../utils/nutritionHelpers';
import { useLocalToday } from '../use-local-today';
import { belongsToMeal } from '../../utils/mealGroups';
import { isUnavailable } from '../../lib/workout/api';
import { pageScroller } from '../../lib/pageScroll';
import { usePendingWrites } from '../../lib/pendingWrites';
import { invalidateDiary } from '../../lib/nutrition/invalidateDiary';
import { myNutritionPlanQuery } from '../../lib/coach/nutritionPlan';
import { foodListsQuery } from '../food/useFoodSearchLists';
import { nutritionDayQuery, settingsQuery, type DiaryDay } from '../../lib/queries';

type DiaryKey = ReturnType<typeof nutritionDayQuery>['queryKey'];

export function useNutritionDiary() {
  const queryClient = useQueryClient();
  const copyingMeals = useRef(new Set<string>());

  // Date and Modals State
  const today = useLocalToday();
  const [selectedDate, setSelectedDate] = useState(today);
  // La app se queda abierta de un día para otro: si se estaba en «hoy», se sigue en «hoy». Un día
  // elegido a propósito no se toca.
  const [seenToday, setSeenToday] = useState(today);
  if (today !== seenToday) {
    setSeenToday(today);
    if (selectedDate === seenToday) setSelectedDate(today);
  }
  const [searchModalOpen, setSearchModalOpen] = useState(false);
  const [selectedMealIndex, setSelectedMealIndex] = useState(0);
  const [editingLog, setEditingLog] = useState<EditingLog | null>(null);
  const [editInputMode, setEditInputMode] = useState<'grams' | 'portions'>('grams');

  // Folds chosen by hand, with what the meal had then: something new logged in it shows itself.
  const [mealFolds, setMealFolds] = useState<Record<string, { collapsed: boolean; count: number }>>(
    {},
  );
  const [dragOverMealIndex, setDragOverMealIndex] = useState<number | null>(null);
  const [activeTab, setActiveTab] = useState<'diary' | 'foods'>('diary');

  // Al cambiar de día la página no vuelve al esqueleto: se quedan la fecha, las comidas y el
  // objetivo, atenuados, mientras llega el día nuevo. Lo comido del día anterior NO se enseña (se
  // podría tocar creyendo que es de la fecha elegida). Los ajustes son los de toda la app: no se
  // piden otra vez por cada día.
  const diaryQuery = nutritionDayQuery(selectedDate);
  const {
    data,
    isLoading: loadingDay,
    refetch: refetchDay,
    isError: dayError,
    isFetching: fetchingDay,
    isPlaceholderData: dayLoading,
    fetchStatus: dayStatus,
  } = useQuery({ ...diaryQuery, placeholderData: keepPreviousData });
  const settingsResult = useQuery(settingsQuery);
  const loading = loadingDay || settingsResult.isLoading;
  // Paused for lack of network is not loading nor failing: the page has to say it all the same.
  const isError =
    dayError ||
    settingsResult.isError ||
    isUnavailable({ data, isError: dayError, fetchStatus: dayStatus }) ||
    isUnavailable(settingsResult);
  const isFetching = fetchingDay || settingsResult.isFetching;
  const fetchData = () => Promise.all([refetchDay(), settingsResult.refetch()]);

  const { macros = null, meals = [] } = data || {};
  // What was written without a network waits on this device, but it has been eaten: it counts.
  const waiting = usePendingWrites();
  const foodLogs = useMemo<FoodLog[]>(
    () =>
      dayLoading
        ? []
        : [
            ...(data?.foodLogs ?? []),
            ...waiting
              .filter(({ url, body }) => url === '/nutrition/logs' && body.date === selectedDate)
              .map(({ id, body }) => ({ ...(body as unknown as FoodLog), pending: id })),
          ],
    [dayLoading, data, waiting, selectedDate],
  );
  const settings = settingsResult.data ?? null;
  const yesterday = addDaysToDateString(selectedDate, -1);
  // The day before is read once this one is in: the arrow finds it ready, and the meals know what there
  // is to copy. Read once per day shown, and only looked at here (`enabled: false`): logging something
  // does not read it again.
  const yesterdayLogs = useQuery({ ...nutritionDayQuery(yesterday), enabled: false }).data
    ?.foodLogs;
  // Fresh, not left as it was by a failed or paused read: its meals serve for the other day.
  const settled = !!data && !dayLoading && !fetchingDay && !dayError && dayStatus === 'idle';
  const readFor = useRef('');
  const readDayBefore = useEffectEvent(() => {
    const net = (navigator as { connection?: { saveData?: boolean } }).connection;
    if (net?.saveData || readFor.current === yesterday) return;
    readFor.current = yesterday;
    const query = nutritionDayQuery(yesterday, data?.meals);
    void queryClient.prefetchQuery({ ...query, staleTime: 60_000 }).then(() => {
      // Cut off by a change in the diary, or failed: it is asked for again with the day.
      if (!queryClient.getQueryData(query.queryKey) && readFor.current === yesterday)
        readFor.current = '';
    });
    // The search opens with its lists already there, also without a connection.
    void queryClient.prefetchQuery({ ...foodListsQuery, staleTime: 60_000 });
    // With a coach the day is not drawn until its plan is in.
    if (data?.macros?.coachName)
      void queryClient.prefetchQuery({ ...myNutritionPlanQuery(yesterday), staleTime: 60_000 });
  });
  useEffect(() => {
    if (settled) readDayBefore();
  }, [settled, yesterday]);
  /** False only once it is known that this meal had nothing yesterday. */
  const canCopy = (meal: Meal, index: number) =>
    !Array.isArray(yesterdayLogs) || yesterdayLogs.some((log) => belongsToMeal(log, meal, index));

  /** What was eaten is in sight; an empty meal has nothing to show. */
  const isMealCollapsed = (index: number, count: number) => {
    const fold = mealFolds[`${selectedDate}:${index}`];
    return fold && count <= fold.count ? fold.collapsed : count === 0;
  };

  const toggleMealCollapse = (
    index: number,
    count: number,
    e?: React.MouseEvent | React.KeyboardEvent,
  ) => {
    const opening = isMealCollapsed(index, count);
    setMealFolds((prev) => ({
      ...prev,
      [`${selectedDate}:${index}`]: { collapsed: !opening, count },
    }));

    if (opening && e?.currentTarget) {
      const el = e.currentTarget as HTMLElement;
      setTimeout(() => {
        // Solo si la comida abierta queda fuera de la vista: con ella delante, la página no se mueve.
        const top = el.getBoundingClientRect().top;
        if (top >= 60 && top <= window.innerHeight * 0.6) return;
        pageScroller().scrollBy({ top: top - 140, behavior: 'smooth' });
      }, 100);
    }
  };

  // Drag and Drop Handlers with safe requestAnimationFrame
  const scrollRAFRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (scrollRAFRef.current !== null) {
        cancelAnimationFrame(scrollRAFRef.current);
        scrollRAFRef.current = null;
      }
    };
  }, []);

  const handleDragStart = (e: React.DragEvent<HTMLDivElement>, log: FoodLog) => {
    e.dataTransfer.setData(
      'application/json',
      JSON.stringify({ ...log, sourceMealIndex: log.mealIndex }),
    );
    e.dataTransfer.effectAllowed = 'move';
  };

  const handleDrag = (e: React.DragEvent<HTMLDivElement>) => {
    if (e.clientY === 0) return;
    if (scrollRAFRef.current === null) {
      scrollRAFRef.current = requestAnimationFrame(() => {
        const threshold = 250;
        if (e.clientY < threshold) {
          const speed = Math.max(8, 35 - (e.clientY / threshold) * 30);
          pageScroller().scrollBy({ top: -speed, behavior: 'auto' });
        } else if (window.innerHeight - e.clientY < threshold) {
          const distFromEdge = window.innerHeight - e.clientY;
          const speed = Math.max(8, 35 - (distFromEdge / threshold) * 30);
          pageScroller().scrollBy({ top: speed, behavior: 'auto' });
        }
        scrollRAFRef.current = null;
      });
    }
  };

  const handleDragOver = (e: React.DragEvent<HTMLDivElement>, index: number) => {
    e.preventDefault();
    e.dataTransfer.dropEffect = 'move';
    setDragOverMealIndex(index);
  };

  const handleDragLeave = () => {
    setDragOverMealIndex(null);
  };

  const handleDropOnMeal = async (e: React.DragEvent<HTMLDivElement>, targetMealIndex: number) => {
    e.preventDefault();
    setDragOverMealIndex(null);
    if (scrollRAFRef.current !== null) {
      cancelAnimationFrame(scrollRAFRef.current);
      scrollRAFRef.current = null;
    }
    try {
      const rawData = e.dataTransfer.getData('application/json');
      if (!rawData) return;
      const parsed = JSON.parse(rawData);
      const targetMeal = meals[targetMealIndex];
      if (!targetMeal) return;
      if (
        parsed.mealKey
          ? parsed.mealKey === targetMeal.mealKey
          : parsed.sourceMealIndex === targetMealIndex
      )
        return;

      await api.put(`/nutrition/logs/${parsed.id}`, {
        date: parsed.date || selectedDate,
        product: parsed.product,
        quantity: parsed.quantity,
        kcal: parsed.kcal,
        protein: parsed.protein,
        carbs: parsed.carbs,
        fat: parsed.fat,
        mealIndex: targetMealIndex,
        mealKey: targetMeal.mealKey,
        portionsJson: parsed.portionsJson,
      });
      void invalidateDiary(queryClient);
      toast.success('Movido correctamente');
    } catch (error) {
      toast.error(apiErrorMessage(error, 'No se ha podido mover el alimento'));
    }
  };

  /** Copies what this meal had on another day, leaving out what is already in it; says if it had none. */
  const copyMeal = async (source: string, mealIndex: number) => {
    const fromYesterday = source === addDaysToDateString(selectedDate, -1);
    const copyKey = `${selectedDate}:${mealIndex}`;
    if (copyingMeals.current.has(copyKey)) return;
    copyingMeals.current.add(copyKey);
    const loadingToast = toast.loading(fromYesterday ? 'Copiando de ayer…' : 'Copiando…');
    try {
      const [res, current] = await Promise.all([
        api.get<FoodLog[]>(`/nutrition/logs?date=${source}`),
        api.get<FoodLog[]>(`/nutrition/logs?date=${selectedDate}`),
      ]);
      const meal = meals[mealIndex];
      const matchesMeal = (log: FoodLog) =>
        meal ? belongsToMeal(log, meal, mealIndex) : !log.mealKey && log.mealIndex === mealIndex;
      const logsToCopy = res.data.filter(matchesMeal);

      if (logsToCopy.length === 0) {
        toast.dismiss(loadingToast);
        return 'nothing';
      }

      // Filter out items already logged in this meal to prevent duplicates
      const currentLogsInMeal = current.data.filter(matchesMeal);
      const newLogsToCopy = logsToCopy.filter(
        (other: FoodLog) =>
          !currentLogsInMeal.some(
            (logged: FoodLog) =>
              logged.product?.trim().toLowerCase() === other.product?.trim().toLowerCase(),
          ),
      );

      if (newLogsToCopy.length === 0) {
        toast.dismiss(loadingToast);
        toast(`Lo de ${fromYesterday ? 'ayer' : 'ese día'} ya está en esta comida`);
        return;
      }

      const results = await Promise.allSettled(
        newLogsToCopy.map((log: FoodLog) =>
          api.post('/nutrition/logs', {
            date: selectedDate,
            mealIndex: mealIndex,
            mealKey: meal?.mealKey,
            product: log.product,
            quantity: log.quantity,
            kcal: log.kcal,
            protein: log.protein,
            carbs: log.carbs,
            fat: log.fat,
            portionsJson: log.portionsJson || null,
          }),
        ),
      );

      await invalidateDiary(queryClient);
      toast.dismiss(loadingToast);
      const failures = results.filter((result) => result.status === 'rejected').length;
      if (failures > 0) {
        toast.error(
          `Se han copiado ${results.length - failures} alimentos; ${failures} no se pudieron copiar. Puedes reintentarlo.`,
        );
        return;
      }
      const copied = results.flatMap((result) =>
        result.status === 'fulfilled' && result.value.data?.id != null
          ? [result.value.data.id as number]
          : [],
      );
      const notice =
        newLogsToCopy.length === logsToCopy.length
          ? 'Comida copiada'
          : newLogsToCopy.length === 1
            ? '1 alimento copiado'
            : `${newLogsToCopy.length} alimentos copiados`;
      if (copied.length < newLogsToCopy.length) {
        toast.success(notice);
        return;
      }
      undoNotice(notice, async () => {
        try {
          await Promise.all(copied.map((id) => api.delete(`/nutrition/logs/${id}`)));
        } finally {
          await invalidateDiary(queryClient);
        }
      });
    } catch (err: unknown) {
      console.error('Error al copiar la comida:', err instanceof Error ? err.message : String(err));
      toast.dismiss(loadingToast);
      toast.error(apiErrorMessage(err, 'No se ha podido copiar la comida'));
    } finally {
      copyingMeals.current.delete(copyKey);
    }
  };
  const handleCopyFromYesterday = (e: React.MouseEvent<HTMLButtonElement>, mealIndex: number) => {
    e.stopPropagation();
    return copyMeal(addDaysToDateString(selectedDate, -1), mealIndex);
  };

  // Borrar es optimista: la fila desaparece al momento y vuelve, con aviso, si el servidor falla.
  // Un segundo toque sobre la misma fila mientras tanto no manda otro DELETE.
  const deletingIds = useRef(new Set<string>());
  const deleteLogMutation = useMutation<
    unknown,
    Error,
    { id: number | string; log?: FoodLog },
    { key: DiaryKey; previous: DiaryDay | undefined }
  >({
    mutationFn: ({ id }) => api.delete(`/nutrition/logs/${id}`),
    onMutate: async ({ id, log }) => {
      const key = nutritionDayQuery(log?.date ?? selectedDate).queryKey;
      await queryClient.cancelQueries({ queryKey: key });
      const previous = queryClient.getQueryData(key);
      queryClient.setQueryData(
        key,
        (day) => day && { ...day, foodLogs: day.foodLogs.filter((l) => l.id !== id) },
      );
      return { key, previous };
    },
    onSettled: (_data, _error, { id }) => {
      deletingIds.current.delete(String(id));
      void invalidateDiary(queryClient);
    },
    onSuccess: (_, { log }) => {
      if (!log) {
        toast.success('Alimento eliminado');
        return;
      }
      toast.success(
        (t) =>
          React.createElement(
            'span',
            { className: 'flex items-center gap-3' },
            React.createElement('span', null, 'Alimento eliminado'),
            React.createElement(
              'button',
              {
                type: 'button',
                className: 'undo-notice',
                onClick: async () => {
                  toast.dismiss(t.id);
                  try {
                    await api.post('/nutrition/logs', {
                      date: log.date,
                      mealIndex: log.mealIndex,
                      mealKey: log.mealKey,
                      mealName: log.mealName,
                      mealIcon: log.mealIcon,
                      product: log.product,
                      quantity: log.quantity,
                      kcal: log.kcal,
                      protein: log.protein,
                      carbs: log.carbs,
                      fat: log.fat,
                      portionsJson: log.portionsJson || null,
                    });
                    void invalidateDiary(queryClient);
                    toast.success('Alimento restaurado');
                  } catch (error) {
                    toast.error(apiErrorMessage(error, 'No se ha podido restaurar el alimento'));
                  }
                },
              },
              'Deshacer',
            ),
          ),
        { duration: 5000 },
      );
    },
    onError: (_error, _vars, context) => {
      if (context?.previous) queryClient.setQueryData(context.key, context.previous);
      toast.error('No se pudo eliminar el alimento. Sigue en tu diario.');
    },
  });

  const handleDeleteLog = (id: number | string) => {
    if (deletingIds.current.has(String(id))) return;
    deletingIds.current.add(String(id));
    const logToDelete = foodLogs.find((l: FoodLog) => l.id === id);
    deleteLogMutation.mutate({ id, log: logToDelete });
  };

  // Edit Log Handlers
  const handleEditLog = (log: FoodLog) => {
    setEditInputMode(logPortion(log) ? 'portions' : 'grams');
    const isZeroQty = log.quantity <= 0;
    setEditingLog({
      id: log.id,
      date: log.date,
      mealIndex: log.mealIndex,
      mealKey: log.mealKey,
      mealName: log.mealName,
      mealIcon: log.mealIcon,
      product: log.product,
      quantity: log.quantity,
      kcal: log.kcal,
      protein: log.protein,
      carbs: log.carbs,
      fat: log.fat,
      _kcalPer100: isZeroQty ? log.kcal : (log.kcal / log.quantity) * 100,
      _protPer100: isZeroQty ? log.protein : (log.protein / log.quantity) * 100,
      _carbsPer100: isZeroQty ? log.carbs : (log.carbs / log.quantity) * 100,
      _fatPer100: isZeroQty ? log.fat : (log.fat / log.quantity) * 100,
      portionsJson: log.portionsJson,
    });
  };

  const handleEditQuantityChange = (newQty: number | string) => {
    const q = typeof newQty === 'string' ? parseFloat(newQty) || 0 : newQty;
    setEditingLog((prev: EditingLog | null) =>
      prev
        ? {
            ...prev,
            quantity: q,
            kcal: Math.round(((prev._kcalPer100 * q) / 100) * 10) / 10,
            protein: Math.round(((prev._protPer100 * q) / 100) * 10) / 10,
            carbs: Math.round(((prev._carbsPer100 * q) / 100) * 10) / 10,
            fat: Math.round(((prev._fatPer100 * q) / 100) * 10) / 10,
          }
        : prev,
    );
  };

  // `isPending` llega con el siguiente pintado: dos toques seguidos se colaban.
  const updating = useRef(false);
  const updateLogMutation = useMutation({
    mutationFn: (data: Partial<FoodLog>) => api.put(`/nutrition/logs/${data.id}`, data),
    onSuccess: (_response, saved) => {
      // La fila enseña ya lo guardado: sin esto volvía la cifra de antes hasta recargar el día.
      if (saved.date) {
        const key = nutritionDayQuery(saved.date).queryKey;
        queryClient.setQueryData(
          key,
          (day) =>
            day && {
              ...day,
              foodLogs: day.foodLogs.map((log) =>
                log.id === saved.id ? { ...log, ...saved } : log,
              ),
            },
        );
      }
      void invalidateDiary(queryClient);
      setEditingLog(null);
      toast.success('Registro actualizado');
    },
    onError: (error) => {
      toast.error(apiErrorMessage(error, 'No se ha podido guardar el cambio'));
    },
    onSettled: () => {
      updating.current = false;
    },
  });

  const handleUpdateLog = () => {
    // Mientras se guarda, otro toque en «Guardar» no manda un segundo PUT.
    if (!editingLog || updating.current) return;
    // A blank or zero amount would save 0 g and wipe the macros of the entry.
    if (!(Number(editingLog.quantity) > 0)) {
      toast.error('Indica una cantidad mayor que 0');
      return;
    }
    updating.current = true;
    updateLogMutation.mutate({
      id: editingLog.id,
      date: editingLog.date,
      mealIndex: editingLog.mealIndex,
      mealKey: editingLog.mealKey,
      mealName: editingLog.mealName,
      mealIcon: editingLog.mealIcon,
      product: editingLog.product,
      quantity: editingLog.quantity,
      kcal: editingLog.kcal,
      protein: editingLog.protein,
      carbs: editingLog.carbs,
      fat: editingLog.fat,
      portionsJson: editingLog.portionsJson,
    });
  };

  const consumed = useMemo(() => {
    return (foodLogs || []).reduce(
      (acc: Macros, log: FoodLog) => ({
        kcal: acc.kcal + (Number(log.kcal) || 0),
        protein: acc.protein + (Number(log.protein) || 0),
        carbs: acc.carbs + (Number(log.carbs) || 0),
        fat: acc.fat + (Number(log.fat) || 0),
      }),
      { kcal: 0, protein: 0, carbs: 0, fat: 0 },
    );
  }, [foodLogs]);

  return {
    isError,
    isFetching,
    selectedDate,
    setSelectedDate,
    searchModalOpen,
    setSearchModalOpen,
    selectedMealIndex,
    setSelectedMealIndex,
    editingLog,
    editInputMode,
    setEditInputMode,
    isMealCollapsed,
    dragOverMealIndex,
    activeTab,
    setActiveTab,
    foodLogs,
    macros,
    meals,
    settings,
    loading,
    fetchData,
    consumed,
    toggleMealCollapse,
    handleDragStart,
    handleDrag,
    handleDragOver,
    handleDragLeave,
    handleDropOnMeal,
    copyMeal,
    handleCopyFromYesterday,
    canCopy,
    handleDeleteLog,
    handleEditLog,
    handleEditQuantityChange,
    handleUpdateLog,
    updatingLog: updateLogMutation.isPending,
    dayLoading,
    setEditingLog,
  };
}
