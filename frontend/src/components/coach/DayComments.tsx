import { useState } from 'react';
import { MessageSquarePlus } from 'lucide-react';
import toast from 'react-hot-toast';
import { apiErrorMessage, useClientData } from '../../lib/coach/api';
import { useSaveComment, useSaveDayComment, type DayComment } from '../../lib/coach/sessions';
import { shiftWeek, weekDate } from '../../lib/coach/weeks';
import { SavedReplies } from './SavedReplies';

const COMMENT_MAX = 1000;

/** The coach's comment on the session of one day; the athlete reads it with that workout. */
export function WorkoutComment({
  linkId,
  workoutId,
  add,
  label,
}: {
  linkId: string;
  workoutId: string;
  label?: string;
  /** Offers to write one; without it only a comment already there shows. */
  add: boolean;
}) {
  const comment = useClientData<{ text: string }>(
    linkId,
    `workouts/${encodeURIComponent(workoutId)}/comment`,
    true,
  );
  const save = useSaveComment(linkId, 'history');
  const saved = comment.data?.text?.trim() ?? '';
  // A later read that fails must not take away what is being written.
  if (comment.data === undefined || (!saved && !add)) return null;
  return (
    <CommentBox
      id={workoutId}
      label={label}
      saved={saved}
      pending={save.isPending}
      send={(text, options) => save.mutate({ workoutId, text }, options)}
    />
  );
}

/** The coach's comment on a day without a session; the athlete reads it in their weekly check-in. */
export function DayNote({ linkId, date, saved }: { linkId: string; date: string; saved: string }) {
  const save = useSaveDayComment(linkId);
  return (
    <CommentBox
      id={date}
      saved={saved}
      pending={save.isPending}
      send={(text, options) => save.mutate({ date, text }, options)}
    />
  );
}

/** The same comment from the food diary of that day; only that day is read. */
export function DayNoteOf({ linkId, date }: { linkId: string; date: string }) {
  const notes = useClientData<DayComment[]>(linkId, `day-comments?from=${date}&to=${date}`, true);
  // Without knowing what is written there, writing would go over it unseen.
  if (notes.data === undefined) return null;
  const saved = notes.data.find((note) => note.date === date)?.text ?? '';
  // The athlete reads the days of this week and the last one: on an older day it would reach nobody.
  if (!saved && date < shiftWeek(weekDate(), -1)) return null;
  return <DayNote linkId={linkId} date={date} saved={saved} />;
}

type SendOptions = { onSuccess: () => void; onError: (error: unknown) => void };

function CommentBox({
  id,
  label = 'Comentar el día',
  saved,
  pending,
  send: mutate,
}: {
  id: string;
  /** What the button offers, where the comment is not on the day but on its session. */
  label?: string;
  saved: string;
  pending: boolean;
  send: (text: string | null, options: SendOptions) => void;
}) {
  const [draft, setDraft] = useState<string | null>(null);

  const send = (text: string | null) =>
    mutate(text, {
      onSuccess: () => {
        setDraft(null);
        toast.success(text == null ? 'Comentario quitado' : 'Comentario guardado');
      },
      onError: (e) => toast.error(apiErrorMessage(e, 'No se pudo guardar el comentario')),
    });

  const insert = (text: string) => {
    setDraft(text);
    document.getElementById(`day-comment-${id}`)?.focus();
  };

  if (draft === null)
    return saved ? (
      <div className="checkin-day-comment">
        <p>{saved}</p>
        <button type="button" className="checkin-day-add" onClick={() => setDraft(saved)}>
          Editar
        </button>
      </div>
    ) : (
      <button type="button" className="checkin-day-add" title={label} onClick={() => setDraft('')}>
        <MessageSquarePlus size={15} aria-hidden /> <span>{label}</span>
      </button>
    );

  return (
    <form
      className="checkin-day-form"
      onSubmit={(event) => {
        event.preventDefault();
        if (draft.trim() && !pending) send(draft.trim());
      }}
    >
      <label htmlFor={`day-comment-${id}`}>{label.replace('Comentar el', 'Comentario del')}</label>
      <textarea
        id={`day-comment-${id}`}
        className="form-input"
        rows={2}
        maxLength={COMMENT_MAX}
        autoFocus
        disabled={pending}
        value={draft}
        onChange={(event) => setDraft(event.target.value)}
      />
      <div>
        <button
          type="submit"
          className="btn btn-primary"
          disabled={pending || !draft.trim() || draft.trim() === saved}
        >
          Guardar
        </button>
        <button
          type="button"
          className="btn btn-secondary"
          disabled={pending}
          onClick={() => setDraft(null)}
        >
          Cancelar
        </button>
        {saved && (
          <button
            type="button"
            className="btn btn-secondary"
            disabled={pending}
            onClick={() => send(null)}
          >
            Quitar
          </button>
        )}
        <SavedReplies text={draft} max={COMMENT_MAX} disabled={pending} onInsert={insert} />
      </div>
    </form>
  );
}
