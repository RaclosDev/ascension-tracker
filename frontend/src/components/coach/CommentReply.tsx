import { Reply } from 'lucide-react';
import { useWrittenBox } from '../../hooks/use-written-box';
import { useReplyToComment } from '../../lib/coach/comments';
import { ctrlEnter } from '@/utils/ctrlEnter';
import '../../styles/comment-reply.css';

const REPLY_MAX = 500;

/** The athlete's one answer to a comment of their coach, under it. */
export function CommentReply({
  id,
  reply,
  open = true,
}: {
  id: string;
  reply: string | null | undefined;
  /** Whether it can still be answered: the coach is theirs. */
  open?: boolean;
}) {
  const { save, last } = useReplyToComment(id);
  const box = useWrittenBox(`reply:${id}`, reply ?? '', last, save);
  if (box.draft === null)
    return box.saved ? (
      <div className="comment-reply">
        <p>
          <b>Tú:</b> {box.saved}
        </p>
        {box.sending ? (
          <small>Enviando…</small>
        ) : (
          open && (
            <button type="button" onClick={() => box.setDraft(box.saved)}>
              Editar
            </button>
          )
        )}
      </div>
    ) : open ? (
      <div className="comment-reply">
        <button type="button" onClick={() => box.setDraft('')}>
          <Reply size={16} aria-hidden /> Responder
        </button>
      </div>
    ) : null;

  const text = box.draft.trim();
  return (
    <form
      className="comment-reply-form"
      onSubmit={(event) => {
        event.preventDefault();
        if (text || box.saved) box.send(text || null);
      }}
    >
      <label className="sr-only" htmlFor={`reply-${id}`}>
        Tu respuesta
      </label>
      <textarea
        id={`reply-${id}`}
        className="form-input"
        rows={2}
        maxLength={REPLY_MAX}
        autoFocus={box.opened}
        placeholder="Tu respuesta"
        value={box.draft}
        onKeyDown={ctrlEnter}
        onChange={(event) => box.setDraft(event.target.value)}
      />
      <div>
        <button type="button" className="btn btn-secondary" onClick={() => box.setDraft(null)}>
          Cancelar
        </button>
        <button
          type="submit"
          className="btn btn-primary"
          disabled={(!text && !box.saved) || text === box.saved}
        >
          {text || !box.saved ? 'Enviar' : 'Quitar'}
        </button>
      </div>
    </form>
  );
}
