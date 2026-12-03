import { formatNumber } from '../../utils/formatNumber';
import React, { useState, useEffect, useRef, useCallback } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import { Scale, Calendar, Check, Loader2, TrendingDown, TrendingUp, Minus } from 'lucide-react';
import api from '../../api/client';
import { haptics } from '../../lib/haptics';
import { parseSafeWeight } from '../../utils/weightHelper';
import { capitalizeFirst } from '../../utils/dateHelper';

interface QuickWeightCardProps {
  todayLabel: string;
  todayDateStr: string;
  todayWeight?: number;
  recentWeight?: number;
  yesterdayWeight?: number;
  hasTodayWeight: boolean;
  /** `hero`: the weight as the headline of the home sheet, without a card of its own. */
  variant?: 'row' | 'hero';
  /** With a gain goal, going up is the good direction. */
  gaining?: boolean;
}

export const QuickWeightCard = React.memo(function QuickWeightCard({
  todayLabel,
  todayDateStr,
  todayWeight,
  recentWeight,
  yesterdayWeight,
  hasTodayWeight,
  variant = 'row',
  gaining = false,
}: QuickWeightCardProps) {
  const queryClient = useQueryClient();
  const [quickWeight, setQuickWeight] = useState('');
  const [justSaved, setJustSaved] = useState(false);
  const undoToastIdRef = useRef<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  // Seed the field once, when the first weight arrives. Afterwards an empty field is the user
  // clearing it to type a new value, and must stay empty.
  const seeded = useRef(false);
  useEffect(() => {
    if (seeded.current) return;
    const initial = todayWeight ?? recentWeight;
    if (initial === undefined) return;
    seeded.current = true;
    setQuickWeight((current) => (current === '' ? initial.toString().replace('.', ',') : current));
  }, [todayWeight, recentWeight]);

  const invalidateQueries = useCallback(() => {
    queryClient.invalidateQueries({ queryKey: ['weights'] });
    queryClient.invalidateQueries({ queryKey: ['dashboard'] });
    queryClient.invalidateQueries({ queryKey: ['weekSummaries'] });
  }, [queryClient]);

  /** Puts the day back as it was before the save: no weight at all, or the one it had. */
  const undoSave = async (date: string, previous: number | undefined) => {
    try {
      if (previous === undefined) await api.delete(`/weights/${date}`);
      else await api.post('/weights', { date, weight: previous });
      setQuickWeight(previous === undefined ? '' : previous.toString().replace('.', ','));
      invalidateQueries();
      toast.success(previous === undefined ? 'Peso eliminado' : `Peso restaurado: ${previous} kg`);
    } catch {
      toast.error('No se pudo deshacer el peso');
    }
  };

  const addWeightMutation = useMutation({
    mutationFn: (val: number) => api.post('/weights', { date: todayDateStr, weight: val }),
    onSuccess: (_, val) => {
      haptics.success();
      setJustSaved(true);
      setTimeout(() => setJustSaved(false), 2200);

      // Undo toast: dismiss previous if still pending
      if (undoToastIdRef.current) toast.dismiss(undoToastIdRef.current);

      const savedDate = todayDateStr;
      const previous = todayWeight;
      const toastId = toast.success(
        (t) => (
          <span className="flex items-center gap-3">
            <span>
              {hasTodayWeight ? `Peso actualizado: ${val} kg` : `Peso registrado: ${val} kg`}
            </span>
            <button
              className="text-xs font-bold underline opacity-80 hover:opacity-100"
              onClick={() => {
                toast.dismiss(t.id);
                void undoSave(savedDate, previous);
              }}
            >
              Deshacer
            </button>
          </span>
        ),
        { duration: 5000 },
      );
      undoToastIdRef.current = toastId;

      invalidateQueries();
    },
    onError: (err: unknown) => {
      haptics.error();
      const e = err as Error & { response?: { data?: { message?: string; error?: string } } };
      const msg = e.response?.data?.message || e.response?.data?.error || e.message;
      toast.error(msg ? `Error al guardar: ${msg}` : 'Error al registrar peso');
    },
  });

  const saveWeight = useCallback(
    (valueStr?: string) => {
      const val = parseSafeWeight(valueStr ?? quickWeight);
      if (val === null) {
        haptics.error();
        toast.error('Introduce un peso válido en kg (ej: 80.5)');
        return;
      }
      haptics.medium();
      inputRef.current?.blur();
      addWeightMutation.mutate(val);
    },
    [quickWeight, addWeightMutation],
  );

  const isPending = addWeightMutation.isPending;

  // Delta vs yesterday
  const deltaVsYesterday =
    yesterdayWeight !== undefined && parseSafeWeight(quickWeight) !== null
      ? Math.round((parseSafeWeight(quickWeight)! - yesterdayWeight) * 100) / 100
      : null;

  const DeltaIcon =
    deltaVsYesterday === null || deltaVsYesterday === 0
      ? null
      : deltaVsYesterday < 0
        ? TrendingDown
        : deltaVsYesterday > 0
          ? TrendingUp
          : Minus;

  const towardGoal =
    deltaVsYesterday !== null && (gaining ? deltaVsYesterday > 0 : deltaVsYesterday < 0);
  const deltaColor =
    deltaVsYesterday === null || deltaVsYesterday === 0
      ? 'var(--text-secondary)'
      : towardGoal
        ? 'var(--color-success, #34d399)'
        : 'var(--color-fat-strong, #f87171)';

  const parsedCurrent = parseSafeWeight(quickWeight);
  const isDirty =
    parsedCurrent !== null &&
    (todayWeight === undefined || Math.abs(parsedCurrent - todayWeight) > 0.001);

  const registered = hasTodayWeight || justSaved;

  if (variant === 'hero') {
    return (
      <div className="weigh-in">
        <div className="weigh-in-head">
          <label htmlFor="quick-weight-input" className="panel-title">
            Peso de hoy
          </label>
          <span className={`weigh-in-status${registered ? ' is-done' : ''}`}>
            {registered ? <Check size={12} aria-hidden="true" /> : null}
            {registered ? 'Registrado' : 'Sin registrar'}
          </span>
        </div>
        <div className="weigh-in-entry">
          <div className="weigh-in-field">
            <input
              ref={inputRef}
              id="quick-weight-input"
              type="text"
              inputMode="decimal"
              pattern="[0-9]*[.,]?[0-9]*"
              aria-label="Peso corporal de hoy en kilogramos"
              className="weigh-in-input tabular-nums"
              data-dirty={isDirty || undefined}
              value={quickWeight}
              onChange={(e) => setQuickWeight(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && saveWeight()}
              placeholder={
                hasTodayWeight && todayWeight ? todayWeight.toFixed(2).replace('.', ',') : '00,00'
              }
              disabled={isPending}
            />
            <span className="weigh-in-unit" aria-hidden="true">
              kg
            </span>
          </div>
          <button
            type="button"
            onClick={() => saveWeight()}
            disabled={isPending || (registered && !isDirty)}
            className={`btn ${isDirty || !hasTodayWeight ? 'btn-primary' : 'btn-secondary'} btn-press weigh-in-save`}
            aria-label={
              hasTodayWeight ? 'Actualizar peso corporal de hoy' : 'Registrar peso corporal de hoy'
            }
          >
            {isPending ? (
              <Loader2 size={16} className="animate-spin" />
            ) : justSaved ? (
              'Guardado'
            ) : hasTodayWeight ? (
              'Actualizar'
            ) : (
              'Registrar'
            )}
          </button>
        </div>
        <p className="weigh-in-meta">
          {yesterdayWeight !== undefined ? (
            <>
              <span>
                Anterior <span className="tabular-nums">{formatNumber(yesterdayWeight, 2)} kg</span>
              </span>
              {DeltaIcon !== null && deltaVsYesterday !== null && (
                <span className="weigh-in-delta tabular-nums" style={{ color: deltaColor }}>
                  <DeltaIcon size={13} aria-hidden="true" />
                  {deltaVsYesterday > 0 ? '+' : ''}
                  {formatNumber(deltaVsYesterday, 2)} kg
                </span>
              )}
            </>
          ) : (
            <span>Tu primer registro marca el punto de partida.</span>
          )}
        </p>
      </div>
    );
  }

  // Compact row: the weight is the one daily action, so it is the key sheet of the page.
  return (
    <div className="card quick-add-card p-3 sm:p-4 mb-5">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-3">
        <div className="min-w-0 flex-1 basis-40">
          <div className="flex items-center gap-2">
            <Scale size={16} aria-hidden="true" style={{ color: 'var(--text-secondary)' }} />
            <span className="text-sm font-bold" style={{ color: 'var(--text-primary)' }}>
              Peso de hoy
            </span>
            <span
              className="text-[0.68rem] font-bold uppercase tracking-wide"
              style={{
                color: registered ? 'var(--color-success, #34d399)' : 'var(--color-warning)',
              }}
            >
              {registered ? 'Registrado' : 'Pendiente'}
            </span>
          </div>
          <div
            className="mt-0.5 flex flex-wrap items-center gap-x-2 text-[0.72rem]"
            style={{ color: 'var(--text-secondary)' }}
          >
            <span className="flex items-center gap-1">
              <Calendar size={11} aria-hidden="true" /> {capitalizeFirst(todayLabel)}
            </span>
            {yesterdayWeight !== undefined && (
              <span>Ayer: {formatNumber(yesterdayWeight, 2)} kg</span>
            )}
            {DeltaIcon !== null && deltaVsYesterday !== null && (
              <span
                className="flex items-center gap-0.5 font-semibold tabular-nums"
                style={{ color: deltaColor }}
              >
                <DeltaIcon size={12} aria-hidden="true" />
                {deltaVsYesterday > 0 ? '+' : ''}
                {formatNumber(deltaVsYesterday, 2)} kg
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
              onChange={(e) => setQuickWeight(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && saveWeight()}
              placeholder={
                hasTodayWeight && todayWeight ? todayWeight.toFixed(2).replace('.', ',') : '00,00'
              }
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
            disabled={isPending}
            className={`btn ${isDirty || !hasTodayWeight ? 'btn-primary' : 'btn-secondary'} btn-press h-11 px-3.5 text-xs font-semibold flex items-center gap-1.5`}
            aria-label={
              hasTodayWeight ? 'Actualizar peso corporal de hoy' : 'Registrar peso corporal de hoy'
            }
          >
            {isPending ? (
              <Loader2 size={16} className="animate-spin" />
            ) : (
              <>
                <Check size={16} className="stroke-[2.5]" aria-hidden="true" />
                <span>{justSaved ? 'Guardado' : hasTodayWeight ? 'Actualizar' : 'Registrar'}</span>
              </>
            )}
          </button>
        </div>
      </div>
    </div>
  );
});
