import { useScreenAwake } from '@/hooks/workout/use-screen-awake';
import { partnersOf } from '@/lib/workout/supersets';
import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ChevronDown, Edit3, Plus } from 'lucide-react';

import { useFirstFew } from '@/hooks/use-first-few';
import { ExerciseCard } from '@/components/workout/exercise-card';

import { RestBanner } from '@/components/workout/rest-banner';
import { useWorkoutStore } from '@/lib/workout/store';

import { completedSets, sessionMinutes, sessionTimeProblem } from '@/lib/workout/format';
import { haptics } from '@/lib/haptics';

import type { WorkoutExercise } from '@/lib/workout/types';
import { NumberInput } from '@/components/ui/number-input';

const EMPTY_EXERCISES: WorkoutExercise[] = [];

/**
 * Says the session is kept on the device right after the athlete changes something. It is not
 * sent to the coach until the session is finished, so it never claims more than that.
 */
function SavedMark() {
  const active = useWorkoutStore((s) => s.active);
  const first = useRef(true);
  const touched = useRef(0);
  const [shown, setShown] = useState(false);
  useEffect(() => {
    const mark = () => {
      touched.current = Date.now();
    };
    document.addEventListener('pointerdown', mark, true);
    document.addEventListener('keydown', mark, true);
    return () => {
      document.removeEventListener('pointerdown', mark, true);
      document.removeEventListener('keydown', mark, true);
    };
  }, []);
  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    if (Date.now() - touched.current > 1500) return;
    setShown(true);
    const timer = setTimeout(() => setShown(false), 2500);
    return () => clearTimeout(timer);
  }, [active]);
  return (
    <span className="workout-saved" role="status">
      {shown ? '· Guardado' : ''}
    </span>
  );
}

function toLocalDatetimeString(timestamp: number): string {
  const d = new Date(timestamp);
  const pad = (n: number) => String(n).padStart(2, '0');
  const yyyy = d.getFullYear();
  const mm = pad(d.getMonth() + 1);
  const dd = pad(d.getDate());
  const hh = pad(d.getHours());
  const min = pad(d.getMinutes());
  return `${yyyy}-${mm}-${dd}T${hh}:${min}`;
}

function fromLocalDatetimeString(str: string): number {
  if (!str) return Date.now();
  const d = new Date(str);
  return isNaN(d.getTime()) ? Date.now() : d.getTime();
}

export function LiveSession() {
  const setPickerOpen = useWorkoutStore((s) => s.setPickerOpen);
  const navigate = useNavigate();
  const activeWorkout = useWorkoutStore((s) => s.active);
  const setWorkoutName = useWorkoutStore((s) => s.setWorkoutName);
  const setWorkoutNotes = useWorkoutStore((s) => s.setWorkoutNotes);
  const setWorkoutDate = useWorkoutStore((s) => s.setWorkoutDate);
  const isEditing = Boolean(activeWorkout?.editingId);
  const workoutName = activeWorkout?.name?.trim() || 'Entrenamiento';
  const exercises = activeWorkout?.exercises ?? EMPTY_EXERCISES;
  const painted = useFirstFew(2);
  useScreenAwake(!!activeWorkout && !isEditing);

  const [isEditingTitle, setIsEditingTitle] = useState(false);
  const [titleInput, setTitleInput] = useState(workoutName);

  const totalSetsCount = exercises.reduce((acc, ex) => acc + ex.sets.length, 0);
  const completedSetsCount = completedSets(exercises);

  const durationMin = activeWorkout
    ? sessionMinutes(
        activeWorkout.startedAt,
        activeWorkout.editingFinishedAt || activeWorkout.startedAt + 3600000,
      )
    : 60;
  const wrongTime =
    activeWorkout && isEditing ? sessionTimeProblem(activeWorkout.startedAt, durationMin) : null;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
      <header
        className="live-session-header"
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          paddingBottom: '0.25rem',
        }}
      >
        <div style={{ flex: 1, minWidth: 0, marginRight: '0.5rem' }}>
          <div
            style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', marginBottom: '0.2rem' }}
          >
            <span
              style={{
                fontSize: '0.75rem',
                fontWeight: 600,
                color: 'var(--accent-primary)',
              }}
            >
              {isEditing ? 'Editando' : 'En curso'}
            </span>
            {totalSetsCount > 0 && (
              <span className="live-session-count tabular-nums">
                · {completedSetsCount}/{totalSetsCount} series
              </span>
            )}
            {!isEditing && <SavedMark />}
          </div>

          {isEditingTitle ? (
            <input
              type="text"
              value={titleInput}
              maxLength={120}
              onChange={(e) => setTitleInput(e.target.value)}
              onBlur={() => {
                setIsEditingTitle(false);
                if (titleInput.trim()) setWorkoutName(titleInput.trim());
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  setIsEditingTitle(false);
                  if (titleInput.trim()) setWorkoutName(titleInput.trim());
                }
              }}
              autoFocus
              className="set-input"
              style={{
                fontSize: '1.25rem',
                fontWeight: 700,
                textAlign: 'left',
                padding: '0.2rem 0.5rem',
                width: '100%',
                maxWidth: '320px',
              }}
            />
          ) : (
            <h2
              className="live-title"
              onClick={() => {
                setTitleInput(workoutName);
                setIsEditingTitle(true);
              }}
              style={{
                fontSize: '1.35rem',
                fontWeight: 700,
                color: 'var(--text-primary)',
                margin: '0.1rem 0 0',
                cursor: 'pointer',
                display: 'flex',
                alignItems: 'center',
                gap: '0.4rem',
              }}
              title="Pulsa para cambiar el nombre"
            >
              <span>{workoutName}</span>
              <Edit3 size={14} style={{ color: 'var(--text-muted)', opacity: 0.6 }} />
            </h2>
          )}
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
          <button
            type="button"
            onClick={() => {
              haptics.light();
              navigate('/dashboard');
            }}
            className="btn btn-secondary live-session-minimize-btn btn-press"
            style={{
              alignItems: 'center',
              gap: '0.35rem',
              padding: '0.45rem 0.85rem',
              fontSize: '0.85rem',
              fontWeight: 500,
            }}
            aria-label="Minimizar entrenamiento y navegar por la app"
            title="Minimizar entrenamiento"
          >
            <ChevronDown size={16} />
            <span>Minimizar</span>
          </button>
        </div>
      </header>

      {/* Fecha y hora: solo al editar un entreno ya guardado; en uno en curso es la de ahora. */}
      {activeWorkout && isEditing && (
        <div className="workout-session-details-bar edit-when">
          <label>
            Fecha y hora
            <input
              type="datetime-local"
              className="form-input workout-date-input"
              value={toLocalDatetimeString(activeWorkout.startedAt)}
              onChange={(e) => setWorkoutDate(fromLocalDatetimeString(e.target.value))}
            />
          </label>
          <label>
            Minutos
            <NumberInput
              className="form-input"
              min="1"
              max="999"
              aria-invalid={wrongTime ? true : undefined}
              value={durationMin}
              onValueChange={(n) => {
                setWorkoutDate(
                  activeWorkout.startedAt,
                  activeWorkout.startedAt + Math.round(n) * 60000,
                );
              }}
            />
          </label>
          {wrongTime && (
            <p role="alert" className="finish-error">
              {wrongTime}
            </p>
          )}
        </div>
      )}

      {activeWorkout && isEditing && (
        <textarea
          className="form-input edit-notes"
          aria-label="Notas de la sesión"
          placeholder="Notas"
          rows={2}
          value={activeWorkout.notes ?? ''}
          onChange={(e) => setWorkoutNotes(e.target.value)}
        />
      )}

      {!isEditing && <RestBanner />}

      {exercises.length === 0 ? (
        <button type="button" className="live-first" onClick={() => setPickerOpen(true)}>
          <span>
            <Plus size={28} aria-hidden="true" />
          </span>
          Añadir ejercicio
        </button>
      ) : (
        <div className="live-exercises">
          {exercises.slice(0, painted).map((row, i) => (
            <div key={row.id} style={{ display: 'flex', gap: '0.5rem', minWidth: 0 }}>
              {partnersOf(exercises, row).length > 0 && (
                <div
                  className="live-superset"
                  data-joined={exercises[i + 1]?.supersetId === row.supersetId || undefined}
                />
              )}
              <div style={{ flex: 1, minWidth: 0 }}>
                <ExerciseCard rowId={row.id} index={i} total={exercises.length} />
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
