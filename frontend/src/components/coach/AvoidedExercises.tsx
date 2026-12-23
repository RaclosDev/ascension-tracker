import { lazy, Suspense, useState } from 'react';
import { Plus, X } from 'lucide-react';
import toast from 'react-hot-toast';
import type { CoachClient } from '../../lib/coach/api';
import { useSaveCoachNotes, type AvoidedExercise } from '../../lib/coach/setup';
import { undoToast } from './undoToast';

const ExerciseSearch = lazy(() =>
  import('./editor/ExerciseSearch').then((module) => ({ default: module.ExerciseSearch })),
);

const MAX_AVOIDED = 40;

/** Exercises the coach will not prescribe to this athlete. The week editor warns when one shows up. */
export function AvoidedExercises({ link }: { link: CoachClient }) {
  const { save, current } = useSaveCoachNotes(link);
  const items = link.notes?.avoidedExercises ?? [];
  const [adding, setAdding] = useState(false);
  const store = (next: AvoidedExercise[], done?: string, undo?: () => void) =>
    save(
      { avoidedExercises: next },
      {
        onSuccess: () => {
          if (!done) return;
          if (undo) undoToast(done, undo);
          else toast.success(done);
        },
      },
    );
  const remove = (item: AvoidedExercise) => {
    const at = items.indexOf(item);
    store(
      items.filter((other) => other !== item),
      `${item.name ?? item.exerciseId} ya no está vetado`,
      () => {
        // Only this one comes back: the list may have changed since.
        const now = current().avoidedExercises ?? [];
        if (now.some((other) => other.exerciseId === item.exerciseId)) return;
        store([...now.slice(0, at), item, ...now.slice(at)]);
      },
    );
  };
  return (
    <section className="card">
      <h2>Ejercicios vetados</h2>
      <p className="coach-description">Te avisamos si aparecen en su semana. Solo lo ves tú.</p>
      {items.length > 0 && (
        <ul className="avoided-list">
          {items.map((item) => {
            const name = item.name ?? item.exerciseId;
            return (
              <li key={item.exerciseId}>
                <strong>{name}</strong>
                <input
                  className="form-input"
                  aria-label={`Motivo para vetar ${name}`}
                  placeholder="Motivo (opcional)"
                  maxLength={200}
                  defaultValue={item.reason ?? ''}
                  onBlur={(e) => {
                    const reason = e.target.value.trim() || null;
                    if (reason !== item.reason)
                      store(
                        items.map((other) => (other === item ? { ...item, reason } : other)),
                        'Motivo guardado',
                      );
                  }}
                />
                <button
                  type="button"
                  className="btn btn-secondary avoided-remove"
                  aria-label={`Quitar ${name} de los vetados`}
                  title="Quitar de los vetados"
                  onClick={() => remove(item)}
                >
                  <X size={16} aria-hidden />
                </button>
              </li>
            );
          })}
        </ul>
      )}
      {adding ? (
        <div className="avoided-add">
          <Suspense fallback={<p className="coach-description">Cargando ejercicios…</p>}>
            <ExerciseSearch
              autoFocus
              purpose="vetar"
              onPick={(exercise) => {
                setAdding(false);
                if (items.some((item) => item.exerciseId === exercise.id)) {
                  toast.error(`${exercise.name} ya está vetado`);
                  return;
                }
                store(
                  [...items, { exerciseId: exercise.id, name: exercise.name, reason: null }],
                  `${exercise.name} vetado`,
                );
              }}
            />
          </Suspense>
          <button type="button" className="btn btn-secondary" onClick={() => setAdding(false)}>
            Cancelar
          </button>
        </div>
      ) : items.length >= MAX_AVOIDED ? (
        <p className="coach-description">Has llegado al máximo de {MAX_AVOIDED} ejercicios.</p>
      ) : (
        <button type="button" className="btn btn-secondary mt-3" onClick={() => setAdding(true)}>
          <Plus size={16} aria-hidden /> Vetar un ejercicio
        </button>
      )}
    </section>
  );
}
