import { useState } from 'react';
import { Pin } from 'lucide-react';
import type { CoachClient } from '../../lib/coach/api';
import { useSaveCoachNotes } from '../../lib/coach/setup';
import { undoToast } from './undoToast';
import { useKept } from '@/hooks/useSessionDraft';
import { who } from '@/lib/coach/who';

export const NOTE_MAX = 600;

/** What is being written, and the note it started from. */
interface NoteDraft {
  text: string;
  from: string;
}
const isNoteDraft = (value: unknown): value is NoteDraft =>
  typeof (value as NoteDraft | null)?.text === 'string' &&
  typeof (value as NoteDraft).from === 'string';

/** The draft over the note there is now: what was pinned to it meanwhile is not lost by saving. */
function overNow({ text, from }: NoteDraft, note: string): string | null {
  if (from === note) return text;
  if (text === from) return null;
  const added = (note.startsWith(from) ? note.slice(from.length) : note).trim();
  return added && added !== text.trim() ? `${text}\n${added}` : text;
}

/** The coach's pinned note about one athlete. It rides in the header of every view and is never shared. */
export function AthleteNote({
  link,
  onShow,
}: {
  link: CoachClient;
  /** Opens the full note beside the rail. */
  onShow?: (trigger: HTMLElement) => void;
}) {
  const { save, current, lastNote: last } = useSaveCoachNotes(link);
  const note = link.notes?.pinnedNote ?? '';
  // Leaving with it half written, it is still there on the way back.
  const kept = useKept(`note:${link.linkId}`, isNoteDraft);
  const [typed, setTyped] = useState(kept.read);
  const [opened, setOpened] = useState(false);
  /** Since when what was typed is no longer a draft: the write takes over once it shows as on its way. */
  const [sentAt, setSentAt] = useState(Infinity);
  /** The refused one the coach chose not to keep. */
  const [dropped, setDropped] = useState(0);
  // Refused, it is where it was written, still to be saved.
  const refused =
    last?.status === 'error' && last.at !== dropped ? (last.variables.pinnedNote ?? null) : null;
  const draft = (typed && !(last && last.at >= sentAt) ? overNow(typed, note) : null) ?? refused;
  const setDraft = (text: string | null) => {
    const next = text === null ? null : { text, from: note };
    setTyped(next);
    setOpened(true);
    kept.keep(next);
    setSentAt(Infinity);
    if (text === null && last) setDropped(last.at);
  };
  const store = (text: string) => {
    setSentAt(Date.now());
    kept.keep(null);
    save({ pinnedNote: text.trim() || null });
    if (!text.trim() && note)
      undoToast('Nota quitada', () =>
        save({
          pinnedNote: [note, current().pinnedNote].filter(Boolean).join('\n').slice(0, NOTE_MAX),
        }),
      );
  };

  if (draft != null)
    return (
      <form
        className="athlete-note athlete-note-form"
        onSubmit={(e) => {
          e.preventDefault();
          store(draft);
        }}
      >
        <label htmlFor="athlete-note-text">Nota fijada (solo la ves tú)</label>
        <textarea
          id="athlete-note-text"
          className="form-input"
          rows={3}
          maxLength={NOTE_MAX}
          autoFocus={opened}
          value={draft}
          onKeyDown={(e) => {
            if (e.key !== 'Escape') return;
            e.stopPropagation();
            setDraft(null);
          }}
          placeholder="Lesiones, material, lo que no debes olvidar al pautar…"
          onChange={(e) => setDraft(e.target.value)}
        />
        <div className="athlete-note-actions">
          <span className="athlete-note-count">
            {draft.length}/{NOTE_MAX}
          </span>
          {note && (
            <button type="button" className="btn btn-secondary" onClick={() => store('')}>
              Quitar nota
            </button>
          )}
          <button type="button" className="btn btn-secondary" onClick={() => setDraft(null)}>
            Cancelar
          </button>
          <button type="submit" className="btn btn-primary" disabled={draft.length > NOTE_MAX}>
            Guardar nota
          </button>
        </div>
      </form>
    );

  if (!note)
    return (
      <button
        type="button"
        className="btn btn-secondary athlete-pin"
        aria-label="Fijar una nota"
        title={`Fijar una nota sobre este ${who.one}`}
        onClick={() => setDraft('')}
      >
        <Pin size={15} aria-hidden /> Nota
      </button>
    );

  return (
    <div className="athlete-note">
      <Pin size={15} aria-hidden />
      {onShow ? (
        <button
          type="button"
          className="athlete-note-text"
          aria-haspopup="dialog"
          title="Leer la nota completa"
          onClick={(e) => onShow(e.currentTarget)}
        >
          <span className="sr-only">Nota fijada: </span>
          {note}
        </button>
      ) : (
        <p title={note}>
          <span className="sr-only">Nota fijada: </span>
          {note}
        </p>
      )}
      <button type="button" className="athlete-note-edit" onClick={() => setDraft(note)}>
        Editar
      </button>
    </div>
  );
}
