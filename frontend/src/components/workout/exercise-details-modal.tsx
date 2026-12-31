import { ExerciseTrend } from './ExerciseTrend';
import { exerciseHistoryStats } from '../../utils/exerciseHistoryStats';
import { clockOf, setText } from '@/lib/workout/format';
import { exerciseGif } from '@/lib/workout/exerciseThumb';
import { doseUnit } from '@/lib/workout/hold';
import { VariantSelector } from './variant-selector';
import { useMemo, useState } from 'react';
import { format } from 'date-fns';
import { es } from 'date-fns/locale';
import {
  Dialog,
  DialogContentFullScreen,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from '@/components/ui/dialog';
import { Dumbbell } from 'lucide-react';
import { useRecentWorkouts, useWorkoutPreferencesActions } from '@/lib/workout/api';

import { MUSCLE_LABEL, type Exercise } from '@/lib/workout/types';
import { formatNumber } from '@/utils/formatNumber';
import { equipmentLabel } from '@/lib/workout/equipmentOptions';

/** The best mark, in what the exercise is measured by. */
function best(stats: NonNullable<ReturnType<typeof exerciseHistoryStats>>): [string, string] {
  if (!stats.sessions.length) return ['—', ''];
  switch (stats.measure) {
    case 'weight':
      return [formatNumber(stats.maxWeight, 2), 'kg máximo'];
    case 'distance':
      return [formatNumber(stats.maxDistance, 2), 'km máximo'];
    case 'time':
      return [clockOf(stats.maxTime), 'tiempo máximo'];
    case 'seconds':
      return [String(stats.maxReps || '—'), 'segundos máximo'];
    case 'reps':
      return [String(stats.maxReps || '—'), 'repeticiones máximo'];
  }
}

interface Props {
  exercise: Exercise | null;
  onClose: () => void;
}

export function ExerciseDetailsModal({ exercise, onClose }: Props) {
  const recent = useRecentWorkouts(365);
  const { data: history = [] } = recent;
  const { prefs, addGripOption, addMachineOption } = useWorkoutPreferencesActions();
  const globalMachines = prefs?.globalMachines || [];
  const globalGrips = prefs?.globalGrips || [];
  const exerciseVariants = useMemo(() => prefs?.exerciseVariants || {}, [prefs?.exerciseVariants]);
  const customGifs = prefs?.exerciseGifs || {};
  const [filterGrip, setFilterGrip] = useState<string>('ALL');
  const [filterMachine, setFilterMachine] = useState<string>('ALL');

  const customGripsArray = useMemo(() => {
    return exercise ? exerciseVariants[exercise.id]?.grips || [] : [];
  }, [exercise, exerciseVariants]);

  const customMachinesArray = useMemo(() => {
    return exercise ? exerciseVariants[exercise.id]?.machines || [] : [];
  }, [exercise, exerciseVariants]);

  const { historicalGrips, historicalMachines } = useMemo(() => {
    if (!exercise) return { historicalGrips: [], historicalMachines: [] };
    const grips = new Set<string>();
    const machines = new Set<string>();

    for (const w of history) {
      for (const ex of w.exercises) {
        if (ex.exerciseId !== exercise.id) continue;
        if (ex.variant?.machine) {
          machines.add(ex.variant.machine);
        }
        if (ex.variant?.grip) {
          grips.add(ex.variant.grip);
        }
      }
    }
    return {
      historicalGrips: Array.from(new Set([...Array.from(grips), ...customGripsArray])).sort(),
      historicalMachines: Array.from(
        new Set([...Array.from(machines), ...customMachinesArray]),
      ).sort(),
    };
  }, [exercise, history, customGripsArray, customMachinesArray]);

  const unit = exercise
    ? doseUnit({
        exerciseId: exercise.id,
        exerciseName: exercise.name,
        muscle: exercise.muscle,
      })
    : '';
  const stats = useMemo(
    () => exerciseHistoryStats(exercise?.id, history, filterGrip, filterMachine, unit),
    [exercise, history, filterGrip, filterMachine, unit],
  );

  const everDone = useMemo(
    () => !!exerciseHistoryStats(exercise?.id, history, 'ALL', 'ALL')?.sessions.length,
    [exercise, history],
  );

  if (!exercise) return null;
  const [mark, markOf] = stats ? best(stats) : ['—', ''];

  return (
    <Dialog
      open={!!exercise}
      onOpenChange={(open) => {
        if (!open) {
          onClose();
          // Reset filters when closing
          setTimeout(() => {
            setFilterGrip('ALL');
            setFilterMachine('ALL');
          }, 300);
        }
      }}
    >
      <DialogContentFullScreen
        style={{
          padding: 0,
          background: 'var(--bg-primary)',
          display: 'flex',
          flexDirection: 'column',
        }}
      >
        <DialogHeader style={{ display: 'none' }}>
          <DialogTitle>Detalles de {exercise.name}</DialogTitle>
          <DialogDescription>Estadísticas e historial del ejercicio.</DialogDescription>
        </DialogHeader>

        {/* Header Section */}
        <div
          style={{
            padding: 'calc(env(safe-area-inset-top, 44px) + 1.5rem) 1.5rem 1.5rem 1.5rem',
            background: 'var(--bg-secondary)',
            borderBottom: '1px solid var(--border-color)',
            display: 'flex',
            alignItems: 'center',
            gap: '1rem',
          }}
        >
          {customGifs[exercise.id] !== 'none' && (customGifs[exercise.id] || exercise.gifUrl) ? (
            <img
              src={exerciseGif(customGifs[exercise.id] || exercise.gifUrl || '')}
              alt={exercise.name}
              loading="lazy"
              decoding="async"
              style={{
                width: '64px',
                height: '64px',
                borderRadius: '12px',
                objectFit: 'cover',
                background: 'var(--bg-primary)',
                border: '1px solid rgba(255,255,255,0.1)',
              }}
            />
          ) : (
            <div
              style={{
                width: '64px',
                height: '64px',
                borderRadius: '12px',
                background: 'var(--bg-primary)',
                border: '1px solid rgba(255,255,255,0.1)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <Dumbbell size={28} style={{ color: 'var(--text-secondary)' }} />
            </div>
          )}
          <div style={{ minWidth: 0, paddingRight: '2.5rem' }}>
            <h2 style={{ fontSize: '1.25rem', fontWeight: 700, color: 'var(--text-primary)' }}>
              {exercise.name}
            </h2>
            <p
              style={{
                marginTop: '0.25rem',
                fontSize: '0.85rem',
                color: 'var(--text-secondary)',
                fontWeight: 600,
              }}
            >
              {MUSCLE_LABEL[exercise.muscle]} · {equipmentLabel(exercise.equipment)}{' '}
              {exercise.custom ? '· Personalizado' : ''}
            </p>
          </div>
        </div>

        {/* Scrollable Content */}
        <div
          style={{
            overflowY: 'auto',
            padding: '1.5rem',
            display: 'flex',
            flexDirection: 'column',
            gap: '1.5rem',
          }}
        >
          {/* Filters */}
          {everDone &&
            (historicalGrips.length > 0 ||
              historicalMachines.length > 0 ||
              exercise.equipment === 'maquina' ||
              exercise.equipment === 'polea' ||
              exercise.equipment === 'multipower') && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
                {(unit !== 'min' || historicalGrips.length > 0) && (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
                    <span
                      style={{
                        fontSize: '0.75rem',
                        color: 'var(--text-secondary)',
                        fontWeight: 600,
                      }}
                    >
                      Filtrar por agarre
                    </span>
                    <VariantSelector
                      type="grip"
                      value={filterGrip === 'ALL' ? undefined : filterGrip}
                      onChange={(val) => setFilterGrip(val || 'ALL')}
                      historicalOptions={historicalGrips}
                      globalOptions={globalGrips}
                      onAddOption={(value) => addGripOption(exercise.id, value)}
                    />
                  </div>
                )}

                {(historicalMachines.length > 0 ||
                  exercise.equipment === 'maquina' ||
                  exercise.equipment === 'polea' ||
                  exercise.equipment === 'multipower') && (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
                    <span
                      style={{
                        fontSize: '0.75rem',
                        color: 'var(--text-secondary)',
                        fontWeight: 600,
                      }}
                    >
                      Filtrar por máquina
                    </span>
                    <VariantSelector
                      type="machine"
                      value={filterMachine === 'ALL' ? undefined : filterMachine}
                      onChange={(val) => setFilterMachine(val || 'ALL')}
                      historicalOptions={historicalMachines}
                      globalOptions={globalMachines}
                      onAddOption={(value) => addMachineOption(exercise.id, value)}
                    />
                  </div>
                )}
              </div>
            )}

          {/* Best weight, and the best in each rep range. */}
          {everDone && (
            <section className="card ex-best">
              <h3 className="sr-only">Récords</h3>
              <p className="ex-best-max">
                {mark}
                <span>{markOf}</span>
              </p>
              <p className="ex-best-span">Últimos 12 meses</p>
              {stats && (
                <ExerciseTrend
                  sessions={stats.sessions}
                  measure={stats.measure}
                  held={unit === 's'}
                />
              )}
              {stats?.measure === 'distance' && stats.maxTime > 0 && (
                <dl>
                  <div>
                    <dt>Tiempo máximo</dt>
                    <dd>{clockOf(stats.maxTime)}</dd>
                  </div>
                </dl>
              )}
              {stats?.measure === 'weight' && unit !== 's' && (
                <dl>
                  {Object.entries(stats?.maxWeightPerRange || {}).map(([range, weight]) => (
                    <div key={range}>
                      <dt>
                        ×{range.replace('-', '–')}
                        <span className="sr-only"> repeticiones</span>
                      </dt>
                      <dd>{weight > 0 ? formatNumber(weight, 2) : '—'}</dd>
                    </div>
                  ))}
                </dl>
              )}
            </section>
          )}

          {!everDone && recent.data && (
            <p className="ex-best-span">Sin series en los últimos 12 meses</p>
          )}

          {/* Muscles Section */}
          <div className="card">
            <h3
              style={{
                fontSize: '1rem',
                fontWeight: 700,
                color: 'var(--text-primary)',
                marginBottom: '1rem',
                display: 'flex',
                alignItems: 'center',
                gap: '0.5rem',
              }}
            >
              Músculos
            </h3>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
              {(() => {
                const syns = (
                  exercise.synergists && Object.keys(exercise.synergists).length > 0
                    ? Object.entries(exercise.synergists).sort(
                        ([, a], [, b]) => (b as number) - (a as number),
                      )
                    : [[exercise.muscle, 10]]
                ) as [string, number][];

                return syns.map(([muscle, score]) => (
                  <div key={muscle} style={{ display: 'flex', alignItems: 'center', gap: '1rem' }}>
                    <span
                      style={{
                        fontSize: '0.85rem',
                        fontWeight: 600,
                        color: 'var(--text-primary)',
                        width: '100px',
                        textTransform: 'capitalize',
                        flexShrink: 0,
                      }}
                    >
                      {MUSCLE_LABEL[muscle as import('@/lib/workout/types').MuscleGroup] || muscle}
                    </span>
                    <div
                      role="img"
                      aria-label={`${score} de 10`}
                      style={{
                        flex: 1,
                        height: '8px',
                        background: 'var(--bg-primary)',
                        borderRadius: '5px',
                        overflow: 'hidden',
                      }}
                    >
                      <div
                        style={{
                          height: '100%',
                          width: `${(Number(score) / 10) * 100}%`,
                          background:
                            Number(score) >= 8
                              ? 'var(--gradient-primary)'
                              : Number(score) >= 5
                                ? 'var(--accent-primary-light)'
                                : 'var(--text-muted)',
                          borderRadius: '5px',
                          transition: 'width 0.3s ease',
                        }}
                      />
                    </div>
                  </div>
                ));
              })()}
            </div>
          </div>

          {/* History List */}
          {everDone && (
            <div className="card">
              <h3
                style={{
                  fontSize: '1rem',
                  fontWeight: 700,
                  color: 'var(--text-primary)',
                  marginBottom: '1rem',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '0.5rem',
                }}
              >
                Historial
              </h3>

              {stats?.sessions.length === 0 ? (
                <p
                  style={{
                    fontSize: '0.9rem',
                    color: 'var(--text-secondary)',
                    textAlign: 'center',
                    padding: '2rem 0',
                  }}
                >
                  Sin sesiones
                </p>
              ) : (
                <ul className="ex-sessions">
                  {stats?.sessions.map((session, idx) => (
                    <li key={idx}>
                      <p>
                        <strong>{session.name}</strong>
                        <span>{format(session.date, 'd MMM', { locale: es })}</span>
                      </p>
                      <p>
                        {session.sets
                          .map((set) => setText(set, unit).replaceAll(' ', '\u00a0'))
                          .join('   ')}
                      </p>
                      {session.variant && <small>{session.variant}</small>}
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}
        </div>
      </DialogContentFullScreen>
    </Dialog>
  );
}
