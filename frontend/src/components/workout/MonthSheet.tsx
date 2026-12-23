import { useId, useMemo, useState } from 'react';
import { addMonths, differenceInCalendarMonths, format, startOfMonth } from 'date-fns';
import { es } from 'date-fns/locale';
import { useQuery } from '@tanstack/react-query';
import { ChevronLeft, ChevronRight, X } from 'lucide-react';
import { RECORD_DAYS, useRecentWorkouts } from '@/lib/workout/api';
import { formatSessionLength, formatVolume } from '@/lib/workout/format';
import { monthSummary, monthWeight } from '@/lib/workout/monthSummary';
import { useExerciseMap } from '@/lib/workout/use-exercise-map';
import { useSheetDismiss } from '@/hooks/use-sheet-dismiss';
import { useSheetDrag } from '@/hooks/use-sheet-drag';
import { weightsQuery } from '@/lib/queries';
import { capitalizeFirst } from '@/utils/dateHelper';
import { formatNumber } from '@/utils/formatNumber';
import type { RecentWorkout } from '@/lib/workout/types';
import type { WeightEntry } from '@/types/api';

const NO_WORKOUTS: RecentWorkout[] = [];
const NO_WEIGHTS: WeightEntry[] = [];
/** The app reads a year of sessions: with ten months back, the one before is whole too. */
const MONTHS_BACK = 10;
/** A mark needs enough past to beat: further back, almost anything would look like one. */
const MARKS_BACK = 5;

/** A month of training in figures, against the one before. */
export function MonthSheet({ onClose }: { onClose: () => void }) {
  const title = useId();
  const sheet = useSheetDrag(onClose);
  useSheetDismiss(onClose);
  const { data: history = NO_WORKOUTS } = useRecentWorkouts(RECORD_DAYS);
  const { data: weights = NO_WEIGHTS } = useQuery(weightsQuery);
  const catalog = useExerciseMap();
  const [today] = useState(() => new Date());
  const [month, setMonth] = useState(() => startOfMonth(today));
  const back = differenceInCalendarMonths(today, month);
  const first = useMemo(
    () => (history.length ? Math.min(...history.map((w) => w.startedAt)) : null),
    [history],
  );
  const { own, before, beforeUntil, records } = useMemo(
    () => monthSummary(history, month, today),
    [history, month, today],
  );
  const weight = useMemo(
    () => monthWeight(weights, month, beforeUntil),
    [weights, month, beforeUntil],
  );
  const name = (date: Date) => format(date, 'MMMM', { locale: es });
  const rows = [
    {
      label: 'Entrenos',
      value: String(own.count),
      was: String(before.count),
    },
    {
      label: 'Tiempo',
      value: formatSessionLength(own.time),
      was: formatSessionLength(before.time),
    },
    {
      label: 'Volumen',
      value: formatVolume(own.volume),
      was: formatVolume(before.volume),
    },
  ];

  return (
    <>
      <div className="workout-sheet-overlay" aria-hidden="true" onClick={onClose} />
      <div
        ref={sheet}
        className="workout-sheet ws month-sheet"
        role="dialog"
        aria-labelledby={title}
      >
        <div className="workout-sheet-handle" />
        <header className="workout-sheet-header ws-head month-head">
          <button
            type="button"
            className="workout-sheet-close"
            aria-label="Mes anterior"
            disabled={back >= MONTHS_BACK || (first !== null && first >= month.getTime())}
            onClick={() => setMonth(addMonths(month, -1))}
          >
            <ChevronLeft size={20} aria-hidden="true" />
          </button>
          <h2 id={title} className="workout-sheet-title" aria-live="polite">
            {capitalizeFirst(format(month, 'MMMM yyyy', { locale: es }))}
          </h2>
          <button
            type="button"
            className="workout-sheet-close"
            aria-label="Mes siguiente"
            disabled={back === 0}
            onClick={() => setMonth(addMonths(month, 1))}
          >
            <ChevronRight size={20} aria-hidden="true" />
          </button>
          <button
            type="button"
            className="workout-sheet-close"
            aria-label="Cerrar"
            onClick={onClose}
          >
            <X size={20} />
          </button>
        </header>
        <div className="workout-sheet-body">
          <table className="month-figures">
            <thead>
              <tr>
                <td />
                <th scope="col">{capitalizeFirst(name(month))}</th>
                <th scope="col">
                  {capitalizeFirst(name(addMonths(month, -1)))}
                  {beforeUntil && ` (1–${beforeUntil})`}
                </th>
              </tr>
            </thead>
            <tbody>
              {rows.map(({ label, value, was }) => (
                <tr key={label}>
                  <th scope="row">{label}</th>
                  <td>{value}</td>
                  <td>{was}</td>
                </tr>
              ))}
              {weight && (
                <tr>
                  <th scope="row">Peso</th>
                  <td>{formatNumber(weight.last, 1)} kg</td>
                  <td>{weight.before === null ? '—' : `${formatNumber(weight.before, 1)} kg`}</td>
                </tr>
              )}
            </tbody>
          </table>
          {back <= MARKS_BACK && records.length > 0 && (
            <section className="ws-section" aria-label="Marcas">
              <h3 className="ws-label">
                Marcas <span>{records.length}</span>
              </h3>
              <ul className="month-records">
                {records.map((record) => (
                  <li key={`${record.exerciseId}${JSON.stringify(record.variant ?? '')}`}>
                    <span>{catalog.get(record.exerciseId)?.name ?? 'Ejercicio'}</span>
                    <strong>{formatNumber(record.kg, 2)} kg</strong>
                    <small>+{formatNumber(record.kg - record.before, 2)}</small>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </div>
      </div>
    </>
  );
}
