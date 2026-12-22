import { useNow } from '@/hooks/use-now';
import { formatRest } from '@/lib/workout/format';
import { useWorkoutStore } from '@/lib/workout/store';
import '@/styles/workout-live.css';

export function RestBanner() {
  const restUntil = useWorkoutStore((s) => s.restUntil);
  const skipRest = useWorkoutStore((s) => s.skipRest);
  const adjustRest = useWorkoutStore((s) => s.adjustRest);
  const restPreset = useWorkoutStore((s) => s.restPreset);
  const restTotal = useWorkoutStore((s) => s.restTotal);
  // With every set ticked, «Terminar» is the one action left: skipping steps back.
  const over = useWorkoutStore(
    (s) => !!s.active?.exercises.every((ex) => ex.sets.every((set) => set.completed)),
  );
  const now = useNow(!!restUntil, 200);

  // The sound and the notification at the end of the rest come from useRestFinishedAlert, mounted in the app shell.

  if (!restUntil || restUntil <= now) return null;

  const remaining = Math.max(0, Math.ceil((restUntil - now) / 1000));
  const total = Math.max(restTotal ?? restPreset, remaining);
  const progress = 1 - remaining / total;

  return (
    <div className="rest-bar" role="timer" aria-label="Descanso">
      <i style={{ transform: `scaleX(${Math.min(1, progress)})` }} aria-hidden="true" />
      <strong>{formatRest(remaining)}</strong>
      <button
        type="button"
        className="btn btn-secondary"
        aria-label="Quitar 15 segundos"
        onClick={() => adjustRest(-15)}
      >
        −15
      </button>
      <button
        type="button"
        className="btn btn-secondary"
        aria-label="Añadir 15 segundos"
        onClick={() => adjustRest(15)}
      >
        +15
      </button>
      <button
        type="button"
        className={`btn ${over ? 'btn-secondary' : 'btn-primary'}`}
        onClick={skipRest}
      >
        Omitir
      </button>
    </div>
  );
}
