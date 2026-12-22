import { InfoTip } from '@/components/ui/InfoTip';
import { formatNumber } from '@/utils/formatNumber';
import { useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Trophy } from 'lucide-react';
import api from '@/api/client';
import type { WeightEntry } from '@/types/api';
import { settingsQuery, weightsQuery } from '@/lib/queries';
import { isUnavailable, useRecentWorkouts } from '@/lib/workout/api';
import { bestLifts, dotsScore, LIFT_LABELS, type Lift } from '@/lib/powerlifting';
import { QueryErrorNotice } from '../QueryErrorNotice';
import { LoadingRegion, SkeletonText } from '../ui/skeleton';
import '@/styles/athlete-workout.css';

const LIFTS: Lift[] = ['squat', 'bench', 'deadlift'];
const MARK_LIFT = { squat: 'SQUAT', bench: 'BENCH', deadlift: 'DEADLIFT' } as const;

/** A best mark as the coach records it in «Marcas». */
interface OwnMark {
  lift: 'SQUAT' | 'BENCH' | 'DEADLIFT';
  kg: number;
  date: string;
  context: 'TRAINING' | 'COMPETITION';
}

/** The card at its final height: three figures and the total. */
function PowerliftingSkeleton() {
  return (
    <LoadingRegion label="Cargando registros de fuerza">
      <div className="lifts">
        {LIFTS.map((lift) => (
          <div key={lift}>
            <span className="lifts-name">{LIFT_LABELS[lift]}</span>
            <span className="lifts-kg">
              <SkeletonText>182,5</SkeletonText>
            </span>
            <span className="lifts-when">
              <SkeletonText>12 oct</SkeletonText>
            </span>
          </div>
        ))}
      </div>
      <p className="lifts-total">
        <SkeletonText>Total 547,5 kg</SkeletonText>
      </p>
    </LoadingRegion>
  );
}

const formatKg = (kg: number) => `${formatNumber(kg, 1)} kg`;
const shortDay = (date: Date) =>
  date.toLocaleDateString('es-ES', { day: 'numeric', month: 'short' });

export function PowerliftingCard() {
  const history = useRecentWorkouts(365);
  const settings = useQuery(settingsQuery);
  const weights = useQuery(weightsQuery);

  // The record the coach keeps leads: the athlete and the coach read the same figure.
  const marks = useQuery<OwnMark[]>({
    queryKey: ['coaching', 'powerlifting', 'marks'],
    queryFn: () => api.get<OwnMark[]>('/coaching/powerlifting/marks').then((r) => r.data),
    staleTime: 5 * 60 * 1000,
  });
  const markOf = (lift: Lift) => marks.data?.find((m) => m.lift === MARK_LIFT[lift]);
  const anyMark = LIFTS.some((lift) => markOf(lift));
  const best = useMemo(() => bestLifts(history.data ?? []), [history.data]);
  const hasAll = LIFTS.every((l) => best[l]);
  // With a record in all three lifts the total is theirs, the one the coach reads; else the estimates.
  const allMarks = LIFTS.every((l) => markOf(l));
  const total = allMarks
    ? LIFTS.reduce((sum, l) => sum + (markOf(l)?.kg ?? 0), 0)
    : hasAll
      ? LIFTS.reduce((sum, l) => sum + (best[l]?.e1rm ?? 0), 0)
      : 0;
  const latestWeight = weights.data
    ?.filter((w) => Number.isFinite(w.weight) && w.weight > 0)
    .reduce<WeightEntry | undefined>(
      (latest, entry) => (!latest || entry.date > latest.date ? entry : latest),
      undefined,
    );
  const bodyweight = latestWeight?.weight ?? settings.data?.startWeight;
  const dots =
    (allMarks || hasAll) && weights.isSuccess && settings.isSuccess
      ? dotsScore(total, bodyweight, settings.data?.sex)
      : null;
  // All at once: the coach's marks or the DOTS arriving later would move what is below.
  const loading = [history, marks, weights, settings].some((query) => query.isLoading);
  const anyLift = anyMark || LIFTS.some((l) => best[l]);

  return (
    <section className="card mb-6" aria-labelledby="power-title">
      <header className="wk-panel-head">
        <h3 id="power-title" className="wk-title">
          Powerlifting
        </h3>
        {!loading && anyLift && (
          <InfoTip label="Cómo se calcula">
            <span>
              {anyMark ? 'Tus récords anotados.' : 'Tu 1RM estimado de los últimos 365 días.'} Lo
              estimado sale de series de hasta 10 repeticiones (Epley).
            </span>
            {dots !== null && (
              <span>
                DOTS con {formatKg(bodyweight!)}
                {latestWeight && `, del ${shortDay(new Date(`${latestWeight.date}T12:00:00`))}`}.
              </span>
            )}
          </InfoTip>
        )}
      </header>
      {loading ? (
        <PowerliftingSkeleton />
      ) : isUnavailable(history) ? (
        <QueryErrorNotice pending={history.isFetching} retry={() => void history.refetch()} />
      ) : !anyLift ? (
        <p className="lifts-empty">Anota sentadilla, banca o peso muerto para ver tus marcas.</p>
      ) : (
        <>
          <dl className="lifts">
            {LIFTS.map((lift) => {
              const mark = markOf(lift);
              const kg = mark?.kg ?? best[lift]?.e1rm;
              const when = mark ? `${mark.date}T12:00:00` : best[lift]?.date;
              return (
                <div key={lift}>
                  <dt className="lifts-name">{LIFT_LABELS[lift]}</dt>
                  <dd className="lifts-kg">{kg === undefined ? '—' : formatNumber(kg, 1)}</dd>
                  <dd className="lifts-when">
                    {mark?.context === 'COMPETITION' && (
                      <Trophy size={12} aria-label="En competición" />
                    )}
                    {when && shortDay(new Date(when))}
                    {anyMark && !mark && kg !== undefined && ' · est.'}
                  </dd>
                </div>
              );
            })}
          </dl>
          {(allMarks || hasAll) && (
            <p className="lifts-total">
              <span>
                Total <strong>{formatKg(total)}</strong>
              </span>
              {dots != null && (
                <span>
                  DOTS <strong>{formatNumber(Number(dots), 1)}</strong>
                </span>
              )}
            </p>
          )}
          {(weights.isError || settings.isError) && (
            <p className="mt-2 text-sm" role="status">
              No se pudieron cargar los datos para DOTS.{' '}
              <button
                className="underline min-h-11"
                onClick={() => {
                  if (weights.isError) void weights.refetch();
                  if (settings.isError) void settings.refetch();
                }}
              >
                Reintentar
              </button>
            </p>
          )}
        </>
      )}
    </section>
  );
}
