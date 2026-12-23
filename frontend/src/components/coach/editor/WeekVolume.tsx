import { setsText } from '@/lib/workout/format';
import { useState } from 'react';
import type { Program } from '@/lib/coach/coachPrograms';
import { weekVolume } from '@/lib/coach/weekBoard';
import { usePrescribing } from './prescribing';
import { formatNumber } from '../../../utils/formatNumber';
import { useShowsStrength } from '@/lib/coach/terms';

const KEY = 'coach-week-volume-open';
const kg = (value: number) => `${formatNumber(value, 1)} kg`;

/** "+29 %" against last week's tonnage. */
function change(now: number, before: number) {
  const percent = Math.round(((now - before) / before) * 100);
  return `${percent > 0 ? '+' : percent < 0 ? '−' : ''}${Math.abs(percent)} %`;
}

/** Work sets per muscle group for the week on screen, against the week before. */
export function WeekVolume({
  program,
  last,
  deload = null,
}: {
  program: Program;
  last: Program | null;
  /** A deload on either side makes the change against last week noise (−40 %, then +70 %). */
  deload?: 'this' | 'last' | null;
}) {
  const { muscleOf, maxOf } = usePrescribing();
  const [open, setOpen] = useState(() => localStorage.getItem(KEY) === '1');
  // Kilos lifted only mean something to a strength coach.
  const strength = useShowsStrength();
  const volume = weekVolume(program, deload ? null : last, muscleOf, maxOf);
  if (!volume.groups.length) return null;
  // The two biggest jumps by name, the rest as a count: one line, even on a phone.
  const jumps = volume.groups
    .filter((group) => group.jump)
    .sort((a, b) => b.sets - (b.before ?? 0) - (a.sets - (a.before ?? 0)));
  const named = jumps.slice(0, 2);
  return (
    <details
      className="week-volume"
      open={open}
      onToggle={(e) => {
        const next = e.currentTarget.open;
        setOpen(next);
        localStorage.setItem(KEY, next ? '1' : '0');
      }}
    >
      <summary>
        <span className="sr-only">Carga de la semana: </span>
        <span>
          <strong>
            {setsText(volume.sets)}
            {strength && volume.tonnage > 0 && ` · ${kg(volume.tonnage)}`}
          </strong>
          {strength && volume.tonnage > 0 && !!volume.tonnageBefore && (
            <span
              className="week-volume-change"
              title={`Kilos estimados. Semana pasada: ${kg(volume.tonnageBefore)}`}
            >
              {' '}
              ({change(volume.tonnage, volume.tonnageBefore)})
            </span>
          )}
          {deload === 'last' && (
            <span className="week-volume-change" title="La semana pasada fue de descarga">
              {' '}
              (tras una descarga)
            </span>
          )}
        </span>
        {jumps.length > 0 && (
          <span
            className="week-volume-jump"
            title="Sube más de un 30 % respecto a la semana pasada"
          >
            {named
              .map((group) => `${group.label} sube de ${group.before} a ${group.sets}`)
              .join(' · ')}
            {jumps.length > named.length && ` y ${jumps.length - named.length} más`}
          </span>
        )}
      </summary>
      <ul aria-label="Series por grupo muscular">
        {volume.groups.map((group) => {
          const change = group.before == null ? 0 : group.sets - group.before;
          return (
            <li key={group.id} data-jump={group.jump ? '' : undefined}>
              <span>{group.label}</span>
              <strong>{group.sets}</strong>
              {change !== 0 && (
                <small>
                  {change > 0 ? '+' : '−'}
                  {Math.abs(change)}
                  <span className="sr-only"> series respecto a la semana pasada</span>
                </small>
              )}
            </li>
          );
        })}
      </ul>
    </details>
  );
}
