import { Bookmark, Plus, X } from 'lucide-react';
import { useId, useState } from 'react';
import toast from 'react-hot-toast';
import { apiErrorMessage } from '../../lib/coach/api';
import { useDeleteSavedReply, useSavedReplies, useSaveReply } from '../../lib/coach/savedReplies';
import { undoNotice } from '../../lib/undoNotice';
import { QueryErrorNotice } from '../QueryErrorNotice';
import { isUnavailable } from '@/lib/workout/api';

/** The texts kept to answer with: one goes into the box, to be changed before sending. */
export function SavedReplies({
  text,
  max,
  onInsert,
}: {
  text: string;
  max: number;
  onInsert: (text: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const list = useId();
  const replies = useSavedReplies(open);
  const save = useSaveReply();
  const remove = useDeleteSavedReply();
  const saved = replies.data ?? [];
  const written = text.trim();
  const failed = (cause: unknown) => toast.error(apiErrorMessage(cause, 'No se ha podido guardar'));

  const insert = (body: string) => {
    const next = written ? `${text.trimEnd()}\n\n${body}` : body;
    if (next.length > max) {
      toast.error('No cabe en la respuesta');
      return;
    }
    onInsert(next);
    setOpen(false);
  };

  return (
    <>
      <button
        type="button"
        className="btn btn-secondary btn-sm saved-replies-toggle"
        aria-expanded={open}
        aria-controls={list}
        onClick={() => setOpen(!open)}
      >
        <Bookmark size={16} aria-hidden="true" /> Guardadas
      </button>
      {open && (
        <div id={list} className="saved-replies">
          {replies.isError || isUnavailable(replies) ? (
            <QueryErrorNotice retry={() => void replies.refetch()} pending={replies.isFetching} />
          ) : replies.isPending ? (
            <p className="state-loading">Cargando…</p>
          ) : (
            <>
              {saved.length > 0 && (
                <ul>
                  {saved.map((reply) => (
                    <li key={reply.id}>
                      <button type="button" title={reply.body} onClick={() => insert(reply.body)}>
                        <span>{reply.body}</span>
                      </button>
                      <button
                        type="button"
                        className="icon-btn"
                        aria-label={`Borrar «${reply.body.slice(0, 40)}»`}
                        disabled={remove.isPending}
                        onClick={() =>
                          remove.mutate(reply.id, {
                            onSuccess: () =>
                              undoNotice('Respuesta borrada', () => save.mutateAsync(reply.body)),
                            onError: (cause) =>
                              toast.error(apiErrorMessage(cause, 'No se ha podido borrar')),
                          })
                        }
                      >
                        <X size={16} aria-hidden="true" />
                      </button>
                    </li>
                  ))}
                </ul>
              )}
              {written && !saved.some((reply) => reply.body === written) ? (
                <button
                  type="button"
                  className="saved-replies-add"
                  disabled={save.isPending}
                  onClick={() => save.mutate(written, { onError: failed })}
                >
                  <Plus size={16} aria-hidden="true" /> Guardar lo escrito
                </button>
              ) : (
                saved.length === 0 && <p>Escribe una respuesta y guárdala aquí</p>
              )}
            </>
          )}
        </div>
      )}
    </>
  );
}
