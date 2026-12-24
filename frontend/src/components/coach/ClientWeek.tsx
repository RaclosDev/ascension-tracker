import { rememberWeek } from '@/lib/coach/openWeek';
import { programTitle } from '@/lib/coach/programTitle';
import { Link } from 'react-router-dom';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { SegmentedControl } from '../ui/segmented-control';
import { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { type CoachClient } from '@/lib/coach/api';
import type { AvoidedExercise } from '@/lib/coach/setup';
import { useAssignedProgram, useClientAssignments } from '@/lib/coach/coachPrograms';
import {
  overlapsWeek,
  programPosition,
  shiftWeek,
  useCoachWeek,
  useProgramWeeks,
  weekDate,
  followsProgram,
  weekFrom,
  withProgram,
  type SavedWeek,
  isLibraryPlan,
} from '@/lib/coach/weeks';
import { useAthleteLinks } from './AthleteShell';
import { useAthleteCalendar } from '@/lib/coach/calendar';
import { AthleteCalendar } from './calendar/AthleteCalendar';
import { WeekReview } from './WeekReview';
import { weekRange } from './WeekNav';
import { WeekEditor } from './WeekEditor';
import { BlockView } from './BlockView';
import { AthleteAvoided, AthleteEffort, AthleteMaxes } from './editor/prescribing';
import { usePowerProfile } from '@/lib/coach/powerlifting';
import { DatePicker } from '@/components/ui/date-picker';
import { useShowsStrength } from '@/lib/coach/terms';
import { isUnavailable } from '@/lib/workout/api';
import { QueryErrorNotice } from '@/components/QueryErrorNotice';

const NONE: AvoidedExercise[] = [];
const NO_MAXES = {};

/** The calendar keeps its place while the plan of the week that was just opened arrives. */
function PendingCalendar({
  link,
  from,
  focus,
  onSelect,
}: {
  link: CoachClient;
  from: string;
  focus: string;
  onSelect: (week: string, day: number | null) => void;
}) {
  const calendar = useAthleteCalendar(link, from, 4);
  return (
    <div className="cal-body">
      <p role="status" className="sr-only">
        Cargando semana…
      </p>
      <AthleteCalendar
        weeks={calendar.weeks}
        focus={focus}
        selected={null}
        loading
        onSelect={onSelect}
      />
    </div>
  );
}

/** Today when the week is the current one; otherwise its first session, or Monday. */
function openingDay(week: SavedWeek) {
  if (week.weekStart === weekDate()) return ((new Date().getDay() + 6) % 7) + 1;
  return Math.min(8, ...week.content.program.days.map((d) => d.dayIndex)) % 8 || 1;
}

const weekOf = (day: string) => weekRange(weekDate(new Date(`${day}T12:00:00`)));

export default function ClientWeek({ link }: { link: CoachClient }) {
  const [params, setParams] = useSearchParams();
  const vista = params.get('vista');
  const { recordHref } = useAthleteLinks(link.linkId);
  const power = usePowerProfile(link.linkId, link.permissions.training);
  // The multi-week block is a strength tool; other coaches plan week by week, but for who competes.
  const strengthCoach = useShowsStrength();
  const strength = strengthCoach || !!power.data?.profile?.enabled;
  const view =
    vista === 'revision' ? 'review' : vista === 'bloque' && strength ? 'block' : 'prepare';
  const maxes = power.data?.profile?.trainingMax ?? NO_MAXES;
  const requested = params.get('semana');
  const selected =
    requested && /^\d{4}-\d{2}-\d{2}$/.test(requested) && !Number.isNaN(Date.parse(requested))
      ? weekDate(new Date(`${requested}T12:00:00`))
      : null;
  // The review mounts the first time it is opened, and then stays to keep its place: hidden from the
  // start, it read its own week of calendar, comments and sessions on every visit to the planning.
  const [reviewOpened, setReviewOpened] = useState(view === 'review');
  if (view === 'review' && !reviewOpened) setReviewOpened(true);
  const [reviewWeek, setReviewWeek] = useState(() =>
    selected && selected <= weekDate() ? selected : weekDate(),
  );
  const [planningWeek, setPlanningWeek] = useState(() =>
    selected && selected <= shiftWeek(weekDate(), 52) ? selected : shiftWeek(weekDate(), 1),
  );
  /** The address always says the week on screen: reloading or sharing it opens the same one. */
  const show = (next: string, week: string, replace = true) =>
    setParams(
      (current) => {
        const updated = new URLSearchParams(current);
        if (next === 'review') updated.set('vista', 'revision');
        else if (next === 'block') updated.set('vista', 'bloque');
        else updated.delete('vista');
        updated.set('semana', week);
        return updated;
      },
      { replace },
    );
  const review = (week: string) => {
    setReviewWeek(week);
    show('review', week);
  };
  /** The same week on both sides; one still to come has nothing done, so the review opens on this one. */
  const setView = (next: string) => {
    if (next === view) return;
    if (next === 'review') return review(planningWeek <= weekDate() ? planningWeek : weekDate());
    const week =
      view === 'review' && (reviewWeek < weekDate() || planningWeek <= weekDate())
        ? reviewWeek
        : planningWeek;
    setPlanningWeek(week);
    if (week !== planningWeek) setDay(undefined);
    show(next, week);
  };
  // The sections of the same athlete come back to the week left open.
  useEffect(() => {
    rememberWeek(link.linkId, planningWeek);
  }, [link.linkId, planningWeek]);
  // Four weeks on screen: the one before the open week, to see where the athlete comes from.
  const [from, setFrom] = useState(() => shiftWeek(planningWeek, -1));
  if (planningWeek < from) setFrom(planningWeek);
  else if (planningWeek > shiftWeek(from, 3)) setFrom(shiftWeek(planningWeek, -3));
  // Undefined until the coach picks or closes a day: the calendar opens on the most useful one.
  const [day, setDay] = useState<number | null>();
  // On a wide screen the open day takes the room and the calendar folds into a strip of days;
  // the coach can go back to the calendar, and it survives changing day or week.
  const [wide, setWide] = useState(
    () => window.matchMedia?.('(min-width: 900px)').matches ?? false,
  );
  // The first week shown on arrival; later weeks open where the coach left the page.
  const [landing, setLanding] = useState(true);
  const pick = (week: string, next: number | null) => {
    if (week > shiftWeek(weekDate(), 52)) return;
    setPlanningWeek(week);
    // In the address too: reloading comes back to the week being written, not to next week's.
    if (week !== planningWeek) show('prepare', week);
    setDay(week === planningWeek || next ? next : undefined);
  };
  const assignments = useClientAssignments(link.linkId);
  const draft = useCoachWeek(link.linkId, planningWeek);
  const previous = useMemo(
    () => (assignments.data ?? []).filter((a) => overlapsWeek(a, shiftWeek(planningWeek, -1))),
    [assignments.data, planningWeek],
  );
  const current = useMemo(
    () =>
      (assignments.data ?? []).filter((a) => a.status !== 'ENDED' && overlapsWeek(a, planningWeek)),
    [assignments.data, planningWeek],
  );
  // A week never prepared by hand opens with what the running program already has for it.
  const covering = assignments.data?.find(
    (a) => a.status !== 'ENDED' && isLibraryPlan(a) && overlapsWeek(a, planningWeek),
  );
  const coveringAt = covering && programPosition(assignments.data ?? [], covering, planningWeek);
  // Publishing replaces only this week; the program picks up again the next Monday.
  const programGoesOn =
    covering && coveringAt && coveringAt.week < coveringAt.weeks
      ? programTitle(covering.programName)
      : undefined;
  // Emptied to start over, it stays empty while it is open: the program does not write itself back in.
  const [startedOver, setStartedOver] = useState<string | null>(null);
  if (startedOver && (startedOver !== planningWeek || view === 'block')) setStartedOver(null);
  const fromProgram =
    draft.data && followsProgram(draft.data) && startedOver !== planningWeek ? covering : undefined;
  const programPlan = useAssignedProgram(link.linkId, fromProgram?.id ?? '');
  const programWeeks = useProgramWeeks(link.linkId);
  const programWeek =
    fromProgram && programPlan.data
      ? {
          name: programTitle(fromProgram.programName),
          ...programPosition(assignments.data ?? [], fromProgram, planningWeek),
        }
      : undefined;
  const saved: SavedWeek | undefined =
    draft.data && programWeek && programPlan.data && fromProgram
      ? withProgram(
          draft.data,
          programWeeks.find(planningWeek)?.program ??
            weekFrom(programPlan.data, fromProgram, planningWeek),
        )
      : draft.data;
  const preparing = view === 'prepare';
  const week = preparing ? planningWeek : reviewWeek;
  const setWeek = preparing
    ? (next: string) => {
        pick(next, null);
        setDay(undefined);
      }
    : review;
  const max = preparing ? shiftWeek(weekDate(), 52) : undefined;
  const openWeek = (target: string) => {
    if (target < weekDate()) {
      setReviewWeek(target);
      show('review', target, false);
    } else {
      setPlanningWeek(target);
      show('prepare', target, false);
    }
  };
  const offline = [assignments, draft, ...(fromProgram ? [programPlan] : [])].some(
    (query) => !query.isError && isUnavailable(query),
  );
  const ready =
    preparing &&
    !assignments.isPending &&
    !draft.isPending &&
    !(fromProgram && programPlan.isPending) &&
    !assignments.isError &&
    !draft.isError;
  const toolbar = (
    <div className="week-toolbar">
      <SegmentedControl
        value={view}
        onChange={setView}
        options={[
          { value: 'prepare', label: 'Semana' },
          ...(strength ? [{ value: 'block', label: 'Bloque' }] : []),
          { value: 'review', label: 'Revisar lo hecho' },
        ]}
      />
      <div className="week-toolbar-picker" hidden={view === 'block'}>
        <button
          type="button"
          className="btn btn-secondary"
          aria-label="Semana anterior"
          onClick={() => setWeek(shiftWeek(week, -1))}
        >
          <ChevronLeft size={16} aria-hidden />
        </button>
        <label hidden={preparing} className="flex flex-col gap-1 min-w-0">
          Semana que revisas
          <DatePicker
            className="form-input min-h-11"
            value={reviewWeek}
            display={weekOf}
            required
            onChange={(value) => {
              if (value) review(weekDate(new Date(`${value}T12:00:00`)));
            }}
          />
        </label>
        <label hidden={!preparing} className="flex flex-col gap-1 min-w-0">
          Semana abierta
          <DatePicker
            className="form-input min-h-11"
            value={planningWeek}
            max={shiftWeek(weekDate(), 52)}
            display={weekOf}
            required
            onChange={(value) => {
              if (value) setWeek(weekDate(new Date(`${value}T12:00:00`)));
            }}
          />
        </label>
        <button
          type="button"
          className="btn btn-secondary"
          aria-label="Semana siguiente"
          disabled={!!max && week >= max}
          onClick={() => setWeek(shiftWeek(week, 1))}
        >
          <ChevronRight size={16} aria-hidden />
        </button>
        <button
          type="button"
          className="btn btn-secondary"
          disabled={week === weekDate()}
          onClick={() => setWeek(weekDate())}
        >
          Hoy
        </button>
      </div>
      {view === 'review' && (
        <Link className="week-toolbar-link" to={recordHref('registro')}>
          Ver su registro
        </Link>
      )}
    </div>
  );
  // Outside the editor the toolbar wears the same bar, so the tabs never move between views.
  const bar = <header className="week-bar">{toolbar}</header>;
  if (view === 'block')
    return (
      <div className="coach-planning-workspace flex flex-col gap-4">
        <AthleteEffort.Provider value={link.setup?.effortMethod ?? null}>
          <BlockView
            link={link}
            lead={bar}
            week={planningWeek}
            onOpenWeek={openWeek}
            maxes={maxes}
            powerlifting={power.data?.profile?.enabled !== false}
          />
        </AthleteEffort.Provider>
      </div>
    );
  return (
    <div className="coach-planning-workspace flex flex-col gap-4">
      {!ready && bar}
      {offline ? (
        <QueryErrorNotice retry={() => undefined} pending />
      ) : assignments.isPending || draft.isPending || (fromProgram && programPlan.isPending) ? (
        <PendingCalendar link={link} from={from} focus={planningWeek} onSelect={pick} />
      ) : assignments.isError || draft.isError ? (
        <p role="alert">
          No se pudo cargar la planificación.{' '}
          <button
            type="button"
            className="btn btn-secondary"
            onClick={() => {
              void assignments.refetch();
              void draft.refetch();
            }}
          >
            Reintentar
          </button>
        </p>
      ) : (
        <div className="min-w-0">
          {reviewOpened && (
            <div hidden={view !== 'review'}>
              <WeekReview link={link} week={reviewWeek} assignments={assignments.data} />
            </div>
          )}
          <div hidden={view !== 'prepare'}>
            <AthleteEffort.Provider value={link.setup?.effortMethod ?? null}>
              <AthleteMaxes.Provider value={maxes}>
                <AthleteAvoided.Provider value={link.notes?.avoidedExercises ?? NONE}>
                  <WeekEditor
                    key={`${link.linkId}:${planningWeek}`}
                    saved={saved!}
                    sources={previous}
                    current={current}
                    programWeek={programWeek}
                    given={!!covering}
                    onStartOver={(over) => setStartedOver(over ? planningWeek : null)}
                    programGoesOn={programGoesOn}
                    canEdit={link.permissions.editTraining && planningWeek >= weekDate()}
                    reload={() => draft.refetch()}
                    lead={toolbar}
                    link={link}
                    from={from}
                    day={day === undefined ? openingDay(saved!) : day}
                    onSelect={pick}
                    wide={wide}
                    onWide={setWide}
                    landing={landing}
                    onLanded={() => setLanding(false)}
                  />
                </AthleteAvoided.Provider>
              </AthleteMaxes.Provider>
            </AthleteEffort.Provider>
          </div>
        </div>
      )}
    </div>
  );
}
