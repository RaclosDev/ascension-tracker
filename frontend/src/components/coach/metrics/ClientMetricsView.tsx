import { athleteSections } from '../../../utils/routePreload';
import { shiftWeek, weekDate } from '@/lib/coach/weeks';
import { Suspense, useMemo, useState, type ReactNode } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { format, parseISO } from 'date-fns';
import { es } from 'date-fns/locale';
import { AlertTriangle, ArrowRight, Camera, CalendarCheck, Footprints, Scale } from 'lucide-react';
import { useClientData, type CoachClient } from '../../../lib/coach/api';
import {
  alertSection,
  alertSignals,
  cameBack,
  reasonText,
  useWeekReview,
} from '../../../lib/coach/weekReview';
import { yearFormat } from '../../../utils/dateHelper';
import { formatBodyAverage } from '../../../utils/trackingHelpers';
import type { PhotoList } from '../../../lib/progressPhotos';
import type { DashboardData, WeekSummary, WeightEntry } from '../../../types/api';
import { lazyWithRetry } from '../../../utils/lazyWithRetry';
import { PhotoGallery } from '../../photos/PhotoGallery';
import { QueryErrorNotice } from '../../QueryErrorNotice';
import { QueryState } from '../ClientSection';
import '../../../styles/coach-metrics.css';
import { InfoTip } from '@/components/ui/InfoTip';
import { DecimalInput } from '@/components/ui/decimal-input';
import { useSaveCoachSetup, type CoachSetup } from '../../../lib/coach/setup';
import { apiErrorMessage, formatCoachDate } from '../../../lib/coach/api';
import { esNumber } from '../../../utils/formatNumber';
import { who } from '@/lib/coach/who';

/** Sunday first, as getDay counts: «X» for Wednesday so it is not a second «M». */
const DAY_LETTERS = ['D', 'L', 'M', 'X', 'J', 'V', 'S'];

const MetricsWeightChart = lazyWithRetry(athleteSections.metricsChart);

const kg = esNumber(1);
const signed = new Intl.NumberFormat('es-ES', {
  maximumFractionDigits: 1,
  signDisplay: 'exceptZero',
});
const kgSigned = (value: number | null | undefined) =>
  value == null || !Number.isFinite(value) ? '—' : `${signed.format(value).replace('-', '−')} kg`;
const whole = esNumber(0);
const shortDay = (iso: string) => format(parseISO(iso), `d MMM${yearFormat(iso)}`, { locale: es });

type Range = '1M' | '3M' | '6M' | '1A';
const RANGES: { value: Range; label: string; days: number }[] = [
  { value: '1M', label: '1 mes', days: 31 },
  { value: '3M', label: '3 meses', days: 92 },
  { value: '6M', label: '6 meses', days: 183 },
  { value: '1A', label: '1 año', days: 366 },
];

const stepsShared = (link: CoachClient) =>
  link.permissions.body && link.setup?.services?.progress !== false;

/** Métricas: how the athlete's body is moving — weight trend and goal, steps, how often they log, photos. */
export default function ClientMetrics({
  link,
  sectionHref,
  recordHref,
}: {
  link: CoachClient;
  sectionHref: (section: string) => string;
  recordHref: (path: string) => string;
}) {
  const body = link.permissions.body;
  const steps = stepsShared(link);
  return (
    <div className="metrics">
      <Attention link={link} sectionHref={sectionHref} />
      {!body && (
        <p className="coach-description">
          Este {who.one} no comparte su peso, sus pasos ni sus fotos contigo.
        </p>
      )}
      {body && <WeightCard link={link} href={recordHref('peso')} />}
      {(steps || body) && (
        <div className="metrics-pair">
          {steps && <StepsCard link={link} href={recordHref('pasos')} />}
          {body && <LoggingCard linkId={link.linkId} />}
        </div>
      )}
      {body && <PhotosCard linkId={link.linkId} />}
    </div>
  );
}

/** Only when something needs the coach: otherwise the page starts with the numbers. */
function Attention({
  link,
  sectionHref,
}: {
  link: CoachClient;
  sectionHref: (section: string) => string;
}) {
  const query = useWeekReview(null);
  const rows = Array.isArray(query.data?.rows) ? query.data.rows : [];
  const row = rows.find((item) => item.linkId === link.linkId);
  const signals = alertSignals(row);
  const back = cameBack(row, query.data);
  const food = row?.food;
  if (query.isError)
    return <QueryErrorNotice retry={() => void query.refetch()} pending={query.isFetching} />;
  if (!signals.length) return null;
  return (
    <section className="metrics-attention" aria-label="Requiere atención">
      <AlertTriangle size={16} aria-hidden />
      <ul>
        {signals.map((s) => (
          <li key={s.reason}>
            <Link to={sectionHref(alertSection(s))}>
              {reasonText(s, back)}
              {s.reason === 'KCAL_OFF' &&
                food?.kcal != null &&
                food.kcalTarget != null &&
                ` · ${whole.format(food.kcal)} / ${whole.format(food.kcalTarget)} kcal`}
              <ArrowRight size={14} aria-hidden />
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}

function CardHead({ icon, title, href }: { icon: ReactNode; title: string; href?: string }) {
  return (
    <header className="metrics-head">
      <h2>
        {icon} {title}
      </h2>
      {href && (
        <Link to={href}>
          Día a día <ArrowRight size={14} aria-hidden />
        </Link>
      )}
    </header>
  );
}

/**
 * A goal the coach sets from where they read the figure: the agreed weight, the daily steps.
 * It lives in the athlete's setup, so it needs one to exist (the ficha creates it).
 */
function GoalEdit({
  link,
  field,
  label,
  unit,
  min,
  max,
  shown,
}: {
  link: CoachClient;
  field: 'goalWeight' | 'stepGoal';
  label: string;
  unit: string;
  min: number;
  max: number;
  /** What is in force now, written out. */
  shown: string;
}) {
  const save = useSaveCoachSetup(link);
  const cache = useQueryClient();
  const setup = link.setup as CoachSetup | null | undefined;
  const [editing, setEditing] = useState(false);
  const [value, setValue] = useState<number | null>(setup?.[field] ?? null);
  const [error, setError] = useState<string | null>(null);
  if (!setup) return <span className="metrics-caption">{shown}</span>;
  const valid = value == null || (value >= min && value <= max);
  if (!editing)
    return (
      <span className="metrics-goal-set">
        <span className="metrics-caption">{shown}</span>
        <button
          type="button"
          className="metrics-goal-edit"
          onClick={() => {
            setValue(setup[field] ?? null);
            setError(null);
            setEditing(true);
          }}
        >
          {setup[field] != null ? 'Cambiar' : 'Fijar'}
        </button>
      </span>
    );
  return (
    <form
      className="metrics-goal-form"
      onSubmit={(event) => {
        event.preventDefault();
        if (!valid) return;
        const next = field === 'stepGoal' && value != null ? Math.round(value) : value;
        save.mutate(
          { [field]: next },
          {
            onSuccess: () => {
              setEditing(false);
              void cache.invalidateQueries({ queryKey: ['coach', 'client', link.linkId] });
            },
            onError: (cause) => setError(apiErrorMessage(cause, 'No se pudo guardar el objetivo.')),
          },
        );
      }}
    >
      <label>
        {label}
        <span className="metrics-goal-input">
          <DecimalInput
            className="form-input"
            autoFocus
            value={value}
            aria-invalid={!valid || undefined}
            onChange={setValue}
          />
          {unit}
        </span>
      </label>
      <button className="btn btn-primary" disabled={!valid || save.isPending}>
        {save.isPending ? 'Guardando…' : 'Guardar'}
      </button>
      <button type="button" className="btn btn-secondary" onClick={() => setEditing(false)}>
        Cancelar
      </button>
      {(!valid || error) && (
        <p className="metrics-caption" role="status" data-warn>
          {error ?? `Entre ${whole.format(min)} y ${whole.format(max)} ${unit}. Vacío lo quita.`}
        </p>
      )}
    </form>
  );
}

function WeightCard({ link, href }: { link: CoachClient; href: string }) {
  const linkId = link.linkId;
  const [range, setRange] = useState<Range>('3M');
  const dashboard = useClientData<DashboardData>(linkId, 'weights/dashboard', true);
  const entries = useClientData<WeightEntry[]>(linkId, 'weights', true);
  const d = dashboard.data;
  const last = useMemo(
    () => [...(entries.data ?? [])].sort((a, b) => b.date.localeCompare(a.date))[0],
    [entries.data],
  );
  const figure = d ? (d.currentWeeklyAverage ?? d.currentWeight) : null;
  // What is left is told from the figure on screen, not from the last weigh-in behind it.
  const remaining =
    d?.remaining == null
      ? null
      : d.remaining + (figure != null && d.currentWeight != null ? figure - d.currentWeight : 0);
  // Of the way agreed, what is done by those same figures: 2 done and 0,7 to go is 74 %.
  const way = d?.totalLost != null && remaining != null ? Math.abs(d.totalLost) : null;
  const progress =
    way != null && remaining != null && (d?.progress ?? 0) > 0 && (d?.progress ?? 0) < 100
      ? Math.round((way / (way + Math.abs(remaining) || 1)) * 100)
      : Math.round(Math.max(0, Math.min(100, d?.progress ?? 0)));
  // The backend sends a written-out date, or "--" when there is no pace to project from.
  // Neither does a pace that reads «0 kg/sem»: years away is no estimate.
  // One week on the scale, or none lately, is no pace: «0 kg/sem» would read as holding steady.
  const weeksLogged = new Set((entries.data ?? []).map((e) => weekDate(parseISO(e.date)))).size;
  const pace =
    d && last && weeksLogged > 1 && last.date >= shiftWeek(weekDate(), -3)
      ? (d.avgWeeklyChange ?? null)
      : null;
  const away = pace != null && remaining != null && Math.abs(pace) >= 0.05 && pace * remaining > 0;
  const eta =
    pace != null &&
    d?.estimatedDate &&
    /\d/.test(d.estimatedDate) &&
    Math.abs(d.avgWeeklyChange ?? 0) >= 0.05
      ? /^\d{4}-\d{2}-\d{2}$/.test(d.estimatedDate)
        ? formatCoachDate(d.estimatedDate)
        : d.estimatedDate
      : null;
  const shown = useMemo(() => {
    const days = RANGES.find((r) => r.value === range)?.days ?? 92;
    const from = new Date(Date.now() - days * 86_400_000).toLocaleDateString('sv-SE');
    return (entries.data ?? []).filter((e) => e.date >= from);
  }, [entries.data, range]);
  const agreed = link.setup?.goalWeight ?? null;
  return (
    <section
      className="card metrics-card metrics-weight"
      aria-busy={dashboard.isLoading || entries.isLoading || undefined}
    >
      <CardHead icon={<Scale size={17} aria-hidden />} title="Peso" href={href} />
      <QueryState isLoading={dashboard.isLoading} isError={dashboard.isError} />
      {entries.data?.length === 0 && <p className="metrics-empty">Aún no se ha pesado.</p>}
      {d && !!entries.data?.length && (
        <div className="metrics-weight-body">
          <div className="metrics-weight-facts">
            <div>
              <p className="metrics-figure">
                <strong>{formatBodyAverage(figure ?? d.currentWeight)}</strong> kg
              </p>
              <p className="metrics-caption">
                {/* Without a weigh-in this week or the last, the figure is that old weigh-in. */}
                {last && last.date < shiftWeek(weekDate(), -1)
                  ? `Último pesaje, el ${shortDay(last.date)}`
                  : `Media semanal${last ? ` · último, ${formatBodyAverage(last.weight)} kg el ${shortDay(last.date)}` : ''}`}
              </p>
            </div>
            <dl className="metrics-facts">
              <div>
                <dt>Ritmo</dt>
                <dd>{pace == null ? '—' : `${kgSigned(pace)}/sem`}</dd>
              </div>
              <div>
                <dt>Desde el inicio</dt>
                <dd>{kgSigned(d.totalLost)}</dd>
              </div>
            </dl>
            <div className="metrics-goal">
              <div className="metrics-goal-head">
                <span>Objetivo</span>
                <strong>{kg.format(progress)} %</strong>
              </div>
              <div
                className="metrics-bar"
                role="progressbar"
                aria-label="Progreso hacia el objetivo de peso"
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={progress}
              >
                <span style={{ width: `${progress}%` }} />
              </div>
              <p className="metrics-caption">
                {remaining == null
                  ? 'Sin objetivo marcado'
                  : Math.abs(remaining) < 0.05
                    ? 'Objetivo alcanzado'
                    : progress >= 100
                      ? `Objetivo superado por ${kg.format(Math.abs(remaining))} kg`
                      : `Faltan ${kg.format(Math.abs(remaining))} kg por ${remaining < 0 ? 'subir' : 'bajar'}`}
                {remaining == null || progress >= 100
                  ? ''
                  : eta
                    ? ` · llegada estimada el ${eta}`
                    : away
                      ? ' · se aleja del objetivo'
                      : ''}
              </p>
              <GoalEdit
                link={link}
                field="goalWeight"
                label="Peso objetivo"
                unit="kg"
                min={20}
                max={400}
                shown={
                  agreed != null
                    ? `Peso objetivo ${kg.format(agreed)} kg, fijado por ti`
                    : d.goalWeight
                      ? `Peso objetivo ${kg.format(d.goalWeight)} kg, el que puso el ${who.one}`
                      : 'Sin peso objetivo'
                }
              />
            </div>
          </div>
          <figure className="metrics-chart" aria-label="Evolución del peso">
            <div className="metrics-range" role="group" aria-label="Periodo de la gráfica">
              {RANGES.map((r) => (
                <button
                  key={r.value}
                  type="button"
                  aria-pressed={range === r.value}
                  onClick={() => setRange(r.value)}
                >
                  {r.label}
                </button>
              ))}
            </div>
            <Suspense fallback={<div className="metrics-chart-wait" />}>
              {shown.length ? (
                <MetricsWeightChart entries={shown} goal={d.goalWeight ?? null} />
              ) : (
                <p className="metrics-empty">Sin pesajes en este periodo.</p>
              )}
            </Suspense>
            <figcaption>
              <InfoTip label="Cómo leer la gráfica de peso">
                <strong>
                  <span className="metrics-key metrics-key-dot" /> Pesaje
                </strong>
                Cada punto es un pesaje registrado.
                <strong>
                  <span className="metrics-key metrics-key-line" /> Media 7 días
                </strong>
                La media de la última semana suaviza las subidas y bajadas diarias.
                <strong>
                  <span className="metrics-key metrics-key-goal" /> Objetivo
                </strong>
                El peso objetivo, como línea discontinua.
              </InfoTip>
            </figcaption>
          </figure>
        </div>
      )}
    </section>
  );
}

function StepsCard({ link, href }: { link: CoachClient; href: string }) {
  const linkId = link.linkId;
  const goal = link.setup?.stepGoal ?? null;
  const query = useClientData<WeekSummary[]>(linkId, 'steps/weekly', true);
  const weeks = (query.data ?? []).filter((w) => w.average != null).slice(-8);
  const latest = weeks.at(-1);
  // Someone who stopped logging has no steps now: weeks-old ones are not today's figure.
  const stale = !!latest && latest.weekStart < shiftWeek(weekDate(), -1);
  // The last eight weeks as they went: one without steps keeps its empty place.
  const bars = latest
    ? Array.from({ length: 8 }, (_, i) => shiftWeek(stale ? weekDate() : latest.weekStart, i - 7))
        .map((weekStart) => ({
          weekStart,
          average: query.data?.find((w) => w.weekStart === weekStart)?.average ?? null,
        }))
        .filter((w, i, all) => all.slice(0, i + 1).some((x) => x.average != null))
    : [];
  const top = Math.max(...weeks.map((w) => w.average ?? 0), 1);
  const typical =
    weeks.length > 1
      ? weeks.slice(0, -1).reduce((sum, w) => sum + (w.average ?? 0), 0) / (weeks.length - 1)
      : null;
  return (
    <section className="card metrics-card">
      <CardHead icon={<Footprints size={17} aria-hidden />} title="Pasos" href={href} />
      <QueryState isLoading={query.isLoading} isError={query.isError} />
      {query.data && !latest && (
        <p className="metrics-empty">
          {query.data.length ? 'Aún sin días completos.' : 'Sin pasos registrados.'}
        </p>
      )}
      {latest && (
        <>
          <p className="metrics-figure">
            <strong>{stale ? '—' : whole.format(latest.average ?? 0)}</strong> al día
          </p>
          <p className="metrics-caption">
            {stale
              ? `Sin pasos desde la semana del ${shortDay(latest.weekStart)}`
              : `Semana del ${shortDay(latest.weekStart)}${typical != null ? ` · antes, ${whole.format(typical)} de media` : ''}`}
          </p>
          <GoalEdit
            link={link}
            field="stepGoal"
            label="Objetivo diario"
            unit="pasos"
            min={1000}
            max={50000}
            shown={
              goal != null
                ? `Objetivo ${whole.format(goal)} al día${stale ? '' : ' · '}${stale ? '' : (latest.average ?? 0) >= goal ? 'cumplido esta semana' : `faltan ${whole.format(goal - (latest.average ?? 0))}`}`
                : 'Sin objetivo de pasos'
            }
          />
          <ol className="metrics-bars" aria-label="Media de pasos al día por semana">
            {bars.map((w, i) => (
              <li
                key={w.weekStart}
                data-current={i === bars.length - 1 || undefined}
                title={`Semana del ${shortDay(w.weekStart)}: ${w.average == null ? 'sin pasos' : `${whole.format(w.average)} pasos/día`}`}
              >
                <i className="metrics-bars-track">
                  <span style={{ height: `${((w.average ?? 0) / top) * 100}%` }}>
                    <b>
                      {w.average == null ? '–' : `${kg.format(Math.round(w.average / 100) / 10)}k`}
                    </b>
                  </span>
                </i>
                <small>{shortDay(w.weekStart)}</small>
              </li>
            ))}
          </ol>
        </>
      )}
    </section>
  );
}

function LoggingCard({ linkId }: { linkId: string }) {
  const query = useClientData<DashboardData>(linkId, 'weights/dashboard', true);
  const d = query.data;
  const days = d?.streakDays ?? [];
  const logged = days.filter((day) => day.hasData).length;
  return (
    <section className="card metrics-card">
      <CardHead icon={<CalendarCheck size={17} aria-hidden />} title="Constancia" />
      <QueryState isLoading={query.isLoading} isError={query.isError} />
      {d && (
        <>
          <p className="metrics-figure">
            <strong>{logged}</strong> de {days.length} días
          </p>
          <p className="metrics-caption">con pesaje en las dos últimas semanas</p>
          <ol className="metrics-days" aria-label="Días con pesaje">
            {days.map((day) => (
              <li
                key={day.date}
                data-on={day.hasData || undefined}
                title={`${format(parseISO(day.date), "EEEE d 'de' MMM", { locale: es })}: ${day.hasData ? 'se pesó' : 'sin pesaje'}`}
              >
                {DAY_LETTERS[parseISO(day.date).getDay()]}
              </li>
            ))}
          </ol>
          <dl className="metrics-facts">
            <div>
              <dt>Racha</dt>
              <dd>
                {d.streak ?? 0} {d.streak === 1 ? 'día' : 'días'}
              </dd>
            </div>
            <div>
              <dt>Registrando</dt>
              <dd>
                {d.weeksActive ?? 0} {d.weeksActive === 1 ? 'semana' : 'semanas'}
              </dd>
            </div>
          </dl>
        </>
      )}
    </section>
  );
}

function PhotosCard({ linkId }: { linkId: string }) {
  const query = useClientData<PhotoList>(linkId, 'progress-photos', true);
  const photos = query.data?.photos ?? [];
  // No photo storage on the server: the client cannot upload any, so there is no card to show.
  if (query.data && query.data.enabled === false) return null;
  return (
    <section className="card metrics-card">
      <CardHead icon={<Camera size={17} aria-hidden />} title="Fotos de progreso" />
      <QueryState isLoading={query.isLoading} isError={query.isError} />
      {query.data && !photos.length && <p className="metrics-empty">Todavía no ha subido fotos.</p>}
      {photos.length > 0 && <PhotoGallery photos={photos} />}
    </section>
  );
}
