import { WeekNav } from './WeekNav';
import { useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { addDays, differenceInCalendarDays, format, parseISO } from 'date-fns';
import { es } from 'date-fns/locale';
import { useClientData, type CoachTargets } from '../../lib/coach/api';
import { useNutritionAdherence, type AdherenceDay } from '../../lib/coach/nutritionAdherence';
import { shiftWeek, weekDate } from '../../lib/coach/weeks';
import type { FoodLog, WeekSummary } from '../../types/api';
import { QueryErrorNotice } from '../QueryErrorNotice';
import { formatNumber } from '../../utils/formatNumber';
import { mealTitle } from '../../utils/mealGroups';
import {
  useProfessionalSettings,
  useSaveProfessionalSettings,
} from '../../lib/coach/professionalSettings';
import { who } from '@/lib/coach/who';
import { isUnavailable } from '@/lib/workout/api';

/** How far back the adherence of the plan is kept in view. */
const WEEKS = 12;
const STATES = {
  on: 'En objetivo',
  off: 'Fuera de objetivo',
  logged: 'Registrado',
  own: 'Objetivo propio',
  today: 'Día en curso',
  empty: 'Sin registro',
  future: 'Pendiente',
} as const;
type DayState = keyof typeof STATES;
const MACROS = [
  { key: 'kcal', label: 'Calorías', unit: 'kcal' },
  { key: 'protein', label: 'Proteína', unit: 'g' },
  { key: 'carbs', label: 'Hidratos', unit: 'g' },
  { key: 'fat', label: 'Grasa', unit: 'g' },
] as const;
const round = (value: number) => formatNumber(value);
/** The margins a coach can pick; 10 % unless they choose another. */
const MARGINS = [5, 10, 15, 20] as const;

/** On target: kcal within the margin and protein no further below it, against that day's plan. */
function onTarget(day: AdherenceDay | undefined, margin: number) {
  if (!day?.target || !day.intake || day.target.kcal <= 0) return false;
  const share = margin / 100;
  return (
    Math.abs(day.intake.kcal - day.target.kcal) <= day.target.kcal * share &&
    day.intake.protein >= day.target.protein * (1 - share)
  );
}
/** Which of the two takes the day off its target, and by how much: the one furthest from it. */
function offBy(day: AdherenceDay | undefined, margin: number) {
  if (!day?.target || !day.intake) return null;
  const gap = (key: 'kcal' | 'protein') =>
    day.target![key] > 0 ? (day.intake![key] / day.target![key] - 1) * 100 : 0;
  const kcal = gap('kcal');
  const protein = gap('protein');
  const kcalOff = Math.abs(kcal) > margin;
  return protein < -margin && (!kcalOff || -protein > Math.abs(kcal))
    ? { protein: true, diff: Math.round(protein) }
    : { protein: false, diff: Math.round(kcal) };
}
/** Food of a meal that no longer exists goes last, not before breakfast. */
const mealOrder = ({ mealIndex }: FoodLog) =>
  mealIndex == null || mealIndex < 0 ? Infinity : mealIndex;
const capital = (text: string) => text.charAt(0).toLocaleUpperCase('es') + text.slice(1);

function sum(logs: FoodLog[]) {
  return logs.reduce(
    (total, log) => ({
      kcal: total.kcal + (Number(log.kcal) || 0),
      protein: total.protein + (Number(log.protein) || 0),
      carbs: total.carbs + (Number(log.carbs) || 0),
      fat: total.fat + (Number(log.fat) || 0),
    }),
    { kcal: 0, protein: 0, carbs: 0, fat: 0 },
  );
}

/** The athlete's food diary, a week at a time: each day against its target, one open by meals. */
export function NutritionDiary({ linkId }: { linkId: string }) {
  const today = format(new Date(), 'yyyy-MM-dd');
  const current = weekDate();
  const [params] = useSearchParams();
  // An alert of a past week opens the diary on it.
  const [week, setWeek] = useState(() => {
    const asked = params.get('semana') ?? '';
    const start = Number.isNaN(Date.parse(asked)) ? current : weekDate(parseISO(asked));
    return start < current && start > shiftWeek(current, -WEEKS) ? start : current;
  });
  const [picked, setPicked] = useState(week === current ? today : week);
  const adherence = useNutritionAdherence(linkId, WEEKS);
  const weekly = useClientData<WeekSummary[]>(linkId, 'nutrition/calories/weekly', true);
  // Before the coach's plan, a day is read against the athlete's own target, labelled as such.
  const ownTargets = useClientData<CoachTargets>(linkId, 'targets', true).data ?? null;
  const own = ownTargets?.kcal ?? null;
  const settings = useProfessionalSettings();
  const saveSettings = useSaveProfessionalSettings();
  const margin = settings.data?.kcalMargin ?? 10;
  const planned = adherence.data?.find((item) => item.weekStart === week);
  const logged = weekly.data?.find((item) => item.weekStart === week);
  const days = Array.from({ length: 7 }, (_, index) => {
    const date = format(addDays(parseISO(week), index), 'yyyy-MM-dd');
    const day = planned?.days.find((item) => item.date === date);
    const future = date > today;
    const kcal = future ? null : (day?.intake?.kcal ?? logged?.days[index] ?? null);
    const state: DayState = future
      ? 'future'
      : kcal === null
        ? 'empty'
        : !day?.target
          ? own
            ? // Before a plan, the athlete's own kcal target is judged with the same margin.
              Math.abs(kcal - own) <= (own * margin) / 100
              ? 'on'
              : date === today
                ? 'today'
                : 'off'
            : 'logged'
          : onTarget(day, margin)
            ? 'on'
            : date === today
              ? 'today'
              : 'off';
    const goal = day?.target?.kcal ?? own;
    // How far from the target, signed, so a bad day reads as too much or too little at a glance.
    const off =
      offBy(day, margin) ??
      (kcal !== null && goal
        ? { protein: false, diff: Math.round(((kcal - goal) / goal) * 100) }
        : null);
    return { date, day, kcal, state, future, off };
  });
  const onTargetDays = days.filter((item) => item.state === 'on').length;
  // Percentages over the closed days only: the day in progress would drag the week down.
  const closed = days.filter((item) => item.date < today && item.day?.target && item.day.intake);
  const pctOf = (key: 'kcal' | 'protein') => {
    const target = closed.reduce((sum, item) => sum + (item.day!.target![key] ?? 0), 0);
    const intake = closed.reduce((sum, item) => sum + (item.day!.intake![key] ?? 0), 0);
    return target > 0 ? Math.round((intake / target) * 100) : null;
  };
  const kcalPct = pctOf('kcal');
  const proteinPct = pctOf('protein');
  const judgedDays = days.filter((item) => item.state === 'on' || item.state === 'off').length;
  const selected = days.find((item) => item.date === picked) ?? days[0];
  // An empty week is a dead end: the last day with food logged is one click away.
  const lastLogged = (weekly.data ?? [])
    .filter((item) => item.weekStart < week && item.weekStart > shiftWeek(current, -WEEKS))
    .flatMap((item) =>
      item.days.flatMap((kcal, index) =>
        kcal == null ? [] : [format(addDays(parseISO(item.weekStart), index), 'yyyy-MM-dd')],
      ),
    )
    .sort()
    .at(-1);
  const emptyWeek = weekly.isSuccess && days.every((item) => item.kcal === null);
  const open = (next: string) => {
    setWeek(next);
    if (next === current) return setPicked(today);
    // Keep the same weekday open, without ever landing on a day still to come.
    const step = differenceInCalendarDays(parseISO(next), parseISO(week));
    const same = format(addDays(parseISO(picked), step), 'yyyy-MM-dd');
    setPicked(same > today ? today : same);
  };

  return (
    <div className="diary">
      <div className="diary-bar">
        <WeekNav week={week} min={shiftWeek(current, 1 - WEEKS)} max={current} onChange={open} />
        <p className="diary-summary">
          {planned && planned.plannedDays > 0
            ? [
                judgedDays > 0
                  ? `${onTargetDays} de ${judgedDays} días registrados en objetivo (±${margin} %)`
                  : !emptyWeek && 'Aún no hay días completos que valorar',
                kcalPct !== null && `kcal ${kcalPct} %`,
                proteinPct !== null && `proteína ${proteinPct} %`,
              ]
                .filter(Boolean)
                .join(' · ')
            : logged?.average
              ? `Media de ${round(logged.average)} kcal al día · sin pauta esta semana`
              : emptyWeek
                ? 'Sin pauta ni registros esta semana'
                : 'Sin pauta · aún no hay días completos'}
        </p>
        {settings.data && planned && planned.plannedDays > 0 && (
          <label className="diary-margin">
            <span>Margen</span>
            <select
              className="form-input"
              value={margin}
              disabled={saveSettings.isPending}
              onChange={(e) =>
                settings.data &&
                saveSettings.mutate({ ...settings.data, kcalMargin: Number(e.target.value) })
              }
            >
              {MARGINS.map((value) => (
                <option key={value} value={value}>
                  ±{value} %
                </option>
              ))}
            </select>
          </label>
        )}
      </div>
      {emptyWeek && lastLogged && (
        <div className="week-empty">
          <p>Sin comidas registradas esta semana.</p>
          <button
            type="button"
            className="btn btn-secondary"
            onClick={() => {
              setWeek(weekDate(parseISO(lastLogged)));
              setPicked(lastLogged);
            }}
          >
            Ver lo último, del {format(parseISO(lastLogged), "d 'de' MMMM", { locale: es })}
          </button>
        </div>
      )}
      <ol className="diary-days">
        {days.map(({ date, day, kcal, state, future, off }) => (
          <li key={date}>
            <button
              type="button"
              className="diary-day"
              data-state={state}
              aria-pressed={date === selected.date}
              aria-label={`${capital(format(parseISO(date), "EEEE d 'de' MMMM", { locale: es }))}: ${
                kcal === null ? STATES[state] : `${round(kcal)} kcal, ${STATES[state]}`
              }`}
              onClick={() => setPicked(date)}
            >
              <span className="diary-day-name">
                {capital(format(parseISO(date), 'EEE', { locale: es }))}
                <b>{format(parseISO(date), 'd')}</b>
                {date === today && <i>Hoy</i>}
              </span>
              <span className="diary-day-kcal">
                {kcal === null ? '—' : round(kcal)}
                {day?.target ? (
                  <small> / {round(day.target.kcal)}</small>
                ) : (
                  own &&
                  !future && <small title={`Objetivo propio del ${who.one}`}> / {round(own)}</small>
                )}
              </span>
              {/* Always a protein line, «P —» when nothing was logged: every state sits at the same height. */}
              <span className="diary-day-protein">
                {day?.intake ? (
                  <>
                    P {round(day.intake.protein)}
                    <small>{day.target && ` / ${round(day.target.protein)}`} g</small>
                  </>
                ) : (
                  <span aria-hidden="true">P —</span>
                )}
              </span>
              <span className="diary-day-state">{STATES[state]}</span>
              <span className="diary-day-note">
                {off && state !== 'on' && state !== 'logged' && state !== 'today' && (
                  <b className="diary-day-diff">
                    {off.protein && 'Proteína '}
                    {off.diff > 0 ? '+' : off.diff < 0 ? '−' : ''}
                    {Math.abs(off.diff)} %
                  </b>
                )}
                {day?.dayType && (
                  <small>{day.dayType === 'TRAINING' ? 'Entreno' : 'Descanso'}</small>
                )}
              </span>
            </button>
          </li>
        ))}
      </ol>
      <DiaryDay
        key={selected.date}
        linkId={linkId}
        date={selected.date}
        day={selected.day}
        own={ownTargets}
      />
    </div>
  );
}

function DiaryDay({
  linkId,
  date,
  day,
  own,
}: {
  linkId: string;
  date: string;
  day?: AdherenceDay;
  own: CoachTargets | null;
}) {
  const future = date > format(new Date(), 'yyyy-MM-dd');
  const query = useClientData<FoodLog[]>(linkId, `nutrition/logs?date=${date}`, !future);
  const logs = query.data ?? [];
  const meals = new Map<string, FoodLog[]>();
  for (const log of logs) {
    const key = log.mealKey ?? JSON.stringify([log.mealIndex, log.mealName]);
    meals.set(key, [...(meals.get(key) ?? []), log]);
  }
  const total = sum(logs);
  // Without a plan that day, against the athlete's own: only the macros they set have a figure.
  const target: Partial<Record<(typeof MACROS)[number]['key'], number | null>> | null =
    day?.target ??
    (own?.kcal
      ? {
          kcal: own.kcal,
          protein: own.customProteinGrams,
          carbs: own.customCarbsGrams,
          fat: own.customFatGrams,
        }
      : null);

  return (
    <section className="diary-detail" aria-label="Día abierto">
      <header className="diary-detail-head">
        <h3>{capital(format(parseISO(date), "EEEE d 'de' MMMM", { locale: es }))}</h3>
        <p>
          {day?.dayType
            ? day.dayType === 'TRAINING'
              ? 'Día de entreno'
              : 'Día de descanso'
            : own?.kcal
              ? 'Sin pauta ese día · sus propios objetivos'
              : 'Sin pauta ese día'}
        </p>
      </header>
      {(logs.length > 0 || target) && (
        <dl className="diary-totals">
          {MACROS.map((macro) => {
            const goal = target?.[macro.key];
            const value = total[macro.key];
            return (
              <div key={macro.key}>
                <dt>{macro.label}</dt>
                <dd>
                  <b>{logs.length ? round(value) : '—'}</b>
                  {goal != null ? ` / ${round(goal)} ${macro.unit}` : ` ${macro.unit}`}
                </dd>
                {goal != null && goal > 0 && (
                  // Each macro in its own colour, as the client sees it; amber once it is past the goal.
                  <span
                    className="diary-meter"
                    data-macro={macro.key}
                    data-over={value > goal * 1.1 || undefined}
                    aria-hidden
                  >
                    <span style={{ width: `${Math.min(100, (value / goal) * 100)}%` }} />
                  </span>
                )}
              </div>
            );
          })}
        </dl>
      )}
      {future ? (
        <p className="diary-empty">Aún no ha llegado ese día.</p>
      ) : query.isError || isUnavailable(query) ? (
        <QueryErrorNotice retry={() => void query.refetch()} pending={query.isFetching} />
      ) : query.isPending ? (
        <p role="status" className="state-loading">
          Cargando comidas…
        </p>
      ) : logs.length === 0 ? (
        <p className="diary-empty">Nada registrado</p>
      ) : (
        <div className="diary-meals">
          {/* In the order of the day's meals, not in the order they were logged. */}
          {[...meals]
            .sort(([, a], [, b]) => mealOrder(a[0]) - mealOrder(b[0]))
            .map(([key, items]) => {
              const subtotal = sum(items);
              return (
                <section key={key} className="diary-meal">
                  <header>
                    <h4>{mealTitle(items[0])}</h4>
                    <p>
                      <b>{round(subtotal.kcal)} kcal</b> · P {round(subtotal.protein)} · H{' '}
                      {round(subtotal.carbs)} · G {round(subtotal.fat)} g
                    </p>
                  </header>
                  <ul>
                    {items.map((log, index) => (
                      <li key={log.id ?? index}>
                        <span>
                          {/* «Comida: Brócoli» under «Comida» says the meal twice. */}
                          {(items[0].mealName && log.product.startsWith(`${items[0].mealName}: `)
                            ? log.product.slice(items[0].mealName.length + 2)
                            : log.product
                          ).replace(/ · [\d.,]+ (g|raci(ón|ones))$/, '')}{' '}
                          {/* One format for the amount, «· 250 g» in grey and never split from its
                              figure; a recipe from the plan says its servings, its «grams» are not real. */}
                          <small className="whitespace-nowrap">
                            ·{' '}
                            {log.product.match(/ · ([\d.,]+ raci(?:ón|ones))$/)?.[1] ??
                              `${round(log.quantity)} g`}
                          </small>
                        </span>
                        <span>{round(log.kcal)} kcal</span>
                      </li>
                    ))}
                  </ul>
                </section>
              );
            })}
        </div>
      )}
    </section>
  );
}
