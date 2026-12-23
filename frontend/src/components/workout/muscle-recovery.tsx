import { setDone } from '@/lib/workout/format';
import { useState } from 'react';
import { BatteryFull, ChevronRight } from 'lucide-react';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { type Exercise, type RecentWorkout } from '@/lib/workout/types';
import { getExerciseMap } from '@/lib/workout/exercises';

const INDIVIDUAL_MUSCLES: Record<string, { label: string }> = {
  pecho: { label: 'Pecho' },
  hombros: { label: 'Hombros' },
  triceps: { label: 'Tríceps' },
  dorsales: { label: 'Dorsales' },
  espalda_alta: { label: 'Espalda alta' },
  biceps: { label: 'Bíceps' },
  trapecios: { label: 'Trapecios' },
  lumbares: { label: 'Lumbares' },
  antebrazos: { label: 'Antebrazos' },
  cuadriceps: { label: 'Cuádriceps' },
  gluteos: { label: 'Glúteos' },
  femorales: { label: 'Femorales' },
  gemelos: { label: 'Gemelos' },
  aductores: { label: 'Aductores' },
  abdominales: { label: 'Abdominales' },
};

const MAX_SETS_FATIGUE = 100; // 10 sets * 10 max points = 100 points for 100% fatigue on a single muscle
const RECOVERY_MS = 72 * 60 * 60 * 1000;

export function MuscleRecovery({
  history,
  customExercises = [],
}: {
  history: RecentWorkout[];
  customExercises?: Exercise[];
}) {
  const [modalOpen, setModalOpen] = useState(false);
  const catalog = getExerciseMap(customExercises);
  const now = Date.now();

  const fatigueScores: Record<string, number> = {};
  Object.keys(INDIVIDUAL_MUSCLES).forEach((m) => {
    fatigueScores[m] = 0;
  });

  history.forEach((workout) => {
    const timeSince = now - workout.finishedAt;
    if (timeSince > RECOVERY_MS) return;

    // Fatigue weight decreases over 72 hours (1.0 at 0h, 0.0 at 72h)
    const weight = 1 - timeSince / RECOVERY_MS;

    workout.exercises.forEach((ex) => {
      const dbEx = catalog.get(ex.exerciseId);
      if (!dbEx) return;

      const muscle = dbEx.muscle?.toLowerCase() || '';
      const setsCount = ex.sets.filter(setDone).length;

      const applyFatigue = (targetMuscle: string, points: number) => {
        const fatigueAdded = setsCount * weight * points;
        if (fatigueScores[targetMuscle] !== undefined) {
          fatigueScores[targetMuscle] += fatigueAdded;
        }
      };

      if (dbEx.synergists) {
        Object.entries(dbEx.synergists).forEach(([synMuscle, score]) => {
          applyFatigue(synMuscle.toLowerCase(), score);
        });
      } else {
        // Fallback if no synergists exist: 10 points to the primary muscle
        applyFatigue(muscle, 10);
      }
    });
  });

  const allMuscles = Object.entries(INDIVIDUAL_MUSCLES)
    .map(([key, group]) => {
      const score = fatigueScores[key];
      const fatiguePct = Math.min(100, Math.round((score / MAX_SETS_FATIGUE) * 100));
      const recoveryPct = 100 - fatiguePct;
      return { key, label: group.label, recoveryPct, fatiguePct };
    })
    .sort((a, b) => a.recoveryPct - b.recoveryPct);

  const musclesToRecover = allMuscles.filter((m) => m.recoveryPct < 100);
  const displayedMuscles = musclesToRecover.slice(0, 5);

  return (
    <>
      <div className="card flex flex-col justify-between h-full min-h-[190px] p-3 sm:p-4">
        <div className="flex flex-1 flex-col">
          <div className="wk-mini-head flex items-center justify-between mb-2.5">
            <button
              type="button"
              onClick={() => setModalOpen(true)}
              className="flex items-center gap-1 min-h-11 -my-3 text-left group cursor-pointer hover:opacity-85 transition-opacity"
              aria-label="Ver detalle de recuperación muscular"
            >
              <h3
                className="text-xs sm:text-sm font-bold tracking-tight"
                style={{ color: 'var(--text-primary)' }}
              >
                Recuperación
              </h3>
              <ChevronRight
                size={13}
                className="text-muted-foreground transition-transform group-hover:translate-x-0.5 max-[359px]:hidden"
              />
            </button>
            <span
              className="text-[10px] font-semibold px-1.5 py-0.5 rounded"
              style={{ color: 'var(--text-secondary)', background: 'var(--bg-glass-strong)' }}
            >
              72h
            </span>
          </div>

          {musclesToRecover.length === 0 ? (
            // Centrado en todo el alto de la tarjeta: con la del mapa al lado, no queda un hueco abajo.
            <div className="flex flex-1 flex-col items-center justify-center py-5 text-center">
              <div className="w-9 h-9 sm:w-14 sm:h-14 rounded-full border border-[var(--border-subtle)] flex items-center justify-center mb-1.5 sm:mb-3 text-[var(--color-success)]">
                <BatteryFull className="size-[18px] sm:size-7" aria-hidden />
              </div>
              <p
                className="text-xs sm:text-lg font-semibold"
                style={{ color: 'var(--text-primary)' }}
              >
                100 % recuperado
              </p>
              <p className="text-[10px] sm:text-sm" style={{ color: 'var(--text-secondary)' }}>
                Todos los músculos listos
              </p>
            </div>
          ) : (
            <div className="flex flex-col gap-2">
              {displayedMuscles.map(({ key, label, recoveryPct }) => {
                const barColor = 'var(--accent-primary)';

                return (
                  <div key={key} className="flex flex-col gap-1 min-w-0">
                    <div className="flex items-baseline justify-between text-xs leading-none">
                      <span
                        className="font-medium truncate text-[var(--text-primary)]"
                        title={label}
                      >
                        {label}
                      </span>
                      <span className="text-[10.5px] font-bold tabular-nums ml-1 flex-shrink-0 text-[var(--text-secondary)]">
                        {recoveryPct} %
                      </span>
                    </div>
                    <div
                      className="w-full h-1.5 rounded-full overflow-hidden"
                      style={{ background: 'var(--bg-secondary)' }}
                    >
                      <div
                        className="h-full rounded-full transition-[width] duration-700 ease-out"
                        style={{ width: `${recoveryPct}%`, background: barColor }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {musclesToRecover.length > 5 ? (
          <button
            type="button"
            onClick={() => setModalOpen(true)}
            className="text-[11px] font-semibold text-center mt-0.5 -mb-3 min-h-11 w-full text-[var(--accent-primary-light)] hover:underline flex items-center justify-center gap-0.5 cursor-pointer"
          >
            +{musclesToRecover.length - 5} más · Ver todos
          </button>
        ) : (
          musclesToRecover.length > 0 && (
            <button
              type="button"
              onClick={() => setModalOpen(true)}
              className="text-[11px] font-medium text-center mt-0.5 -mb-3 min-h-11 w-full text-[var(--text-muted)] hover:text-[var(--text-secondary)] transition-colors cursor-pointer"
            >
              Ver detalle
            </button>
          )
        )}
      </div>

      <Dialog open={modalOpen} onOpenChange={setModalOpen}>
        <DialogContent className="recovery-sheet" aria-describedby={undefined}>
          <DialogHeader>
            <DialogTitle>Recuperación</DialogTitle>
          </DialogHeader>
          <ul className="recovery-list">
            {allMuscles.map(({ key, label, recoveryPct }) => (
              <li key={key}>
                <span>{label}</span>
                <strong className="tabular-nums">{recoveryPct} %</strong>
                <span className="recovery-bar" aria-hidden="true">
                  <span style={{ width: `${recoveryPct}%` }} />
                </span>
              </li>
            ))}
          </ul>
        </DialogContent>
      </Dialog>
    </>
  );
}
