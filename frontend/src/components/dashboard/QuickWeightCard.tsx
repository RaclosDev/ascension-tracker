import { formatNumber } from '../../utils/formatNumber';
import React, { useState, useEffect, useRef, useCallback } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { isAxiosError } from 'axios';
import toast from 'react-hot-toast';
import { Check, CloudUpload, Loader2, TrendingDown, TrendingUp, Minus } from 'lucide-react';
import { undoNotice } from '../../lib/undoNotice';
import { haptics } from '../../lib/haptics';
import { apiErrorMessage } from '../../lib/coach/api';
import { bodyConfirmed, invalidateBodyViews } from '../../lib/queries';
import { bodyWriter, isMoving, usePendingWrites } from '../../lib/pendingWrites';
import { useWeightDoubt } from '../../hooks/use-weight-doubt';
import { MAX_WEIGHT_KG, parseSafeWeight, WEIGHT_RANGE } from '../../utils/weightHelper';
import type { WeightEntry } from '../../types/api';

interface QuickWeightCardProps {
  todayDateStr: string;
  todayWeight?: number;
  recentWeight?: number;
  yesterdayWeight?: number;
  weights?: readonly WeightEntry[];
  hasTodayWeight: boolean;
  /** With a gain goal, going up is the good direction. */
  gaining?: boolean;
}

const NO_WEIGHTS: readonly WeightEntry[] = [];

export const QuickWeightCard = React.memo(function QuickWeightCard({
  todayDateStr,
  todayWeight: savedWeight,
  recentWeight,
  yesterdayWeight,
  weights = NO_WEIGHTS,
  hasTodayWeight: hasSaved,
  gaining = false,
}: QuickWeightCardProps) {
  const queryClient = useQueryClient();
  // Written down or deleted without a network: it is today's weight all the same, still to be sent.
  const waiting = usePendingWrites().find((item) => item.id === `weights:${todayDateStr}`);
  const deleted = waiting?.method === 'delete';
  const todayWeight = deleted ? undefined : waiting ? Number(waiting.body.weight) : savedWeight;
  const hasTodayWeight = !deleted && (hasSaved || !!waiting);
  const [quickWeight, setQuickWeight] = useState('');
  const [rejected, setRejected] = useState(false);
  const { doubt, clear: clearDoubt, passes } = useWeightDoubt();
  const [justSaved, setJustSaved] = useState(false);
  const undoToastIdRef = useRef<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  // What the card itself wrote in the field: past midnight that is yesterday's weight, one tap away from
  // being saved as today's. What the user typed stays.
  const written = useRef('');
  const write = useCallback((weight: number | undefined) => {
    written.current = weight === undefined ? '' : weight.toString().replace('.', ',');
    setQuickWeight(written.current);
  }, []);
  const day = useRef(todayDateStr);

  // Seed the field once a day, with today's weight. The last one is only a hint: one tap must not save an
  // old weight as today's. Afterwards an empty field is the user clearing it, and must stay empty.
  const seeded = useRef(false);
  useEffect(() => {
    let empty = quickWeight === '';
    if (day.current !== todayDateStr) {
      day.current = todayDateStr;
      seeded.current = false;
      if (quickWeight === written.current) {
        write(undefined);
        empty = true;
      }
    }
    if (seeded.current || todayWeight === undefined) return;
    seeded.current = true;
    if (empty) write(todayWeight);
  }, [todayWeight, todayDateStr, quickWeight, write]);

  // También el calendario de peso y Seguimiento (`trackingWeeks`), que antes se quedaban 5 min atrás.
  const invalidateQueries = useCallback(() => {
    void invalidateBodyViews(queryClient);
  }, [queryClient]);

  /** Puts the day back as it was before the save: no weight at all, or the one it had. */
  const undoSave = async (date: string, previous: number | undefined) => {
    try {
      const sent =
        previous === undefined
          ? await bodyWriter.delete('/weights', date, () =>
              bodyConfirmed(queryClient, 'weight', date, null),
            )
          : await bodyWriter.post('/weights', { date, weight: previous }, () =>
              bodyConfirmed(queryClient, 'weight', date, previous),
            );
      if (date === day.current) write(previous);
      // Kept on this device it has its own notice.
      if (!sent) return;
      invalidateQueries();
      toast.success(
        previous === undefined
          ? 'Peso eliminado'
          : `Peso restaurado: ${formatNumber(previous, 2)} kg`,
      );
    } catch {
      toast.error('No se pudo deshacer el peso');
    }
  };

  const addWeightMutation = useMutation({
    // Sin red falla y avisa; en pausa, el botón giraba sin fin y el peso se perdía al cerrar.
    networkMode: 'always',
    mutationFn: ({ val, date }: { val: number; date: string; previous?: number }) =>
      bodyWriter.post('/weights', { date, weight: val }, () =>
        bodyConfirmed(queryClient, 'weight', date, val),
      ),
    onSuccess: (sent, { val, date, previous }) => {
      haptics.success();
      write(date === day.current ? val : undefined);
      setJustSaved(true);
      setTimeout(() => setJustSaved(false), 2200);
      // Kept on this device: nothing to undo nor to ask the server for yet.
      if (!sent) return;

      // Undo toast: dismiss previous if still pending
      if (undoToastIdRef.current) toast.dismiss(undoToastIdRef.current);

      const toastId = undoNotice(
        `${previous === undefined ? 'Peso registrado' : 'Peso actualizado'}: ${formatNumber(val, 2)} kg`,
        () => undoSave(date, previous),
      );
      undoToastIdRef.current = toastId;

      invalidateQueries();
    },
    onError: (err: unknown) => {
      haptics.error();
      // Without a network the notice is the app's own (queryClient).
      if (isAxiosError(err) && !err.response) return;
      toast.error(apiErrorMessage(err, 'No se ha podido registrar el peso. Inténtalo de nuevo.'));
    },
  });

  const saveWeight = useCallback(
    (valueStr?: string) => {
      const val = parseSafeWeight(valueStr ?? quickWeight);
      if (val === null) {
        haptics.error();
        setRejected(true);
        return;
      }
      if (!passes(val, todayDateStr, weights)) {
        haptics.error();
        return;
      }
      haptics.medium();
      inputRef.current?.blur();
      // As it was here, whether or not the server had it yet.
      addWeightMutation.mutate({ val, date: todayDateStr, previous: todayWeight });
    },
    [quickWeight, addWeightMutation, passes, todayDateStr, weights, todayWeight],
  );

  const isPending = addWeightMutation.isPending;

  // Delta vs yesterday
  const deltaVsYesterday =
    yesterdayWeight !== undefined && parseSafeWeight(quickWeight) !== null
      ? // From the figures as they are read, or 139,4 and 139,9 would be 0,4 apart.
        (Math.round(parseSafeWeight(quickWeight)! * 10) - Math.round(yesterdayWeight * 10)) / 10
      : null;

  const DeltaIcon =
    deltaVsYesterday === null || deltaVsYesterday === 0
      ? null
      : deltaVsYesterday < 0
        ? TrendingDown
        : deltaVsYesterday > 0
          ? TrendingUp
          : Minus;

  // Colour only for good news; the wrong way reads as the figure it is, the same as in Seguimiento.
  const towardGoal =
    deltaVsYesterday !== null && (gaining ? deltaVsYesterday > 0 : deltaVsYesterday < 0);
  const deltaColor = towardGoal ? 'var(--color-success, #34d399)' : 'var(--text-secondary)';

  const parsedCurrent = parseSafeWeight(quickWeight);
  const isDirty =
    parsedCurrent !== null &&
    (todayWeight === undefined || Math.abs(parsedCurrent - todayWeight) > 0.001);

  // Only once it can no longer become a valid figure: «8» is on its way to «80».
  const outOfRange = rejected || Number(quickWeight.replace(',', '.')) > MAX_WEIGHT_KG;

  // The weight is the one daily action, so it is the key sheet of the page.
  return (
    <div className="card quick-add-card p-3 sm:p-4 mb-5">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-3">
        <div className="min-w-0 flex-1 basis-40">
          {/* Whether it is done today is said once, in «Hoy»; here, only the entry and how it moves. */}
          <div
            className="flex flex-wrap items-center gap-x-2 text-sm"
            style={{ color: 'var(--text-secondary)' }}
          >
            {yesterdayWeight !== undefined && (
              <span>Anterior {formatNumber(yesterdayWeight, 1)}</span>
            )}
            {DeltaIcon !== null && deltaVsYesterday !== null && (
              <span
                className="flex items-center gap-0.5 font-semibold tabular-nums"
                style={{ color: deltaColor }}
              >
                <DeltaIcon size={12} aria-hidden="true" />
                {deltaVsYesterday > 0 ? '+' : '−'}
                {formatNumber(Math.abs(deltaVsYesterday), 1)} kg
              </span>
            )}
          </div>
        </div>

        <div className="flex items-center gap-2">
          <label htmlFor="quick-weight-input" className="sr-only">
            Peso corporal de hoy
          </label>
          <div className="relative flex w-[132px] items-center">
            <input
              ref={inputRef}
              id="quick-weight-input"
              type="text"
              inputMode="decimal"
              pattern="[0-9]*[.,]?[0-9]*"
              aria-label="Peso corporal de hoy en kilogramos"
              className="quick-add-input min-h-11 w-full rounded-md border py-1 pl-3 pr-8 text-center text-2xl font-black tabular-nums outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-primary)]"
              style={{
                background: 'var(--bg-input)',
                color: 'var(--text-primary)',
                borderColor: isDirty ? 'var(--accent-primary)' : 'var(--border-medium)',
              }}
              value={quickWeight}
              onChange={(e) => {
                setRejected(false);
                clearDoubt();
                setQuickWeight(e.target.value);
              }}
              onKeyDown={(e) => e.key === 'Enter' && saveWeight()}
              placeholder={(todayWeight ?? recentWeight)?.toString().replace('.', ',') ?? '00,0'}
              disabled={isPending}
            />
            <span
              className="pointer-events-none absolute right-2.5 text-xs font-bold"
              style={{ color: 'var(--text-secondary)' }}
            >
              kg
            </span>
          </div>

          <button
            type="button"
            onClick={() => saveWeight()}
            disabled={isPending || (!isDirty && (parsedCurrent !== null || !quickWeight.trim()))}
            className={`btn ${isDirty ? 'btn-primary' : 'btn-secondary'} btn-press h-11 px-3.5 text-xs font-semibold flex items-center gap-1.5`}
            aria-label={
              doubt
                ? 'Guardar igual'
                : hasTodayWeight
                  ? 'Actualizar peso corporal de hoy'
                  : 'Registrar peso corporal de hoy'
            }
          >
            {isPending ? (
              <Loader2 size={16} className="animate-spin" />
            ) : (
              <>
                {waiting && !isMoving(waiting.id) && !isDirty ? (
                  <CloudUpload size={16} aria-hidden="true" />
                ) : (
                  <Check size={16} className="stroke-[2.5]" aria-hidden="true" />
                )}
                <span>
                  {doubt
                    ? 'Guardar igual'
                    : justSaved
                      ? 'Guardado'
                      : hasTodayWeight
                        ? 'Actualizar'
                        : 'Registrar'}
                </span>
              </>
            )}
          </button>
        </div>
      </div>
      {doubt && (
        <p role="alert" className="mt-2 text-sm font-semibold">
          {doubt}
        </p>
      )}
      {outOfRange && (
        <p role="alert" className="mt-2 text-sm" style={{ color: 'var(--color-danger)' }}>
          {WEIGHT_RANGE}
        </p>
      )}
    </div>
  );
});
