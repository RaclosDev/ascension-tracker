import { formatNumber } from '../utils/formatNumber';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { isAxiosError } from 'axios';
import { format } from 'date-fns';
import { es } from 'date-fns/locale';
import { Footprints, Scale } from 'lucide-react';
import toast from 'react-hot-toast';
import { bodyWriter } from '../lib/pendingWrites';
import { QueryErrorNotice } from '../components/QueryErrorNotice';
import { TrackingNavigation } from '../components/tracking/TrackingNavigation';
import { ActivityCalendar } from '../components/ui/ActivityCalendar';
import { useCalendarEntries, withDayValue } from '../hooks/useCalendarEntries';
import { invalidateBodyViews, weeklyMetricQuery } from '../lib/queries';
import { confirmAction } from '../lib/confirmation';
import { capitalizeFirst } from '../utils/dateHelper';
import { useLocalToday } from '../hooks/use-local-today';
import { applyTrackingChanges, parseTrackingInputs } from '../utils/trackingMutations';

type Metric = 'weight' | 'steps';
const numberFormat = new Intl.NumberFormat('es-ES', { maximumFractionDigits: 0 });
const weightFormat = new Intl.NumberFormat('es-ES', {
  minimumFractionDigits: 1,
  maximumFractionDigits: 1,
});
const oneDecimal = new Intl.NumberFormat('es-ES', { maximumFractionDigits: 1 });
const NO_VALUES: ReadonlyMap<string, number> = new Map();

export default function TrackingMetricPage({ metric }: { metric: Metric }) {
  const today = useLocalToday();
  const [picked, setDate] = useState<string | null>(null);
  // Sin elegir otro día es siempre hoy, aunque la pantalla se quedara abierta desde ayer.
  const date = picked ?? today;
  const entryRef = useRef<HTMLDivElement>(null);
  const query = useCalendarEntries(metric);
  const isWeight = metric === 'weight';
  const title = isWeight ? 'Peso' : 'Pasos';
  const Icon = isWeight ? Scale : Footprints;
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
              onMonth={(day) => setDate(day === today ? null : day)}
              onSelect={(selectedDate) => {
                setDate(selectedDate === today ? null : selectedDate);
                entryRef.current?.focus();
              }}
            />
          </section>
          <div ref={entryRef} tabIndex={-1} aria-label="Registro del día">
            <MetricEntry
              key={date}
              date={date}
              metric={metric}
              value={query.data?.get(date) ?? null}
              label={title}
              icon={<Icon size={18} aria-hidden="true" />}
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
  label,
  icon,
}: {
  date: string;
  metric: Metric;
  value: number | null;
  label: string;
  icon: ReactNode;
}) {
  const queryClient = useQueryClient();
  const [draft, setDraft] = useState<string | null>(null);
  const [wrong, setWrong] = useState<string | null>(null);
  const isWeight = metric === 'weight';
  const saved =
    value === null ? '' : isWeight ? String(value).replace('.', ',') : formatNumber(value);
  const input = draft ?? saved;
  const saveRef = useRef<HTMLButtonElement>(null);
  // The line with what is wrong pushes the button under the navigation: both stay in sight.
  useEffect(() => {
    if (wrong) saveRef.current?.scrollIntoView?.({ block: 'center' });
  }, [wrong]);
  const dateLabel = capitalizeFirst(
    format(new Date(`${date}T00:00:00`), "EEEE d 'de' MMMM", { locale: es }),
  );
  const update = useMutation({
    networkMode: 'always',
    mutationFn: (deleting: boolean) => {
      const current = { weight: null, steps: null, [metric]: value };
      const next = deleting
        ? { weight: null, steps: null }
        : parseTrackingInputs(isWeight ? input : '', isWeight ? '' : input, current);
      return applyTrackingChanges(bodyWriter, date, current, next, (_, savedValue) => {
        queryClient.setQueryData(weeklyMetricQuery(metric).queryKey, (weeks) =>
          withDayValue(weeks, date, savedValue),
        );
      });
    },
    onSuccess: async (arrived, deleting) => {
      if (arrived) await invalidateBodyViews(queryClient);
      setDraft(null);
      if (arrived) toast.success(deleting ? 'Registro eliminado' : 'Registro guardado');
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
          update.mutate(false);
        }}
      >
        <fieldset className="grid gap-3" disabled={update.isPending}>
          <label htmlFor="tracking-metric-value" className="flex items-center gap-2 font-semibold">
            {icon} {label}
          </label>
          <div className="flex flex-wrap items-center gap-2">
            <input
              id="tracking-metric-value"
              className="form-input"
              style={{ width: '9rem' }}
              type="text"
              inputMode={isWeight ? 'decimal' : 'numeric'}
              value={input}
              aria-invalid={wrong ? true : undefined}
              onChange={(event) => {
                setWrong(null);
                setDraft(event.target.value);
              }}
              required
            />
            <span className="text-sm text-[var(--text-secondary)]">
              {isWeight ? 'kg' : 'pasos'}
            </span>
          </div>
          {wrong && (
            <p role="alert" className="food-field-error">
              {wrong}
            </p>
          )}
          <div className="flex flex-wrap gap-2">
            <button
              ref={saveRef}
              type="submit"
              className="btn btn-primary min-h-11"
              disabled={!input.trim() || input.trim() === saved}
            >
              Guardar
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
