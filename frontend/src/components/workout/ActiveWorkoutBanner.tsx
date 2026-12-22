import { useNavigate, useLocation } from 'react-router-dom';
import { useWorkoutStore } from '@/lib/workout/store';
import { useNow } from '@/hooks/use-now';
import { useRestFinishedAlert } from '@/hooks/workout/use-rest-finished-alert';
import { formatDuration, formatRest } from '@/lib/workout/format';
import { Dumbbell, ChevronUp, Timer, Edit3 } from 'lucide-react';

export function ActiveWorkoutBanner() {
  const navigate = useNavigate();
  const location = useLocation();
  const activeWorkout = useWorkoutStore((s) => s.active);
  const restUntil = useWorkoutStore((s) => s.restUntil);
  const isEditing = Boolean(activeWorkout?.editingId);
  const now = useNow(activeWorkout !== null && !isEditing, 500);
  useRestFinishedAlert();

  // Solo mostrar cuando hay un entreno activo y NO estamos en la pantalla de entreno
  if (!activeWorkout || location.pathname.startsWith('/workout')) {
    return null;
  }

  const isResting = !isEditing && restUntil !== null && restUntil > now;
  // Inicio already offers «Reanudar» on today's card: there the banner only brings the rest.
  const onHome = location.pathname === '/dashboard';
  if (onHome && !isResting) return null;

  const elapsed = isEditing
    ? activeWorkout.editingFinishedAt && activeWorkout.startedAt
      ? Math.max(0, activeWorkout.editingFinishedAt - activeWorkout.startedAt)
      : 0
    : Math.max(0, now - activeWorkout.startedAt);
  const restRemainingSec = isResting ? Math.max(0, Math.ceil((restUntil - now) / 1000)) : 0;

  return (
    <aside
      className="active-workout-banner"
      role="region"
      aria-label={
        isEditing ? 'Edición de entrenamiento en pausa' : 'Entrenamiento activo en segundo plano'
      }
      onClick={() => navigate('/workout')}
    >
      <div className="active-workout-banner-inner">
        <div className="active-workout-banner-left">
          <div className="active-workout-pulse-icon" aria-hidden="true">
            {isEditing ? (
              <Edit3
                className="w-4 h-4"
                style={{ color: 'var(--accent-primary-light, #38bdf8)' }}
              />
            ) : (
              <>
                <span className="active-workout-dot" />
                <Dumbbell className="w-4 h-4" style={{ color: 'var(--accent-primary-light)' }} />
              </>
            )}
          </div>
          <div className="active-workout-info">
            <span className="active-workout-title">
              {isEditing
                ? `Editando: ${activeWorkout.name?.trim() || 'Entrenamiento'}`
                : activeWorkout.name?.trim() || 'Entrenamiento'}
            </span>
            <span className="active-workout-time">{formatDuration(elapsed)}</span>
          </div>
        </div>

        <div className="active-workout-banner-right">
          {isResting && (
            <div
              className="active-workout-rest-badge"
              role="status"
              aria-label={`Descanso restante: ${formatRest(restRemainingSec)}`}
            >
              <Timer className="w-3.5 h-3.5" />
              <span>{formatRest(restRemainingSec)}</span>
            </div>
          )}

          <button
            type="button"
            className="active-workout-resume-btn"
            onClick={(e) => {
              e.stopPropagation();
              navigate('/workout');
            }}
            aria-label={isEditing ? 'Continuar edición de entrenamiento' : 'Reanudar entrenamiento'}
          >
            {/* On Inicio the day's card already says it in words. */}
            {!onHome && <span>{isEditing ? 'Editar' : 'Reanudar'}</span>}
            <ChevronUp className="w-4 h-4" />
          </button>
        </div>
      </div>
    </aside>
  );
}
