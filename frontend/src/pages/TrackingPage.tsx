import { withWaiting } from '../hooks/useCalendarEntries';
import { confirmLeave } from '../hooks/use-leave-guard';
import { useBodyWrites, writeDay } from '../lib/bodyWrites';
import { QueryErrorNotice } from '../components/QueryErrorNotice';
import { useState, useEffect, useMemo } from 'react';
import { useQueries, useQuery, useQueryClient, type UseQueryResult } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import { ChevronRight, MessageSquare, Plus } from 'lucide-react';
import { format } from 'date-fns';
import { formatNumber } from '../utils/formatNumber';
import { showDecimal } from '../utils/decimalText';
import { es } from 'date-fns/locale';
import { useWeightDoubt } from '../hooks/use-weight-doubt';
import { addDaysToDateString, yearFormat } from '../utils/dateHelper';
import { parseTrackingInputs, stepInput } from '../utils/trackingMutations';
import { DayData, WeekData, TrackingModalData, WeeklyMetricResponse } from '../types/tracking';
import type { WeekSummary } from '../types/api';
import { settingsQuery, weeklyMetricQuery } from '../lib/queries';
import { WEIGHT_DELTAS, STEPS_DELTAS, mergeWeeksData } from '../utils/trackingHelpers';
import { TrackingNavigation } from '../components/tracking/TrackingNavigation';
import { TrackingEntryModal } from '../components/tracking/TrackingEntryModal';
import { isUnavailable } from '../lib/workout/api';
import { Link } from 'react-router-dom';
import { personName, useMyCoaches } from '../lib/coach/api';
import { weightGoal } from '../utils/weightGoal';
import '../styles/athlete-tracking.css';
import {
  TrackingLadder,
  TrackingLadderSkeleton,
  type TrackingMetric,
} from '../components/tracking/TrackingLadder';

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
  const [modalWeight, writeModalWeight] = useState('');
  const [modalSteps, setModalSteps] = useState('');
  const { doubt, clear: clearDoubt, passes } = useWeightDoubt();
  const setModalWeight = (text: string) => {
    clearDoubt();
    writeModalWeight(text);
  };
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

  const waiting = useBodyWrites();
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
      fullLabel: format(dateObj, `EEEE d 'de' MMMM${yearFormat(dateStr, " 'de'")}`, { locale: es }),
    });
    const { weight, steps } = shownDay(dayData);
    setModalWeight(weight);
    setModalSteps(steps);
  };

  const closeModal = async () => {
    if (!modalData) return;
    const { weight, steps } = shownDay(modalData.dayData);
    if ((modalWeight === weight && modalSteps === steps) || (await confirmLeave()))
      setModalData(null);
  };

  const saveModalChanges = (deleting: boolean) => {
    if (!modalData) return;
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
    if (next.weight !== null && next.weight !== before.weight) {
      const known = weeks.flatMap((week) =>
        week.days.flatMap(({ weight }, i) =>
          weight === null ? [] : [{ date: addDaysToDateString(week.weekStart, i), weight }],
        ),
      );
      if (!passes(next.weight, dateStr, known)) return;
    }
    setModalData(null);
    writeDay(
      queryClient,
      dateStr,
      { weight: before.weight, steps: before.steps },
      next,
      deleting ? 'Registros eliminados' : 'Registros guardados',
    );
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
        onSave={() => void saveModalChanges(false)}
        onDelete={() => void saveModalChanges(true)}
        onClose={() => void closeModal()}
        stepGoal={stepGoal}
      />
    </div>
  );
}
