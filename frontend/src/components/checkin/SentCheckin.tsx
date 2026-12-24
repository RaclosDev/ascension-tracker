import { useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { format } from 'date-fns';
import { es } from 'date-fns/locale';
import { SCORE_KEYS, SCORE_LABELS, type Checkin } from '../../lib/coach/checkins';
import { formatNumber } from '../../utils/formatNumber';
import '../../styles/checkin.css';

/** «22 dic»; con el año solo si no es este. */
export const shortDay = (date: Date) =>
  format(date, date.getFullYear() === new Date().getFullYear() ? 'd MMM' : 'd MMM yyyy', {
    locale: es,
  });

/** A long text in four lines, the rest one tap away. */
function LongText({ text }: { text: string }) {
  const box = useRef<HTMLParagraphElement>(null);
  const [long, setLong] = useState(false);
  const [open, setOpen] = useState(false);
  useLayoutEffect(() => {
    const el = box.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    // Folded in a closed week it measures nothing: it is measured once it is on screen.
    const measure = () => {
      if (!open && el.clientHeight > 0) setLong(el.scrollHeight > el.clientHeight + 2);
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, [text, open]);
  return (
    <>
      <p ref={box} className="sent-text" data-clamp={!open || undefined}>
        {text}
      </p>
      {long && (
        <button type="button" className="sent-more" onClick={() => setOpen((v) => !v)}>
          {open ? 'Ver menos' : 'Ver más'}
        </button>
      )}
    </>
  );
}

function Message({ from, date, text }: { from: string; date: string; text: string }) {
  return (
    <div className="sent-message">
      <span>
        {from} · <time dateTime={date}>{shortDay(new Date(date))}</time>
      </span>
      <p>{text}</p>
    </div>
  );
}

/** A sent seguimiento as its athlete reads it: the conversation first, then what was sent. */
export function SentCheckin({
  checkin,
  reply,
}: {
  checkin: Checkin;
  /** Where to answer, right under what the coach wrote. */
  reply?: ReactNode;
}) {
  const messages = <Conversation checkin={checkin} />;
  return (
    <div className="sent">
      {checkin.coachReply && messages}
      {reply}
      <dl className="sent-scores">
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
            <dd>
              {formatNumber(checkin.weightAvg, 1)}
              <small> kg</small>
            </dd>
          </div>
        )}
      </dl>
      {checkin.answers
        .filter((answer) => answer.answer)
        .map((answer, i) => (
          <div key={i}>
            <p className="sent-question">{answer.question}</p>
            <LongText text={answer.answer} />
          </div>
        ))}
      {checkin.notes && (
        <div>
          <p className="sent-question">Algo más</p>
          <LongText text={checkin.notes} />
        </div>
      )}
      {!checkin.coachReply && messages}
    </div>
  );
}

/** What was said about it, in the order it was written: the last answer sits under what it answers. */
export function Conversation({ checkin }: { checkin: Checkin }) {
  return [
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
  ]
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt))
    .map((message, i) => (
      <Message
        key={`${message.createdAt}:${i}`}
        from={message.role === 'CLIENT' ? 'Tú' : 'Tu entrenador'}
        date={message.createdAt}
        text={message.body}
      />
    ));
}

/** The weeks before this one, a row each; what was sent opens on tap. */
export function PastCheckins({
  checkins,
  reply,
}: {
  checkins: Checkin[];
  reply?: (checkin: Checkin) => ReactNode;
}) {
  return (
    <ul className="sent-past">
      {checkins.map((checkin) => (
        <li key={checkin.id}>
          <details>
            <summary>
              <strong>{shortDay(new Date(`${checkin.weekStart}T00:00:00`))}</strong>
              <span>{checkin.coachReply ? 'Respondido' : 'Enviado'}</span>
            </summary>
            <SentCheckin checkin={checkin} reply={reply?.(checkin)} />
          </details>
        </li>
      ))}
    </ul>
  );
}
