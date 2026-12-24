import { useEffect, useRef, useState } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import {
  MAX_KEYS,
  POWER_LABELS,
  POWER_LIFTS,
  type PowerLift,
  type PowerMark,
  type PowerProfile,
} from '../../lib/coach/powerlifting';
import { DecimalInput } from '@/components/ui/decimal-input';
import { DatePicker, formatShortDate, todayIso } from '@/components/ui/date-picker';
import { formatNumber } from '../../utils/formatNumber';

const PAGE = 8;
const MAX_MARKS = 200;
const kg = (n: number) => formatNumber(n, 2);
const signed = (n: number) => (n > 0 ? `+${kg(n)}` : n < 0 ? `−${kg(-n)}` : '=');
const contextLabel = (m: PowerMark) => (m.context === 'COMPETITION' ? 'competición' : 'entreno');

/** El mejor peso de un levantamiento; a igualdad, el primero que lo levantó. */
export function bestMark(marks: PowerMark[], lift: PowerLift, until?: string) {
  return marks
    .filter((m) => m.lift === lift && m.kg > 0 && (!until || m.date <= until))
    .sort((a, b) => b.kg - a.kg || a.date.localeCompare(b.date))[0];
}

/** The mark being written; without an id, a new one. */
export type MarkDraft = { id: string | null; lift: PowerLift } & Omit<PowerMark, 'id' | 'lift'>;
type Draft = MarkDraft;

export function isMarkDraft(v: unknown): v is MarkDraft | null {
  const d = v as MarkDraft | null;
  return (
    typeof d === 'object' &&
    (d === null ||
      ((d.id === null || typeof d.id === 'string') &&
        POWER_LIFTS.includes(d.lift) &&
        Number.isFinite(d.kg) &&
        typeof d.date === 'string' &&
        typeof d.reference === 'string' &&
        ['TRAINING', 'COMPETITION'].includes(d.context)))
  );
}

/** Whether something was written in it: a form just opened is no change. */
export function markTouched(d: MarkDraft, marks: PowerMark[]) {
  const was = marks.find((m) => m.id === d.id);
  return was
    ? was.kg !== d.kg ||
        was.date !== d.date ||
        was.context !== d.context ||
        was.reference !== d.reference
    : d.kg > 0 || !!d.reference.trim();
}

/** What keeps it from being saved, field by field. */
export function markErrors(d: MarkDraft) {
  return {
    kg: !(d.kg >= 0.01 && d.kg <= 1500) ? 'Indica un peso entre 0,01 y 1500 kg.' : null,
    date: !d.date || d.date > todayIso() ? 'La fecha no puede ser futura.' : null,
  };
}

/** The marks with the one being written in its place. */
export function withMark(marks: PowerMark[], d: MarkDraft): PowerMark[] {
  const mark: PowerMark = {
    id: d.id ?? crypto.randomUUID(),
    lift: d.lift,
    kg: d.kg,
    date: d.date,
    context: d.context,
    reference: d.reference.trim(),
  };
  return marks.some((m) => m.id === mark.id)
    ? marks.map((m) => (m.id === mark.id ? mark : m))
    : [...marks, mark];
}

/** Un tablero por levantamiento: récord y TM arriba, historial debajo y el formulario dentro. */
export function PowerMarksEditor({
  marks,
  trainingMax,
  onChange,
  readOnly,
  draft,
  setDraft,
  asked,
  onAsk,
}: {
  marks: PowerMark[];
  trainingMax: PowerProfile['trainingMax'];
  onChange: (marks: PowerMark[]) => void;
  readOnly: boolean;
  /** The mark being written: it lives with the profile, so nothing written here is left behind. */
  draft: MarkDraft | null;
  setDraft: (d: MarkDraft | null) => void;
  /** Goes up each time it could not be saved: the form says why. */
  asked: number;
  onAsk: () => void;
}) {
  const today = todayIso();
  const save = (d: Draft) => {
    onChange(withMark(marks, d));
    setDraft(null);
  };
  /** One at a time: the one being written goes in before another opens, or says what it lacks. */
  const open = (next: Draft) => {
    if (draft && markTouched(draft, marks)) {
      const { kg, date } = markErrors(draft);
      if (kg || date) return onAsk();
      onChange(withMark(marks, draft));
    }
    setDraft(next);
  };
  return (
    <div className="pw-board">
      {POWER_LIFTS.map((lift) => (
        <LiftColumn
          key={lift}
          lift={lift}
          marks={marks.filter((m) => m.lift === lift)}
          all={marks}
          tm={trainingMax[MAX_KEYS[lift]]}
          today={today}
          readOnly={readOnly}
          full={marks.length >= MAX_MARKS}
          draft={draft?.lift === lift ? draft : null}
          setDraft={setDraft}
          onOpen={open}
          asked={asked}
          onSave={save}
          onRemove={(id) => {
            onChange(marks.filter((m) => m.id !== id));
            setDraft(null);
          }}
        />
      ))}
      <p className="pw-hint pw-board-hint">
        Levantamientos de una repetición anotados por ti; no son resultados certificados ni forman
        un total de competición.
      </p>
    </div>
  );
}

function LiftColumn({
  lift,
  marks,
  all,
  tm,
  today,
  readOnly,
  full,
  draft,
  setDraft,
  onOpen,
  asked,
  onSave,
  onRemove,
}: {
  lift: PowerLift;
  marks: PowerMark[];
  all: PowerMark[];
  tm: number | null;
  today: string;
  readOnly: boolean;
  full: boolean;
  draft: Draft | null;
  setDraft: (d: Draft | null) => void;
  onOpen: (d: Draft) => void;
  asked: number;
  onSave: (d: Draft) => void;
  onRemove: (id: string) => void;
}) {
  const [limit, setLimit] = useState(PAGE);
  const label = POWER_LABELS[lift];
  const best = bestMark(all, lift);
  const before = bestMark(all, lift, addDaysIso(today, -84));
  const gain = best && before ? best.kg - before.kg : null;
  // Cronológico para calcular la subida respecto a la marca anterior; se pinta al revés.
  const chrono = [...marks].sort(
    (a, b) => a.date.localeCompare(b.date) || all.indexOf(a) - all.indexOf(b),
  );
  const rows = chrono
    .map((m, i) => ({ mark: m, delta: i > 0 && m.kg > 0 ? m.kg - chrono[i - 1].kg : null }))
    .reverse();
  const titleId = `pw-col-${lift}`;
  const open = (mark: PowerMark | null) =>
    onOpen(
      mark
        ? { ...mark }
        : { id: null, lift, kg: 0, date: today, context: 'TRAINING', reference: '' },
    );
  return (
    <section className="pw-col" aria-labelledby={titleId}>
      <header className="pw-col-head">
        <h3 id={titleId}>{label}</h3>
        <p className="pw-col-best">
          {best ? (
            <>
              <strong>
                {kg(best.kg)}
                <small>kg</small>
              </strong>
              <span>
                {formatShortDate(best.date)} · {contextLabel(best)}
              </span>
            </>
          ) : (
            <span>Sin marcas todavía</span>
          )}
        </p>
        <p className="pw-col-meta">
          <span>
            TM <b>{tm ? `${kg(tm)} kg` : '—'}</b>
          </span>
          {gain !== null && (
            <span>
              <b>{gain > 0 ? `+${kg(gain)} kg` : gain === 0 ? 'Sin cambios' : `${kg(gain)} kg`}</b>{' '}
              en 12 semanas
            </span>
          )}
        </p>
      </header>
      {draft && draft.id === null && (
        <MarkForm
          draft={draft}
          today={today}
          asked={asked}
          onChange={setDraft}
          onCancel={() => setDraft(null)}
          onSave={onSave}
        />
      )}
      {rows.length === 0 ? (
        <p className="pw-empty pw-col-empty">No hay marcas de {label.toLowerCase()}.</p>
      ) : (
        <ul className="pw-col-list">
          {rows.slice(0, limit).map(({ mark, delta }) =>
            draft?.id === mark.id ? (
              <li key={mark.id}>
                <MarkForm
                  draft={draft}
                  today={today}
                  asked={asked}
                  onChange={setDraft}
                  onCancel={() => setDraft(null)}
                  onSave={onSave}
                  onRemove={() => onRemove(mark.id)}
                />
              </li>
            ) : (
              <li key={mark.id}>
                <button
                  type="button"
                  className="pw-mark"
                  disabled={readOnly}
                  aria-label={`${label}, ${kg(mark.kg)} kg, ${formatShortDate(mark.date)}${readOnly ? '' : '. Editar'}`}
                  onClick={() => open(mark)}
                >
                  <span className="pw-mark-kg">
                    {mark.kg > 0 ? kg(mark.kg) : '—'}
                    <small>kg</small>
                  </span>
                  <span className="pw-mark-info">
                    <span className="pw-mark-ref">
                      {mark.reference ||
                        (mark.context === 'COMPETITION' ? 'Competición' : 'Entreno')}
                    </span>
                    <span>
                      {formatShortDate(mark.date)}
                      {mark.reference ? ` · ${contextLabel(mark)}` : ''}
                    </span>
                  </span>
                  <span
                    className="pw-mark-delta"
                    data-flat={delta === null || delta === 0 || undefined}
                  >
                    {mark.id === best?.id ? (
                      <span className="pw-tag">Récord</span>
                    ) : delta === null ? (
                      '—'
                    ) : (
                      signed(delta)
                    )}
                  </span>
                </button>
              </li>
            ),
          )}
        </ul>
      )}
      {rows.length > limit && (
        <button type="button" className="pw-col-more" onClick={() => setLimit((n) => n + PAGE * 2)}>
          Ver {Math.min(rows.length - limit, PAGE * 2)} más de {rows.length - limit}
        </button>
      )}
      {!readOnly && !draft && (
        <div className="pw-col-add">
          <button
            type="button"
            className="btn btn-secondary"
            disabled={full}
            onClick={() => open(null)}
          >
            <Plus size={16} aria-hidden /> Añadir {label.toLowerCase()}
          </button>
          {full && <p className="pw-hint">Has llegado al máximo de {MAX_MARKS} marcas.</p>}
        </div>
      )}
    </section>
  );
}

function MarkForm({
  draft,
  today,
  asked,
  onChange,
  onCancel,
  onSave,
  onRemove,
}: {
  draft: Draft;
  today: string;
  asked: number;
  onChange: (d: Draft) => void;
  onCancel: () => void;
  onSave: (d: Draft) => void;
  onRemove?: () => void;
}) {
  const set = (patch: Partial<Draft>) => onChange({ ...draft, ...patch });
  const label = POWER_LABELS[draft.lift].toLowerCase();
  const { kg: kgError, date: dateError } = markErrors(draft);
  const error = kgError ?? dateError;
  const errorId = `pw-mark-error-${draft.id ?? draft.lift}`;
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!asked) return;
    box.current?.querySelector<HTMLElement>(kgError ? '.pw-kg-input input' : '.ui-date')?.focus();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only when asked, not on every key
  }, [asked]);
  return (
    <div
      ref={box}
      className="pw-mark-form"
      role="group"
      aria-label={draft.id ? `Editar marca de ${label}` : `Nueva marca de ${label}`}
      onKeyDown={(e) => {
        // Enter guarda la marca sin enviar el formulario del perfil.
        if (e.key === 'Enter' && (e.target as HTMLElement).tagName === 'INPUT') {
          e.preventDefault();
          if (!error) onSave(draft);
        }
      }}
    >
      <div className="pw-mark-form-row">
        <label className="pw-field">
          Fecha
          <DatePicker
            className="form-input"
            value={draft.date}
            max={today}
            required
            onChange={(date) => set({ date })}
          />
        </label>
        <label className="pw-field">
          Peso
          <span className="pw-kg-input">
            <DecimalInput
              placeholder="0"
              autoFocus
              aria-invalid={kgError && (draft.kg || asked) ? true : undefined}
              aria-describedby={error ? errorId : undefined}
              value={draft.kg || null}
              onChange={(kg) => set({ kg: kg ?? 0 })}
            />
            <span aria-hidden="true">kg</span>
          </span>
        </label>
      </div>
      <div className="pw-field">
        <span id={`${errorId}-ctx`}>Contexto</span>
        <span className="pw-seg" role="group" aria-labelledby={`${errorId}-ctx`}>
          {(
            [
              ['TRAINING', 'Entreno'],
              ['COMPETITION', 'Competición'],
            ] as const
          ).map(([value, text]) => (
            <button
              key={value}
              type="button"
              aria-pressed={draft.context === value}
              onClick={() => set({ context: value })}
            >
              {text}
            </button>
          ))}
        </span>
      </div>
      <label className="pw-field">
        Referencia
        <input
          className="form-input"
          maxLength={200}
          placeholder="Sesión o competición"
          value={draft.reference}
          onChange={(e) => set({ reference: e.target.value })}
        />
      </label>
      {error && (draft.kg !== 0 || asked > 0) && (
        <p id={errorId} className="pw-mark-error" role="alert">
          {error}
        </p>
      )}
      <div className="pw-mark-form-actions">
        {onRemove && (
          <button type="button" className="pw-mark-remove" onClick={onRemove}>
            <Trash2 size={15} aria-hidden /> Quitar
          </button>
        )}
        <button type="button" className="btn btn-secondary" onClick={onCancel}>
          Cancelar
        </button>
        <button
          type="button"
          className="btn btn-primary"
          disabled={!!error}
          onClick={() => onSave(draft)}
        >
          {draft.id ? 'Aplicar' : 'Añadir'}
        </button>
      </div>
    </div>
  );
}

function addDaysIso(iso: string, days: number) {
  const d = new Date(`${iso}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}
