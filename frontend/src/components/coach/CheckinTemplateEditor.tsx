import { useState } from 'react';
import { useKept, useSessionDraft } from '../../hooks/useSessionDraft';
import toast from 'react-hot-toast';
import { MessageSquareText, Plus, Trash2 } from 'lucide-react';
import { apiErrorMessage } from '../../lib/coach/api';
import {
  useCheckinTemplate,
  useSaveCheckinTemplate,
  useResetClientCheckinTemplate,
} from '../../lib/coach/checkins';
import { QueryErrorNotice } from '../QueryErrorNotice';
import { isUnavailable } from '@/lib/workout/api';
import { who } from '@/lib/coach/who';

const MAX_QUESTIONS = 10;
const MAX_LENGTH = 200;
const draftOf = (linkId?: string) => `checkin-questions:${linkId ?? 'all'}`;

/** The questions every client of this coach answers in the weekly seguimiento. */
export function CheckinTemplateEditor({ linkId }: { linkId?: string }) {
  const template = useCheckinTemplate(true, linkId);
  const reset = useResetClientCheckinTemplate(linkId ?? '');
  const [restored, setRestored] = useState(0);
  const kept = useKept(draftOf(linkId), isQuestions);
  return (
    <section data-tour="checkin-template" className="card">
      <h2 className="card-title flex items-center gap-2">
        <MessageSquareText size={18} aria-hidden /> Seguimiento semanal
      </h2>
      <p className="mb-3" style={{ color: 'var(--text-secondary)' }}>
        {linkId ? `Solo para este ${who.one}` : `Las mismas para todos tus ${who.many}`}
      </p>
      {template.isLoading && <p className="state-loading">Cargando…</p>}
      {(template.isError || isUnavailable(template)) && (
        <QueryErrorNotice retry={() => void template.refetch()} pending={template.isFetching} />
      )}
      {template.data && (
        <Editor
          key={`${restored}\n${template.data.questions.join('\n')}`}
          initial={template.data.questions}
          linkId={linkId}
        />
      )}
      {linkId && template.data?.custom && (
        <button
          type="button"
          className="btn btn-secondary mt-2"
          disabled={reset.isPending}
          onClick={() =>
            reset.mutate(undefined, {
              // The questions half changed were of the ones just taken away.
              onSuccess: () => {
                kept.keep(null);
                setRestored((times) => times + 1);
              },
              onError: (error) =>
                toast.error(apiErrorMessage(error, 'No se pudieron restaurar las preguntas')),
            })
          }
        >
          Usar preguntas generales
        </button>
      )}
    </section>
  );
}

const isQuestions = (value: unknown): value is string[] =>
  Array.isArray(value) && value.every((q) => typeof q === 'string');

function Editor({ initial, linkId }: { initial: string[]; linkId?: string }) {
  const save = useSaveCheckinTemplate(linkId);
  const draft = useSessionDraft(draftOf(linkId), initial, isQuestions);
  const questions = draft.value;
  const setQuestions = draft.setValue;
  /** The question just added: it opens ready to write in. */
  const [added, setAdded] = useState(-1);
  const valid = questions.every((q) => q.trim()) && questions.length <= MAX_QUESTIONS;

  return (
    <form
      className="flex flex-col gap-2"
      onSubmit={(e) => {
        e.preventDefault();
        if (!valid) return;
        save.mutate(questions, {
          onSuccess: () => {
            draft.clear();
            toast.success('Preguntas guardadas');
          },
          onError: (err) =>
            toast.error(apiErrorMessage(err, 'No se pudieron guardar las preguntas')),
        });
      }}
    >
      {questions.map((q, i) => (
        <div key={i} className="flex items-center gap-2">
          <input
            className="rounded-lg px-3 py-2 bg-black/20 border min-w-0 flex-1"
            style={{ borderColor: 'var(--border-subtle)' }}
            aria-label={`Pregunta ${i + 1}`}
            autoFocus={i === added}
            maxLength={MAX_LENGTH}
            value={q}
            onChange={(e) => setQuestions(questions.map((x, j) => (j === i ? e.target.value : x)))}
          />
          {/* The field stops at 200: say so before the athlete gets a question cut mid-word. */}
          {q.length >= MAX_LENGTH - 40 && (
            <span
              className="text-xs tabular-nums"
              style={{
                color: q.length >= MAX_LENGTH ? 'var(--color-danger)' : 'var(--text-secondary)',
              }}
              aria-live="polite"
            >
              {q.length}/{MAX_LENGTH}
            </span>
          )}
          <button
            type="button"
            className="btn btn-secondary"
            aria-label={`Quitar pregunta ${i + 1}`}
            onClick={() => setQuestions(questions.filter((_, j) => j !== i))}
          >
            <Trash2 size={16} aria-hidden />
          </button>
        </div>
      ))}
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          className="btn btn-secondary"
          disabled={questions.length >= MAX_QUESTIONS}
          onClick={() => {
            setAdded(questions.length);
            setQuestions([...questions, '']);
          }}
        >
          <Plus size={16} aria-hidden /> Añadir pregunta
        </button>
        <button
          type="submit"
          className="btn btn-primary"
          disabled={
            !valid || save.isPending || JSON.stringify(questions) === JSON.stringify(initial)
          }
        >
          Guardar preguntas
        </button>
        {JSON.stringify(questions) !== JSON.stringify(initial) && (
          <button type="button" className="btn btn-secondary" onClick={draft.clear}>
            Descartar
          </button>
        )}
      </div>
      {(questions.length >= MAX_QUESTIONS || !valid) && (
        <p className="text-xs" style={{ color: 'var(--text-secondary)' }}>
          {questions.length >= MAX_QUESTIONS
            ? `Caben ${MAX_QUESTIONS} preguntas como máximo: quita una para añadir otra.`
            : 'Hay una pregunta vacía: escríbela o quítala para guardar.'}
        </p>
      )}
    </form>
  );
}
