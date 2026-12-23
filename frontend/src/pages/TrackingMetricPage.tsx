import { formatNumber } from '../utils/formatNumber';
import { useEffect, useRef, useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { isAxiosError } from 'axios';
import { format } from 'date-fns';
import { es } from 'date-fns/locale';
import toast from 'react-hot-toast';
import { undoNotice } from '../lib/undoNotice';
import { bodyWriter } from '../lib/pendingWrites';
import { QueryErrorNotice } from '../components/QueryErrorNotice';
import { MetricStepper } from '../components/tracking/MetricStepper';
import { TrackingNavigation } from '../components/tracking/TrackingNavigation';
import { ActivityCalendar } from '../components/ui/ActivityCalendar';
import { useCalendarEntries, withDayValue } from '../hooks/useCalendarEntries';
import { invalidateBodyViews, weeklyMetricQuery } from '../lib/queries';
import { confirmAction } from '../lib/confirmation';
import { capitalizeFirst } from '../utils/dateHelper';
import { useLocalToday } from '../hooks/use-local-today';
import { confirmLeave, useLeaveGuard } from '../hooks/use-leave-guard';
import { useWeightDoubt } from '../hooks/use-weight-doubt';
import { parseSafeWeight } from '../utils/weightHelper';
import { applyTrackingChanges, parseTrackingInputs, stepInput } from '../utils/trackingMutations';

type Metric = 'weight' | 'steps';
type Day = Record<Metric, number | null>;
const numberFormat = new Intl.NumberFormat('es-ES', { maximumFractionDigits: 0 });
const weightFormat = new Intl.NumberFormat('es-ES', {
  minimumFractionDigits: 1,
  maximumFractionDigits: 1,
});
const oneDecimal = new Intl.NumberFormat('es-ES', { maximumFractionDigits: 1 });
const lastValue = (values?: ReadonlyMap<string, number>) => {
  const day = [...(values?.keys() ?? [])].sort().at(-1);
  return (day && values?.get(day)) || null;
};
const elsewhere = (to: URL) => to.pathname === window.location.pathname;
const NO_VALUES: ReadonlyMap<string, number> = new Map();

export default function TrackingMetricPage({ metric }: { metric: Metric }) {
  const today = useLocalToday();
  const [picked, setDate] = useState<string | null>(null);
  // Sin elegir otro día es siempre hoy, aunque la pantalla se quedara abierta desde ayer.
  const date = picked ?? today;
  const entryRef = useRef<HTMLDivElement>(null);
  // Something typed and not saved: another day or another screen would take it away.
  const [typed, setTyped] = useState(false);
  useLeaveGuard(typed, elsewhere);
  const pick = async (day: string) => {
    if (day !== date && typed && !(await confirmLeave())) return false;
    setDate(day === today ? null : day);
    return true;
  };
  const query = useCalendarEntries(metric);
  const isWeight = metric === 'weight';
  const title = isWeight ? 'Peso' : 'Pasos';
  const formatValue = (value: number) =>
    isWeight ? `${weightFormat.format(value)} kg` : `${numberFormat.format(value)} pasos`;

  return (
    <div>
      <h1 className="page-title-desktop">{title}</h1>
      <TrackingNavigation />
      {query.isError && <QueryErrorNotice retry={query.refetch} pending={query.isFetching} />}
      {/* While it loads, the same calendar and day card, empty and still: nothing moves after. */}
      {(query.data || query.isLoading) && (
        <div
          className="grid gap-4 track-metric-grid"
          aria-busy={query.isLoading || undefined}
          inert={query.isLoading || undefined}
        >
          <section className={query.isLoading ? 'card animate-pulse' : 'card'}>
            <h2 className="sr-only">Calendario</h2>
            <ActivityCalendar
              values={query.data ?? NO_VALUES}
              formatValue={formatValue}
              showIntensity={!isWeight}
              cellText={(value) =>
                isWeight
                  ? weightFormat.format(value)
                  : value < 1000
                    ? String(value)
                    : // From ten thousand on, whole thousands: «14,1k» filled the cell edge to edge.
                      `${(value < 10_000 ? oneDecimal : numberFormat).format(value / 1000)}k`
              }
              selectedDate={date}
              onMonth={(day) => void pick(day)}
              onSelect={(day) => void pick(day).then((moved) => moved && entryRef.current?.focus())}
            />
          </section>
          <div ref={entryRef} tabIndex={-1} aria-label="Registro del día">
            <MetricEntry
              key={date}
              date={date}
              metric={metric}
              value={query.data?.get(date) ?? null}
              last={lastValue(query.data)}
              known={query.data ?? NO_VALUES}
              label={title}
              onTyped={setTyped}
            />
          </div>
        </div>
      )}
    </div>
  );
}

function MetricEntry({
  date,
  metric,
  value,
  last,
  known,
  label,
  onTyped,
}: {
  date: string;
  metric: Metric;
  value: number | null;
  /** The most recent figure there is, to step from on an empty day. */
  last: number | null;
  known: ReadonlyMap<string, number>;
  label: string;
  onTyped: (typed: boolean) => void;
}) {
  const queryClient = useQueryClient();
  const [draft, setDraft] = useState<string | null>(null);
  const [wrong, setWrong] = useState<string | null>(null);
  const { doubt, clear: clearDoubt, passes } = useWeightDoubt();
  const isWeight = metric === 'weight';
  const saved =
    value === null ? '' : isWeight ? String(value).replace('.', ',') : formatNumber(value);
  const input = draft ?? saved;
  const unsaved = draft !== null && draft.trim() !== '' && draft.trim() !== saved;
  useEffect(() => {
    onTyped(unsaved);
    return () => onTyped(false);
  }, [onTyped, unsaved]);
  const type = (text: string) => {
    setWrong(null);
    clearDoubt();
    setDraft(text);
  };
  const saveRef = useRef<HTMLButtonElement>(null);
  // The line with what is wrong pushes the button under the navigation: both stay in sight.
  useEffect(() => {
    if (wrong || doubt) saveRef.current?.scrollIntoView?.({ block: 'center' });
  }, [wrong, doubt]);
  const dateLabel = capitalizeFirst(
    format(new Date(`${date}T00:00:00`), "EEEE d 'de' MMMM", { locale: es }),
  );
  const put = (from: Day, to: Day) =>
    applyTrackingChanges(bodyWriter, date, from, to, (_, savedValue) => {
      queryClient.setQueryData(weeklyMetricQuery(metric).queryKey, (weeks) =>
        withDayValue(weeks, date, savedValue),
      );
    });
  const update = useMutation({
    networkMode: 'always',
    mutationFn: async (deleting: boolean) => {
      const current = { weight: null, steps: null, [metric]: value };
      const next = deleting
        ? { weight: null, steps: null }
        : parseTrackingInputs(isWeight ? input : '', isWeight ? '' : input, current);
      return { arrived: await put(current, next), undo: () => put(next, current) };
    },
    onSuccess: async ({ arrived, undo }, deleting) => {
      if (arrived) await invalidateBodyViews(queryClient);
      setDraft(null);
      if (arrived)
        undoNotice(deleting ? 'Registro eliminado' : 'Registro guardado', async () => {
          await undo();
          await invalidateBodyViews(queryClient);
        });
    },
    onError: (error) => {
      // Without a network the notice is the app's own (queryClient); a second one said the same.
      if (isAxiosError(error) && !error.response) return;
      // What is wrong with the figure is said under it.
      if (error instanceof Error && !isAxiosError(error)) {
        // «Guardado», from the one before, would contradict it.
        toast.dismiss();
        return setWrong(error.message);
      }
      toast.error('No se ha podido actualizar el registro. Vuelve a intentarlo.');
    },
  });

  const save = () => {
    const weight = isWeight ? parseSafeWeight(input) : null;
    const days = () => Array.from(known, ([day, value]) => ({ date: day, weight: value }));
    if (weight !== null && !passes(weight, date, days())) return;
    update.mutate(false);
  };

  const removeEntry = async () => {
    if (
      await confirmAction({
        title: '¿Borrar el registro?',
        description: `Se borrará el registro de ${label.toLocaleLowerCase('es-ES')} de este día.`,
        confirmLabel: 'Borrar',
        destructive: true,
      })
    )
      update.mutate(true);
  };

  return (
    <section className="card" aria-labelledby="tracking-metric-date">
      <h2 id="tracking-metric-date" className="mb-3 font-semibold" aria-live="polite">
        {dateLabel}
      </h2>
      <form
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          save();
        }}
      >
        <fieldset className="grid gap-3" disabled={update.isPending}>
          <MetricStepper
            id="tracking-metric-value"
            metric={metric}
            canStep={!isWeight || last !== null || input.trim() !== ''}
            invalid={!!wrong}
            value={input}
            onChange={type}
            onDelta={(step) => type(stepInput(metric, input, step, last) ?? input)}
          />
          {wrong && (
            <p role="alert" className="food-field-error">
              {wrong}
            </p>
          )}
          {doubt && (
            <p role="alert" className="text-sm font-semibold">
              {doubt}
            </p>
          )}
          <div className="flex flex-wrap gap-2">
            <button
              ref={saveRef}
              type="submit"
              className="btn btn-primary min-h-11"
              disabled={!input.trim() || input.trim() === saved}
            >
              {doubt ? 'Guardar igual' : 'Guardar'}
            </button>
            {value !== null && (
              <button
                type="button"
                className="btn btn-secondary min-h-11"
                onClick={() => void removeEntry()}
              >
                Borrar registro
              </button>
            )}
          </div>
        </fieldset>
      </form>
    </section>
  );
}
