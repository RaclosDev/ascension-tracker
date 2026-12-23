import { withDayValue, withWaiting } from '../hooks/useCalendarEntries';
import { confirmLeave } from '../hooks/use-leave-guard';
import { bodyWriter, usePendingWrites } from '../lib/pendingWrites';
import { QueryErrorNotice } from '../components/QueryErrorNotice';
import { useState, useEffect, useMemo, useRef } from 'react';
import { useQueries, useQuery, useQueryClient, type UseQueryResult } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import { undoNotice } from '../lib/undoNotice';
import { ChevronRight, MessageSquare, Plus } from 'lucide-react';
import { format } from 'date-fns';
import { formatNumber } from '../utils/formatNumber';
import { showDecimal } from '../utils/decimalText';
import { es } from 'date-fns/locale';
import { askWeight, farFromLast } from '../utils/weightHelper';
import { addDaysToDateString } from '../utils/dateHelper';
import { applyTrackingChanges, parseTrackingInputs, stepInput } from '../utils/trackingMutations';
import { DayData, WeekData, TrackingModalData, WeeklyMetricResponse } from '../types/tracking';
import type { WeekSummary } from '../types/api';
import { invalidateBodyViews, settingsQuery, weeklyMetricQuery } from '../lib/queries';
import { WEIGHT_DELTAS, STEPS_DELTAS, mergeWeeksData } from '../utils/trackingHelpers';
import { TrackingNavigation } from '../components/tracking/TrackingNavigation';
import { TrackingEntryModal } from '../components/tracking/TrackingEntryModal';
import { isUnavailable } from '../lib/workout/api';
import { Link } from 'react-router-dom';
import { personName, useMyCoaches } from '../lib/coach/api';
import { weightGoal } from '../utils/weightGoal';
import { useRetryingImport } from '../hooks/use-retrying-import';
import '../styles/athlete-tracking.css';
import {
  TrackingLadder,
  TrackingLadderSkeleton,
  type TrackingMetric,
} from '../components/tracking/TrackingLadder';

// Not in the precache: photos only work online. If it does not arrive, the rest of the page stays.
const loadProgressPhotos = () => import('../components/photos/ProgressPhotosSection');

const METRICS: TrackingMetric[] = ['weight', 'steps', 'calories'];
const SHOWN_KEY = 'tracking_shown';

const initialShown = (): TrackingMetric[] => {
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(SHOWN_KEY) ?? 'null');
    const picked = METRICS.filter((m) => Array.isArray(saved) && saved.includes(m));
    return picked.length ? picked : METRICS;
  } catch {
    return METRICS;
  }
};

const saveShown = (value: TrackingMetric[]) => {
  try {
    localStorage.setItem(SHOWN_KEY, JSON.stringify(value));
  } catch {
    // Ignore storage errors in restricted contexts
  }
};

const asMetric = (weeks: WeekSummary[] | undefined) =>
  weeks as unknown as WeeklyMetricResponse[] | undefined;

/** Fuera del componente: `combine` estable para que TanStack no recalcule en cada render. */
function combineWeeks(results: UseQueryResult<WeekSummary[]>[]) {
  const ready = results.every((r) => r.data !== undefined);
  return {
    data: ready ? results.map((r) => r.data) : undefined,
    isLoading: results.some((r) => r.isLoading),
    // Offline a query waits without failing: it is not the same as having nothing recorded.
    isError: results.some(isUnavailable) || results.some((r) => r.isError),
    isFetching: results.some((r) => r.isFetching),
    refetch: () => Promise.all(results.map((r) => r.refetch())),
  };
}

/** The figures of a day as its fields show them. */
const shownDay = ({ weight, steps }: DayData) => ({
  weight: showDecimal(weight),
  steps: steps !== null ? formatNumber(steps) : '',
});

export default function TrackingPage() {
  const photos = useRetryingImport(loadProgressPhotos);
  const queryClient = useQueryClient();
  // Any mix of metrics at once; the first one shown leads (the big figure and the ladder's bars).
  const [shown, setShown] = useState<TrackingMetric[]>(initialShown);
  useEffect(() => saveShown(shown), [shown]);
  const toggleMetric = (metric: TrackingMetric) =>
    setShown((current) =>
      current.includes(metric)
        ? current.length > 1
          ? current.filter((m) => m !== metric)
          : current
        : METRICS.filter((m) => m === metric || current.includes(m)),
    );

  const [modalData, setModalData] = useState<TrackingModalData | null>(null);
  const [modalWeight, setModalWeight] = useState('');
  const [modalSteps, setModalSteps] = useState('');
  /** The weight as typed when it was asked about: editing it, or another day, asks again. */
  const [asked, setAsked] = useState<{ date: string; typed: string; text: string } | null>(null);
  const doubt =
    asked && asked.date === modalData?.dateStr && asked.typed === modalWeight ? asked.text : null;
  const [isSaving, setIsSaving] = useState(false);
  const savingRef = useRef(false);
  // A coach who asks for a number of daily steps: the athlete sees it while logging theirs.
  const coaches = useMyCoaches().data;
  const coachWithGoal = Array.isArray(coaches) ? coaches.find((c) => c.setup?.stepGoal) : undefined;
  const stepGoal = coachWithGoal?.setup?.stepGoal
    ? { steps: coachWithGoal.setup.stepGoal, coach: coachWithGoal.coach.name || 'tu entrenador' }
    : null;

  // Las mismas claves que el calendario de cada métrica y el Inicio: una sola descarga por endpoint.
  const {
    data: byMetric,
    isLoading,
    isError,
    isFetching,
    refetch: fetchData,
  } = useQueries({
    queries: (['weight', 'steps', 'meals'] as const).map((metric) => weeklyMetricQuery(metric)),
    combine: combineWeeks,
  });

  const waiting = usePendingWrites();
  const weeks = useMemo<WeekData[]>(() => {
    if (!byMetric) return [];
    const [weight, steps, meals] = byMetric;
    return mergeWeeksData(
      asMetric(withWaiting(weight, 'weight', waiting)),
      asMetric(withWaiting(steps, 'steps', waiting)),
      asMetric(meals),
    );
  }, [byMetric, waiting]);

  const handleOpenDayModal = ({
    dateStr,
    dayName,
    dayData,
  }: {
    dateStr: string;
    dayName: string;
    dayData: DayData;
  }) => {
    const dateObj = new Date(dateStr + 'T00:00:00');
    setModalData({
      dateStr,
      dayName,
      dayData,
      fullLabel: format(dateObj, "EEEE d 'de' MMMM", { locale: es }),
    });
    const { weight, steps } = shownDay(dayData);
    setModalWeight(weight);
    setModalSteps(steps);
  };

  const closeModal = async () => {
    if (savingRef.current || !modalData) return;
    const { weight, steps } = shownDay(modalData.dayData);
    if ((modalWeight === weight && modalSteps === steps) || (await confirmLeave()))
      setModalData(null);
  };

  const saveModalChanges = async (deleting: boolean) => {
    if (!modalData || savingRef.current) return;
    const { dateStr, dayData: before } = modalData;
    let next: Pick<DayData, 'weight' | 'steps'>;
    try {
      next = deleting
        ? { weight: null, steps: null }
        : parseTrackingInputs(modalWeight, modalSteps, modalData.dayData);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Datos no v\u00e1lidos');
      return;
    }
    if (next.weight !== null && next.weight !== before.weight && !doubt) {
      const known = weeks.flatMap((week) =>
        week.days.flatMap(({ weight }, i) =>
          weight === null ? [] : [{ date: addDaysToDateString(week.weekStart, i), weight }],
        ),
      );
      const last = farFromLast(next.weight, dateStr, known);
      if (last !== null) {
        setAsked({ date: dateStr, typed: modalWeight, text: askWeight(next.weight, last) });
        return;
      }
    }
    savingRef.current = true;
    setIsSaving(true);
    let changed = false;
    // Kept on the device without a network: there is nothing new to ask the server for.
    let arrived = true;
    try {
      arrived = await applyTrackingChanges(
        bodyWriter,
        modalData.dateStr,
        modalData.dayData,
        next,
        (metric, value) => {
          changed = true;
          queryClient.setQueryData(weeklyMetricQuery(metric).queryKey, (weeks) =>
            withDayValue(weeks, modalData.dateStr, value),
          );
          setModalData(
            (current) =>
              current && { ...current, dayData: { ...current.dayData, [metric]: value } },
          );
        },
      );
      if (changed && arrived)
        undoNotice(deleting ? 'Registros eliminados' : 'Registros guardados', async () => {
          await applyTrackingChanges(bodyWriter, dateStr, next, before, (metric, value) =>
            queryClient.setQueryData(weeklyMetricQuery(metric).queryKey, (weeks) =>
              withDayValue(weeks, dateStr, value),
            ),
          );
          await invalidateBodyViews(queryClient);
        });
      setModalData(null);
    } catch {
      toast.error(
        changed
          ? 'Parte de los cambios se ha guardado. Reintenta para completar el resto.'
          : deleting
            ? 'Error al eliminar. Puedes reintentarlo.'
            : 'Error al guardar. Puedes reintentarlo.',
      );
    } finally {
      if (changed && arrived) {
        await invalidateBodyViews(queryClient);
      }
      savingRef.current = false;
      setIsSaving(false);
    }
  };

  const mostRecentWeight = useMemo(() => {
    for (let w = weeks.length - 1; w >= 0; w--) {
      const days = weeks[w].days;
      for (let d = days.length - 1; d >= 0; d--) {
        const val = days[d]?.weight;
        if (val !== null && val !== undefined) {
          return val;
        }
      }
    }
    return null;
  }, [weeks]);

  const handleDeltaAdjust = (metric: 'weight' | 'steps', delta: number) => {
    const weight = metric === 'weight';
    const next = stepInput(metric, weight ? modalWeight : modalSteps, delta, mostRecentWeight);
    if (next !== null) (weight ? setModalWeight : setModalSteps)(next);
  };

  const goalWeight = useQuery(settingsQuery).data?.goalWeight;

  // The picked figure leads and the other two follow it in every week.
  const metrics = shown;

  if (isLoading && weeks.length === 0) {
    // The page as it will be: its header is real, the weeks are bars.
    return (
      <div className="track">
        <header className="track-head">
          <h1 className="page-title-desktop">Seguimiento</h1>
          <TrackingNavigation />
        </header>
        <TrackingLadderSkeleton metrics={shown} />
      </div>
    );
  }

  return (
    <div className="track">
      <header className="track-head">
        <h1 className="page-title-desktop">Seguimiento</h1>
        <TrackingNavigation />
      </header>
      {isError && <QueryErrorNotice retry={fetchData} pending={isFetching} />}
      {weeks.length === 0 && isError ? null : weeks.length === 0 ? (
        <div className="card track-empty">
          <button
            type="button"
            className="btn btn-primary"
            onClick={() => {
              const today = new Date();
              handleOpenDayModal({
                dateStr: format(today, 'yyyy-MM-dd'),
                dayName: format(today, 'EEE', { locale: es }),
                dayData: { weight: null, steps: null, calories: null },
              });
            }}
          >
            <Plus size={18} aria-hidden="true" /> Registrar hoy
          </button>
        </div>
      ) : (
        <div style={{ opacity: isLoading ? 0.5 : 1, transition: 'opacity 0.2s' }}>
          <TrackingLadder
            weeks={weeks}
            metrics={metrics}
            onOpenDay={handleOpenDayModal}
            onToggleMetric={toggleMetric}
            weightGoal={weightGoal(mostRecentWeight, goalWeight ?? null)}
            stepGoal={stepGoal?.steps}
          />
        </div>
      )}

      {Array.isArray(coaches) &&
        coaches.map(({ linkId, coach }) => (
          <Link
            key={linkId}
            to={`/checkin/${encodeURIComponent(linkId)}`}
            className="card track-checkin"
          >
            <MessageSquare size={18} aria-hidden="true" />
            <span>
              Seguimiento semanal
              {coaches.length > 1 && ` · ${personName(coach)}`}
            </span>
            <ChevronRight size={18} aria-hidden="true" />
          </Link>
        ))}

      {photos && !(isError && weeks.length === 0) && <photos.default />}

      <TrackingEntryModal
        modalData={modalData}
        modalWeight={modalWeight}
        modalSteps={modalSteps}
        doubt={doubt}
        weightDeltas={WEIGHT_DELTAS}
        stepsDeltas={STEPS_DELTAS}
        onWeightChange={setModalWeight}
        onStepsChange={setModalSteps}
        onDeltaAdjust={handleDeltaAdjust}
        hasWeight={mostRecentWeight !== null}
        pending={isSaving}
        onSave={() => void saveModalChanges(false)}
        onDelete={() => void saveModalChanges(true)}
        onClose={() => void closeModal()}
        stepGoal={stepGoal}
      />
    </div>
  );
}
