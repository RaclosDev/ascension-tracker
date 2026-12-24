import '../styles/athlete-home.css';
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import { useEffect, useState } from 'react';
import toast from 'react-hot-toast';
import { ChevronLeft } from 'lucide-react';
import { apiErrorMessage, formatCoachDate, personName } from '../lib/coach/api';
import {
  isReplyRead,
  markCommentsRead,
  markReplyRead,
  SCORE_KEYS,
  SCORE_LABELS,
  useMyCheckin,
  useMyCheckinHistory,
  useMyDayComments,
  useSendCheckin,
  type ClientCheckin,
  type Scores,
} from '../lib/coach/checkins';
import {
  Conversation,
  PastCheckins,
  SentCheckin,
  shortDay,
} from '../components/checkin/SentCheckin';
import { CommentReply } from '../components/coach/CommentReply';
import { CheckinUpdateForm } from '../components/coach/CheckinUpdateForm';
import { PushToggle } from '../components/coach/PushToggle';
import { dueLabel } from '../lib/coach/coachSchedule';
import { QueryErrorNotice } from '../components/QueryErrorNotice';
import { scrollPageToTop } from '../lib/pageScroll';
import { useSessionDraft } from '../hooks/useSessionDraft';
import { isAxiosError } from 'axios';

const muted = { color: 'var(--text-secondary)' };

/** The client's weekly seguimiento for one coach, plus what was sent before. */
export default function CoachCheckinPage() {
  const { linkId = '' } = useParams();
  const location = useLocation();
  const navigate = useNavigate();
  const current = useMyCheckin(linkId);
  const answered = current.data?.current;
  const [editing, setEditing] = useState(false);
  const replyReadAt = current.data?.replyReadAt;
  // Found unread it is in sight, and stays there once read, until the next visit.
  const previous = current.data?.previous;
  const [openedReply, setOpenedReply] = useState<string | null>(null);
  if (previous && previous.id !== openedReply && !isReplyRead(linkId, previous, replyReadAt))
    setOpenedReply(previous.id);
  const news = previous?.id === openedReply ? previous : null;
  useEffect(() => {
    if (news) markReplyRead(linkId, news, replyReadAt);
    if (answered?.coachReply) markReplyRead(linkId, answered, replyReadAt);
  }, [linkId, news, answered, replyReadAt]);
  const history = useMyCheckinHistory(linkId);
  const dayComments = useMyDayComments(linkId, current.data?.weekStart);
  useEffect(() => {
    if (dayComments.data?.length) markCommentsRead(dayComments.data);
  }, [dayComments.data]);
  const past = (history.data ?? []).filter((c) => c.id !== current.data?.current?.id);

  return (
    <div
      className="checkin-page mx-auto px-4 pt-2 sm:pt-4"
      data-history={past.length > 0 ? '' : undefined}
    >
      {/* Back to wherever it was opened from: Inicio's «Rellenar» or the coach section of Ajustes. */}
      {location.key !== 'default' ? (
        <button
          type="button"
          className="checkin-back inline-flex items-center gap-1 mb-3"
          style={muted}
          onClick={() => navigate(-1)}
        >
          <ChevronLeft size={18} aria-hidden /> Volver
        </button>
      ) : (
        <Link
          to="/dashboard"
          className="checkin-back inline-flex items-center gap-1 mb-3"
          style={muted}
        >
          <ChevronLeft size={18} aria-hidden /> Inicio
        </Link>
      )}
      <header className="checkin-head mb-4">
        <h1 className="text-2xl font-black tracking-tight">Seguimiento semanal</h1>
        {current.data && (
          <p className="text-sm" style={muted}>
            Para {personName(current.data.coach)}
          </p>
        )}
        {/* When it is due, in one line: the schedule card took half the screen to say this. */}
        {(answered || current.data?.followup) && (
          <p className="checkin-due text-sm">
            {answered
              ? `${answered.submissionStatus === 'PARTIAL' ? 'Avance enviado' : 'Enviado'} · ${shortDay(new Date(answered.updatedAt))}`
              : current.data?.followup
                ? dueLabel(current.data.followup, current.data.weekStart)
                : ''}
          </p>
        )}
      </header>
      <div className="checkin-cols">
        <div className="flex flex-col gap-6">
          {current.isLoading && <p className="state-loading">Cargando…</p>}
          {current.isError &&
            (isAxiosError(current.error) && current.error.response?.status === 404 ? (
              <p role="alert">
                Ya no estás vinculado con este entrenador. Puedes consultar las semanas anteriores.
              </p>
            ) : (
              <QueryErrorNotice retry={() => void current.refetch()} pending={current.isFetching} />
            ))}
          {news && (
            <section className="card">
              <h2 className="card-title">
                Semana del {shortDay(new Date(`${news.weekStart}T00:00:00`))}
              </h2>
              <div className="sent mt-3">
                <Conversation checkin={news} />
                <CheckinUpdateForm linkId={linkId} checkin={news} />
              </div>
            </section>
          )}
          {current.data &&
            (answered &&
            (answered.coachReply || (answered.submissionStatus === 'FINAL' && !editing)) ? (
              <section className="card">
                <div className="flex items-center justify-between gap-3">
                  <h2 className="card-title">Esta semana</h2>
                  {!answered.coachReply && (
                    <button
                      type="button"
                      className="btn btn-secondary"
                      onClick={() => setEditing(true)}
                    >
                      Cambiar
                    </button>
                  )}
                </div>
                <div className="mt-3">
                  <SentCheckin
                    checkin={answered}
                    reply={
                      answered.coachReply && (
                        <CheckinUpdateForm linkId={linkId} checkin={answered} />
                      )
                    }
                  />
                </div>
              </section>
            ) : (
              <CheckinForm
                key={`${linkId}:${current.data.weekStart}:${current.data.current?.updatedAt ?? JSON.stringify(current.data.questions)}`}
                linkId={linkId}
                data={current.data}
                onSent={() => {
                  setEditing(false);
                  scrollPageToTop();
                }}
              />
            ))}
          {dayComments.data && dayComments.data.length > 0 && (
            <section className="card flex flex-col gap-3">
              <h2 className="card-title">Comentarios</h2>
              <ul className="flex flex-col gap-3">
                {dayComments.data.map((comment) => (
                  <li key={comment.date}>
                    <p className="text-sm" style={muted}>
                      {formatCoachDate(comment.date)}
                    </p>
                    <p className="whitespace-pre-wrap break-words">{comment.text}</p>
                    {comment.id && <CommentReply id={comment.id} reply={comment.reply} />}
                  </li>
                ))}
              </ul>
            </section>
          )}
          {current.data && (
            <section className="card checkin-push">
              <h2 className="card-title">Recordatorios</h2>
              <PushToggle text="Cuando toque y cuando te respondan." />
            </section>
          )}
          {history.isError && !current.isError && (
            <QueryErrorNotice retry={() => void history.refetch()} pending={history.isFetching} />
          )}
        </div>
        {past.length > 0 && (
          <section className="card checkin-past">
            <h2 className="card-title">Semanas anteriores</h2>
            <PastCheckins
              checkins={past}
              reply={(checkin) =>
                checkin.id === previous?.id &&
                !news && <CheckinUpdateForm linkId={linkId} checkin={previous} />
              }
            />
          </section>
        )}
      </div>
    </div>
  );
}

type SubmissionStatus = 'PARTIAL' | 'FINAL';
type CheckinDraft = {
  scores: Partial<Scores>;
  answers: string[];
  notes: string;
  /** Missing from the drafts written before it was kept. */
  submissionStatus?: SubmissionStatus;
};
function isCheckinDraft(value: unknown): value is CheckinDraft {
  if (
    !value ||
    typeof value !== 'object' ||
    !('scores' in value) ||
    !('answers' in value) ||
    !('notes' in value)
  )
    return false;
  return (
    !!value.scores &&
    typeof value.scores === 'object' &&
    Object.entries(value.scores).every(
      ([key, score]) =>
        SCORE_KEYS.includes(key as keyof Scores) &&
        (score === null ||
          (typeof score === 'number' && Number.isInteger(score) && score >= 1 && score <= 5)),
    ) &&
    Array.isArray(value.answers) &&
    value.answers.length <= 10 &&
    value.answers.every((answer: unknown) => typeof answer === 'string' && answer.length <= 1000) &&
    typeof value.notes === 'string' &&
    value.notes.length <= 2000 &&
    (!('submissionStatus' in value) ||
      value.submissionStatus === undefined ||
      value.submissionStatus === 'PARTIAL' ||
      value.submissionStatus === 'FINAL')
  );
}

function CheckinForm({
  linkId,
  data,
  onSent,
}: {
  linkId: string;
  data: ClientCheckin;
  onSent: () => void;
}) {
  const send = useSendCheckin(linkId);
  const sent = data.current;
  const draft = useSessionDraft<CheckinDraft>(
    `checkin:${linkId}:${data.weekStart}:${sent?.updatedAt ?? JSON.stringify(data.questions)}`,
    {
      scores: sent
        ? {
            energy: sent.energy,
            sleep: sent.sleep,
            trainingAdherence: sent.trainingAdherence,
            dietAdherence: sent.dietAdherence,
          }
        : {},
      answers: data.questions.map((_, i) => sent?.answers[i]?.answer ?? ''),
      notes: sent?.notes ?? '',
    },
    isCheckinDraft,
  );
  const { scores, answers, notes } = draft.value;
  const submissionStatus = draft.value.submissionStatus ?? sent?.submissionStatus ?? 'FINAL';
  const scoreKeys = data.scoreKeys ?? SCORE_KEYS;
  const complete = scoreKeys.every((k) => scores[k] != null);

  return (
    <form
      className="card flex flex-col gap-4"
      onSubmit={(e) => {
        e.preventDefault();
        if (!complete || send.isPending) return;
        send.mutate(
          {
            energy: scores.energy!,
            sleep: scores.sleep!,
            trainingAdherence: scoreKeys.includes('trainingAdherence')
              ? (scores.trainingAdherence ?? null)
              : null,
            dietAdherence: scoreKeys.includes('dietAdherence')
              ? (scores.dietAdherence ?? null)
              : null,
            answers,
            notes,
            submissionStatus,
          },
          {
            onSuccess: () => {
              draft.clear();
              toast.success('Seguimiento enviado');
              onSent();
            },
            onError: (err) => toast.error(apiErrorMessage(err, 'No se pudo enviar el seguimiento')),
          },
        );
      }}
    >
      <h2 className="card-title">
        {sent ? 'Tu seguimiento de esta semana' : '¿Qué tal la semana?'}
      </h2>
      <p className="checkin-scale-legend text-sm" style={muted}>
        1 es muy mal, 5 muy bien
      </p>
      {scoreKeys.map((key) => (
        <fieldset key={key} className="flex min-w-0 flex-col gap-1" disabled={send.isPending}>
          <legend className="text-sm mb-1" style={muted}>
            {SCORE_LABELS[key]}
          </legend>
          <div className="grid grid-cols-5 gap-2 max-w-sm">
            {[1, 2, 3, 4, 5].map((value) => (
              <label
                key={value}
                className={`btn ${scores[key] === value ? 'btn-primary' : 'btn-secondary'} cursor-pointer focus-within:outline-2 focus-within:outline-offset-2`}
                style={{ paddingInline: 0 }}
              >
                <input
                  type="radio"
                  className="sr-only"
                  name={key}
                  value={value}
                  checked={scores[key] === value}
                  onChange={() =>
                    draft.setValue({ ...draft.value, scores: { ...scores, [key]: value } })
                  }
                />
                {value}
              </label>
            ))}
          </div>
        </fieldset>
      ))}
      {data.questions.map((question, i) => (
        <label key={i} className="flex flex-col gap-1">
          <span className="text-sm" style={muted}>
            {question}
          </span>
          <textarea
            className="form-input min-w-0"
            rows={2}
            maxLength={1000}
            disabled={send.isPending}
            value={answers[i] ?? ''}
            onChange={(e) =>
              draft.setValue({
                ...draft.value,
                answers: data.questions.map((_, j) =>
                  j === i ? e.target.value : (answers[j] ?? ''),
                ),
              })
            }
          />
        </label>
      ))}
      <label className="flex flex-col gap-1">
        <span className="text-sm" style={muted}>
          Algo más
        </span>
        <textarea
          className="form-input min-w-0"
          rows={3}
          maxLength={2000}
          disabled={send.isPending}
          value={notes}
          onChange={(e) => draft.setValue({ ...draft.value, notes: e.target.value })}
        />
      </label>
      <label className="switch-row">
        <span>Aún me falta algo por hacer</span>
        <input
          type="checkbox"
          className="switch"
          checked={submissionStatus === 'PARTIAL'}
          onChange={(event) =>
            draft.setValue({
              ...draft.value,
              submissionStatus: event.target.checked ? 'PARTIAL' : 'FINAL',
            })
          }
        />
      </label>
      {(draft.notice || draft.dirty) && (
        <div className="checkin-draft">
          <span role="status">{draft.notice}</span>
          {draft.dirty && (
            <button
              type="button"
              className="btn btn-secondary"
              disabled={send.isPending}
              onClick={draft.clear}
            >
              Descartar borrador
            </button>
          )}
        </div>
      )}
      <button
        type="submit"
        className="btn btn-primary checkin-send"
        disabled={!complete || send.isPending}
      >
        {sent ? 'Guardar cambios' : 'Enviar seguimiento'}
      </button>
    </form>
  );
}
