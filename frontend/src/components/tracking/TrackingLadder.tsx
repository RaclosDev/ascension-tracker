import { useState } from 'react';
import { format } from 'date-fns';
import { es } from 'date-fns/locale';
import { ChevronDown } from 'lucide-react';
import { DAY_NAMES, formatBodyKg, getMondayStr } from '../../utils/trackingHelpers';
import type { DayData, WeekData } from '../../types/tracking';
import { useSkin } from '../../utils/skin';
import '../../styles/athlete-workout.css';
import '../../styles/athlete-overview.css';

export type TrackingMetric = 'weight' | 'steps' | 'calories';
type OpenDay = (d: { dateStr: string; dayName: string; dayData: DayData }) => void;

interface Props {
  weeks: WeekData[];
  /** Metrics shown, in display order. Never empty. */
  metrics: TrackingMetric[];
  onOpenDay: OpenDay;
  /** Daily steps the coach asked for, shown beside the steps average. */
  stepGoal?: number | null;
}

const UNIT: Record<TrackingMetric, string> = { weight: 'kg', steps: 'pasos', calories: 'kcal' };
const LABEL: Record<TrackingMetric, string> = {
  weight: 'Peso medio',
  steps: 'Pasos al día',
  calories: 'Kcal al día',
};
const LETTERS = ['L', 'M', 'X', 'J', 'V', 'S', 'D'];

// es-ES only groups from five digits by default; "always" writes 9.230 like 12.235.
const countFmt = new Intl.NumberFormat('es-ES', {
  maximumFractionDigits: 0,
  useGrouping: 'always',
} as unknown as Intl.NumberFormatOptions);
const count = (n: number) => countFmt.format(Math.round(n));
const show = (m: TrackingMetric, v: number | null | undefined) =>
  v == null ? '—' : m === 'weight' ? formatBodyKg(v) : count(v);
/** A week's mean: one decimal, so 81,56 next to 81,6 never reads as two scales. */
const showAvg = (m: TrackingMetric, v: number | null | undefined) =>
  v == null ? '—' : m === 'weight' ? v.toFixed(1).replace('.', ',') : count(v);
const ALL: TrackingMetric[] = ['weight', 'steps', 'calories'];
const MIN_SPAN: Record<TrackingMetric, number> = { weight: 3, steps: 6000, calories: 800 };
/**
 * Kcal only count closed days (today is still being logged), and a past week needs four of them:
 * a week with two half-logged days would otherwise read as eating 700 kcal a day.
 */
function calories(w: WeekData) {
  const today = format(new Date(), 'yyyy-MM-dd');
  const monday = new Date(w.weekStart + 'T00:00:00');
  const closed = w.days.filter((day, i) => {
    const date = new Date(monday);
    date.setDate(monday.getDate() + i);
    return day.calories !== null && format(date, 'yyyy-MM-dd') < today;
  });
  const isCurrent = w.weekStart === getMondayStr();
  if (closed.length === 0 || (!isCurrent && closed.length < 4)) return null;
  return closed.reduce((sum, day) => sum + (day.calories as number), 0) / closed.length;
}
const average = (m: TrackingMetric, w: WeekData) =>
  m === 'weight' ? w.averageWeight : m === 'steps' ? w.averageSteps : calories(w);
const logged = (w: WeekData) => w.days.filter((day) => day.calories !== null).length;
const delta = (m: TrackingMetric, w: WeekData) =>
  m === 'weight' ? w.deltaWeight : m === 'steps' ? w.deltaSteps : w.deltaCalories;
const signed = (m: TrackingMetric, n: number) =>
  `${n > 0 ? '+' : n < 0 ? '−' : ''}${m === 'weight' ? Math.abs(n).toFixed(2).replace('.', ',') : count(Math.abs(n))}`;

/** The seven days of a week as tappable cells, one line per metric shown. */
function DayCells({ week, metrics, onOpenDay }: { week: WeekData } & Omit<Props, 'weeks'>) {
  const monday = new Date(week.weekStart + 'T00:00:00');
  const today = format(new Date(), 'yyyy-MM-dd');
  return (
    <div className="tv-days">
      {week.days.map((day, i) => {
        const date = new Date(monday);
        date.setDate(monday.getDate() + i);
        const dateStr = format(date, 'yyyy-MM-dd');
        const isFuture = dateStr > today;
        const empty = metrics.every((m) => day[m] === null);
        const spoken = metrics
          .map((m) => (day[m] === null ? null : `${show(m, day[m])} ${UNIT[m]}`))
          .filter(Boolean)
          .join(', ');
        return (
          <button
            key={dateStr}
            type="button"
            className="tv-day"
            disabled={isFuture}
            data-today={dateStr === today || undefined}
            data-empty={empty || undefined}
            aria-label={`${format(date, "EEEE d 'de' MMMM", { locale: es })}: ${spoken || 'sin dato'}`}
            onClick={() => onOpenDay({ dateStr, dayName: DAY_NAMES[i], dayData: day })}
          >
            <span className="tv-day-name">
              {LETTERS[i]} {format(date, 'd')}
            </span>
            {isFuture ? (
              <span className="tv-day-value" />
            ) : empty ? (
              <span className="tv-day-value">+</span>
            ) : (
              metrics.map((m) => {
                const value = day[m];
                return (
                  <span key={m} className="tv-day-value tabular-nums" data-metric={m}>
                    {show(m, value)}
                    {metrics.length > 1 && value !== null && <small> {UNIT[m]}</small>}
                  </span>
                );
              })
            )}
          </button>
        );
      })}
    </div>
  );
}

/** The weekly averages of one figure as a line: the trend at a glance. Weeks with nothing break it. */
/** One line per picked metric, each on its own scale: they share the weeks, not the units. */
function TrendLine({ weeks, metrics }: { weeks: WeekData[]; metrics: TrackingMetric[] }) {
  // The window starts where the leading figure's latest run does: a line from September across
  // two empty months to December reads as a chart that broke, not as a trend.
  const recent = weeks.slice(-12);
  const leadValues = recent.map((w) => average(metrics[0], w));
  let start = recent.length;
  for (let i = recent.length - 1, prev = -1; i >= 0; i--) {
    if (leadValues[i] == null) continue;
    if (prev !== -1 && prev - i > 3) break;
    start = prev = i;
  }
  const shown = recent.slice(start);
  const x = (i: number) => 12 + (i * 302) / Math.max(1, shown.length - 1);
  const lines = metrics
    .map((metric) => {
      const values = shown.map((w) => average(metric, w));
      const known = values.filter((v): v is number => v !== null && v !== undefined);
      if (known.length < 2) return null;
      const lo = Math.min(...known);
      const hi = Math.max(...known);
      // A minimum span keeps small wobbles small: 100 kcal must not fill the whole height.
      const pad = Math.max((hi - lo) * 0.12, (MIN_SPAN[metric] - (hi - lo)) / 2);
      const y = (v: number) => 8 + ((hi + pad - v) / (hi + pad - (lo - pad))) * 72;
      // Solid between consecutive weeks; a faint dashed bridge over one or two weeks without data.
      let path = '';
      let gaps = '';
      let prev: number | null = null;
      values.forEach((v, i) => {
        if (v === null || v === undefined) return;
        const point = `${x(i).toFixed(1)} ${y(v).toFixed(1)}`;
        if (prev === null) path += `M${point} `;
        else if (prev === i - 1) path += `L${point} `;
        else if (i - prev > 3) path += `M${point} `;
        else {
          gaps += `M${x(prev).toFixed(1)} ${y(values[prev] as number).toFixed(1)} L${point} `;
          path += `M${point} `;
        }
        prev = i;
      });
      const last = values.length - 1 - [...values].reverse().findIndex((v) => v != null);
      return { metric, values, y, path, gaps, last };
    })
    .filter((line) => line !== null);
  if (lines[0]?.metric !== metrics[0]) {
    // Same box either way, so picking a figure with little history does not shift the page.
    return (
      <svg className="tv-trend" viewBox="0 0 326 108" role="img" aria-label="Sin tendencia aún">
        {[8, 44, 80].map((line) => (
          <line key={line} x1="12" x2="314" y1={line} y2={line} className="tv-trend-grid" />
        ))}
        <text x="163" y="102" textAnchor="middle" className="tv-trend-label">
          La tendencia aparece con dos semanas registradas
        </text>
      </svg>
    );
  }
  const label = (i: number) =>
    format(new Date(shown[i].weekStart + 'T00:00:00'), 'd MMM', { locale: es });
  const marks = [...new Set([0, Math.floor((shown.length - 1) / 2), shown.length - 1])];
  const names = lines.map((line) => LABEL[line.metric].toLowerCase()).join(', ');
  return (
    <svg
      className="tv-trend"
      viewBox="0 0 326 108"
      role="img"
      aria-label={`Evolución de ${names} en las últimas ${shown.length} semanas${lines.length > 1 ? ', cada una en su propia escala' : ''}`}
    >
      {[8, 44, 80].map((line) => (
        <line key={line} x1="12" x2="314" y1={line} y2={line} className="tv-trend-grid" />
      ))}
      {/* The leading metric is drawn last so it stays on top. */}
      {[...lines].reverse().map(({ metric, values, y, path, gaps, last }) => {
        const lead = metric === lines[0].metric;
        return (
          <g key={metric} data-metric={metric} data-lead={lead || undefined}>
            {gaps && <path d={gaps} className="tv-trend-line tv-trend-gap" />}
            <path d={path} className="tv-trend-line" />
            {values.map((v, i) =>
              v == null || (!lead && i !== last) ? null : (
                <circle
                  key={shown[i].weekStart}
                  cx={x(i)}
                  cy={y(v)}
                  r={i === last ? 5 : 3}
                  className={i === last ? 'tv-trend-now' : 'tv-trend-dot'}
                />
              ),
            )}
          </g>
        );
      })}
      {marks.map((i) => (
        <text
          key={i}
          x={x(i)}
          y="102"
          textAnchor={i === 0 ? 'start' : i === shown.length - 1 ? 'end' : 'middle'}
          className="tv-trend-label"
        >
          {label(i)}
        </text>
      ))}
    </svg>
  );
}

/**
 * Weekly averages one under another. The current week always shows its days; any other week
 * opens on tap.
 */
export function TrackingLadder({ weeks, metrics, onOpenDay, stepGoal }: Props) {
  const [open, setOpen] = useState<ReadonlySet<string>>(() => new Set());
  const currentMonday = getMondayStr();
  const ordered = [...weeks].reverse();
  const [lead, ...rest] = metrics;
  const single = metrics.length === 1;
  const focus = useSkin() === 'mac';

  const averages = weeks.map((w) => average(lead, w)).filter((v) => v !== null);
  const max = Math.max(...averages, 1);
  const min = lead === 'weight' && averages.length ? Math.min(...averages) - 1.5 : 0;
  const latest = ordered.find((w) => average(lead, w) !== null);
  const first = weeks.find((w) => average(lead, w) !== null);
  const span =
    latest && first && latest !== first
      ? (average(lead, latest) as number) - (average(lead, first) as number)
      : null;
  const thisWeek = ordered.find((w) => w.weekStart === currentMonday) ?? latest;

  const toggle = (weekStart: string) =>
    setOpen((prev) => {
      const next = new Set(prev);
      if (!next.delete(weekStart)) next.add(weekStart);
      return next;
    });

  if (focus) {
    const currentWeek = ordered.find((w) => w.weekStart === currentMonday);
    const past = ordered.filter((w) => w.weekStart !== currentMonday);
    const leadDeltaNow = latest && lead !== 'calories' ? delta(lead, latest) : null;
    return (
      <div className="tv-focus">
        <section className="card wk-hero hv-stack" aria-label="Medias semanales">
          <div className="wk-hero-week">
            <div className="tv-head">
              <div className="tv-head-main">
                <h2 className="wk-eyebrow">
                  {latest?.weekStart === currentMonday || !latest
                    ? `${LABEL[lead]} de esta semana`
                    : `${LABEL[lead]} · semana del ${format(new Date(latest.weekStart + 'T00:00:00'), 'd MMM', { locale: es })}`}
                </h2>
                <p className="wk-count">
                  {showAvg(lead, latest ? average(lead, latest) : null)}
                  <span>{UNIT[lead]}</span>
                </p>
              </div>
              <div className="tv-head-side">
                {lead === 'steps' && stepGoal ? (
                  <p className="wk-compare tabular-nums">
                    Objetivo: {count(stepGoal)} pasos al día
                  </p>
                ) : null}
                {/* Kcal weeks are often half-logged: a change across them would read as eating less. */}
                {span !== null && lead !== 'calories' ? (
                  <p className="wk-compare tabular-nums">
                    <span className="hv-chip">
                      {signed(lead, span)} {UNIT[lead]}
                    </span>{' '}
                    en {weeks.length} sem.
                  </p>
                ) : leadDeltaNow != null ? (
                  <p className="wk-compare tabular-nums">
                    <span className="hv-chip">{signed(lead, leadDeltaNow)}</span> respecto a la
                    semana anterior
                  </p>
                ) : null}
              </div>
            </div>
            {latest && (
              <ul className="tv-also tabular-nums">
                {ALL.filter((m) => m !== lead).map((m) => (
                  <li key={m} data-metric={m} data-off={!metrics.includes(m) || undefined}>
                    <i className="metric-dot" aria-hidden="true" />
                    <b>{showAvg(m, average(m, latest))}</b> {UNIT[m]}
                  </li>
                ))}
              </ul>
            )}
            <TrendLine weeks={weeks} metrics={metrics} />
          </div>
        </section>
        {currentWeek && (
          <section className="card wk-panel tv-now" aria-labelledby="tv-now-title">
            <header className="wk-panel-head">
              <h3 id="tv-now-title" className="wk-title">
                Esta semana
              </h3>
              <span className="wk-note">Toca un día para anotar</span>
            </header>
            <DayCells week={currentWeek} metrics={metrics} onOpenDay={onOpenDay} />
          </section>
        )}
        {past.length > 0 && (
          <section className="card wk-panel tv-past" aria-labelledby="tv-past-title">
            <header className="wk-panel-head">
              <h3 id="tv-past-title" className="wk-title">
                Semanas
              </h3>
              <span className="wk-note">Media de cada una</span>
            </header>
            <ul className="tv-ladder" data-metrics={metrics.length}>
              {past.map((week) => {
                const monday = new Date(week.weekStart + 'T00:00:00');
                const expanded = open.has(week.weekStart);
                const leadAvg = average(lead, week);
                const leadDelta = lead === 'calories' ? null : delta(lead, week);
                const others = ALL.filter((m) => m !== lead);
                return (
                  <li key={week.weekStart}>
                    <button
                      type="button"
                      className="tv-step"
                      aria-expanded={expanded}
                      onClick={() => toggle(week.weekStart)}
                    >
                      <span className="tv-step-when">
                        {format(monday, 'd MMM', { locale: es })}
                      </span>
                      <span className="tv-step-main tabular-nums">
                        {leadAvg === null ? (
                          <span className="tv-step-none">Sin registros</span>
                        ) : (
                          <strong>
                            {showAvg(lead, leadAvg)}
                            <em>{UNIT[lead]}</em>
                          </strong>
                        )}
                        <span className="tv-step-sub">
                          {others.map((m) => (
                            <span
                              key={m}
                              data-off={
                                !metrics.includes(m) || average(m, week) === null || undefined
                              }
                            >
                              <b>{showAvg(m, average(m, week))}</b> {UNIT[m]}
                            </span>
                          ))}
                        </span>
                      </span>
                      {leadDelta !== null && leadDelta !== undefined && (
                        <span className="hv-chip">{signed(lead, leadDelta)}</span>
                      )}
                      <ChevronDown size={16} aria-hidden="true" className="tv-step-chevron" />
                    </button>
                    {expanded && <DayCells week={week} metrics={metrics} onOpenDay={onOpenDay} />}
                  </li>
                );
              })}
            </ul>
          </section>
        )}
      </div>
    );
  }

  return (
    <section className="card wk-hero hv-stack" aria-label="Medias semanales">
      <div className="wk-hero-week">
        <h2 className="wk-eyebrow">
          {latest?.weekStart === currentMonday ? 'Media de esta semana' : 'Última media semanal'}
        </h2>
        <p className="wk-count">
          {showAvg(lead, latest ? average(lead, latest) : null)}
          <span>{UNIT[lead]}</span>
        </p>
        {lead === 'steps' && stepGoal ? (
          <p className="wk-compare tabular-nums">Objetivo: {count(stepGoal)} pasos al día</p>
        ) : null}
        {/* Kcal weeks are often half-logged: a change across them would read as eating less. */}
        {span !== null && lead !== 'calories' && (
          <p className="wk-compare tabular-nums">
            {signed(lead, span)} {UNIT[lead]} en {weeks.length} sem.
          </p>
        )}
      </div>
      {rest.length > 0 && thisWeek && (
        <dl className="wk-stats" data-cols={rest.length}>
          {rest.map((m) => (
            <div key={m}>
              <dt>{LABEL[m]}</dt>
              <dd className="tabular-nums">
                {showAvg(m, average(m, thisWeek))}
                {m === 'steps' && stepGoal ? <small> de {count(stepGoal)}</small> : null}
                {/* Only the days with something logged count: say how many, so a low figure reads right. */}
                {m === 'calories' && average(m, thisWeek) !== null && (
                  <small className="wk-stats-note">
                    media de {logged(thisWeek)}{' '}
                    {logged(thisWeek) === 1 ? 'día anotado' : 'días anotados'}
                  </small>
                )}
              </dd>
            </div>
          ))}
        </dl>
      )}
      <ul className="tv-ladder" data-metrics={metrics.length}>
        {ordered.map((week) => {
          const monday = new Date(week.weekStart + 'T00:00:00');
          const current = week.weekStart === currentMonday;
          const expanded = current || open.has(week.weekStart);
          const leadAvg = average(lead, week);
          const row = (
            <>
              <span className="tv-step-when">
                {current ? 'Esta' : format(monday, 'd MMM', { locale: es })}
              </span>
              {/* With several figures the bar still tells the lead one's trend on a wide screen. */}
              <span className="tv-step-track" aria-hidden="true">
                <span
                  style={{
                    width: leadAvg === null ? 0 : `${((leadAvg - min) / (max - min)) * 100}%`,
                  }}
                />
              </span>
              {metrics.map((m) => {
                const d = delta(m, week);
                return (
                  <span key={m} className="tv-step-figs tabular-nums">
                    {average(m, week) === null ? (
                      // A week with nothing logged says so, instead of a dash set as a figure.
                      <span className="tv-step-none">Sin registros</span>
                    ) : (
                      <strong>
                        {showAvg(m, average(m, week))}
                        {!single && <em>{UNIT[m]}</em>}
                      </strong>
                    )}
                    {/* Kcal weeks are often half-logged: their change week to week misleads. */}
                    <small>
                      {m !== 'calories' && d !== null && d !== undefined ? signed(m, d) : ' '}
                    </small>
                  </span>
                );
              })}
            </>
          );
          return (
            <li key={week.weekStart} data-current={current || undefined}>
              {current ? (
                <div className="tv-step">{row}</div>
              ) : (
                <button
                  type="button"
                  className="tv-step"
                  aria-expanded={expanded}
                  onClick={() => toggle(week.weekStart)}
                >
                  {row}
                  <ChevronDown size={16} aria-hidden="true" className="tv-step-chevron" />
                </button>
              )}
              {expanded && <DayCells week={week} metrics={metrics} onOpenDay={onOpenDay} />}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
