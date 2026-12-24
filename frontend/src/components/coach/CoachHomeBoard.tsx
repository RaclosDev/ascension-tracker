import { useState } from 'react';
import { Skeleton } from '../ui/skeleton';
import { useQueryClient } from '@tanstack/react-query';
import { isAxiosError } from 'axios';
import toast from 'react-hot-toast';
import api from '../../api/client';
import { confirmAction } from '../../lib/confirmation';
import { alertSignals, cameBack, reasonText, useWeekReview } from '@/lib/coach/weekReview';
import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight } from 'lucide-react';
import { apiErrorMessage, personName, type CoachPerson } from '../../lib/coach/api';
import { QueryErrorNotice } from '../QueryErrorNotice';
import { ClientAvatar } from './ClientAvatar';
import { athleteParts, clientHref, NEXT_WEEK, type CoachRow } from '../../lib/coach/workspace';
import { keepWalk, TO_HAND_IN } from '../../lib/coach/rosterWalk';
import { alertHref, clientTasks } from '../../lib/coach/tasks';
import { weeksWithoutCheckin } from '../../lib/coach/clientStatus';
import { daysUntilText, nextWeekDeadline, shortDate, useCoachHome } from '../../lib/coach/home';
import { who } from '@/lib/coach/who';
import { useShowsTraining } from '@/lib/coach/terms';
import {
  useProfessionalSettings,
  useSaveProfessionalSettings,
} from '@/lib/coach/professionalSettings';
import { isUnavailable } from '@/lib/workout/api';

const SHOWN = 6;

/** What is due, in three columns by urgency: weeks to deliver, logging and follow-ups. */
export function CoachHomeBoard({ rows }: { rows: CoachRow[] }) {
  const showsTraining = useShowsTraining();
  const deadline = nextWeekDeadline();
  // Who has nothing yet goes before who only has changes to send.
  const undelivered = rows.filter(
    (row) =>
      athleteParts(row.link).training &&
      (row.status?.nextWeekStatus ?? 'SCHEDULED') !== 'SCHEDULED',
  );
  const changed = undelivered.filter((row) => row.status?.nextWeekStatus === 'CHANGED');
  const weeks = [...undelivered.filter((row) => !changed.includes(row)), ...changed];
  const replies = rows.filter((row) => (row.status?.pendingReplies ?? 0) > 0);
  const late = rows
    .filter(
      (row) =>
        !replies.includes(row) &&
        !row.link.followup?.schedule.paused &&
        row.status?.signals.some((signal) => signal.reason === 'CHECKIN_MISSING'),
    )
    .sort((a, b) => weeksWithoutCheckin(b.status) - weeksWithoutCheckin(a.status));
  const pending = replies.reduce((sum, row) => sum + (row.status?.pendingReplies ?? 0), 0);
  const home = useCoachHome(true);
  const answers = (home.data?.replies ?? []).flatMap((answer) => {
    const link = rows.find((row) => row.link.linkId === answer.linkId)?.link;
    return link ? [{ ...answer, client: link.client }] : [];
  });
  const setup = rows.flatMap((row) =>
    clientTasks(row)
      .filter((task) => task.id === 'setup' || task.id === 'onboarding')
      .map((task) => ({ link: row.link, task })),
  );

  return (
    <>
      <WeekReviewSummary />
      {/* With every week published there is no list to show: a thin band says so, and the two
          lists below take the full width instead of sitting beside an empty column. */}
      {showsTraining && weeks.length === 0 && (
        <section className="coach-home-band" aria-label="Semanas por entregar">
          <h2>Semanas por entregar 0</h2>
          <span>Todas publicadas · semana del {deadline.range}</span>
          <RepeatAlways />
        </section>
      )}
      <div className="coach-home-columns" data-columns={showsTraining && weeks.length > 0 ? 3 : 2}>
        {showsTraining && weeks.length > 0 && (
          <Column
            title="Semanas por entregar"
            count={weeks.length}
            note={`Semana del ${deadline.range} · ${deadline.dueText}`}
            urgent={weeks.length > 0 && deadline.daysLeft <= 1}
            empty="Todas las semanas están publicadas."
            more={
              <>
                {weeks.length > SHOWN && (
                  <Link to="/entrenador/atletas?filtro=nextWeek">Ver las {weeks.length}</Link>
                )}
                {weeks.length > 0 && (
                  <span className="coach-home-actions">
                    <RepeatWeeks
                      people={weeks
                        .filter(
                          (row) =>
                            row.status?.nextWeekStatus === 'MISSING' && row.status.repeatableWeek,
                        )
                        .map((row) => ({ id: row.link.linkId, name: personName(row.link.client) }))}
                      without={weeks
                        .filter(
                          (row) =>
                            row.status?.nextWeekStatus === 'MISSING' && !row.status.repeatableWeek,
                        )
                        .map((row) => personName(row.link.client))}
                      week={deadline.weekStart}
                    />
                    <PublishDrafts
                      people={weeks
                        .filter((row) =>
                          ['DRAFT', 'CHANGED'].includes(row.status?.nextWeekStatus ?? ''),
                        )
                        .map((row) => ({ id: row.link.linkId, name: personName(row.link.client) }))}
                      week={deadline.weekStart}
                    />
                  </span>
                )}
                <RepeatAlways />
              </>
            }
          >
            {weeks.slice(0, SHOWN).map((row) => (
              <Item
                key={row.link.linkId}
                to={`${clientHref(row.link.linkId, 'semana')}&semana=${deadline.weekStart}&lista=${encodeURIComponent(TO_HAND_IN)}`}
                onOpen={() =>
                  keepWalk(
                    TO_HAND_IN,
                    weeks.map(({ link }) => link.linkId),
                  )
                }
                client={row.link.client}
                detail={NEXT_WEEK[row.status?.nextWeekStatus ?? 'MISSING'].label}
                action={NEXT_WEEK[row.status?.nextWeekStatus ?? 'MISSING'].action}
              />
            ))}
          </Column>
        )}
        <WatchColumn rows={rows} />
        <Column
          title="Seguimientos"
          note={pending === 1 ? '1 por responder' : `${pending} por responder`}
          empty="No tienes seguimientos por responder."
          more={
            <>
              {/* One answer brings both: what they wrote back and the meets below. */}
              {home.isError && !home.data && (
                <span role="alert">
                  No se han cargado las contestaciones ni las competiciones.{' '}
                  <button
                    type="button"
                    className="coach-text-button"
                    disabled={home.isFetching}
                    onClick={() => void home.refetch()}
                  >
                    {home.isFetching ? 'Reintentando…' : 'Reintentar'}
                  </button>
                </span>
              )}
              <Link to="/entrenador/revisiones">Ver todos los seguimientos</Link>
            </>
          }
        >
          {[
            ...replies.map((row) => (
              <Item
                key={row.link.linkId}
                to={clientHref(row.link.linkId, 'revisiones')}
                client={row.link.client}
                detail={
                  row.status?.lastCheckin
                    ? `Enviado el ${shortDate(row.status.lastCheckin)}`
                    : 'Pendiente de respuesta'
                }
                action="Responder"
              />
            )),
            ...answers.map((answer) => (
              <Item
                key={answer.id}
                to={
                  answer.workoutId
                    ? `${clientHref(answer.linkId)}/entrenos/${encodeURIComponent(answer.workoutId)}`
                    : `${clientHref(answer.linkId, 'revisiones')}&semana=${answer.day}`
                }
                client={answer.client}
                detail="Contestó a tu comentario"
                action="Leer"
              />
            )),
            ...late.map((row) => {
              const weeksLate = weeksWithoutCheckin(row.status) || 1;
              return (
                <Item
                  key={row.link.linkId}
                  to={clientHref(row.link.linkId, 'revisiones')}
                  client={row.link.client}
                  detail={weeksLate === 1 ? '1 semana tarde' : `${weeksLate} semanas tarde`}
                  action="Ver"
                  warn="AMBER"
                />
              );
            }),
          ].slice(0, SHOWN)}
        </Column>
      </div>
      {/* What needs no answer today, side by side: the whole panel fits on one screen. */}
      <div className="coach-home-rest">
        {setup.length > 0 && (
          <section className="coach-home-meets" data-setup aria-label="Por configurar">
            <div className="coach-section-heading">
              <h2>Por configurar</h2>
            </div>
            <ul>
              {setup.map(({ link, task }) => (
                <Item
                  key={`${link.linkId}:${task.id}`}
                  to={clientHref(link.linkId, task.section)}
                  client={link.client}
                  detail={task.title}
                />
              ))}
            </ul>
          </section>
        )}
        <KeyLifts rows={rows} />
      </div>
    </>
  );
}

/** Who the last full week marks, worst first, and why. A missing follow-up is in its own column. */
function WatchColumn({ rows }: { rows: CoachRow[] }) {
  const review = useWeekReview(null);
  const showsTraining = useShowsTraining();
  const people = new Map(rows.map((row) => [row.link.linkId, row]));
  const watched = (Array.isArray(review.data?.rows) ? review.data.rows : []).flatMap((row) => {
    const person = people.get(row.linkId);
    const client = person?.link.client;
    const signal = alertSignals(row).find(
      ({ reason }) => reason !== 'CHECKIN_MISSING' && (showsTraining || reason !== 'FEW_WORKOUTS'),
    );
    return client && signal
      ? [
          {
            client,
            signal,
            linkId: row.linkId,
            status: person.status,
            back: cameBack(row, review.data),
          },
        ]
      : [];
  });
  return (
    <Column
      title="Por vigilar"
      note="Última semana completa"
      empty={
        rows.length === 0 ? (
          `Aún no hay ${who.many}.`
        ) : isUnavailable(review) ? (
          <QueryErrorNotice retry={() => void review.refetch()} pending={review.isFetching} />
        ) : review.isPending ? (
          'Cargando…'
        ) : (
          'Nadie necesita atención.'
        )
      }
      more={watched.length > SHOWN && <Link to="/entrenador/atletas?vista=semana">Ver todos</Link>}
    >
      {watched.slice(0, SHOWN).map(({ client, signal, linkId, status, back }) => (
        <Item
          key={linkId}
          to={alertHref(linkId, signal, clientHref, { status, week: review.data?.start })}
          client={client}
          detail={reasonText(signal, back)}
          warn={signal.level}
        />
      ))}
    </Column>
  );
}

function Column({
  title,
  count,
  note,
  urgent,
  empty,
  more,
  children,
}: {
  title: string;
  count?: number;
  note: string;
  urgent?: boolean;
  empty: ReactNode;
  more?: ReactNode;
  children: ReactNode[];
}) {
  const items = children.flat().filter(Boolean);
  return (
    <section className="coach-home-column" aria-label={title}>
      <header>
        <h2>
          {title}
          {count !== undefined && <span className="coach-home-count">{count}</span>}
        </h2>
        <p data-urgent={urgent || undefined}>{note}</p>
      </header>
      {items.length > 0 ? (
        <ul>{items}</ul>
      ) : typeof empty === 'string' ? (
        <p className="coach-home-empty">{empty}</p>
      ) : (
        empty
      )}
      {more && <p className="coach-home-more">{more}</p>}
    </section>
  );
}

function Item({
  to,
  client,
  detail,
  action,
  warn,
  onOpen,
}: {
  to: string;
  /** Whose row it is: their face first, as in every other list of athletes. */
  client: CoachPerson;
  detail: string;
  action?: string;
  /** How late it is, when it is: the look may tint it by level. */
  warn?: string;
  onOpen?: () => void;
}) {
  return (
    <li>
      <Link to={to} className="coach-home-item" onClick={onOpen}>
        <ClientAvatar client={client} />
        <span className="coach-home-text">
          <strong>{personName(client)}</strong>
          <small data-warn={warn || undefined}>{detail}</small>
        </span>
        {action ? (
          <span className="coach-home-action">{action}</span>
        ) : (
          <ArrowRight size={15} aria-hidden />
        )}
      </Link>
    </li>
  );
}

function KeyLifts({ rows }: { rows: CoachRow[] }) {
  const home = useCoachHome(true);
  const people = new Map(rows.map((row) => [row.link.linkId, row.link.client]));
  const meets = (home.data?.meets ?? []).filter((meet) => people.has(meet.linkId));
  if (meets.length === 0) return null;
  return (
    <>
      {meets.length > 0 && (
        <section className="coach-home-meets" aria-label="Próximas competiciones">
          <div className="coach-section-heading">
            <h2>Próximas competiciones</h2>
          </div>
          <ul>
            {meets.map((meet) => (
              <li key={meet.id}>
                <Link to={clientHref(meet.linkId, 'powerlifting')} className="coach-home-item">
                  <ClientAvatar client={people.get(meet.linkId)!} />
                  <span className="coach-home-text">
                    <strong title={meet.name}>{meet.name}</strong>
                    <small>
                      {personName(people.get(meet.linkId)!)} · {shortDate(meet.date)}
                    </small>
                  </span>
                  <span className="coach-home-when">{daysUntilText(meet.date)}</span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}
    </>
  );
}

/** Monday's review in one line on the home page: who needs a message, and the way in. */
function ReviewSummarySkeleton() {
  return (
    <div className="coach-home-review" aria-hidden="true">
      <strong>Revisión de la semana</strong>
      <Skeleton className="h-4 w-24" />
    </div>
  );
}

/** The home board while the athletes load: the summary, the band and two columns of rows. */
export function CoachHomeSkeleton() {
  const column = (title: string) => (
    <section className="coach-home-column" aria-hidden="true">
      <header>
        <h2>{title}</h2>
        <p>
          <span className="inline-block h-3.5 w-40 animate-pulse rounded-md bg-muted/60 align-middle" />
        </p>
      </header>
      <ul>
        {Array.from({ length: SHOWN }, (_, i) => (
          <li key={i}>
            <div className="coach-home-item">
              <span className="coach-client-avatar animate-pulse" />
              <span className="coach-home-text flex flex-col gap-1.5">
                <Skeleton className="h-4 w-32" />
                <Skeleton className="h-3 w-16" />
              </span>
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
  return (
    <div role="status" aria-label={`Cargando ${who.many}…`} className="contents">
      <ReviewSummarySkeleton />
      <div className="coach-home-band" aria-hidden="true">
        <Skeleton className="h-5 w-48" />
        <Skeleton className="h-4 w-56" />
      </div>
      <div className="coach-home-columns" data-columns={2}>
        {column('Por vigilar')}
        {column('Seguimientos')}
      </div>
    </div>
  );
}

function WeekReviewSummary() {
  const review = useWeekReview(null);
  const rows = Array.isArray(review.data?.rows) ? review.data.rows : [];
  const red = rows.filter((row) => row.level === 'RED').length;
  const amber = rows.filter((row) => row.level === 'AMBER').length;
  // Its place is kept while it loads, so the board under it does not drop when it arrives.
  if (review.isLoading) return <ReviewSummarySkeleton />;
  if (!review.isSuccess || rows.length === 0) return null;
  return (
    <Link className="coach-home-review" to="/entrenador/atletas?vista=semana">
      <strong>Revisión de la semana</strong>
      <span>
        {red + amber === 0
          ? `Todos tus ${who.many} van bien`
          : [`${red + amber} con alertas`, red > 0 && `${red} en rojo`].filter(Boolean).join(' · ')}
      </span>
      <ArrowRight size={16} aria-hidden />
    </Link>
  );
}

/** What was not published and why: a request that failed is tried again, one refused is looked at. */
function tellMissed(
  people: { name: string }[],
  results: PromiseSettledResult<unknown>[],
  refusedText: string,
) {
  const names = (refused: boolean) =>
    people
      .filter((_, i) => {
        const result = results[i];
        return result.status === 'rejected' && !!apiErrorMessage(result.reason, '') === refused;
      })
      .map((person) => person.name)
      .join(', ');
  // Not allowed at all, as in the demo: opening the week would not show what is wrong.
  const denied = results.find(
    (result) =>
      result.status === 'rejected' &&
      isAxiosError(result.reason) &&
      result.reason.response?.status === 403,
  );
  const forbidden =
    denied?.status === 'rejected' ? apiErrorMessage(denied.reason, refusedText) : undefined;
  const failed = names(false);
  const refused = names(true);
  if (failed) toast.error(`No se ha podido publicar a ${failed}. Vuelve a intentarlo.`);
  if (refused) toast.error(`Sin publicar: ${refused}. ${forbidden ?? refusedText}`);
}

/**
 * Most weeks do not change: one button copies this week into next for everyone who has nothing
 * prepared yet, and publishes it. A week already started by hand is left for the coach to finish.
 */
function RepeatWeeks({
  people,
  without,
  week,
}: {
  people: { id: string; name: string }[];
  /** Also unprepared, but with no week behind to copy. */
  without: string[];
  week: string;
}) {
  const links = people.map((person) => person.id);
  const [busy, setBusy] = useState(false);
  const cache = useQueryClient();
  if (links.length === 0) return null;
  const run = async () => {
    if (
      !(await confirmAction({
        title: 'Repetir la semana',
        description: `Se copia y publica esta semana tal cual a ${people.map((person) => person.name).join(', ')}.${without.length ? ` Sin semana que copiar: ${without.join(', ')}.` : ''} Los borradores no se tocan.`,
        confirmLabel: 'Repetir y publicar',
      }))
    )
      return;
    setBusy(true);
    const results = await Promise.allSettled(
      links.map((id) =>
        api.post(`/coach/clients/${encodeURIComponent(id)}/weeks/${week}/repeat-previous`),
      ),
    );
    setBusy(false);
    const done = results.filter((r) => r.status === 'fulfilled').length;
    if (done > 0)
      toast.success(`${done} ${done === 1 ? 'semana publicada' : 'semanas publicadas'}`);
    tellMissed(people, results, 'No hay semana que repetir: prepárala a mano.');
    void cache.invalidateQueries({ queryKey: ['coach'] });
  };
  return (
    <button type="button" className="btn btn-secondary btn-sm" disabled={busy} onClick={run}>
      {busy ? 'Publicando…' : `Repetir semana a ${links.length}`}
    </button>
  );
}

/** The weekly chore once and for all: every week repeats on its own unless the coach prepares it. */
function RepeatAlways() {
  const settings = useProfessionalSettings();
  const save = useSaveProfessionalSettings();
  if (!settings.data) return null;
  const on = !!settings.data.repeatWeeks;
  return (
    <label
      className="coach-home-repeat"
      title={`Si el viernes no has preparado la semana siguiente de un ${who.one}, se le copia la actual y se publica.`}
    >
      <input
        type="checkbox"
        className="switch"
        checked={on}
        disabled={save.isPending}
        onChange={(e) => {
          const next = e.target.checked;
          save.mutate(
            { ...settings.data, repeatWeeks: next },
            {
              onSuccess: () =>
                toast.success(
                  next
                    ? 'Cada viernes se repetirá la semana a quien no tenga la siguiente'
                    : 'Ya no se repiten solas las semanas',
                ),
              onError: (error) =>
                toast.error(apiErrorMessage(error, 'No se pudo guardar el ajuste')),
            },
          );
        }}
      />
      <span>Repetir sola cada viernes</span>
    </label>
  );
}

/** Drafts already written only need publishing: all of them at once, naming any that is not ready. */
function PublishDrafts({ people, week }: { people: { id: string; name: string }[]; week: string }) {
  const [busy, setBusy] = useState(false);
  const cache = useQueryClient();
  if (people.length === 0) return null;
  const run = async () => {
    if (
      !(await confirmAction({
        title: 'Publicar los borradores',
        description: `Se publica la semana que ya preparaste para ${people.map((person) => person.name).join(', ')}. Si a alguna le falta algo, te decimos cuál.`,
        confirmLabel: 'Publicar',
      }))
    )
      return;
    setBusy(true);
    const results = await Promise.allSettled(
      people.map(async ({ id }) => {
        const path = `/coach/clients/${encodeURIComponent(id)}/weeks/${week}`;
        const saved = (await api.get<{ version: number }>(path)).data;
        await api.post(`${path}/publish`, { expectedVersion: saved.version });
      }),
    );
    setBusy(false);
    const done = results.filter((r) => r.status === 'fulfilled').length;
    if (done > 0)
      toast.success(`${done} ${done === 1 ? 'semana publicada' : 'semanas publicadas'}`);
    tellMissed(people, results, 'Ábrela para ver qué falta.');
    void cache.invalidateQueries({ queryKey: ['coach'] });
  };
  return (
    <button type="button" className="btn btn-secondary btn-sm" disabled={busy} onClick={run}>
      {busy
        ? 'Publicando…'
        : people.length === 1
          ? 'Publicar el borrador'
          : `Publicar los ${people.length} borradores`}
    </button>
  );
}
