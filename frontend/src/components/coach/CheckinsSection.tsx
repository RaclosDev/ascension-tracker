import { useState } from 'react';
import { addDays, format, parseISO } from 'date-fns';
import { es } from 'date-fns/locale';
import toast from 'react-hot-toast';
import { Link } from 'react-router-dom';
import { ArrowRight, CalendarPlus, Pin } from 'lucide-react';
import {
  apiErrorMessage,
  formatCoachDate,
  personName,
  useCoachClients,
  type CoachClient,
} from '../../lib/coach/api';
import { clientHref } from '../../lib/coach/workspace';
import { confirmAction } from '../../lib/confirmation';
import { useSaveCoachNotes } from '../../lib/coach/setup';
import { shiftWeek, weekDate } from '../../lib/coach/weeks';
import { useAthleteLinks } from './AthleteShell';
import { NOTE_MAX } from './AthleteNote';
import {
  useClientCheckins,
  useReplyCheckin,
  needsReply,
  SCORE_KEYS,
  SCORE_LABELS,
  type Checkin,
} from '../../lib/coach/checkins';
import { SavedReplies } from './SavedReplies';
import { CheckinWeekDays } from './CheckinWeekDays';
import { QueryErrorNotice } from '../QueryErrorNotice';
import { useSessionDraft } from '../../hooks/useSessionDraft';
import { useClientStatus } from '../../lib/coach/clientStatus';
import { useQueryClient } from '@tanstack/react-query';
import { formatBodyAverage } from '../../utils/trackingHelpers';
import { Select } from '@/components/ui/select';
import { who } from '@/lib/coach/who';

/** How many weeks the bar shows; the older ones wait in «Más». */
/** How many weeks fit in the bar; the rest are one tap away in «Más». */
const weeksInBar = () => (window.matchMedia?.('(max-width: 1279px)').matches ? 4 : 5);
const stamp = (iso: string) => format(new Date(iso), 'EEE d MMM, HH:mm', { locale: es });

/** «9 – 15 nov»: the week as a coach says it, with the year only when it is not this one. */
function weekRange(week: string) {
  const start = parseISO(week);
  const end = addDays(start, 6);
  const year = end.getFullYear() === new Date().getFullYear() ? '' : ` ${end.getFullYear()}`;
  const from = format(start, start.getMonth() === end.getMonth() ? 'd' : 'd MMM', { locale: es });
  return `${from} – ${format(end, 'd MMM', { locale: es })}${year}`;
}

const statusText = (checkin: Checkin) =>
  !needsReply(checkin)
    ? 'Respondido'
    : checkin.coachReply
      ? `Actualizado por el ${who.one}`
      : 'Por responder';

/** With this athlete answered, the next one who waits is one click away, not back through the list. */
function NextPending({ linkId, fallback }: { linkId: string; fallback: string }) {
  const statuses = useClientStatus(true);
  const clients = useCoachClients(true);
  const next = statuses.data?.find((s) => s.linkId !== linkId && s.pendingReplies > 0);
  const person = next && clients.data?.find((c) => c.linkId === next.linkId);
  if (!person) return fallback;
  const name = personName(person.client);
  return (
    <Link
      className="checkin-next"
      to={clientHref(person.linkId, 'revisiones')}
      aria-label={`Todo respondido. Siguiente por responder: ${name}`}
    >
      Siguiente: {name.split(' ')[0]} <ArrowRight size={14} aria-hidden />
    </Link>
  );
}

/** One week on screen: the bar picks which, this one by default or the first that waits for an answer. */
export function CheckinsSection({ link }: { link: CoachClient }) {
  const linkId = link.linkId;
  const [inBar] = useState(weeksInBar);
  const checkins = useClientCheckins(linkId);
  // The athlete header already asks for this; here it is only read.
  const missing = useClientStatus(false, linkId).data?.[0]?.signals.find(
    (signal) => signal.reason === 'CHECKIN_MISSING',
  );
  const current = weekDate();
  const all = [...(checkins.data ?? [])].sort((a, b) => b.weekStart.localeCompare(a.weekStart));
  const earlier = all.filter((item) => item.weekStart !== current);
  const pending = all.filter(needsReply).length;
  // What waits for the coach's answer opens first: it is why they came to this screen.
  // Once chosen it stays put, so answering a week does not jump away from the reply just sent.
  const [picked, setPicked] = useState<string | null>(null);
  // With nothing to answer, the last one sent says more than a week still to be sent.
  const opening =
    earlier.find(needsReply)?.weekStart ??
    (all.some((item) => item.weekStart === current) || missing
      ? current
      : (earlier[0]?.weekStart ?? current));
  if (picked === null && checkins.data && !checkins.isFetching) setPicked(opening);
  const week = picked ?? opening;
  const shown = all.find((item) => item.weekStart === week);
  // Every week since they work together, sent or not: a week without its check-in still has its days.
  const first = [weekDate(parseISO(link.since)), all.at(-1)?.weekStart ?? current].sort()[0];
  const weeks = [current];
  while (weeks[weeks.length - 1] > first) weeks.push(shiftWeek(weeks[weeks.length - 1], -1));
  const sent = new Map(all.map((item) => [item.weekStart, item]));
  const stateOf = (start: string) => {
    const item = sent.get(start);
    return item ? statusText(item) : 'Sin enviar';
  };
  const older = weeks.slice(inBar);

  return (
    <section className="athlete-checkins">
      <h2 className="sr-only">Seguimientos semanales</h2>
      <div className="athlete-bar">
        <div className="checkin-weeks" role="group" aria-label="Semana del seguimiento">
          <button type="button" aria-pressed={week === current} onClick={() => setPicked(current)}>
            Esta semana
          </button>
          {weeks.slice(1, inBar).map((start) => {
            const item = sent.get(start);
            return (
              <button
                key={start}
                type="button"
                aria-pressed={week === start}
                aria-label={`${weekRange(start)} · ${stateOf(start)}`}
                title={stateOf(start)}
                data-missing={!item || undefined}
                data-pending={(item && needsReply(item)) || undefined}
                onClick={() => setPicked(start)}
              >
                {weekRange(start)}
              </button>
            );
          })}
        </div>
        {older.length > 0 && (
          <Select
            className="checkin-more"
            aria-label="Semanas anteriores"
            value={older.includes(week) ? week : ''}
            onChange={(event) => setPicked(event.target.value)}
          >
            <option value="" hidden>
              Más
            </option>
            {older.map((start) => (
              <option key={start} value={start}>
                {weekRange(start)} · {stateOf(start)}
              </option>
            ))}
          </Select>
        )}
        {all.length > 0 && (
          <p className="coach-description athlete-bar-end">
            {pending === 0 ? (
              <NextPending linkId={linkId} fallback="Todo respondido" />
            ) : (
              `${pending} por responder`
            )}
          </p>
        )}
      </div>
      {checkins.isLoading ? (
        <p role="status" className="coach-description">
          Cargando…
        </p>
      ) : checkins.isError ? (
        <QueryErrorNotice retry={() => void checkins.refetch()} pending={checkins.isFetching} />
      ) : (
        <section className="checkin-week" data-tour="checkin-card" aria-labelledby="checkin-now">
          <header className="checkin-week-head">
            <h3 id="checkin-now">{week === current ? 'Semana actual' : 'Semana del'}</h3>
            <p>{weekRange(week)}</p>
            {shown && <Status checkin={shown} />}
          </header>
          {shown ? (
            <WeekBody key={shown.id} link={link} checkin={shown} />
          ) : (
            <>
              <p className="checkin-week-empty">
                {week === current ? 'Sin enviar todavía' : 'Sin enviar'}
                {week === current && missing && missing.value > 1
                  ? ` · ${missing.value} semanas seguidas`
                  : ''}
              </p>
              <CheckinWeekDays key={week} link={link} week={week} />
            </>
          )}
        </section>
      )}
    </section>
  );
}

function Status({ checkin }: { checkin: Checkin }) {
  return (
    <span className={`checkin-status${needsReply(checkin) ? ' checkin-status-pending' : ''}`}>
      {statusText(checkin)}
    </span>
  );
}

/** What the athlete sent and how the week went on one side; the coach's answer on the other. */
function WeekBody({ link, checkin }: { link: CoachClient; checkin: Checkin }) {
  const open = needsReply(checkin);
  const [editing, setEditing] = useState(false);
  const thread = [
    ...(checkin.updates ?? []),
    ...(checkin.coachReply
      ? [
          {
            role: 'COACH',
            body: checkin.coachReply,
            createdAt: checkin.repliedAt ?? checkin.updatedAt,
          },
        ]
      : []),
  ].sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  return (
    <div className={`checkin-week-body${open ? ' checkin-week-split' : ''}`}>
      <div className="checkin-week-main">
        <dl className="checkin-scores">
          {SCORE_KEYS.filter((key) => checkin[key] != null).map((key) => (
            <div key={key}>
              <dt>{SCORE_LABELS[key]}</dt>
              <dd>
                {checkin[key]}
                <small>/5</small>
              </dd>
            </div>
          ))}
          {checkin.weightAvg != null && (
            <div>
              <dt>Peso medio</dt>
              <dd>{formatBodyAverage(checkin.weightAvg)} kg</dd>
            </div>
          )}
        </dl>
        {(checkin.answers.length > 0 || checkin.notes) && (
          <dl className="checkin-answers">
            {checkin.answers.map((item, index) => (
              <div key={index}>
                <dt>{item.question}</dt>
                <dd>{item.answer || 'Sin respuesta'}</dd>
              </div>
            ))}
            {checkin.notes && (
              <div>
                <dt>Notas</dt>
                <dd>{checkin.notes}</dd>
              </div>
            )}
          </dl>
        )}
        <p className="checkin-meta">
          {checkin.submissionStatus === 'PARTIAL' ? 'Avance parcial, enviado' : 'Enviado'} el{' '}
          {stamp(checkin.createdAt)}
          {checkin.updatedAt !== checkin.createdAt && ` · editado el ${stamp(checkin.updatedAt)}`}
        </p>
        {thread.length > 0 && (
          <ol className="checkin-thread">
            {thread.map((message, index) => (
              <li key={`${message.createdAt}:${index}`}>
                {editing && message.body === checkin.coachReply ? (
                  <EditReply
                    linkId={link.linkId}
                    checkin={checkin}
                    onClose={() => setEditing(false)}
                  />
                ) : (
                  <>
                    <p>
                      {message.role === 'CLIENT' ? `${who.One}` : 'Respuesta del entrenador'} ·{' '}
                      <time dateTime={message.createdAt}>{stamp(message.createdAt)}</time>
                    </p>
                    <p>{message.body}</p>
                    {!open && message.role === 'COACH' && index === thread.length - 1 && (
                      <button
                        type="button"
                        className="checkin-day-add"
                        onClick={() => setEditing(true)}
                      >
                        Editar
                      </button>
                    )}
                  </>
                )}
              </li>
            ))}
          </ol>
        )}
        {open && <ReplyForm linkId={link.linkId} checkin={checkin} />}
        <CheckinActions link={link} checkin={checkin} />
      </div>
      <div className="checkin-week-side">
        <CheckinWeekDays link={link} week={checkin.weekStart} />
      </div>
    </div>
  );
}

/** The reply already sent, in place, to correct it. */
function EditReply({
  linkId,
  checkin,
  onClose,
}: {
  linkId: string;
  checkin: Checkin;
  onClose: () => void;
}) {
  const reply = useReplyCheckin(linkId);
  const [text, setText] = useState(checkin.coachReply ?? '');
  return (
    <form
      className="checkin-day-form"
      onSubmit={(event) => {
        event.preventDefault();
        if (!text.trim() || reply.isPending) return;
        reply.mutate(
          { id: checkin.id, reply: text, expectedUpdatedAt: checkin.updatedAt, edit: true },
          {
            onSuccess: () => {
              toast.success('Respuesta corregida');
              onClose();
            },
            onError: (e) => toast.error(apiErrorMessage(e, 'No se pudo corregir la respuesta')),
          },
        );
      }}
    >
      <label htmlFor={`edit-reply-${checkin.id}`}>Tu respuesta</label>
      <textarea
        id={`edit-reply-${checkin.id}`}
        className="form-input"
        rows={4}
        maxLength={2000}
        autoFocus
        disabled={reply.isPending}
        value={text}
        onChange={(event) => setText(event.target.value)}
      />
      <div>
        <button
          type="submit"
          className="btn btn-primary"
          disabled={reply.isPending || !text.trim() || text.trim() === checkin.coachReply}
        >
          Guardar
        </button>
        <button
          type="button"
          className="btn btn-secondary"
          disabled={reply.isPending}
          onClick={onClose}
        >
          Cancelar
        </button>
      </div>
    </form>
  );
}

/** What the coach does after reading a seguimiento: keep what matters and plan the next week. */
function CheckinActions({ link, checkin }: { link: CoachClient; checkin: Checkin }) {
  const save = useSaveCoachNotes(link.linkId);
  const { sectionHref } = useAthleteLinks(link.linkId);
  const said = checkin.notes?.trim() || checkin.answers?.find((a) => a.answer?.trim())?.answer;
  return (
    <div className="checkin-actions">
      {said && (
        <button
          type="button"
          className="btn btn-secondary"
          disabled={save.isPending}
          onClick={async () => {
            const current = link.notes?.pinnedNote?.trim();
            const added = `Seguimiento del ${formatCoachDate(checkin.weekStart)}: ${said.trim()}`;
            const joined = current ? `${current}\n${added}` : added;
            const fits = joined.length <= NOTE_MAX;
            const pinnedNote = (fits ? joined : added).slice(0, NOTE_MAX);
            if (
              !(await confirmAction({
                title: !current
                  ? 'Fijar como nota'
                  : fits
                    ? 'Añadir a la nota fijada'
                    : 'Sustituir la nota fijada',
                description: `${
                  !current
                    ? `Se fijará en la cabecera del ${who.one}`
                    : fits
                      ? 'Se añadirá a tu nota actual'
                      : `No cabe junto a tu nota actual («${current.slice(0, 80)}»), así que la sustituirá`
                }: «${added.slice(0, 200)}${added.length > 200 ? '…' : ''}». Solo la ves tú y puedes editarla después.`,
                confirmLabel: !current
                  ? 'Fijar nota'
                  : fits
                    ? 'Añadir a la nota'
                    : 'Sustituir nota',
              }))
            )
              return;
            save.mutate(
              {
                pinnedNote,
                avoidedExercises: link.notes?.avoidedExercises ?? [],
              },
              {
                onSuccess: () => toast.success(`Fijado como nota en la cabecera del ${who.one}`),
                onError: (e) => toast.error(apiErrorMessage(e, 'No se pudo fijar la nota')),
              },
            );
          }}
        >
          <Pin size={15} aria-hidden /> Fijar como nota
        </button>
      )}
      {link.permissions.training && (
        <Link
          className="btn btn-secondary"
          to={`${sectionHref('semana')}&semana=${shiftWeek(checkin.weekStart, 1)}`}
        >
          <CalendarPlus size={15} aria-hidden /> Ver la semana siguiente
        </Link>
      )}
    </div>
  );
}

type ReplyDraft = { text: string; version: string };
function isReplyDraft(value: unknown): value is ReplyDraft {
  return (
    !!value &&
    typeof value === 'object' &&
    'text' in value &&
    'version' in value &&
    typeof value.text === 'string' &&
    value.text.length <= 2000 &&
    typeof value.version === 'string'
  );
}

function ReplyForm({ linkId, checkin }: { linkId: string; checkin: Checkin }) {
  const reply = useReplyCheckin(linkId);
  const queryClient = useQueryClient();
  const draft = useSessionDraft(
    `reply:${linkId}:${checkin.id}`,
    { text: '', version: checkin.updatedAt },
    isReplyDraft,
  );
  const text = draft.value.text;
  const changed = draft.dirty && draft.value.version !== checkin.updatedAt;
  return (
    <form
      className="checkin-reply"
      onSubmit={(e) => {
        e.preventDefault();
        if (!text.trim() || changed || reply.isPending) return;
        reply.mutate(
          { id: checkin.id, reply: text, expectedUpdatedAt: draft.value.version },
          {
            onSuccess: () => {
              draft.clear();
              toast.success('Respuesta enviada');
            },
            onError: (err) => {
              toast.error(apiErrorMessage(err, 'No se pudo enviar la respuesta'));
              void queryClient.invalidateQueries({
                queryKey: ['coach', 'client', linkId, 'checkins'],
              });
            },
          },
        );
      }}
    >
      <div className="checkin-reply-head">
        <label htmlFor={`reply-${checkin.id}`}>Tu respuesta</label>
        <SavedReplies
          text={text}
          max={2000}
          disabled={reply.isPending}
          onInsert={(next) => {
            draft.setValue({ ...draft.value, text: next });
            document.getElementById(`reply-${checkin.id}`)?.focus();
          }}
        />
      </div>
      <textarea
        id={`reply-${checkin.id}`}
        className="form-input min-w-0"
        rows={5}
        maxLength={2000}
        disabled={reply.isPending}
        value={text}
        onChange={(e) => draft.setValue({ ...draft.value, text: e.target.value })}
      />
      {draft.notice && (
        <p className="text-sm" role="status">
          {draft.notice}
        </p>
      )}
      {changed && (
        <div role="alert">
          <p>
            El {who.one} ha cambiado el seguimiento desde que empezaste la respuesta. Revisa los
            datos actualizados.
          </p>
          <button
            type="button"
            className="btn btn-secondary"
            onClick={() => draft.setValue({ text, version: checkin.updatedAt })}
          >
            He revisado los cambios
          </button>
        </div>
      )}
      {reply.isError && (
        <p role="alert">
          No se ha enviado la respuesta. El borrador se conserva; revisa el seguimiento antes de
          volver a enviarlo.
        </p>
      )}
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="submit"
          className="btn btn-primary"
          disabled={reply.isPending || !text.trim() || changed}
        >
          Responder
        </button>
        {draft.dirty && (
          <button
            type="button"
            className="btn btn-secondary"
            disabled={reply.isPending}
            onClick={draft.clear}
          >
            Descartar borrador
          </button>
        )}
        <span className="text-xs ml-auto" style={{ color: 'var(--text-secondary)' }}>
          {text.length}/2000
        </span>
      </div>
    </form>
  );
}
