import { useState } from 'react';
import { MessageSquarePlus } from 'lucide-react';
import { isText, useKept } from '../../hooks/useSessionDraft';
import { useClientData } from '../../lib/coach/api';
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
      last={last}
      send={save}
    />
  );
}

/** The coach's comment on a day without a session; the athlete reads it in their weekly check-in. */
export function DayNote({ linkId, date, saved }: { linkId: string; date: string; saved: string }) {
  const { save, last } = useSaveDayComment(linkId, date);
  return <CommentBox id={date} linkId={linkId} saved={saved} last={last} send={save} />;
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

function CommentBox({
  id,
  linkId,
  label = 'Comentar el día',
  saved: stored,
  last,
  send: save,
}: {
  id: string;
  linkId: string;
  /** What the button offers, where the comment is not on the day but on its session. */
  label?: string;
  saved: string;
  last: ReturnType<typeof useSaveDayComment>['last'];
  send: (text: string | null) => void;
}) {
  // Leaving the section with it half written, it is still there on the way back.
  const kept = useKept(`comment:${id}:${linkId}`, isText);
  const [typed, setTyped] = useState(kept.read);
  const [opened, setOpened] = useState(false);
  /** Since when what was typed is no longer a draft: the write takes over once it shows as on its way. */
  const [sentAt, setSentAt] = useState(Infinity);
  /** The refused one the coach chose not to keep. */
  const [dropped, setDropped] = useState(0);
  const sending = last?.status === 'pending';
  const saved = sending ? (last.variables ?? '') : stored;
  // Refused, it is where it was written, still to be sent.
  const refused =
    last?.status === 'error' && last.at !== dropped ? (last.variables ?? stored) : null;
  const draft = (last && last.at >= sentAt ? null : typed) ?? refused;
  const setDraft = (text: string | null) => {
    setTyped(text);
    setOpened(true);
    kept.keep(text);
    setSentAt(Infinity);
    if (text === null && last) setDropped(last.at);
  };

  const send = (text: string | null) => {
    setSentAt(Date.now());
    kept.keep(null);
    save(text);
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
        onChange={(event) => setDraft(event.target.value)}
      />
      <div>
        <button
          type="submit"
          className="btn btn-primary"
          disabled={!draft.trim() || draft.trim() === saved}
        >
          Guardar
        </button>
        <button type="button" className="btn btn-secondary" onClick={() => setDraft(null)}>
          Cancelar
        </button>
        {saved && (
          <button type="button" className="btn btn-secondary" onClick={() => send(null)}>
            Quitar
          </button>
        )}
        <SavedReplies text={draft} max={COMMENT_MAX} onInsert={insert} />
      </div>
    </form>
  );
}
