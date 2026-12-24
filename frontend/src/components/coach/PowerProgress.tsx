import { useMemo, useState } from 'react';
import { YEAR_DAYS, daysAgo, useClientData } from '../../lib/coach/api';
import { powerProgress } from '../../lib/coach/powerProgress';
import type { PowerProfile } from '../../lib/coach/powerlifting';
import { LIFT_LABELS, type Lift } from '../../lib/powerlifting';
import type { RecentWorkout } from '../../lib/workout/types';
import { QueryErrorNotice } from '../QueryErrorNotice';
import { Select } from '@/components/ui/select';
import { InfoTip } from '@/components/ui/InfoTip';
import { formatNumber } from '../../utils/formatNumber';
import { isUnavailable } from '@/lib/workout/api';

const DAY = 24 * 60 * 60 * 1000;
const number = (value: number) => formatNumber(value, 1);
const date = (value: number) =>
  new Date(value).toLocaleDateString('es-ES', { day: 'numeric', month: 'short', year: 'numeric' });
const weekKey = (time: number) => {
  const monday = new Date(time);
  monday.setDate(monday.getDate() - ((monday.getDay() + 6) % 7));
  return monday.toLocaleDateString('sv-SE');
};
/** Todas las semanas del periodo, también las que no tienen series, para que el eje sea el tiempo real. */
const allWeeks = (since: number, until: number) => {
  const keys: string[] = [];
  const cursor = new Date(`${weekKey(since)}T12:00:00`);
  const last = weekKey(until);
  while (cursor.toLocaleDateString('sv-SE') <= last) {
    keys.push(cursor.toLocaleDateString('sv-SE'));
    cursor.setDate(cursor.getDate() + 7);
  }
  return keys;
};
const weekDate = (week: string) =>
  new Date(`${week}T12:00:00`).toLocaleDateString('es-ES', { day: 'numeric', month: 'short' });

/** Un levantamiento cada vez: sus cifras del periodo y la carga semanal en columnas. */
export function PowerProgress({ linkId, profile }: { linkId: string; profile: PowerProfile }) {
  const [now] = useState(Date.now);
  const [weeks, setWeeks] = useState(12);
  const [lift, setLift] = useState<Lift>('squat');
  const [includeVariations, setIncludeVariations] = useState(false);
  // Rounded to the day so the key is the same all day and shared with the other year-long reads.
  const query = useClientData<RecentWorkout[]>(
    linkId,
    `workouts/recent?since=${daysAgo(YEAR_DAYS, now)}`,
    true,
  );
  const since = now - weeks * 7 * DAY;
  const progress = useMemo(
    () =>
      powerProgress(
        query.data ?? [],
        since,
        now,
        profile.exerciseMappings ?? [],
        includeVariations,
      ),
    [query.data, since, now, profile.exerciseMappings, includeVariations],
  );
  const p = progress.find((row) => row.lift === lift)!;
  const tm = profile.trainingMax[lift];
  // The axis starts where the lift does: weeks before its first series would be blank.
  const firstWeek = p.weeks.reduce((min, w) => (w.sets && w.week < min ? w.week : min), '9999');
  const chart = allWeeks(since, now)
    .filter((week) => week >= firstWeek)
    .map(
      (week) =>
        p.weeks.find((w) => w.week === week) ?? {
          week,
          sets: 0,
          reps: 0,
          volume: 0,
          maxLoad: 0,
          rpe: null,
          rpeCount: 0,
          e1rm: null,
        },
    );
  const highestVolume = Math.max(1, ...chart.map((w) => w.volume));
  // Cada cuántas columnas se rotula la fecha para que no se pisen.
  const labelEvery = Math.max(1, Math.ceil(chart.length / 13));
  return (
    <div className="pw-progress">
      <div className="pw-toolbar">
        <div className="pw-toolbar-text">
          <h3 className="pw-title-tip">
            Seguimiento de los tres básicos
            <InfoTip label="Cómo se calcula" align="start">
              Series completadas de los básicos del catálogo, sin calentamientos. e1RM con Epley
              (hasta 10 reps, con las que quedaban según el RPE); el % usa el TM actual.
            </InfoTip>
          </h3>
          <p className="pw-hint">
            Del {date(since)} al {date(now)}
          </p>
        </div>
        <label className="pw-check">
          <input
            type="checkbox"
            className="switch"
            checked={includeVariations}
            onChange={(event) => setIncludeVariations(event.target.checked)}
          />
          Incluir variantes
        </label>
        <label className="pw-field">
          Periodo
          <Select
            className="form-input min-h-11"
            value={weeks}
            onChange={(e) => setWeeks(Number(e.target.value))}
          >
            <option value={4}>Últimas 4 semanas</option>
            <option value={12}>Últimas 12 semanas</option>
            <option value={52}>Últimas 52 semanas</option>
          </Select>
        </label>
      </div>
      {query.isError || isUnavailable(query) ? (
        <QueryErrorNotice pending={query.isFetching} retry={() => void query.refetch()} />
      ) : query.isPending ? (
        <p role="status" className="state-loading">
          Cargando sesiones de powerlifting…
        </p>
      ) : (
        <>
          <div className="pw-lift-picker" role="group" aria-label="Levantamiento">
            {progress.map((row) => (
              <button
                key={row.lift}
                type="button"
                className="card pw-lift-pick"
                aria-pressed={row.lift === lift}
                onClick={() => setLift(row.lift)}
              >
                <span className="pw-lift-pick-name">{LIFT_LABELS[row.lift]}</span>
                <strong>{row.estimate ? `${number(row.estimate.kg)} kg` : '—'}</strong>
                <small>
                  {row.sets
                    ? `e1RM${row.estimate ? ` · ${date(row.estimate.date)}` : ''}`
                    : 'Sin series en el periodo'}
                </small>
              </button>
            ))}
          </div>
          <section className="card pw-card" aria-label={LIFT_LABELS[lift]}>
            {p.sets === 0 ? (
              <p className="pw-empty">
                No hay series válidas de {LIFT_LABELS[lift].toLocaleLowerCase('es')} en este
                periodo.
              </p>
            ) : (
              <>
                <dl className="pw-lift-stats">
                  {/* The single the estimate comes from is already on the button above. */}
                  {(!p.single || p.single.weight !== p.estimate?.kg) && (
                    <div>
                      <dt>Mejor single</dt>
                      <dd>
                        {p.single ? `${number(p.single.weight)} kg` : '—'}
                        <small>{p.single ? date(p.single.date) : 'Sin series de 1 rep'}</small>
                      </dd>
                    </div>
                  )}
                  <div>
                    <dt>Carga máxima</dt>
                    <dd>
                      {number(p.maxLoad)} kg
                      <small>
                        {tm && tm > 0
                          ? `${number((p.maxLoad / tm) * 100)} % del TM (${number(tm)} kg)`
                          : 'TM sin definir'}
                      </small>
                    </dd>
                  </div>
                  <div>
                    <dt>Series · reps</dt>
                    <dd>
                      {p.sets} · {p.reps}
                      <small>{number(p.volume)} kg de volumen</small>
                    </dd>
                  </div>
                  <div>
                    <dt>RPE medio</dt>
                    <dd>
                      {p.rpe === null ? '—' : number(p.rpe)}
                      <small>
                        {p.rpe === null
                          ? 'Sin RPE registrado'
                          : `${p.rpeCount} de ${p.sets} series`}
                      </small>
                    </dd>
                  </div>
                </dl>
                <E1rmChart weeks={chart} tm={tm && tm > 0 ? tm : null} />
                <div className="pw-chart-head">
                  <h4>Volumen semanal</h4>
                  <span className="pw-hint">toneladas por semana (kg × reps)</span>
                </div>
                {/* Con foco de teclado para poder desplazarlo cuando no cabe. */}
                {/* eslint-disable-next-line jsx-a11y/no-noninteractive-tabindex */}
                <div className="pw-chart-scroll" tabIndex={0}>
                  <ol className="pw-chart" aria-label="Volumen semanal">
                    {chart.map((w, index) => {
                      const detail =
                        w.sets === 0
                          ? `Semana del ${weekDate(w.week)}: sin series`
                          : `Semana del ${weekDate(w.week)}: ${number(w.volume)} kg de volumen, ${w.sets} ${w.sets === 1 ? 'serie' : 'series'}, carga máxima ${number(w.maxLoad)} kg${w.rpe === null ? '' : `, RPE ${number(w.rpe)}`}`;
                      return (
                        <li key={w.week} title={detail}>
                          <span className="sr-only">{detail}</span>
                          <span className="pw-chart-bar" aria-hidden="true">
                            <span style={{ height: `${(w.volume / highestVolume) * 100}%` }}>
                              {chart.length <= 16 && w.volume > 0 && (
                                <small className="pw-chart-value">
                                  {number(Math.round(w.volume / 100) / 10)} t
                                </small>
                              )}
                            </span>
                          </span>
                          <span className="pw-chart-label" aria-hidden="true">
                            {index % labelEvery === 0 ? weekDate(w.week) : ''}
                          </span>
                        </li>
                      );
                    })}
                  </ol>
                </div>
              </>
            )}
          </section>
        </>
      )}
    </div>
  );
}

/**
 * The best estimated 1RM of each week as a line, against the training max: whether the lift
 * moves, and whether the TM the percentages hang from still matches it.
 */
function E1rmChart({
  weeks,
  tm,
}: {
  weeks: { week: string; e1rm: number | null }[];
  tm: number | null;
}) {
  const points = weeks.flatMap((w, index) => (w.e1rm === null ? [] : [{ ...w, index }]));
  if (points.length < 2)
    return points.length === 0 ? null : (
      <p className="pw-hint">
        La línea del e1RM aparece con dos semanas con series de 1 a 10 repeticiones.
      </p>
    );
  const values = [...points.map((p) => p.e1rm!), ...(tm ? [tm] : [])];
  const low = Math.min(...values) * 0.96;
  const high = Math.max(...values) * 1.03;
  const width = 1000;
  const height = 130;
  const pad = { top: 26, bottom: 12 };
  // Each week sits over its column of the volume chart below.
  const x = (index: number) => ((index + 0.5) / weeks.length) * width;
  const y = (kg: number) =>
    pad.top + (1 - (kg - low) / (high - low || 1)) * (height - pad.top - pad.bottom);
  const first = points[0].e1rm!;
  const last = points[points.length - 1].e1rm!;
  const summary = `e1RM semanal: de ${number(first)} a ${number(last)} kg${tm ? `; TM ${number(tm)} kg` : ''}`;
  return (
    <>
      <div className="pw-chart-head">
        <h4>e1RM semanal</h4>
        <span className="pw-hint">
          mejor serie de cada semana, en kg{tm ? ' · la línea discontinua es el TM' : ''}
        </span>
      </div>
      <svg className="pw-e1rm" viewBox={`0 0 ${width} ${height}`} role="img" aria-label={summary}>
        {tm && (
          <g className="pw-e1rm-tm">
            <line x1={0} x2={width} y1={y(tm)} y2={y(tm)} />
            <text x={4} y={y(tm) - 6}>
              TM {number(tm)}
            </text>
          </g>
        )}
        <polyline
          className="pw-e1rm-line"
          points={points.map((p) => `${x(p.index)},${y(p.e1rm!)}`).join(' ')}
        />
        {points.map((p) => (
          <circle key={p.week} className="pw-e1rm-dot" cx={x(p.index)} cy={y(p.e1rm!)} r={4}>
            <title>{`Semana del ${weekDate(p.week)}: ${number(p.e1rm!)} kg`}</title>
          </circle>
        ))}
        {/* Every point carries its kilos while they fit; on a long period, the first and last. */}
        {(points.length <= 13 ? points : [points[0], points[points.length - 1]]).map((p) => (
          <text
            key={p.week}
            className="pw-e1rm-value"
            x={x(p.index)}
            // Below its dot when the TM line would run through the figure.
            y={
              tm && y(tm) < y(p.e1rm!) - 4 && y(tm) > y(p.e1rm!) - 26
                ? y(p.e1rm!) + 20
                : y(p.e1rm!) - 10
            }
            textAnchor={x(p.index) > width - 60 ? 'end' : x(p.index) < 60 ? 'start' : 'middle'}
          >
            {number(p.e1rm!)}
          </text>
        ))}
      </svg>
    </>
  );
}
