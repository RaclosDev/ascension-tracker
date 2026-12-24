import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import { CloudUpload, TriangleAlert } from 'lucide-react';
import { useWorkoutStore } from '@/lib/workout/store';
import { flushWorkoutOutbox } from '@/lib/workout/outbox';
import { confirmAction } from '@/lib/confirmation';

/** The finished workouts that are still only on this device, with what can be done about each one. */
export function PendingWorkouts() {
  const queryClient = useQueryClient();
  const outbox = useWorkoutStore((s) => s.outbox);
  const justFinished = useWorkoutStore((s) => s.justFinished);
  const active = useWorkoutStore((s) => s.active !== null);
  const retry = useWorkoutStore((s) => s.refusePendingWorkout);
  const reopen = useWorkoutStore((s) => s.reopenPendingWorkout);
  const remove = useWorkoutStore((s) => s.removePendingWorkout);
  const [sending, setSending] = useState(false);
  const waiting = outbox.filter(({ record }) => record.clientSessionId !== justFinished);
  if (waiting.length === 0) return null;

  const send = async (id: string) => {
    retry(id, undefined);
    setSending(true);
    await flushWorkoutOutbox(queryClient);
    setSending(false);
    const left = useWorkoutStore.getState().outbox;
    if (left.some(({ record, refused }) => record.clientSessionId === id && !refused))
      toast.error('No se ha podido enviar. Sigue guardado en este dispositivo.');
  };
  const discard = async (id: string, name: string) => {
    const ok = await confirmAction({
      title: '¿Borrar este entreno?',
      description: `«${name}» solo está en este dispositivo. Si lo borras, no se puede recuperar.`,
      confirmLabel: 'Borrar',
      destructive: true,
    });
    if (ok) remove(id);
  };

  return (
    <ul className="wk-pending" aria-label="Entrenos pendientes de enviar">
      {waiting.map(({ record, refused }) => (
        <li key={record.clientSessionId} className="card" role="status">
          {refused ? (
            <TriangleAlert size={20} aria-hidden />
          ) : (
            <CloudUpload size={20} aria-hidden />
          )}
          <div>
            <strong>{record.name}</strong>
            <p>
              {refused ? `No se ha podido guardar: ${refused}` : 'Se enviará en cuanto se pueda.'}
            </p>
            <div className="wk-pending-actions">
              <button
                type="button"
                className="btn btn-secondary"
                disabled={sending}
                onClick={() => void send(record.clientSessionId)}
              >
                {sending ? 'Enviando…' : 'Enviar ahora'}
              </button>
              {refused && !active && (
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={() => reopen(record.clientSessionId)}
                >
                  Revisar
                </button>
              )}
              {refused && (
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={() => void discard(record.clientSessionId, record.name)}
                >
                  Borrar
                </button>
              )}
            </div>
          </div>
        </li>
      ))}
    </ul>
  );
}
