import React, { useState, useEffect, useMemo, useRef, useEffectEvent } from 'react';
import {
  isCancelledError,
  useQuery,
  useQueryClient,
  type QueryClient,
  type QueryKey,
} from '@tanstack/react-query';
import { AxiosError, isAxiosError } from 'axios';
import toast from 'react-hot-toast';
import { retryNotice, undoNotice } from '../../lib/undoNotice';
import { FoodLog, Macros, Meal } from '../../types/api';
import { EditingLog } from '../../types/nutrition';
import { addDaysToDateString } from '../../utils/dateHelper';
import { apiErrorMessage } from '../../lib/coach/api';
import { logPortion } from '../../utils/nutritionHelpers';
import { useLocalToday } from '../use-local-today';
import { belongsToMeal } from '../../utils/mealGroups';
import { isUnavailable } from '../../lib/workout/api';
import { pageScroller } from '../../lib/pageScroll';
import { changeKey, correct, isMoving } from '../../lib/pendingWrites';
import {
  asLeftHere,
  changeFood,
  deleteFood,
  logAgain,
  logFoods,
  takeOut,
  useSavedFood,
  useUnconfirmedFood,
} from '../../lib/nutrition/logFood';
import { foodConfirmed, foodSaved, invalidateDiary } from '../../lib/nutrition/invalidateDiary';
import { myNutritionPlanQuery } from '../../lib/coach/nutritionPlan';
import { isNetworkError } from '../../lib/queryClient';
import { foodListsQuery } from '../food/useFoodSearchLists';
import { latestDiaryDay, nutritionDayQuery, settingsQuery } from '../../lib/queries';

/** A coach's targets change with the day (training or rest): those of another one are not said. */
const ownTargets = (macros: Macros): Macros =>
  macros.coachName
    ? { ...macros, kcal: 0, protein: 0, carbs: 0, fat: 0, coachName: null, dayType: null }
    : macros;

/**
 * A read already waiting for a network is joined, not started again, and would not answer until there is
 * one: it counts as failed.
 */
async function unlessOnHold<T>(queryClient: QueryClient, queryKey: QueryKey, reading: Promise<T>) {
  let stop = () => {};
  const onHold = new Promise<never>((_, reject) => {
    const look = () => {
      if (queryClient.getQueryState(queryKey)?.fetchStatus === 'paused')
        reject(new AxiosError('Network Error', AxiosError.ERR_NETWORK));
    };
    stop = queryClient.getQueryCache().subscribe(look);
    look();
  });
  try {
    return await Promise.race([reading, onHold]);
  } finally {
    stop();
    // Nobody waits for it any more.
    reading.catch(() => {});
  }
}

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
    data: read,
    error: dayFailure,
    isLoading: loadingDay,
    refetch: refetchDay,
    isError: dayError,
    isFetching: fetchingDay,
    isPlaceholderData: dayLoading,
    fetchStatus: dayStatus,
  } = useQuery({
    ...diaryQuery,
    placeholderData: (before) => before ?? latestDiaryDay(queryClient),
  });
  // Without a network, a day never read takes the meals of the last one: what is eaten can be written down
  // all the same. What it already had is not known, and is not given as nothing.
  const latest = latestDiaryDay(queryClient);
  const unread =
    !!latest &&
    ((dayLoading && dayStatus === 'paused') || (!read && dayError && isNetworkError(dayFailure)));
  const data = useMemo(
    () => (unread ? { ...latest, foodLogs: [], macros: ownTargets(latest.macros) } : read),
    [unread, latest, read],
  );
  const settingsResult = useQuery(settingsQuery);
  const loading = loadingDay || settingsResult.isLoading;
  // Paused for lack of network is not loading nor failing: the page has to say it all the same.
  const isError =
    dayError ||
    settingsResult.isError ||
    // The day before stays drawn while this one comes: that does not make it read.
    isUnavailable({
      data: dayLoading ? undefined : read,
      isError: dayError,
      fetchStatus: dayStatus,
    }) ||
    isUnavailable(settingsResult);
  const isFetching = fetchingDay || settingsResult.isFetching;
  const fetchData = () => Promise.all([refetchDay(), settingsResult.refetch()]);

  const { macros = null, meals = [] } = data || {};
  // Not confirmed by the server yet, but it has been eaten: it counts.
  const savedLogs = useSavedFood(data?.foodLogs);
  const unconfirmed = useUnconfirmedFood(selectedDate, savedLogs);
  const foodLogs = useMemo<FoodLog[]>(
    () => (dayLoading ? unconfirmed : [...(savedLogs ?? []), ...unconfirmed]),
    [dayLoading, savedLogs, unconfirmed],
  );
  const settings = settingsResult.data ?? null;
  const yesterday = addDaysToDateString(selectedDate, -1);
  // The day before is read once this one is in: the arrow finds it ready, and the meals know what there
  // is to copy. Read once per day shown, and only looked at here (`enabled: false`): logging something
  // does not read it again.
  const yesterdayLogs = useQuery({ ...nutritionDayQuery(yesterday), enabled: false }).data
    ?.foodLogs;
  // Fresh, not left as it was by a failed or paused read: its meals serve for the other day.
  const settled = !!read && !dayLoading && !fetchingDay && !dayError && dayStatus === 'idle';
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

  const handleDropOnMeal = (e: React.DragEvent<HTMLDivElement>, targetMealIndex: number) => {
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

      const row = foodLogs.find((log) => log.id === parsed.id) ?? (parsed as FoodLog);
      void saveEdit({
        ...row,
        date: row.date || selectedDate,
        mealIndex: targetMealIndex,
        mealKey: targetMeal.mealKey,
        mealName: targetMeal.name,
        mealIcon: targetMeal.icon,
      });
    } catch {
      // Something else was dropped here: a file, a piece of text.
    }
  };

  /**
   * Copies what this meal had on another day, or each of them into its own, leaving out what is already
   * there; says if it had none.
   */
  const copyMeal = async (source: string, into: number | 'all') => {
    const fromYesterday = source === addDaysToDateString(selectedDate, -1);
    const copyKey = `${selectedDate}:${into}`;
    if (copyingMeals.current.has(copyKey)) return;
    copyingMeals.current.add(copyKey);
    // With both days already read there is nothing to wait for.
    let loadingToast: string | undefined;
    const slow = window.setTimeout(() => {
      loadingToast = toast.loading(fromYesterday ? 'Copiando de ayer…' : 'Copiando…');
    }, 250);
    try {
      const read = async (day: string, staleTime: number): Promise<{ foodLogs: FoodLog[] }> => {
        const query = nutritionDayQuery(day, data?.meals);
        // Without a network it fails at once, instead of waiting on hold without a word.
        const get = () =>
          unlessOnHold(
            queryClient,
            query.queryKey,
            queryClient.fetchQuery({ ...query, staleTime, networkMode: 'always', retry: false }),
          );
        try {
          // Something else saved meanwhile cuts the read off: it is asked for again.
          return await get().catch((error) =>
            isCancelledError(error) ? get() : Promise.reject(error),
          );
        } catch (error) {
          // What was read before serves: the day itself, or the week the day was picked from.
          const kept = isNetworkError(error) && queryClient.getQueryData(query.queryKey);
          if (kept) return kept;
          const week =
            isNetworkError(error) &&
            queryClient.getQueryData<FoodLog[]>(['nutrition', 'days-before', selectedDate]);
          if (week && day !== selectedDate)
            return { foodLogs: week.filter((log) => log.date === day) };
          throw error;
        }
      };
      const [there, here] = await Promise.all([
        read(source, 5 * 60_000),
        read(selectedDate, 60_000).catch((error) => {
          if (!isNetworkError(error)) throw error;
          return null;
        }),
      ]);
      const matches = (log: FoodLog, index: number) => {
        const meal = meals[index];
        return meal ? belongsToMeal(log, meal, index) : !log.mealKey && log.mealIndex === index;
      };
      const eaten = asLeftHere(there.foodLogs);
      const already = [...asLeftHere(here?.foodLogs ?? []), ...unconfirmed];
      const targets = into === 'all' ? meals.map((_, index) => index) : [into];
      const logsToCopy = targets.flatMap((index) =>
        eaten.filter((log) => matches(log, index)).map((log) => ({ log, index })),
      );
      // Of a meal that no longer exists.
      const homeless = into === 'all' ? eaten.length - logsToCopy.length : 0;

      if (logsToCopy.length === 0) return 'nothing';

      const newLogsToCopy = logsToCopy.filter(
        ({ log, index }) =>
          !already.some(
            (logged) =>
              matches(logged, index) &&
              logged.product?.trim().toLowerCase() === log.product?.trim().toLowerCase(),
          ),
      );

      if (newLogsToCopy.length === 0) {
        toast(
          `Lo de ${fromYesterday ? 'ayer' : 'ese día'} ya está en ${into === 'all' ? 'tu diario' : 'esta comida'}`,
        );
        return;
      }

      logFoods(
        newLogsToCopy.map(({ log, index }) => ({
          date: selectedDate,
          mealIndex: index,
          mealKey: meals[index]?.mealKey,
          product: log.product,
          quantity: log.quantity,
          kcal: log.kcal,
          protein: log.protein,
          carbs: log.carbs,
          fat: log.fat,
          portionsJson: log.portionsJson || null,
        })),
        newLogsToCopy.length === logsToCopy.length && !homeless
          ? into === 'all'
            ? 'Día copiado'
            : 'Comida copiada'
          : newLogsToCopy.length === 1
            ? '1 alimento copiado'
            : `${newLogsToCopy.length} alimentos copiados${homeless ? ` · ${homeless} sin comida` : ''}`,
        foodSaved(queryClient),
        undefined,
        !here,
      );
    } catch (err: unknown) {
      console.error('Error al copiar la comida:', err instanceof Error ? err.message : String(err));
      toast.error(
        isNetworkError(err)
          ? `Sin conexión: no se ha podido leer lo de ${fromYesterday ? 'ayer' : 'ese día'}`
          : apiErrorMessage(err, 'No se ha podido copiar la comida'),
      );
    } finally {
      window.clearTimeout(slow);
      if (loadingToast) toast.dismiss(loadingToast);
      copyingMeals.current.delete(copyKey);
    }
  };
  const handleCopyFromYesterday = (e: React.MouseEvent<HTMLButtonElement>, mealIndex: number) => {
    e.stopPropagation();
    return copyMeal(addDaysToDateString(selectedDate, -1), mealIndex);
  };

  // The row goes at the tap and comes back, saying so, if the server refuses. A second tap meanwhile
  // does not send it again.
  const deletingIds = useRef(new Set<string>());
  const handleDeleteLog = (id: number | string) => {
    // By its key too: it may have been sent while it was open.
    const log = foodLogs.find((l) => l.id === id || l.clientKey === id);
    if (log?.pending) return takeOut(log, foodSaved(queryClient));
    id = log?.id ?? id;
    if (deletingIds.current.has(String(id))) return;
    deletingIds.current.add(String(id));
    const food = { id: id as number, date: log?.date ?? selectedDate, clientKey: log?.clientKey };
    let takeCopyBack: (() => Promise<unknown>) | undefined;
    const shown = log
      ? undoNotice('Alimento eliminado', async () => {
          // Written down again, without waiting to know whether the deletion got there.
          takeCopyBack = logAgain(log, foodSaved(queryClient));
        })
      : undefined;
    void deleteFood(food, () => foodConfirmed(queryClient, food, null))
      .then((sent) => {
        if (sent) void invalidateDiary(queryClient);
      })
      .catch((error: { response?: unknown }) => {
        if (shown) toast.dismiss(shown);
        // Refused, the one that was going to be deleted stays: not twice. Without an answer, who knows.
        if (error.response) void takeCopyBack?.();
        toast.error('No se pudo eliminar el alimento. Sigue en tu diario.');
      })
      .finally(() => deletingIds.current.delete(String(id)));
  };

  // Edit Log Handlers
  const handleEditLog = (log: FoodLog) => {
    setEditInputMode(logPortion(log) ? 'portions' : 'grams');
    const isZeroQty = log.quantity <= 0;
    setEditingLog({
      id: log.id,
      pending: log.pending,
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

  /** Written down as kcal alone, they are what gets corrected. */
  const handleEditKcal = (kcal: number) =>
    setEditingLog((prev) =>
      prev
        ? {
            ...prev,
            kcal,
            // Emptied to type them again: until then a change of amount still brings the ones it had.
            _kcalPer100: kcal > 0 ? (kcal / (prev.quantity || 100)) * 100 : prev._kcalPer100,
          }
        : prev,
    );

  /** The row shows the change at once; refused, that row alone goes back and it can be sent again. */
  const saveEdit = async (row: FoodLog) => {
    // A later change of the same food says for itself how it went.
    const isLast = () => !isMoving(changeKey(row.id!));
    try {
      const sent = await changeFood(queryClient, row);
      if (sent && isLast()) void invalidateDiary(queryClient);
    } catch (error) {
      if (!isLast()) return;
      if (isAxiosError(error) && error.response?.status === 404) {
        // Deleted from another device: sending it again would find nothing either.
        toast.error('Ya no estaba: se había borrado');
        void invalidateDiary(queryClient);
        return;
      }
      retryNotice(
        apiErrorMessage(error, 'No se ha podido guardar el cambio'),
        () => void saveEdit(row),
      );
    }
  };

  const handleUpdateLog = () => {
    if (!editingLog) return;
    // A blank or zero amount would save 0 g and wipe the macros of the entry.
    if (!(Number(editingLog.quantity) > 0)) {
      toast.error('Indica una cantidad mayor que 0');
      return;
    }
    const change = {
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
    };
    const { pending } = editingLog;
    const before = savedLogs?.find((log) =>
      pending ? log.clientKey === pending : log.id === editingLog.id,
    );
    // Sent from another tab and not read here yet: what was typed stays until it can be saved.
    if (pending && !before && !correct(pending, change)) {
      toast.error('Este alimento se acaba de enviar. Guarda otra vez.');
      return;
    }
    setEditingLog(null);
    if (before) void saveEdit({ ...before, ...change });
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
    handleEditKcal,
    handleUpdateLog,
    dayLoading: dayLoading && !unread,
    unread,
    setEditingLog,
  };
}
