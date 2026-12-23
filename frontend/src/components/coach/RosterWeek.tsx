import { isText, useKept } from '@/hooks/useSessionDraft';
import { WeekNav } from './WeekNav';
import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { format, parseISO } from 'date-fns';
import { es } from 'date-fns/locale';
import toast from 'react-hot-toast';
import { MessageCircle } from 'lucide-react';
import { personName, apiErrorMessage, type CoachClient } from '../../lib/coach/api';
import { ClientAvatar } from './ClientAvatar';
import { weekDate } from '../../lib/coach/weeks';
import {
  alertSection,
  alertSignals,
  contactMessage,
  hadGoodWeek,
  reasonText,
  useContactClient,
  useWeekReview,
  whatsappUrl,
  type ReviewRow,
} from '../../lib/coach/weekReview';
import { formatNumber } from '../../utils/formatNumber';
import { formatBodyAverage } from '../../utils/trackingHelpers';
import { useClientTerm } from '../../lib/coach/terms';
import { QueryErrorNotice } from '../QueryErrorNotice';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogTitle,
} from '@/components/ui/dialog';
import { who } from '@/lib/coach/who';
import { useShowsTraining } from '@/lib/coach/terms';
import '../../styles/coach-write.css';

const LEVEL_TEXT = { RED: 'Atención', AMBER: 'Vigilar', GREEN: 'Al día', GREY: 'Sin valorar' };
const CHECKIN_TEXT = { SENT: 'Por responder', REPLIED: 'Respondido', MISSING: 'Sin enviar' };

/**
 * The Monday review: one row per athlete with their week and why the row is where it is, worst first. A
 * column shows only when someone shares it, so a nutrition coach sees no training and a strength coach no food.
 */
export function RosterWeek({
  clients,
  href,
}: {
  clients: CoachClient[];
  href: (linkId: string, section?: string) => string;
}) {
  const [start, setStart] = useState<string | null>(null);
  const navigate = useNavigate();
  const term = useClientTerm();
  const review = useWeekReview(start);
  const [writing, setWriting] = useState<{ row: ReviewRow; client: CoachClient } | null>(null);
  const byId = new Map(clients.map((c) => [c.linkId, c]));
  const week = review.data;
  const current = weekDate();
  const rows = week?.rows.filter((r) => byId.has(r.linkId)) ?? [];
  const showsTraining = useShowsTraining();
  const shows = {
    weight: rows.some((r) => r.weight),
    steps: rows.some((r) => r.steps),
    training: showsTraining && rows.some((r) => r.training),
    food: rows.some((r) => r.food),
  };

  /** Each row opens where its reason is seen. */
  const to = (row: ReviewRow) => {
    const why = alertSignals(row)[0];
    return href(row.linkId, why && alertSection(why));
  };

  return (
    <section className="roster-review" aria-label="Revisión de la semana">
      <div className="roster-review-bar">
        {week && <WeekNav week={week.start} max={current} onChange={setStart} />}
        {week && week.days < 7 && <p className="coach-description">{week.days} de 7 días</p>}
      </div>
      {review.isPending ? (
        <p role="status" className="state-loading">
          Cargando la semana…
        </p>
      ) : review.isError ? (
        <QueryErrorNotice retry={() => void review.refetch()} pending={review.isFetching} />
      ) : (
        <div className="card coach-table-wrap">
          <table className="coach-table roster-review-table">
            <caption className="sr-only">Semana de cada {who.one}, de peor a mejor</caption>
            <thead>
              <tr>
                <th scope="col">{term.One}</th>
                <th scope="col">Por qué</th>
                {shows.weight && <th scope="col">Peso</th>}
                {shows.steps && (
                  <th scope="col" className="roster-review-steps">
                    Pasos
                  </th>
                )}
                {shows.training && <th scope="col">Entrenos</th>}
                {shows.food && <th scope="col">Comidas</th>}
                <th scope="col">Seguimiento</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => {
                const client = byId.get(row.linkId)!;
                return (
                  <tr
                    key={row.linkId}
                    data-level={row.level}
                    // The whole row opens the athlete; its name stays the link for the keyboard.
                    onClick={(e) => {
                      if (!(e.target as HTMLElement).closest('a, button')) navigate(to(row));
                    }}
                  >
                    <td>
                      <div className="coach-client-identity">
                        <span
                          className="roster-review-dot"
                          data-level={row.level}
                          title={LEVEL_TEXT[row.level]}
                        />
                        <ClientAvatar client={client.client} />
                        <div className="roster-review-name">
                          <Link className="coach-row-link" to={to(row)}>
                            {personName(client.client)}
                          </Link>
                          {row.contactedAt && (
                            <small>
                              Escrito el{' '}
                              {format(parseISO(row.contactedAt), 'd MMM', { locale: es })}
                            </small>
                          )}
                        </div>
                        {/* Beside the name, so it is in sight at any width. */}
                        <button
                          type="button"
                          className="btn btn-secondary btn-sm roster-review-write"
                          aria-label={`Escribir a ${personName(client.client)}`}
                          title="Escribir por WhatsApp"
                          onClick={() => setWriting({ row, client })}
                        >
                          <MessageCircle size={15} aria-hidden />
                        </button>
                      </div>
                    </td>
                    <td className="roster-review-why">
                      <span className="sr-only">{LEVEL_TEXT[row.level]}: </span>
                      {whyText(row, showsTraining)}
                    </td>
                    {shows.weight && <td>{weightCell(row)}</td>}
                    {shows.steps && <td className="roster-review-steps">{stepsCell(row)}</td>}
                    {shows.training && (
                      <td>
                        {row.training
                          ? row.training.planned > 0
                            ? `${row.training.done} de ${row.training.planned}`
                            : `${row.training.done} sin pauta`
                          : '—'}
                      </td>
                    )}
                    {shows.food && <td>{foodCell(row, week!.days)}</td>}
                    <td>{checkinCell(row)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      {!review.isPending && !review.isError && (
        // Narrow screens: one card per person, the reason under the name and the button beside it.
        <ul className="card coach-cards roster-review-cards">
          {rows.map((row) => {
            const client = byId.get(row.linkId)!;
            return (
              <li key={row.linkId} data-level={row.level}>
                <div className="roster-review-card">
                  <span
                    className="roster-review-dot"
                    data-level={row.level}
                    title={LEVEL_TEXT[row.level]}
                  />
                  <ClientAvatar client={client.client} />
                  <div>
                    <Link className="coach-row-link" to={to(row)}>
                      {personName(client.client)}
                    </Link>
                    <p className="roster-review-why">
                      <span className="sr-only">{LEVEL_TEXT[row.level]}: </span>
                      {whyText(row, showsTraining)}
                    </p>
                  </div>
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    aria-label={`Escribir a ${personName(client.client)}`}
                    onClick={() => setWriting({ row, client })}
                  >
                    <MessageCircle size={15} aria-hidden />
                  </button>
                </div>
              </li>
            );
          })}
        </ul>
      )}
      {writing && (
        <WriteDialog
          key={writing.row.linkId}
          row={writing.row}
          client={writing.client}
          close={() => setWriting(null)}
        />
      )}
    </section>
  );
}

/** One not sent only counts when it was due: otherwise it would contradict «Todo en orden» beside it. */
const checkinCell = ({ checkin, signals }: ReviewRow) =>
  !checkin || (checkin === 'MISSING' && !signals.some((s) => s.reason === 'CHECKIN_MISSING'))
    ? '—'
    : CHECKIN_TEXT[checkin];

/** Why the row has its colour. A coach who does not train anyone never reads about workouts. */
function whyText(row: ReviewRow, training = true) {
  if (row.paused) return 'En pausa';
  if (row.starting) return 'Primera semana';
  if (row.level === 'GREY') return 'Sin datos';
  const signals = row.signals.filter((signal) => training || signal.reason !== 'FEW_WORKOUTS');
  if (signals.length === 0) return 'Todo en orden';
  // The one that weighs most; the rest waits in the tooltip and in the athlete's file.
  const rest = signals.length - 1;
  return (
    <span title={signals.map((signal) => reasonText(signal)).join(' · ')}>
      {reasonText(signals[0])}
      {rest > 0 && <small> +{rest}</small>}
    </span>
  );
}

function weightCell(row: ReviewRow) {
  const w = row.weight;
  if (!w || w.average === null) return '—';
  const change =
    w.change === null
      ? ''
      : ` · ${w.change > 0 ? '+' : w.change < 0 ? '−' : ''}${formatNumber(Math.abs(w.change), 1)}`;
  return `${formatBodyAverage(w.average)} kg${change}`;
}

function stepsCell(row: ReviewRow) {
  const s = row.steps;
  if (!s || s.average === null) return '—';
  return s.goal ? `${formatNumber(s.average)} / ${formatNumber(s.goal)}` : formatNumber(s.average);
}

function foodCell(row: ReviewRow, days: number) {
  const f = row.food;
  if (!f) return '—';
  const logged = `${f.days} de ${days}`;
  if (f.kcal === null) return logged;
  const target = f.kcalTarget ? ` / ${formatNumber(f.kcalTarget)}` : '';
  // When only some days had the plan, the kcal line says which ones it speaks for.
  const planned =
    f.kcalTarget && f.planDays != null && f.planDays < f.days
      ? ` · ${f.planDays === 1 ? '1 día' : `${f.planDays} días`} con pauta`
      : '';
  // Two short lines instead of one long one: the column fits a 1024 px screen. Wide looks join them.
  return (
    <>
      {logged}
      <span className="roster-review-sub">{`${formatNumber(f.kcal)}${target} kcal${planned}`}</span>
    </>
  );
}

/** «Escribir» on the athlete's file: the same message as in the review, from last week's main reason. */
export function WriteToClient({
  client,
  iconOnly = false,
}: {
  client: CoachClient;
  /** Lists with little room: the icon alone, named for screen readers. */
  iconOnly?: boolean;
}) {
  const [open, setOpen] = useState(false);
  // Read only when the coach wants to write: opening a file costs no extra request.
  const review = useWeekReview(null, open);
  const row: ReviewRow = review.data?.rows?.find((r) => r.linkId === client.linkId) ?? {
    linkId: client.linkId,
    level: 'GREY',
    signals: [],
    paused: false,
    starting: false,
    lastActivity: null,
    weight: null,
    steps: null,
    training: null,
    food: null,
    checkin: null,
    phone: null,
    contactedAt: null,
  };
  return (
    <>
      <button
        type="button"
        className="athlete-write"
        data-icon={iconOnly || undefined}
        aria-label={`Escribir a ${personName(client.client)}`}
        title="Escribir"
        onClick={() => setOpen(true)}
      >
        <MessageCircle size={iconOnly ? 16 : 13} aria-hidden />
        {!iconOnly && ' Escribir'}
      </button>
      {open && !review.isPending && (
        <WriteDialog row={row} client={client} close={() => setOpen(false)} />
      )}
    </>
  );
}

/** The message comes from the row's main reason; the coach edits it, and the app notes when they wrote. */
function WriteDialog({
  row,
  client,
  close,
}: {
  row: ReviewRow;
  client: CoachClient;
  close: () => void;
}) {
  const name = personName(client.client).split(' ')[0];
  // Closed by accident, what was written is there when it opens again; «Cancelar» does drop it.
  const kept = useKept(`message:${row.linkId}`, isText);
  const [text, setText] = useState(
    () => kept.read() ?? contactMessage(name, row.signals[0], hadGoodWeek(row)),
  );
  const drop = () => {
    kept.keep(null);
    close();
  };
  const [phone, setPhone] = useState(row.phone ?? '');
  const contact = useContactClient();
  // WhatsApp se abre en el mismo toque (si no, el navegador lo bloquea). El diálogo espera a que se
  // guarde que se ha escrito: si falla, sigue abierto con el aviso y se puede reintentar.
  const send = () => {
    if (contact.isPending) return;
    // It is in WhatsApp from here on, whether or not this is still open when the answer comes.
    kept.keep(null);
    window.open(whatsappUrl(phone.trim() || null, text), '_blank', 'noopener');
    contact.mutate(
      { linkId: row.linkId, phone: phone.trim() === (row.phone ?? '') ? null : phone.trim() },
      {
        onSuccess: drop,
        onError: (e) => {
          kept.keep(text);
          toast.error(apiErrorMessage(e, 'No se pudo guardar el teléfono.'));
        },
      },
    );
  };
  return (
    <Dialog open onOpenChange={(open) => !open && close()}>
      <DialogContent>
        <DialogTitle>Escribir a {personName(client.client)}</DialogTitle>
        <DialogDescription>
          Se abre WhatsApp con este mensaje. Cámbialo a tu manera antes de enviarlo.
        </DialogDescription>
        <label className="roster-review-field">
          <span>Mensaje</span>
          <textarea
            className="form-input"
            rows={4}
            value={text}
            onChange={(e) => {
              setText(e.target.value);
              kept.keep(e.target.value);
            }}
          />
        </label>
        <label className="roster-review-field">
          <span>Teléfono (opcional)</span>
          <input
            className="form-input"
            type="tel"
            inputMode="tel"
            placeholder="+34 600 000 000"
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
          />
          <small>Sin teléfono, WhatsApp te deja elegir el chat. Solo lo ves tú.</small>
        </label>
        <DialogFooter>
          <button type="button" className="btn btn-secondary" onClick={drop}>
            Cancelar
          </button>
          <button
            type="button"
            className="btn btn-primary"
            disabled={!text.trim() || contact.isPending}
            aria-busy={contact.isPending || undefined}
            onClick={send}
          >
            <MessageCircle size={16} aria-hidden />{' '}
            {contact.isPending ? 'Guardando…' : 'Abrir WhatsApp'}
          </button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
