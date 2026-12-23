import { useState } from 'react';
import { format } from 'date-fns';
import { es } from 'date-fns/locale';
import { ChevronDown } from 'lucide-react';
import { DAY_NAMES, formatBodyAverage, getMondayStr, shownDiff } from '../../utils/trackingHelpers';
import { yearFormat } from '../../utils/dateHelper';
import type { DayData, WeekData } from '../../types/tracking';
import type { WeightGoal } from '../../utils/weightGoal';
import { TrackingMetricToggle } from './TrackingMetricToggle';
import { LoadingRegion, SkeletonText } from '../ui/skeleton';
import '../../styles/athlete-workout.css';
import '../../styles/athlete-overview.css';
import '../../styles/tracking-ladder.css';

export type TrackingMetric = 'weight' | 'steps' | 'calories';
type OpenDay = (d: { dateStr: string; dayName: string; dayData: DayData }) => void;

interface Props {
  weeks: WeekData[];
  /** Metrics shown, in display order. Never empty. */
  metrics: TrackingMetric[];
  onOpenDay: OpenDay;
  onToggleMetric?: (metric: TrackingMetric) => void;
  /** Where the athlete wants their weight to go: only a change that way is good news. */
  weightGoal?: WeightGoal | null;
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
/** Weights with one decimal everywhere, so 81,56 next to 81,6 never reads as two scales. */
const showAvg = (m: TrackingMetric, v: number | null | undefined) =>
  v == null ? '—' : m === 'weight' ? formatBodyAverage(v) : count(v);
const ALL: TrackingMetric[] = ['weight', 'steps', 'calories'];
const MIN_SPAN: Record<TrackingMetric, number> = { weight: 3, steps: 6000, calories: 800 };
const average = (m: TrackingMetric, w: WeekData) =>
  m === 'weight' ? w.averageWeight : m === 'steps' ? w.averageSteps : w.averageCalories;
/** With only today logged there is no mean yet: this week's own days say more than a dash. */
const soFar = (m: TrackingMetric, w: WeekData | undefined) => {
  if (!w) return null;
  const mean = average(m, w);
  if (mean !== null || w.weekStart !== getMondayStr()) return mean;
  const days = w.days.flatMap((day) => day[m] ?? []);
  return days.length ? days.reduce((sum, v) => sum + v, 0) / days.length : null;
};
const between = (m: TrackingMetric, now: number, before: number) =>
  m === 'weight' ? shownDiff(now, before) : Math.round(now) - Math.round(before);
/** The change from the last week with data before this one, between the averages as they are read. */
const delta = (m: TrackingMetric, week: WeekData, weeks: WeekData[]) => {
  const now = average(m, week);
  const before = weeks
    .slice(0, weeks.indexOf(week))
    .reverse()
    .map((w) => average(m, w))
    .find((value) => value !== null);
  if (now !== null && before != null) return between(m, now, before);
  // The one before is not in the list: only the server knows it.
  return m === 'weight' ? week.deltaWeight : m === 'steps' ? week.deltaSteps : week.deltaCalories;
};
/** What a week without the leading figure lacks: only that figure, or everything. */
const missing = (m: TrackingMetric, week: WeekData) =>
  // Food logged only today: the day is not over, so there is no mean yet.
  m === 'calories' && average(m, week) === null && week.days.some((day) => day.calories != null)
    ? 'Aún sin días completos'
    : ALL.some((other) => average(other, week) !== null)
      ? `Sin ${m === 'calories' ? 'comidas' : m === 'steps' ? 'pasos' : 'peso'}`
      : 'Sin registros';
const signed = (m: TrackingMetric, value: number) => {
  // Rounded first: a change of −0,04 kg reads «0,0», not «−0,0».
  const n = m === 'weight' ? Math.round(value * 10) / 10 : Math.round(value);
  return `${n > 0 ? '+' : n < 0 ? '−' : ''}${showAvg(m, Math.abs(n))}`;
};
/** Green only when the weight moved towards the goal; without a goal no change is good or bad. */
const tone = (m: TrackingMetric, value: number, goal?: WeightGoal | null) => {
  if (m !== 'weight' || !goal || goal === 'maintain') return undefined;
  const n = Math.round(value * 10) / 10;
  return (goal === 'gain' ? n > 0 : n < 0) ? 'good' : undefined;
};

const shortDate = (iso: string) =>
  format(new Date(iso + 'T00:00:00'), `d MMM${yearFormat(iso)}`, { locale: es });

/** From this many weeks in a row without a single record, one row says it for all of them. */
const LONG_GAP = 4;
const isEmptyWeek = (week: WeekData) =>
  week.days.every((day) => ALL.every((m) => day[m] === null)) &&
  ALL.every((m) => average(m, week) === null);
/** The weeks as they are listed: each on its own, the long runs without records together. */
function listed(weeks: WeekData[]): WeekData[][] {
  const runs: WeekData[][] = [];
  for (const week of weeks) {
    const run = runs.at(-1);
    if (run && isEmptyWeek(week) && isEmptyWeek(run[0])) run.push(week);
    else runs.push([week]);
  }
  return runs.flatMap((run) => (run.length < LONG_GAP ? run.map((week) => [week]) : [run]));
}

/** The seven days of a week as tappable cells, one line per metric shown. */
function DayCells({
  week,
  metrics,
  onOpenDay,
}: { week: WeekData } & Pick<Props, 'metrics' | 'onOpenDay'>) {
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
        return (
          <button
            key={dateStr}
            type="button"
            className="tv-day"
            disabled={isFuture}
            data-today={dateStr === today || undefined}
            data-empty={empty || undefined}
            onClick={() => onOpenDay({ dateStr, dayName: DAY_NAMES[i], dayData: day })}
          >
            {/* The visible text is part of the name, so voice control finds the day by what it shows. */}
            <span className="sr-only">
              {format(date, `EEEE d 'de' MMMM${yearFormat(dateStr, " 'de'")}`, { locale: es })}
              {empty ? ': sin dato' : ':'}{' '}
            </span>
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
                    {showAvg(m, value)}
                    {value !== null &&
                      (metrics.length > 1 ? (
                        <small> {UNIT[m]}</small>
                      ) : (
                        <span className="sr-only"> {UNIT[m]}</span>
                      ))}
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

/**
 * The weeks the chart draws: the last twelve, from where the leading figure's latest run starts. A line
 * from September across two empty months to December reads as a chart that broke, not as a trend.
 */
function trendWeeks(weeks: WeekData[], lead: TrackingMetric) {
  const recent = weeks.slice(-12);
  const values = recent.map((w) => soFar(lead, w));
  let start = recent.length;
  for (let i = recent.length - 1, prev = -1, run = 0; i >= 0; i--) {
    if (values[i] == null) continue;
    // A lone week is not a run: it needs the one before it to say where things are going.
    if (prev !== -1 && prev - i > 3 && run > 1) break;
    start = prev = i;
    run++;
  }
  return recent.slice(start);
}

/** One line per picked metric, each on its own scale: they share the weeks, not the units. */
function TrendLine({ weeks, metrics }: { weeks: WeekData[]; metrics: TrackingMetric[] }) {
  const recent = weeks.slice(-12);
  const shown = trendWeeks(weeks, metrics[0]);
  const x = (i: number) => 12 + (i * 302) / Math.max(1, shown.length - 1);
  const lines = metrics
    .map((metric) => {
      const values = shown.map((w) => soFar(metric, w));
      const known = values.filter((v): v is number => v !== null && v !== undefined);
      if (known.length < 2) return null;
      const lo = Math.min(...known);
      const hi = Math.max(...known);
      // A minimum span keeps small wobbles small: 100 kcal must not fill the whole height.
      const pad = Math.max((hi - lo) * 0.12, (MIN_SPAN[metric] - (hi - lo)) / 2);
      const y = (v: number) => 8 + ((hi + pad - v) / (hi + pad - (lo - pad))) * 72;
      // Solid between consecutive weeks; a faint dashed bridge over the weeks without data.
      let path = '';
      let gaps = '';
      let prev: number | null = null;
      values.forEach((v, i) => {
        if (v === null || v === undefined) return;
        const point = `${x(i).toFixed(1)} ${y(v).toFixed(1)}`;
        if (prev === null) path += `M${point} `;
        else if (prev === i - 1) path += `L${point} `;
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
  // With no figure logged in two weeks there is nothing to draw, whichever is picked.
  if (weeks.length > 0 && !ALL.some((m) => recent.filter((w) => soFar(m, w) !== null).length > 1))
    return null;
  if (lines[0]?.metric !== metrics[0]) {
    // Same box either way, so picking a figure with little history does not shift the page.
    return (
      <svg className="tv-trend" viewBox="0 0 326 108" role="img" aria-label="Sin tendencia aún">
        {[8, 44, 80].map((line) => (
          <line key={line} x1="12" x2="314" y1={line} y2={line} className="tv-trend-grid" />
        ))}
        <text x="163" y="102" textAnchor="middle" className="tv-trend-label">
          Tu tendencia, en dos semanas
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
export function TrackingLadder({
  weeks,
  metrics: picked,
  onOpenDay,
  onToggleMetric,
  weightGoal,
  stepGoal,
}: Props) {
  const [open, setOpen] = useState<ReadonlySet<string>>(() => new Set());
  const currentMonday = getMondayStr();
  const ordered = [...weeks].reverse();
  // The first picked figure leads, unless it has nothing yet and another one does.
  const lead = picked.find((m) => weeks.some((w) => average(m, w) !== null)) ?? picked[0];
  const metrics = [lead, ...picked.filter((m) => m !== lead)];

  const latest = ordered.find((w) => average(lead, w) !== null);
  // From where the chart starts, so the figure and the line tell the same stretch.
  const first = trendWeeks(weeks, lead).find((w) => average(lead, w) !== null);
  const span =
    latest && first && latest !== first
      ? between(lead, average(lead, latest) as number, average(lead, first) as number)
      : null;

  // De la primera a la última semana con esa métrica, no todas las que haya apuntadas.
  const spanWeeks = latest && first ? weeks.indexOf(latest) - weeks.indexOf(first) : 0;

  const toggle = (weekStart: string) =>
    setOpen((prev) => {
      const next = new Set(prev);
      if (!next.delete(weekStart)) next.add(weekStart);
      return next;
    });

  const currentWeek = ordered.find((w) => w.weekStart === currentMonday);
  // Weight is in the mean from the first weigh-in; what adds up during the day waits for it to end.
  const today = currentWeek?.days[(new Date().getDay() + 6) % 7];
  const growing = metrics.filter((m) => m !== 'weight' && today?.[m] != null);
  const openToday = growing
    .map((m) => UNIT[m])
    .join(' y ')
    .replace(/^./, (letter) => letter.toUpperCase());
  const past = ordered.filter((w) => w.weekStart !== currentMonday);
  const leadDeltaNow = latest && lead !== 'calories' ? delta(lead, latest, weeks) : null;
  const row = (week: WeekData) => {
    const expanded = open.has(week.weekStart);
    const leadAvg = average(lead, week);
    const leadDelta = lead === 'calories' ? null : delta(lead, week, weeks);
    const others = ALL.filter((m) => m !== lead);
    return (
      <li key={week.weekStart}>
        <button
          type="button"
          className="tv-step"
          aria-expanded={expanded}
          onClick={() => toggle(week.weekStart)}
        >
          <span className="tv-step-when">{shortDate(week.weekStart)}</span>
          <span className="tv-step-main tabular-nums">
            {leadAvg === null ? (
              <span className="tv-step-none">{missing(lead, week)}</span>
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
                  data-off={!metrics.includes(m) || average(m, week) === null || undefined}
                >
                  <b>{showAvg(m, average(m, week))}</b> {UNIT[m]}
                </span>
              ))}
            </span>
          </span>
          {/* Always there, so the arrows stay in one column. */}
          <span className="tv-step-change">
            {leadDelta !== null && (
              <span className="hv-chip" data-tone={tone(lead, leadDelta, weightGoal)}>
                {signed(lead, leadDelta)}
              </span>
            )}
          </span>
          <ChevronDown size={16} aria-hidden="true" className="tv-step-chevron" />
        </button>
        {expanded && <DayCells week={week} metrics={metrics} onOpenDay={onOpenDay} />}
      </li>
    );
  };
  return (
    <div className="tv-focus">
      <section className="card wk-hero hv-stack" aria-label="Medias semanales">
        <div className="wk-hero-week">
          <div className="tv-head">
            <div className="tv-head-main">
              <h2 className="wk-eyebrow">
                {latest?.weekStart === currentMonday || !latest
                  ? `${LABEL[lead]} de esta semana`
                  : `${LABEL[lead]} · semana del ${shortDate(latest.weekStart)}`}
              </h2>
              <p className="wk-count">
                {showAvg(lead, latest ? average(lead, latest) : null)}
                <span>{UNIT[lead]}</span>
              </p>
            </div>
            <div className="tv-head-side">
              {lead === 'steps' && stepGoal ? (
                <p className="wk-compare tabular-nums">Objetivo: {count(stepGoal)} pasos al día</p>
              ) : null}
              {/* Kcal weeks are often half-logged: a change across them would read as eating less. */}
              {span !== null && lead !== 'calories' ? (
                <p className="wk-compare tabular-nums">
                  <span className="hv-chip" data-tone={tone(lead, span, weightGoal)}>
                    {signed(lead, span)} {UNIT[lead]}
                  </span>{' '}
                  en {spanWeeks} sem.
                </p>
              ) : leadDeltaNow != null ? (
                <p className="wk-compare tabular-nums">
                  <span className="hv-chip" data-tone={tone(lead, leadDeltaNow, weightGoal)}>
                    {signed(lead, leadDeltaNow)}
                  </span>{' '}
                  respecto a la semana anterior
                </p>
              ) : null}
            </div>
          </div>
          <TrackingMetricToggle
            value={metrics}
            figures={{
              weight: showAvg('weight', soFar('weight', latest)),
              steps: showAvg('steps', soFar('steps', latest)),
              calories: showAvg('calories', soFar('calories', latest)),
            }}
            onToggle={onToggleMetric}
          />
          <TrendLine weeks={weeks} metrics={metrics} />
        </div>
      </section>
      {currentWeek && (
        <section className="card wk-panel tv-now" aria-labelledby="tv-now-title">
          <header className="wk-panel-head">
            <h3 id="tv-now-title" className="wk-title">
              Esta semana
            </h3>
            {openToday && <p className="tv-now-note">{openToday}, sin contar hoy</p>}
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
          </header>
          <ul className="tv-ladder" data-metrics={metrics.length}>
            {listed(past).flatMap((run) => {
              if (run.length === 1) return row(run[0]);
              // Newest first: the last of the run is where it starts.
              const from = run[run.length - 1].weekStart;
              const key = `gap:${from}`;
              const expanded = open.has(key);
              const gap = (
                <li key={key}>
                  <button
                    type="button"
                    className="tv-step"
                    aria-expanded={expanded}
                    onClick={() => toggle(key)}
                  >
                    <span className="tv-step-when">{shortDate(from)}</span>
                    <span className="tv-step-none">{run.length} semanas sin registros</span>
                    <span className="tv-step-change" />
                    <ChevronDown size={16} aria-hidden="true" className="tv-step-chevron" />
                  </button>
                </li>
              );
              return expanded ? [gap, ...run.map(row)] : [gap];
            })}
          </ul>
        </section>
      )}
    </div>
  );
}

/** TrackingLadder while the weeks load: the week card, this week's days and a few past weeks. */
export function TrackingLadderSkeleton({ metrics }: { metrics: TrackingMetric[] }) {
  const [lead] = metrics;
  return (
    <LoadingRegion label="Cargando el seguimiento" className="tv-focus">
      <section className="card wk-hero hv-stack">
        <div className="wk-hero-week">
          <div className="tv-head">
            <div className="tv-head-main">
              <h2 className="wk-eyebrow">{LABEL[lead]} de esta semana</h2>
              <p className="wk-count">
                <SkeletonText>{lead === 'weight' ? '00,0' : '0.000'}</SkeletonText>
                <span>{UNIT[lead]}</span>
              </p>
            </div>
            <div className="tv-head-side">
              <p className="wk-compare tabular-nums">
                <SkeletonText>−0,0 respecto a la semana anterior</SkeletonText>
              </p>
            </div>
          </div>
          <TrackingMetricToggle
            value={metrics}
            figures={{ weight: '—', steps: '—', calories: '—' }}
          />
          <TrendLine weeks={[]} metrics={metrics} />
        </div>
      </section>
      <section className="card wk-panel tv-now">
        <header className="wk-panel-head">
          <h3 className="wk-title">Esta semana</h3>
        </header>
        <div className="tv-days">
          {LETTERS.map((letter) => (
            <button key={letter} type="button" className="tv-day" data-empty disabled>
              <span className="tv-day-name">{letter}</span>
              <span className="tv-day-value" />
            </button>
          ))}
        </div>
      </section>
      <section className="card wk-panel tv-past">
        <header className="wk-panel-head">
          <h3 className="wk-title">Semanas</h3>
        </header>
        <ul className="tv-ladder" data-metrics={metrics.length}>
          {[1, 2, 3, 4].map((i) => (
            <li key={i}>
              <button type="button" className="tv-step" disabled>
                <SkeletonText as="span" className="tv-step-when">
                  00 mes
                </SkeletonText>
                <span className="tv-step-main tabular-nums">
                  <SkeletonText as="strong">00,0</SkeletonText>
                </span>
              </button>
            </li>
          ))}
        </ul>
      </section>
    </LoadingRegion>
  );
}
