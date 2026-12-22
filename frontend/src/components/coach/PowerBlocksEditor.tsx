import { useState } from 'react';
import { ChevronDown } from 'lucide-react';
import type { PowerBlock } from '../../lib/coach/powerMeets';
import { Link } from 'react-router-dom';
import { format, parseISO } from 'date-fns';
import { es } from 'date-fns/locale';
import { shiftWeek, weekDate } from '../../lib/coach/weeks';
import { DatePicker } from '@/components/ui/date-picker';
import { InfoTip } from '@/components/ui/InfoTip';

const complete = (b: PowerBlock) => !!(b.name.trim() && b.start && b.end && b.goal.trim());
const dayMonth = (iso: string) => format(parseISO(iso), 'd MMM', { locale: es });

export function PowerBlocksEditor({
  blocks,
  date,
  canEdit,
  onChange,
  linkId,
}: {
  blocks: PowerBlock[];
  date: string;
  canEdit: boolean;
  onChange: (blocks: PowerBlock[]) => void;
  linkId: string;
}) {
  // A finished block is one line; one being written stays open until the coach folds it.
  const [open, setOpen] = useState(
    () => new Set(blocks.filter((b) => !complete(b)).map((b) => b.id)),
  );
  const toggle = (id: string) =>
    setOpen((all) => {
      const next = new Set(all);
      if (!next.delete(id)) next.add(id);
      return next;
    });
  const change = (id: string, patch: Partial<PowerBlock>) =>
    onChange(blocks.map((b) => (b.id === id ? { ...b, ...patch } : b)));
  return (
    <section className="card pw-card">
      <h4 className="pw-title-tip">
        Bloques de preparación
        <InfoTip label="Sobre los bloques" align="start">
          Define fechas y objetivos y abre cada semana para programar sus sesiones. Cambiar estas
          fechas no modifica las pautas ya publicadas.
        </InfoTip>
      </h4>
      {blocks.length === 0 && <p>No hay bloques definidos.</p>}
      {blocks.map((block, index) =>
        complete(block) && !open.has(block.id) ? (
          <button
            key={block.id}
            type="button"
            className="pw-block-line"
            aria-expanded={false}
            onClick={() => toggle(block.id)}
          >
            <strong>{block.name}</strong>
            <span>
              {dayMonth(block.start)} – {dayMonth(block.end)}
            </span>
            <ChevronDown size={16} aria-hidden />
          </button>
        ) : (
          <fieldset key={block.id} className="pw-block">
            <legend>
              Bloque {index + 1}
              {complete(block) && (
                <button
                  type="button"
                  className="pw-block-fold"
                  aria-expanded
                  aria-label={`Plegar bloque ${index + 1}`}
                  onClick={() => toggle(block.id)}
                >
                  <ChevronDown size={16} aria-hidden />
                </button>
              )}
            </legend>
            <label className="pw-field pw-span">
              Nombre del bloque
              <input
                className="form-input min-h-11"
                required
                maxLength={80}
                value={block.name}
                onChange={(e) => change(block.id, { name: e.target.value })}
              />
            </label>
            {block.start && block.end && block.start <= block.end && (
              <div className="pw-span pw-chips">
                {Array.from({ length: 53 }, (_, i) =>
                  shiftWeek(weekDate(new Date(`${block.start}T12:00:00`)), i),
                )
                  .filter((week) => week <= block.end)
                  .map((week) => (
                    <Link
                      key={week}
                      className="pw-chip"
                      to={`/entrenador/atletas/${linkId}?seccion=semana&semana=${week}`}
                    >
                      {format(parseISO(week), 'd MMM', { locale: es })}
                    </Link>
                  ))}
              </div>
            )}
            <label className="pw-field">
              Inicio
              <DatePicker
                className="form-input min-h-11"
                required
                max={block.end || date || undefined}
                value={block.start}
                onChange={(start) => change(block.id, { start })}
              />
            </label>
            <label className="pw-field">
              Fin
              <DatePicker
                className="form-input min-h-11"
                required
                min={block.start || undefined}
                max={date || undefined}
                value={block.end}
                onChange={(end) => change(block.id, { end })}
              />
            </label>
            <label className="pw-field pw-span">
              Objetivo del bloque
              <textarea
                className="form-input"
                required
                maxLength={500}
                rows={2}
                value={block.goal}
                onChange={(e) => change(block.id, { goal: e.target.value })}
              />
            </label>
            {canEdit && (
              <button
                type="button"
                className="power-mark-remove"
                onClick={() => onChange(blocks.filter((b) => b.id !== block.id))}
              >
                Quitar bloque {index + 1}
              </button>
            )}
          </fieldset>
        ),
      )}
      {canEdit && blocks.length < 30 && (
        <button
          type="button"
          className="btn btn-secondary pw-add"
          onClick={() => {
            const id = crypto.randomUUID();
            setOpen((all) => new Set(all).add(id));
            onChange([...blocks, { id, name: '', start: '', end: '', goal: '' }]);
          }}
        >
          Añadir bloque
        </button>
      )}
    </section>
  );
}
