import { MessageSquarePlus, Reply } from 'lucide-react';
import { useWrittenBox } from '../../hooks/use-written-box';
import { confirmAction } from '../../lib/confirmation';
import { useClientData } from '../../lib/coach/api';
import {
  useReplyRead,
  useSaveComment,
  useSaveDayComment,
  type CommentAnswer,
  type DayComment,
} from '../../lib/coach/sessions';
import { shiftWeek, weekDate } from '../../lib/coach/weeks';
import { ctrlEnter } from '@/utils/ctrlEnter';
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
  const comment = useClientData<{ text: string } & CommentAnswer>(
    linkId,
    `workouts/${encodeURIComponent(workoutId)}/comment`,
    true,
  );
  const { save, last } = useSaveComment(linkId, 'history', workoutId);
  const saved = comment.data?.text?.trim() ?? '';
  // A later read that fails must not take away what is being written.
  if (comment.data === undefined || (!saved && !add)) return null;
  return (
    <CommentBox
      id={workoutId}
      linkId={linkId}
      label={label}
      saved={saved}
      answer={comment.data}
      last={last}
      send={save}
    />
  );
}

/** The coach's comment on a day without a session; the athlete reads it in their weekly check-in. */
export function DayNote({
  linkId,
  date,
  note,
}: {
  linkId: string;
  date: string;
  note: DayComment | undefined;
}) {
  const { save, last } = useSaveDayComment(linkId, date);
  return (
    <CommentBox
      id={date}
      linkId={linkId}
      saved={note?.text ?? ''}
      answer={note}
      last={last}
      send={save}
    />
  );
}

/** The same comment from the food diary of that day; only that day is read. */
export function DayNoteOf({ linkId, date }: { linkId: string; date: string }) {
  const notes = useClientData<DayComment[]>(linkId, `day-comments?from=${date}&to=${date}`, true);
  // Without knowing what is written there, writing would go over it unseen.
  if (notes.data === undefined) return null;
  const note = notes.data.find((day) => day.date === date);
  // The athlete reads the days of this week and the last one: on an older day it would reach nobody.
  if (!note && date < shiftWeek(weekDate(), -1)) return null;
  return <DayNote linkId={linkId} date={date} note={note} />;
}

function CommentBox({
  id,
  linkId,
  label = 'Comentar el día',
  saved: stored,
  answer,
  last,
  send: save,
}: {
  id: string;
  linkId: string;
  /** What the button offers, where the comment is not on the day but on its session. */
  label?: string;
  saved: string;
  /** What the athlete answered to it. */
  answer?: CommentAnswer;
  last: ReturnType<typeof useSaveDayComment>['last'];
  send: (text: string | null) => void;
}) {
  const { draft, saved, sending, opened, setDraft, send } = useWrittenBox(
    `comment:${id}:${linkId}`,
    stored,
    last,
    save,
  );
  useReplyRead(sending ? undefined : answer);
  const answered = answer?.reply && (
    <p className="checkin-day-answer">
      <Reply size={14} aria-label="Te respondió:" /> {answer.reply}
    </p>
  );
  const remove = async () => {
    // Taking the comment back takes the answer with it.
    if (
      answer?.reply &&
      !(await confirmAction({
        title: '¿Quitar el comentario?',
        description: 'También se borra la respuesta que te dejó.',
        confirmLabel: 'Quitar',
        destructive: true,
      }))
    )
      return;
    send(null);
  };

  const insert = (text: string) => {
    setDraft(text);
    document.getElementById(`day-comment-${id}`)?.focus();
  };

  if (draft === null)
    return saved ? (
      <div className="checkin-day-comment">
        <p>{saved}</p>
        {sending ? (
          <span className="checkin-day-sending">Enviando…</span>
        ) : (
          <button type="button" className="checkin-day-add" onClick={() => setDraft(saved)}>
            Editar
          </button>
        )}
        {answered}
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
        if (draft.trim()) send(draft.trim());
      }}
    >
      <label htmlFor={`day-comment-${id}`}>{label.replace('Comentar el', 'Comentario del')}</label>
      <textarea
        id={`day-comment-${id}`}
        className="form-input"
        rows={2}
        maxLength={COMMENT_MAX}
        autoFocus={opened}
        value={draft}
        onKeyDown={ctrlEnter}
        onChange={(event) => setDraft(event.target.value)}
      />
      {answered}
      <div>
        <button
          type="submit"
          className="btn btn-primary"
          title="Guardar (Ctrl+Enter)"
          disabled={!draft.trim() || draft.trim() === saved}
        >
          Guardar
        </button>
        <button type="button" className="btn btn-secondary" onClick={() => setDraft(null)}>
          Cancelar
        </button>
        {saved && (
          <button type="button" className="btn btn-secondary" onClick={() => void remove()}>
            Quitar
          </button>
        )}
        <SavedReplies text={draft} max={COMMENT_MAX} onInsert={insert} />
      </div>
    </form>
  );
}
