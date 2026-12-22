import { Reveal } from '@/components/ui/Reveal';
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

// One grid for the three lifts, so on a phone their figures share a column; from tablet up, a column each.
const LIFT_GRID =
  'grid grid-cols-[minmax(0,1fr)_auto_auto] items-baseline gap-x-3 gap-y-2 sm:grid-cols-3 sm:items-start';
const LIFT_ROW = 'contents sm:flex sm:flex-col';
const FIGURE = 'font-bold tabular-nums text-right sm:text-left whitespace-nowrap';
const NOTE = 'text-xs text-[var(--text-secondary)]';

/** The card at its final height: three lifts of two lines, the total and the link. */
function PowerliftingSkeleton() {
  return (
    <LoadingRegion label="Cargando registros de fuerza">
      <div className={LIFT_GRID}>
        {LIFTS.map((lift) => (
          <div key={lift} className={LIFT_ROW}>
            <span style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>
              {LIFT_LABELS[lift]}
            </span>
            <span className={FIGURE}>
              <SkeletonText>182,5 kg</SkeletonText>
            </span>
            <span className={NOTE}>
              <SkeletonText>Entreno · 12 oct</SkeletonText>
              <span className="block whitespace-nowrap">
                <SkeletonText>Estimado: 182,5 kg</SkeletonText>
              </span>
            </span>
          </div>
        ))}
      </div>
      <p className="mt-3" style={{ fontSize: '0.9rem' }}>
        <SkeletonText>Total de récords 547,5 kg · DOTS 350,5</SkeletonText>
      </p>
      <div inert className="mt-2 text-xs text-[var(--text-secondary)]">
        <button type="button" className="reveal-link">
          Cómo se calcula
        </button>
      </div>
    </LoadingRegion>
  );
}

const formatKg = (kg: number) => `${formatNumber(kg, 1)} kg`;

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
        <h3 id="power-title" className="wk-title flex items-center gap-2">
          <Trophy className="size-4" aria-hidden /> Powerlifting
        </h3>
        <span style={{ fontSize: '0.85rem', color: 'var(--text-secondary)' }}>
          {loading ? <SkeletonText>Récords</SkeletonText> : anyMark ? 'Récords' : '1RM estimado'}
        </span>
      </header>
      {loading ? (
        <PowerliftingSkeleton />
      ) : isUnavailable(history) ? (
        <QueryErrorNotice pending={history.isFetching} retry={() => void history.refetch()} />
      ) : !anyLift ? (
        <p style={{ fontSize: '0.9rem', color: 'var(--text-secondary)' }}>
          Registra sentadilla, press banca o peso muerto con barra para consultar las mejores
          estimaciones de fuerza de los últimos 365 días.
        </p>
      ) : (
        <>
          <dl className={LIFT_GRID}>
            {LIFTS.map((lift) => (
              <div key={lift} className={LIFT_ROW}>
                <dt style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>
                  {LIFT_LABELS[lift]}
                </dt>
                <dd className={FIGURE} style={{ color: 'var(--text-primary)' }}>
                  {markOf(lift)
                    ? formatKg(markOf(lift)!.kg)
                    : best[lift]
                      ? formatKg(best[lift].e1rm)
                      : '—'}
                </dd>
                {/* Always there, even empty: it holds the third column of the shared grid. */}
                {anyMark ? (
                  <dd className={NOTE}>
                    {markOf(lift)
                      ? `${markOf(lift)!.context === 'COMPETITION' ? 'Competición' : 'Entreno'} · ${new Date(`${markOf(lift)!.date}T12:00:00`).toLocaleDateString('es-ES', { day: 'numeric', month: 'short' })}`
                      : 'Sin récord'}
                    {best[lift] && (
                      <span className="block">
                        Estimado:{' '}
                        <span className="whitespace-nowrap">{formatKg(best[lift].e1rm)}</span>
                      </span>
                    )}
                  </dd>
                ) : (
                  <dd className={NOTE}>
                    {best[lift] &&
                      new Date(best[lift].date).toLocaleDateString('es-ES', {
                        day: 'numeric',
                        month: 'short',
                      })}
                    {best[lift] && best[lift].actual !== null && (
                      <span className="block">Mejor single: {formatKg(best[lift].actual)}</span>
                    )}
                  </dd>
                )}
              </div>
            ))}
          </dl>
          <p
            className="mt-3 tabular-nums"
            style={{ fontSize: '0.9rem', color: 'var(--text-secondary)' }}
          >
            {allMarks || hasAll ? (
              <>
                {allMarks ? 'Total de récords' : 'Suma de estimaciones'}{' '}
                <strong style={{ color: 'var(--text-primary)' }}>{formatKg(total)}</strong>
                {dots != null && (
                  <>
                    {' · '}
                    {allMarks ? 'DOTS' : 'DOTS estimado'}{' '}
                    <strong style={{ color: 'var(--text-primary)' }}>
                      {formatNumber(Number(dots), 1)}
                    </strong>
                  </>
                )}
              </>
            ) : (
              'Registra los tres básicos para comparar sus estimaciones.'
            )}
          </p>
          <Reveal
            show="Cómo se calcula"
            hide="Ocultar cálculo"
            className="mt-2 text-xs text-[var(--text-secondary)]"
          >
            Últimos 365 días. Epley para series de 2 a 10 repeticiones; una repetición usa la carga
            realizada. La suma combina días distintos y no es un total de competición.
            {dots !== null &&
              ` DOTS usa ${formatKg(bodyweight!)} ${latestWeight ? `del ${new Date(`${latestWeight.date}T12:00:00`).toLocaleDateString('es-ES')}` : 'del peso inicial configurado'}.`}
          </Reveal>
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
