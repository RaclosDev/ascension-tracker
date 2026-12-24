import { WeekNav } from './WeekNav';
import { useSendWeek } from '@/lib/coach/sendWeek';
import { useUndoToast } from './undoToast';
import { useEditHistory } from '@/hooks/use-edit-history';
import { useFittedRow } from '@/hooks/use-fitted-row';
import { putBack, tidySupersets } from '@/lib/coach/superset';
import { programTitle } from '../../lib/coach/programTitle';
import { useEffect, useMemo, useRef, useState, type DragEvent, type ReactNode } from 'react';
import { useQueries, useQueryClient } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import {
  CalendarDays,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  CloudCheck,
  CloudUpload,
  Copy,
  Eye,
  Library,
  Maximize2,
  SlidersHorizontal,
  SquarePen,
  X,
} from 'lucide-react';
import { addDays, format, parseISO } from 'date-fns';
import { useSessionDraft } from '@/hooks/useSessionDraft';
import {
  apiErrorMessage,
  formatCoachDate,
  personName,
  useClientData,
  type CoachClient,
} from '@/lib/coach/api';
import { DELOAD_RULE, deloadProgram } from '@/lib/coach/deload';
import { exerciseUse } from '@/lib/coach/exerciseHistory';
import type { RecentWorkout } from '@/lib/workout/types';
import { useAthleteCalendar } from '@/lib/coach/calendar';
import { confirmAction } from '@/lib/confirmation';
import {
  addDay,
  findDay,
  MAX_EXERCISES_PER_DAY,
  newExercise,
  publishProblems,
  removeDay,
  updateDay,
  assignedProgramQuery,
  useSaveProgram,
  WEEKDAY_LABELS,
  type Program,
  type ProgramAssignment,
  type ProgramDay,
  type ProgramExercise,
  useClientAssignments,
  useEndAssignment,
} from '@/lib/coach/coachPrograms';
import {
  daysAhead,
  sameContent,
  sameForAthlete,
  INTENTS,
  isSavedWeek,
  shiftWeek,
  useProgramWeeks,
  useCoachWeek,
  usePublishWeek,
  weekDate,
  isLibraryPlan,
  weekFrom,
  type SavedWeek,
  type WeekContent,
} from '@/lib/coach/weeks';
import { fetchDone, withDone } from '@/lib/coach/doneWeek';
import {
  renameDays,
  restoreDays,
  sendDay,
  sendExercise,
  firstLines,
  kilosDiff,
  weekDiff,
  weekText,
} from '@/lib/coach/weekBoard';
import { downloadWeekBackup } from '@/lib/coach/weekBackup';
import { BulkPrescription } from './editor/BulkPrescription';
import { LastWeek } from './editor/LastWeek';
import { LibraryInsert } from './editor/LibraryInsert';
import { WeekVolume } from './editor/WeekVolume';
import { AthleteCalendar, longDate } from './calendar/AthleteCalendar';
import { DayFacts } from './calendar/DayFacts';
import { DaySession } from './calendar/DaySession';
import { ExercisePanel } from './calendar/ExercisePanel';
import { WeekGrid } from './calendar/WeekGrid';
import { AthleteHistory, EditedProgram } from './editor/prescribing';
import { ProgramPreview } from './ProgramPreview';
import { Select } from '@/components/ui/select';
import { who } from '@/lib/coach/who';
import { isNetworkError } from '@/lib/queryClient';
import { isUnavailable } from '@/lib/workout/api';
import { QueryErrorNotice } from '@/components/QueryErrorNotice';
import { dropKilos } from '@/lib/coach/prescription';
import { OutdatedLoadsNotice } from './OutdatedLoads';
import { usePrescribing } from './editor/prescribing';

const DRAG_TYPE = 'application/x-ascension-week-item';
const AUTOSAVE_MS = 1500;
/** What the athlete has now is only set against when publishing; any publication makes it old. */
const PLAN_FRESH_MS = 5 * 60_000;
const OFFLINE_RETRY_MS = 10_000;
/** How far back the athlete's sessions are read to know what they train and what they last did. */
const HISTORY_WEEKS = 12;
const PANELS = [
  { id: 'previous', label: 'Copiar de otra semana', short: 'Anterior', icon: null },
  { id: 'library', label: 'Biblioteca', short: 'Biblioteca', icon: Library },
  { id: 'notes', label: 'Notas de la semana', short: 'Notas', icon: SquarePen },
  { id: 'adjust', label: 'Ajustar varias pautas', short: 'Ajustar', icon: SlidersHorizontal },
] as const;
type Panel = (typeof PANELS)[number]['id'];

/** The plans behind the week before, each with its own answer, read as one. */
function usePreviousPlans(linkId: string, sources: ProgramAssignment[]) {
  const answers = useQueries({
    queries: sources.map((plan) => assignedProgramQuery(linkId, plan.id)),
  });
  const plans = answers.map((answer) => answer.data);
  // Same plans, same object: what is worked out from them is not redone on every keystroke.
  const data = useMemo(
    () =>
      plans.length && plans.every((plan) => !!plan)
        ? plans.map((plan, i) => ({ plan: plan!, assignment: sources[i] }))
        : undefined,
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the answers themselves are stable
    [sources, ...plans],
  );
  return {
    data,
    isPending: answers.some((answer) => answer.isPending),
    isFetching: answers.some((answer) => answer.isFetching),
    isError: answers.some((answer) => answer.isError),
    refetch: () => void Promise.all(answers.map((answer) => answer.refetch())),
  };
}

/** A day opened and left as it came: no exercises, no notes, its default name. */
const untouched = (day: ProgramDay) =>
  !day.exercises.length && !day.notes && day.name === `Día ${day.dayIndex}`;

/** The program a published week took the place of, through every time that week was published. */
function cutBy(all: ProgramAssignment[] = [], { assignmentId, weekStart }: SavedWeek) {
  let week = all.find((a) => a.id === assignmentId);
  while (week) {
    const { createdAt, startDate } = week;
    // Given in the same go that ended the other, or programmed for the day the other was left at.
    const over = all.find(
      (a) =>
        a.id !== week?.id &&
        (a.endedAt === createdAt || (a.effectiveUntil === startDate && startDate === weekStart)),
    );
    if (!over || isLibraryPlan(over))
      return over && shiftWeek(weekDate(parseISO(over.startDate)), over.weeks) > startDate
        ? over
        : undefined;
    all = all.filter((a) => a !== week);
    week = over;
  }
}

/** A week that changed hands midweek keeps the days each plan really had. */
function lastWeekOf(
  previous: { plan: Program; assignment: ProgramAssignment }[],
  week: string,
): Program {
  const parts = previous.map(({ plan, assignment }) => weekFrom(plan, assignment, week));
  const days = new Map(parts.flatMap((part) => part.days).map((day) => [day.dayIndex, day]));
  return { ...parts[0], days: [...days.values()].sort((a, b) => a.dayIndex - b.dayIndex) };
}

export function WeekEditor({
  saved,
  sources,
  current,
  canEdit,
  reload,
  lead,
  link,
  from,
  day,
  onSelect,
  wide,
  onWide,
  landing = false,
  onLanded,
  programWeek,
  given = false,
  programGoesOn,
  onStartOver,
}: {
  saved: SavedWeek;
  /** What the athlete had the week before: two plans when one gave way to the other midweek. */
  sources: ProgramAssignment[];
  /** What the athlete has this very week. */
  current: ProgramAssignment[];
  /** The program this week already belongs to, when it opens with that program's sessions. */
  programWeek?: { name: string; week: number; weeks: number };
  /** The assigned program covers this week: the athlete has it even with nothing published by hand. */
  given?: boolean;
  /** The program that carries on the next Monday once this week is published. */
  programGoesOn?: string;
  /** Left with no sessions by hand, or with some again. */
  onStartOver?: (over: boolean) => void;
  canEdit: boolean;
  reload: () => Promise<unknown>;
  /** The week picker: it shares the bar with the saving state and the publish button. */
  lead?: ReactNode;
  link: CoachClient;
  /** First week of the calendar around the one being edited. */
  from: string;
  /** Day of this week open beside the calendar. */
  day: number | null;
  onSelect: (week: string, day: number | null) => void;
  /** The open day takes the screen: the calendar folds to its week and the exercises sit beside. */
  wide: boolean;
  onWide: (wide: boolean) => void;
  /** The first week on arrival: on a phone, the open day is brought into view. */
  landing?: boolean;
  onLanded?: () => void;
}) {
  const stored = useSessionDraft(
    `coach-week:${saved.linkId}:${saved.weekStart}`,
    saved,
    isSavedWeek,
  );
  const draft = {
    ...stored,
    // Written in, it is a draft: the kilos the athlete was given give way to the ones publishing would give.
    // Not while the athlete would find the same, as with a private note.
    setValue: (next: SavedWeek) => {
      const program = dropKilos(next.content.program);
      const { days } = saved.content.program;
      const same =
        sameForAthlete(next.content, saved.content) &&
        JSON.stringify(program.days) === JSON.stringify(dropKilos(saved.content.program).days);
      stored.setValue({
        ...next,
        content: { ...next.content, program: same ? { ...program, days } : program },
      });
    },
  };
  const [preview, setPreview] = useState(false);
  // The week this one was repeating when it was opened, to say so when saving breaks the tie.
  const [followed, setFollowed] = useState({ week: saved.weekStart, from: saved.linkedFrom });
  if (followed.week !== saved.weekStart || (saved.linkedFrom && saved.linkedFrom !== followed.from))
    setFollowed({ week: saved.weekStart, from: saved.linkedFrom });
  // An empty week opens beside the one before it, when that one has something to start from.
  const [chosenPanel, setPanel] = useState<Panel | 'auto' | null>(
    draft.value.content.program.days.length ? null : 'auto',
  );
  const [dropDay, setDropDay] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [conflict, setConflict] = useState(false);
  const [saving, setSaving] = useState(false);
  const [copyingDone, setCopyingDone] = useState(false);
  const [failed, setFailed] = useState(false);
  /** What failed was publishing or withdrawing: trying again has to do it, not only save. */
  const [undone, setUndone] = useState<'publicar' | 'retirar' | null>(null);
  const publishButton = useRef<HTMLButtonElement>(null);
  /** It failed for want of a network, not because the server refused it. */
  const [offline, setOffline] = useState(false);
  const cache = useQueryClient();
  const bar = useFittedRow<HTMLElement>();
  // A one-week program goes on until another one comes: «semana 3 de 1» says nothing.
  const repeats = !!programWeek && programWeek.week > programWeek.weeks;
  const { send: sendWeek, isOurs } = useSendWeek(saved.linkId, saved.weekStart);
  /** A private note on a week left to its template is kept without taking the week from it. */
  const send = (week: SavedWeek) =>
    sendWeek(
      programWeek && sameForAthlete(week.content, saved.content)
        ? { ...week, content: { ...week.content, program: { ...week.content.program, days: [] } } }
        : week,
    );
  const { maxOf } = usePrescribing();
  const publish = usePublishWeek(saved.linkId, saved.weekStart);
  const withdraw = useEndAssignment(saved.linkId);
  const assignments = useClientAssignments(saved.linkId);
  /** From the click to the answer: the question first, and once accepted, on its way. */
  const [publishing, setPublishing] = useState<'asking' | 'sending' | null>(null);
  const library = useSaveProgram();
  const previous = usePreviousPlans(saved.linkId, sources);
  const value = draft.value;
  const program = value.content.program;
  // A save that reached the server but whose answer was lost (a reload in between) is not a conflict.
  const adopted = useMemo(
    () =>
      draft.dirty && value.version !== saved.version && sameContent(value.content, saved.content),
    [draft.dirty, value, saved],
  );
  // Nor is one of ours on which more was written: the next save goes on top of it.
  const behind = !saving && !adopted && value.version !== saved.version;
  const stale = conflict || (behind && !isOurs(saved.content));
  /** What this version has different from the one saved, line by line. */
  const conflictChanges = stale
    ? [
        ...weekDiff(saved.content.program.days, program.days),
        ...(saved.content.intent === value.content.intent
          ? []
          : [
              `Tipo de semana: ${INTENTS[saved.content.intent]} → ${INTENTS[value.content.intent]}`,
            ]),
        ...(
          [
            ['Tu comentario', saved.content.program.notes, program.notes],
            ['Notas privadas', saved.content.privateNotes, value.content.privateNotes],
            ['Qué cambias y por qué', saved.content.decision, value.content.decision],
          ] as const
        )
          .filter(([, theirs, mine]) => (theirs ?? '') !== (mine ?? ''))
          .map(([part]) => `${part}: otro texto`),
      ]
    : [];
  const published = saved.publishedVersion === saved.version && saved.version > 0;
  const locked = publish.isPending || withdraw.isPending || !canEdit || stale;
  const lastWeek = useMemo(
    () => (previous.data ? lastWeekOf(previous.data, shiftWeek(saved.weekStart, -1)) : null),
    [previous.data, saved.weekStart],
  );
  // The coach's own previous week, published or still a draft: a peaking is drafted weeks ahead.
  const priorPlan = useCoachWeek(saved.linkId, shiftWeek(saved.weekStart, -1));
  const priorDraft =
    isSavedWeek(priorPlan.data) && priorPlan.data.content.program.days.length
      ? priorPlan.data
      : null;
  const previousLoading = sources.length > 0 && !previous.data && previous.isFetching;
  const priorIsDraft =
    !!priorDraft &&
    priorDraft.version !== priorDraft.publishedVersion &&
    saved.weekStart > weekDate();
  const priorState =
    priorDraft?.publishedVersion != null
      ? 'con cambios sin publicar'
      : 'que aún es un borrador sin publicar';
  // Days already gone read as the athlete had them, whatever was edited afterwards.
  const priorWeek = useMemo<Program | null>(() => {
    if (!priorDraft) return lastWeek?.days.length ? lastWeek : null;
    if (!lastWeek?.days.length) return priorDraft.content.program;
    const today = format(new Date(), 'yyyy-MM-dd');
    const gone = (day: ProgramDay) =>
      format(addDays(parseISO(priorDraft.weekStart), day.dayIndex - 1), 'yyyy-MM-dd') < today;
    return {
      ...priorDraft.content.program,
      days: [
        ...lastWeek.days.filter(gone),
        ...priorDraft.content.program.days.filter((day) => !gone(day)),
      ].sort((a, b) => a.dayIndex - b.dayIndex),
    };
  }, [priorDraft, lastWeek]);
  // While it is being read its place is already there, or the page would change shape under the coach.
  const panel: Panel | null =
    chosenPanel === 'auto'
      ? priorWeek?.days.length || previousLoading
        ? 'previous'
        : null
      : chosenPanel;
  // The sessions to pick from: the week before, or any earlier one.
  const [picked, setPicked] = useState<string | null>(null);
  const pickFrom = picked ?? shiftWeek(saved.weekStart, -1);
  const isPrior = pickFrom === shiftWeek(saved.weekStart, -1);
  const pickSaved = useCoachWeek(saved.linkId, pickFrom);
  const programWeeks = useProgramWeeks(saved.linkId);
  const pickWeek = isPrior
    ? priorWeek
    : isSavedWeek(pickSaved.data) && pickSaved.data.content.program.days.length
      ? pickSaved.data.content.program
      : (programWeeks.find(pickFrom)?.program ?? null);
  // Once per week: a second click would lighten the already lightened week.
  const [deloadedWeek, setDeloadedWeek] = useState<string | null>(null);

  const undoToast = useUndoToast();
  // What is on screen right now, for work that finishes after later edits.
  const latest = useRef({ value, dirty: draft.dirty });
  const inflight = useRef<Promise<SavedWeek> | null>(null);
  useEffect(() => {
    latest.current = { value, dirty: draft.dirty };
  });
  const clearDraft = draft.clear;
  useEffect(() => {
    if (adopted) clearDraft();
  }, [adopted, clearDraft]);

  const edit = (content: WeekContent) => {
    // The version always comes from the last save: the one on screen may be older after a dialog.
    draft.setValue({ ...latest.current.value, content });
    setError(null);
    setFailed(false);
  };
  /** The week as it was before being lightened: undone, it can be lightened again. */
  const deload = useRef<{ before: Program; after: Program } | null>(null);
  useEditHistory({
    content: value.content,
    version: value.version,
    same: sameContent,
    enabled: !locked && !preview,
    apply: (content) => {
      if (content.program === deload.current?.before) setDeloadedWeek(null);
      if (content.program === deload.current?.after) setDeloadedWeek(saved.weekStart);
      edit(content);
    },
  });
  const editProgram = (next: Program) =>
    edit({ ...value.content, program: renameDays(value.content.program, next) });
  const changeProgram = (change: (p: Program) => Program) => {
    const now = latest.current.value.content;
    edit({ ...now, program: renameDays(now.program, change(now.program)) });
  };
  /** Saves what is on screen; edits made while the request travels stay as the next draft. */
  const persist = async (): Promise<SavedWeek> => {
    while (inflight.current) await inflight.current.catch(() => undefined);
    const { value: sent, dirty } = latest.current;
    if (!dirty && sent.version > 0) return sent;
    setSaving(true);
    onStartOver?.(!sent.content.program.days.length);
    const job = send(sent);
    inflight.current = job;
    try {
      const result = await job;
      const now = latest.current.value;
      if (now === sent) {
        draft.clear();
        latest.current = { value: result, dirty: false };
      } else {
        const next = { ...now, version: result.version };
        draft.setValue(next);
        latest.current = { value: next, dirty: true };
      }
      return result;
    } finally {
      inflight.current = null;
      setSaving(false);
    }
  };
  const fail = (cause: unknown, doing: 'publicar' | 'retirar' | null = null) => {
    setError(apiErrorMessage(cause, `No se pudo ${doing ?? 'guardar'}. Conservamos tus cambios.`));
    setFailed(true);
    setUndone(doing);
    setOffline(isNetworkError(cause));
    if (cause && typeof cause === 'object' && 'response' in cause) {
      const response = cause.response as { status?: number };
      if (response?.status === 409) {
        // The box that asks which version stays says it, and what can be done.
        setError(null);
        setConflict(true);
        void reload().then((read) => {
          // Nothing of theirs here to choose: the one that came in is the one on screen.
          if (latest.current.dirty) return;
          if ((read as { isError?: boolean } | undefined)?.isError) {
            setConflict(false);
            setError(
              'La semana ha cambiado en otra sesión y no se ha podido cargar. Recarga la página.',
            );
            return;
          }
          setConflict(false);
          setFailed(false);
          setError('La semana ha cambiado en otra sesión. Revísala y vuelve a publicar.');
        });
      }
    }
  };
  const copyMenu = useRef<HTMLDetailsElement>(null);
  useEffect(() => {
    const close = (e: Event) => {
      for (const menu of [copyMenu.current]) {
        if (!menu?.open) continue;
        if (e instanceof KeyboardEvent ? e.key === 'Escape' : !menu.contains(e.target as Node)) {
          if (e instanceof KeyboardEvent && menu.contains(document.activeElement))
            menu.querySelector('summary')?.focus();
          menu.open = false;
        }
      }
    };
    document.addEventListener('pointerdown', close);
    document.addEventListener('keydown', close);
    return () => {
      document.removeEventListener('pointerdown', close);
      document.removeEventListener('keydown', close);
    };
  }, []);
  const drawer = useRef<HTMLElement>(null);
  // Wide, the day stays open and the panels become tabs beside it.
  const focused = wide && !!day && !preview;
  // Under the week grid: the exercise open set by set, and whether the exercise picker is out.
  const [openEx, setOpenExercise] = useState<number | 'all' | null>(0);
  /** The one being written in, when more than one is unfolded. */
  const [touched, setTouched] = useState<number | null>(null);
  const setOpenEx: typeof setOpenExercise = (next) => {
    setTouched(null);
    setOpenExercise(next);
  };
  const [adding, setAdding] = useState(false);
  /** A day opened and left with nothing in it goes back to rest, instead of blocking the week. */
  const dropUntouched = (next: number | null) => {
    const left = day && day !== next ? findDay(program, 1, day) : undefined;
    if (locked || !left || !untouched(left)) return;
    const now = latest.current.value;
    draft.setValue({
      ...now,
      content: { ...now.content, program: removeDay(now.content.program, 1, day!) },
    });
  };
  const openDay = (next: number, exercise: number | 'all' | null = 0) => {
    // Picking a day or an exercise takes the screen back from the exercise picker.
    setAdding(false);
    dropUntouched(next);
    setOpenEx(exercise);
    onSelect(saved.weekStart, next);
  };
  // The week's own panels (last week, library, notes) take the panel whole: they are not about a day.
  const view = panel ?? (day ? 'day' : null);
  // An opened panel may land above or below what is on screen: bring it into view and focus it.
  useEffect(() => {
    if (!panel) return;
    if (!focused) drawer.current?.scrollIntoView?.({ block: 'nearest' });
    // Opened by itself with the week, it does not take the focus from where it was.
    if (chosenPanel !== 'auto')
      drawer.current?.querySelector<HTMLButtonElement>('[aria-label="Cerrar panel"]')?.focus({
        preventScroll: true,
      });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only a newly opened panel moves focus
  }, [panel]);
  // On a phone the day sits under the month, three screens down: arriving, go straight to it.
  useEffect(() => {
    if (!landing || !day) return;
    onLanded?.();
    if (focused || window.matchMedia?.('(min-width: 1024px)').matches) return;
    requestAnimationFrame(() => drawer.current?.scrollIntoView?.({ block: 'start' }));
  }, [landing, day, focused, onLanded]);
  const closePanel = () => {
    if (!panel) {
      dropUntouched(null);
      return onSelect(saved.weekStart, null);
    }
    const opener =
      panel && document.querySelector<HTMLButtonElement>(`[data-week-panel="${panel}"]`);
    setPanel(null);
    if (opener) opener.focus();
  };
  const currentPlans = () =>
    Promise.all(
      current.map(async (assignment) =>
        weekFrom(
          await cache.fetchQuery({
            ...assignedProgramQuery(saved.linkId, assignment.id),
            staleTime: PLAN_FRESH_MS,
            // Without a network it fails instead of leaving «Publicar» on hold.
            networkMode: 'always',
          }),
          assignment,
          saved.weekStart,
        ),
      ),
    );
  /** What the athlete will find different from the week they have now, or nothing if it cannot be read. */
  const changesFrom = async (next: Program) => {
    try {
      const plans = await currentPlans();
      const before = daysAhead(
        saved.weekStart,
        plans.flatMap((plan) => plan.days),
      );
      const after = daysAhead(saved.weekStart, next.days);
      return [firstLines(weekDiff(before, after)), ...kilosDiff([{ before, after }], maxOf)]
        .filter(Boolean)
        .join('\n');
    } catch {
      return '';
    }
  };
  const autosave = useRef<() => void>(() => undefined);
  useEffect(() => {
    autosave.current = () => void persist().catch(fail);
  });
  // A session just opened is saved once it has something: left empty it goes, and nothing changed.
  const waiting =
    draft.dirty &&
    canEdit &&
    !stale &&
    !saving &&
    !publish.isPending &&
    !failed &&
    !program.days.some(untouched);
  useEffect(() => {
    if (!waiting) return;
    const timer = window.setTimeout(() => autosave.current(), AUTOSAVE_MS);
    return () => window.clearTimeout(timer);
  }, [waiting, value]);

  // Back on the network, or trying now and then: some come back without a word.
  const retrying = failed && offline && draft.dirty && !stale;
  useEffect(() => {
    if (!retrying) return;
    const again = () => {
      setFailed(false);
      setError(null);
    };
    const timer = window.setTimeout(again, OFFLINE_RETRY_MS);
    window.addEventListener('online', again);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('online', again);
    };
  }, [retrying]);

  const insert = async (days: ProgramDay[]) => {
    if (
      days.some((d) => findDay(program, 1, d.dayIndex)) &&
      !(await confirmAction({
        title: 'Sustituir sesiones',
        description:
          'Se sustituirán solo los días que coinciden con la selección. Los demás días se conservan.',
        confirmLabel: 'Sustituir días',
        destructive: true,
      }))
    )
      return;
    editProgram({
      ...program,
      days: [
        ...program.days.filter((d) => !days.some((n) => n.dayIndex === d.dayIndex)),
        ...days,
      ].sort((a, b) => a.dayIndex - b.dayIndex),
    });
  };
  const priorLabel = formatCoachDate(shiftWeek(saved.weekStart, -1));
  // Already the week before lightened: the button would change nothing.
  const deloaded = useMemo(
    () =>
      !!priorWeek &&
      JSON.stringify(dropKilos(deloadProgram(priorWeek)).days) ===
        JSON.stringify(dropKilos(program).days),
    [priorWeek, program],
  );
  const dayName = (dayIndex: number) => WEEKDAY_LABELS[dayIndex - 1].toLocaleLowerCase('es');
  const dateOf = (dayIndex: number, pattern: string) =>
    format(addDays(parseISO(saved.weekStart), dayIndex - 1), pattern);
  const tooMany = (dayIndex: number) =>
    setError(`El ${dayName(dayIndex)} ya tiene el máximo de ejercicios.`);
  /** Null means the change did not fit in the target day. */
  const apply = (next: Program | null, dayIndex: number) => {
    if (next) editProgram(next);
    else tooMany(dayIndex);
    return !!next;
  };
  /** «Deshacer» of a move: only the days it touched go back, and what was written elsewhere stays. */
  const takeBack = (before: Program, after: Program, days: number[]) => () => {
    const now = latest.current.value;
    const back = restoreDays(now.content.program, before, after, days);
    if (back) draft.setValue({ ...now, content: { ...now.content, program: back } });
    else toast('Ese día ha cambiado después. Usa Ctrl+Z para volver paso a paso.');
  };
  const addExercises = (dayIndex: number, exercises: ProgramExercise[]) => {
    const base = addDay(program, 1, dayIndex);
    const current = findDay(base, 1, dayIndex)?.exercises.length ?? 0;
    if (current + exercises.length > MAX_EXERCISES_PER_DAY) return tooMany(dayIndex);
    editProgram(
      updateDay(base, 1, dayIndex, (day) => {
        return { ...day, exercises: [...day.exercises, ...structuredClone(exercises)] };
      }),
    );
    // What was just added is what gets prescribed next.
    if (dayIndex === day) setOpenEx((open) => (open === 'all' ? open : current));
  };
  const removeExercise = (dayIndex: number, index: number) => {
    const before = findDay(dropKilos(program), 1, dayIndex)?.exercises;
    const removed = before?.[index];
    if (!before || !removed) return;
    if (dayIndex === day)
      setOpenEx((open) =>
        typeof open === 'number' && open >= index ? Math.max(0, open - 1) : open,
      );
    editProgram(
      updateDay(program, 1, dayIndex, (day) => ({
        ...day,
        exercises: tidySupersets(day.exercises.filter((_, i) => i !== index)),
      })),
    );
    const name = removed.exerciseName ?? removed.exerciseId;
    undoToast(`${name}: quitado del ${dayName(dayIndex)}`, () => {
      const now = latest.current.value;
      const base = addDay(now.content.program, 1, dayIndex);
      const restored = updateDay(base, 1, dayIndex, (day) => ({
        ...day,
        exercises: putBack(day.exercises, before, index).slice(0, MAX_EXERCISES_PER_DAY),
      }));
      draft.setValue({
        ...now,
        content: { ...now.content, program: renameDays(now.content.program, restored) },
      });
    });
  };
  const copyLastDay = (dayIndex: number, to: number, week = priorWeek) => {
    const day = week?.days.find((d) => d.dayIndex === dayIndex);
    if (day) void insert([{ ...structuredClone(day), week: 1, dayIndex: to }]);
  };
  // Days accept last week's sessions dragged from the side panel.
  const dropTarget = (dayIndex: number) => ({
    'data-drop': dropDay === dayIndex ? '' : undefined,
    onDragOver: (e: DragEvent) => {
      if (locked || !e.dataTransfer.types.includes(DRAG_TYPE)) return;
      e.preventDefault();
      e.dataTransfer.dropEffect = 'copy';
      setDropDay(dayIndex);
    },
    onDragLeave: (e: DragEvent) => {
      if (!e.currentTarget.contains(e.relatedTarget as Node | null))
        setDropDay((current) => (current === dayIndex ? null : current));
    },
    onDrop: (e: DragEvent) => {
      const data = e.dataTransfer.getData(DRAG_TYPE);
      setDropDay(null);
      if (locked || !data) return;
      e.preventDefault();
      const item = JSON.parse(data) as {
        kind: string;
        dayIndex?: number;
        id?: string;
        name?: string;
      };
      if (item.kind === 'exercise' && item.id)
        addExercises(dayIndex, [newExercise(item.id, item.name ?? item.id)]);
      if (item.kind === 'day' && item.dayIndex) copyLastDay(item.dayIndex, dayIndex, pickWeek);
      if (item.kind === 'move' && item.dayIndex && item.dayIndex !== dayIndex)
        void sendSession(item.dayIndex, dayIndex, true, 'replace');
    },
  });
  /** Copies or moves a whole session to another day, from its menu or by dragging it on the calendar. */
  async function sendSession(
    origin: number,
    to: number,
    move: boolean,
    clash: 'replace' | 'merge',
  ) {
    const before = program;
    const sent = findDay(program, 1, origin);
    const lost = findDay(program, 1, to);
    if (
      clash === 'replace' &&
      lost?.exercises.length &&
      !(await confirmAction({
        title: `Sustituir la sesión del ${dayName(to)}`,
        description: `Se perderá «${lost.name || 'Sesión'}» con ${lost.exercises.length} ${lost.exercises.length === 1 ? 'ejercicio' : 'ejercicios'} y en su lugar quedará «${sent?.name || 'Sesión'}».`,
        confirmLabel: 'Sustituir sesión',
        destructive: true,
      }))
    )
      return;
    const next = sendDay(program, origin, to, move, clash);
    if (!apply(next, to) || !next) return;
    undoToast(
      `${sent?.name || 'Sesión'}: ${move ? 'movida' : 'copiada'} al ${dayName(to)}`,
      takeBack(before, next, move ? [origin, to] : [to]),
    );
  }
  const calendar = useAthleteCalendar(link, from, 4, { weekStart: saved.weekStart, program });
  const session = day ? findDay(program, 1, day) : undefined;
  const since = parseISO(shiftWeek(weekDate(), -HISTORY_WEEKS)).getTime();
  const recent = useClientData<RecentWorkout[]>(
    link.linkId,
    `workouts/recent?since=${since}`,
    link.permissions.training,
  );
  const workouts = useMemo(
    () => [...(recent.data ?? [])].sort((a, b) => b.startedAt - a.startedAt),
    [recent.data],
  );
  // A day already gone is set against what was logged by then, not against today's latest session.
  const gone = !!day && dateOf(day, 'yyyy-MM-dd') < format(new Date(), 'yyyy-MM-dd');
  const until = gone ? addDays(parseISO(saved.weekStart), day).getTime() : null;
  const history = useMemo(
    () => exerciseUse(until ? workouts.filter((w) => w.startedAt < until) : workouts),
    [workouts, until],
  );
  const openWeek = calendar.weeks.find((week) => week.weekStart === saved.weekStart);
  /** Opens the session wide with the cursor ready to look for an exercise. */
  const search = () => {
    onWide(true);
    setPanel(null);
    setAdding(true);
    setTimeout(
      () =>
        drawer.current
          ?.querySelector<HTMLInputElement>('.ex-panel input[aria-label^="Buscar ejercicio"]')
          ?.focus(),
      50,
    );
  };
  const facts = day ? openWeek?.days[day - 1] : undefined;
  const heading = day ? longDate(dateOf(day, 'yyyy-MM-dd')) : '';
  const title =
    view === 'day'
      ? heading.charAt(0).toUpperCase() + heading.slice(1)
      : (PANELS.find((option) => option.id === panel)?.label ?? '');
  // Leaving the week before the autosave fires would show the old plan on the calendar.
  const leave = useRef<() => void>(() => undefined);
  useEffect(() => {
    leave.current = () => {
      if (waiting && !inflight.current)
        void send(latest.current.value).catch((cause: unknown) => {
          if (isNetworkError(cause))
            toast.error('Sin conexión: la semana se queda guardada en este equipo.');
        });
    };
  });
  useEffect(() => () => leave.current(), []);
  const sets = program.days.flatMap((day) => day.exercises).reduce((n, e) => n + e.sets, 0);
  const status = saving
    ? 'Guardando…'
    : saved.weekStart < weekDate()
      ? 'Solo lectura'
      : failed
        ? `No se pudo ${undone ?? 'guardar'}`
        : draft.dirty
          ? 'Cambios sin guardar'
          : published
            ? 'Publicada'
            : programWeek
              ? repeats
                ? 'Se repite cada semana'
                : `Semana ${programWeek.week} de ${programWeek.weeks} del programa`
              : saved.version > 0 && (given || saved.publishedVersion != null)
                ? 'Sin publicar'
                : saved.version > 0
                  ? 'Borrador'
                  : 'Semana sin preparar';
  // The status is kept short so it is never cut; the whole sentence is in its tooltip.
  const statusTitle =
    saved.weekStart < weekDate()
      ? 'Semana pasada: solo lectura'
      : programWeek && !draft.dirty && !saving
        ? `${repeats ? 'Es la' : `Semana ${programWeek.week} de ${programWeek.weeks}`} de «${programWeek.name}»${repeats ? ', que se repite' : ''}. Tu ${who.one} ya la tiene. Si la cambias, solo cambia esta semana.`
        : published
          ? `Semana publicada: el ${who.one} la ve tal como está`
          : saved.version > 0 && !draft.dirty && !saving
            ? given || saved.publishedVersion != null
              ? `El ${who.one} sigue viendo la versión anterior hasta que publiques los cambios`
              : `Guardada como borrador: el ${who.one} no la ve hasta que la publiques`
            : status;
  const untouchedForAthlete = useMemo(
    () => sameForAthlete(value.content, saved.content),
    [value.content, saved.content],
  );
  const settled = (!draft.dirty && !saving) || (!failed && !stale && untouchedForAthlete);
  // Nothing new for the athlete: the button steps back so "publish" is only loud when it does something.
  const upToDate = published && settled;
  // The week the assigned block already gives them, untouched: they have it without publishing.
  const fromBlock = !!programWeek && settled && program.days.length > 0;
  const nothingToPublish = program.days.length === 0 && saved.publishedVersion == null;
  /** Emptied after being published: what is left to do is to take it back from the athlete. */
  const withdrawing =
    !!saved.assignmentId && saved.publishedVersion != null && program.days.every(untouched);
  /** The program this week was published over: without the week, it covers these days again. */
  const uncovered = sources.find(
    (a) =>
      a.status !== 'ENDED' &&
      isLibraryPlan(a) &&
      a.effectiveUntil === saved.weekStart &&
      // One of a single week goes on; any other covers only the ones it has.
      (a.weeks === 1 || shiftWeek(weekDate(parseISO(a.startDate)), a.weeks) > saved.weekStart),
  );
  /** The program the week under way was published over: the days it had left do not come back. */
  const cut = saved.weekStart === weekDate() ? cutBy(assignments.data, saved) : undefined;
  /** The weeks it had after this one, given again when this one was published. */
  const goesOn =
    cut &&
    assignments.data?.some(
      (a) =>
        a.status !== 'ENDED' &&
        a.sourceProgramId === cut.sourceProgramId &&
        a.startDate === shiftWeek(saved.weekStart, 1),
    );
  const withdrawWeek = async () => {
    if (program.days.length) editProgram({ ...program, days: [] });
    if (
      !(await confirmAction({
        title: 'Retirar semana',
        description: `El ${who.one} deja de ver esta semana${uncovered ? ` y vuelve a tener la de «${programTitle(uncovered.programName)}»` : ''}.${cut ? ` La de «${programTitle(cut.programName)}» no vuelve en los días que quedan${goesOn ? ': sigue el lunes' : ''}.` : ''} Lo que ya ha entrenado se conserva.`,
        confirmLabel: 'Retirar semana',
        destructive: true,
      }))
    )
      return;
    setPublishing('sending');
    try {
      const stored = await persist();
      if (stored.assignmentId) await withdraw.mutateAsync(stored.assignmentId);
      // What the athlete has now is the program again, if there is one under it.
      onStartOver?.(false);
      setPanel(null);
      toast.success('Semana retirada');
    } catch (cause) {
      fail(cause, 'retirar');
    } finally {
      setPublishing(null);
    }
  };
  const panelTabs = (
    // In the bar they are three icons next to the week they support.
    <div className="week-quick" role="group" aria-label="Paneles de apoyo">
      {PANELS.map(
        (option) =>
          option.icon && (
            <button
              key={option.id}
              type="button"
              data-week-panel={option.id}
              aria-label={option.label}
              title={option.label}
              data-short={option.short}
              aria-pressed={panel === option.id}
              // Beside the athlete's view they have nothing to act on, but they keep their place.
              disabled={preview}
              onClick={() => setPanel(panel === option.id ? null : option.id)}
            >
              <option.icon size={18} aria-hidden />
            </button>
          ),
      )}
    </div>
  );
  const panelBodies = (
    <fieldset disabled={locked} className="cal-fieldset" hidden={!panel}>
      <div hidden={panel !== 'previous'} className="week-panel-body">
        <div className="week-pick">
          <WeekNav
            label="Semana de la que copiar"
            week={pickFrom}
            max={shiftWeek(saved.weekStart, -1)}
            onChange={setPicked}
          />
          {!!pickWeek?.days.length && (
            <button
              type="button"
              className={program.days.length ? 'btn btn-secondary' : 'btn btn-primary'}
              disabled={locked}
              data-tour="copy-all"
              onClick={() => void insert(structuredClone(pickWeek.days)).then(() => setPanel(null))}
            >
              Copiar entera
            </button>
          )}
        </div>
        {pickWeek?.days.length ? (
          <LastWeek
            week={pickWeek}
            dragType={DRAG_TYPE}
            disabled={locked}
            onCopy={(day) => copyLastDay(day.dayIndex, day.dayIndex, pickWeek)}
          />
        ) : !pickSaved.isError && isUnavailable(pickSaved) ? (
          <QueryErrorNotice retry={() => void pickSaved.refetch()} pending />
        ) : pickSaved.isPending || programWeeks.loading || (isPrior && previousLoading) ? (
          <p role="status" className="state-loading">
            Cargando…
          </p>
        ) : (
          <p className="week-panel-hint">Sin sesiones esa semana.</p>
        )}
      </div>
      <div hidden={panel !== 'library'} className="week-panel-body">
        <LibraryInsert onInsert={(days) => void insert(days)} onAddExercises={addExercises} />
      </div>
      <div hidden={panel !== 'notes'} className="week-panel-body">
        <div className="week-notes">
          <div>
            <label className="flex flex-col gap-1 min-w-0">
              Nombre
              <input
                className="form-input min-h-11"
                maxLength={120}
                value={programTitle(program.name)}
                onChange={(e) => editProgram({ ...program, name: e.target.value })}
              />
            </label>
            <label data-tour="week-comment" className="flex flex-col gap-1 min-w-0">
              Comentario para el {who.one}
              <textarea
                className="form-input min-h-11"
                maxLength={2000}
                rows={2}
                value={program.notes ?? ''}
                onChange={(e) => editProgram({ ...program, notes: e.target.value || null })}
                placeholder="Por ejemplo: semana de descarga; prioriza técnica y recuperación."
              />
            </label>
          </div>
          <div>
            <label className="flex flex-col gap-1 min-w-0">
              Qué cambias y por qué · solo tú
              <textarea
                className="form-input min-h-11"
                maxLength={2000}
                rows={2}
                value={value.content.decision}
                onChange={(e) => edit({ ...value.content, decision: e.target.value })}
              />
            </label>
            <label data-tour="week-private" className="flex flex-col gap-1 min-w-0">
              Notas privadas · solo tú
              <textarea
                aria-label="Notas privadas del entrenador"
                className="form-input min-h-11"
                rows={2}
                maxLength={4000}
                value={value.content.privateNotes}
                onChange={(e) => edit({ ...value.content, privateNotes: e.target.value })}
              />
            </label>
          </div>
        </div>
      </div>
      <div hidden={panel !== 'adjust'} className="week-panel-body">
        <BulkPrescription program={program} onChange={editProgram} />
      </div>
    </fieldset>
  );
  const previewButton = (
    <button
      type="button"
      className="btn btn-secondary"
      disabled={locked}
      data-tour="student-preview"
      data-short="Vista"
      aria-pressed={preview}
      title={preview ? 'Volver al editor' : `Vista del ${who.one}`}
      onClick={() => setPreview(!preview)}
    >
      <Eye size={15} aria-hidden />
      <span className="week-tool-label">
        {preview ? 'Volver al editor' : `Vista del ${who.one}`}
      </span>
    </button>
  );
  const tools = (
    <div className="week-tools">
      <div className="week-tools-group">
        <details className="week-menu" data-tour="copy-menu" ref={copyMenu}>
          <summary className="btn btn-secondary" title="Copiar" data-short="Copiar">
            <Copy size={15} aria-hidden /> <span className="week-tool-label">Copiar</span>
            <ChevronDown size={14} aria-hidden />
          </summary>
          <div
            className="week-menu-items"
            onClick={(e) => {
              if ((e.target as HTMLElement).closest('button')) copyMenu.current!.open = false;
            }}
          >
            <button
              type="button"
              data-tour="copy-week"
              disabled={locked || previousLoading || (!priorDraft && !previous.data)}
              title={
                !locked && !priorDraft && !previous.data && !previousLoading
                  ? 'No hay una semana anterior de la que partir'
                  : undefined
              }
              onClick={async () => {
                if (!priorWeek) {
                  if (lastWeek)
                    setError('El bloque anterior no contiene sesiones para esa semana.');
                  return;
                }
                if (
                  program.days.length &&
                  !(await confirmAction({
                    title: 'Copiar semana anterior',
                    description: `Se sustituirán los días y notas públicas del borrador por la semana del ${priorLabel}${priorIsDraft ? `, ${priorState}` : ''}. Tus notas y «Qué cambias y por qué» se conservan.`,
                    confirmLabel: 'Copiar semana',
                    destructive: true,
                  }))
                )
                  return;
                editProgram({ ...structuredClone(priorWeek), name: program.name });
                if (priorIsDraft) toast(`Copiada la semana del ${priorLabel}, ${priorState}`);
                if (panel === 'previous') setPanel(null);
              }}
            >
              Copiar semana anterior
            </button>
            <button
              type="button"
              title={
                !locked && !lastWeek?.days.length
                  ? 'No hay una semana anterior publicada de la que partir'
                  : `Copia la semana anterior con las cargas y repeticiones que el ${who.one} registró`
              }
              disabled={locked || !lastWeek?.days.length || copyingDone}
              onClick={async () => {
                if (!lastWeek) return;
                if (
                  program.days.length &&
                  !(await confirmAction({
                    title: 'Copiar lo registrado',
                    description: `Se sustituirán los días del borrador por la semana anterior, con las cargas y repeticiones que el ${who.one} registró. Tus notas y «Qué cambias y por qué» se conservan.`,
                    confirmLabel: 'Copiar lo registrado',
                    destructive: true,
                  }))
                )
                  return;
                setCopyingDone(true);
                try {
                  const done = (
                    await Promise.all(
                      sources.map((plan) =>
                        fetchDone(saved.linkId, plan.id, shiftWeek(saved.weekStart, -1)),
                      ),
                    )
                  ).flat();
                  const next = withDone(structuredClone(lastWeek), done);
                  if (!next.changed) {
                    setError(
                      `El ${who.one} no registró ningún ejercicio de la semana anterior. Usa «Copiar semana anterior» para partir de lo pautado.`,
                    );
                    return;
                  }
                  editProgram({ ...next.program, name: program.name });
                  toast.success(
                    `Copiado lo que hizo en ${next.changed} ${next.changed === 1 ? 'ejercicio' : 'ejercicios'}; el resto queda como estaba pautado`,
                  );
                } catch (e) {
                  setError(
                    apiErrorMessage(e, 'No se pudieron cargar los entrenamientos registrados'),
                  );
                } finally {
                  setCopyingDone(false);
                }
              }}
            >
              {copyingDone ? 'Copiando…' : 'Copiar lo registrado'}
            </button>
            <button type="button" disabled={locked} onClick={() => setPanel('previous')}>
              Elegir sesiones…
            </button>
            <button
              type="button"
              disabled={!program.days.length}
              title={
                program.days.length
                  ? 'Copia la semana como texto para pegarla en un mensaje'
                  : 'Añade alguna sesión para poder copiarla'
              }
              onClick={() =>
                void navigator.clipboard
                  .writeText(weekText(program, saved.weekStart))
                  .then(() => toast.success('Semana copiada como texto'))
                  .catch(() => toast.error('No se pudo copiar. Revisa los permisos del navegador.'))
              }
            >
              Copiar como texto
            </button>
            {program.days.length > 0 && <hr />}
            {program.days.length > 0 && (
              <button
                type="button"
                disabled={locked}
                onClick={async () => {
                  if (
                    await confirmAction({
                      title: 'Empezar de cero',
                      description: `Se quitarán los días del borrador. Los registros del ${who.one} se conservan.`,
                      confirmLabel: 'Vaciar días',
                      destructive: true,
                    })
                  )
                    editProgram({ ...program, days: [] });
                }}
              >
                Empezar de cero
              </button>
            )}
          </div>
        </details>
        {previewButton}
        {
          // A switch like the eye: lit while the month is up, and the way back to the week.
          <button
            type="button"
            className="btn btn-secondary"
            title={focused ? 'Ver el mes' : 'Volver a la semana'}
            data-short="Mes"
            aria-pressed={!focused && !preview}
            disabled={preview}
            onClick={() => {
              if (focused) {
                onWide(false);
                // Narrow, the open day would land on top of the month just asked for.
                if (!window.matchMedia?.('(min-width: 1100px)').matches)
                  onSelect(saved.weekStart, null);
                return;
              }
              if (!day) onSelect(saved.weekStart, 1);
              setPanel(null);
              onWide(true);
            }}
          >
            <CalendarDays size={15} aria-hidden />{' '}
            <span className="week-tool-label">{focused ? 'Ver el mes' : 'Volver a la semana'}</span>
          </button>
        }
      </div>
    </div>
  );
  const gridOpen = !!(focused && openWeek && day);
  const context = (
    <div className="week-context">
      <WeekVolume
        program={program}
        last={priorWeek}
        deload={
          value.content.intent === 'DELOAD'
            ? 'this'
            : priorDraft?.content.intent === 'DELOAD'
              ? 'last'
              : null
        }
      />
      <label className="week-intent" data-tour="week-intent">
        Tipo de semana
        <Select
          className="week-intent-select"
          disabled={locked || preview}
          value={value.content.intent}
          onChange={(e) =>
            edit({ ...value.content, intent: e.target.value as WeekContent['intent'] })
          }
        >
          {Object.entries(INTENTS).map(([id, label]) => (
            <option key={id} value={id}>
              {label}
            </option>
          ))}
        </Select>
      </label>
      {/* Marking a deload changes nothing by itself: lightening the sessions is one click. */}
      {/* From the week before, so a second click gives the same week and never a lighter one. */}
      {value.content.intent === 'DELOAD' &&
        (priorWeek || program.days.length > 0) &&
        !locked &&
        !deloaded &&
        deloadedWeek !== saved.weekStart && (
          <button
            type="button"
            className="btn btn-secondary week-deload"
            title={
              priorWeek
                ? `La semana del ${priorLabel} con ${DELOAD_RULE}`
                : `Aplica a cada ejercicio: ${DELOAD_RULE}`
            }
            onClick={async () => {
              if (
                priorWeek &&
                program.days.length &&
                !(await confirmAction({
                  title: 'Descarga desde la semana anterior',
                  description: `Los días de esta semana se sustituyen por los de la semana del ${priorLabel}${priorIsDraft ? `, ${priorState},` : ''} con ${DELOAD_RULE}. Tus notas y «Qué cambias y por qué» se conservan.`,
                  confirmLabel: 'Aplicar descarga',
                }))
              )
                return;
              const lighter = dropKilos(
                renameDays(program, {
                  ...deloadProgram(structuredClone(priorWeek ?? program)),
                  name: program.name,
                }),
              );
              edit({ ...value.content, program: lighter });
              if (!priorWeek) {
                deload.current = { before: program, after: lighter };
                setDeloadedWeek(saved.weekStart);
              }
              toast.success(`Descarga aplicada: ${DELOAD_RULE}`);
            }}
          >
            {priorWeek ? 'Descarga desde la semana anterior' : 'Aligerar como descarga'}
          </button>
        )}
      {value.content.decision && (
        <p className="week-decision" title={value.content.decision}>
          <b>
            Tu nota de la semana
            {upToDate || fromBlock || saved.weekStart < weekDate() ? '' : ' (sin publicar)'}:
          </b>{' '}
          {value.content.decision}
        </p>
      )}
    </div>
  );
  return (
    <section
      className="week-editor min-w-0"
      aria-label="Preparar semana"
      data-readonly={saved.weekStart < weekDate() ? '' : undefined}
    >
      <header className="week-bar" ref={bar}>
        {lead}
        <div className="week-bar-info">
          <h2 className="sr-only">
            Preparación · {formatCoachDate(saved.weekStart)} –{' '}
            {formatCoachDate(format(addDays(parseISO(saved.weekStart), 6), 'yyyy-MM-dd'))}
          </h2>
          <div className="week-bar-meta">
            {/* «Publicada» is already the button beside it: the line only speaks when it adds something. */}
            <p
              role="status"
              title={statusTitle}
              data-dirty={draft.dirty || saving ? '' : undefined}
              className={upToDate && canEdit ? 'sr-only' : undefined}
            >
              {saved.version > 0 && !draft.dirty && !saving && !failed && !upToDate && (
                <Check className="week-saved" size={13} aria-label="Guardado" />
              )}
              {status}
            </p>
            {failed && !stale && (
              <button
                type="button"
                className="week-bar-retry"
                onClick={() => {
                  setFailed(false);
                  setError(null);
                  if (undone) publishButton.current?.click();
                  else void persist().catch(fail);
                }}
              >
                Reintentar
              </button>
            )}
          </div>
        </div>
        {canEdit && (
          <span className="week-bar-publish" data-tour="week-publish">
            {!failed &&
              (saving || draft.dirty || (!upToDate && !fromBlock && saved.version > 0)) && (
                <span
                  className="week-save"
                  data-saving={saving || draft.dirty ? '' : undefined}
                  title={saving || draft.dirty ? 'Guardando…' : statusTitle}
                  aria-hidden
                >
                  {saving || draft.dirty ? <CloudUpload size={17} /> : <CloudCheck size={17} />}
                  <small>{saving || draft.dirty ? 'Guardando…' : 'Guardado'}</small>
                </span>
              )}
            <button
              ref={publishButton}
              type="button"
              className={
                upToDate || fromBlock ? 'btn btn-secondary week-published' : 'btn btn-primary'
              }
              disabled={
                // While it asks it stays on, or the focus would have nowhere to come back to.
                publishing === 'sending' ||
                publish.isPending ||
                stale ||
                upToDate ||
                fromBlock ||
                nothingToPublish
              }
              title={
                fromBlock
                  ? statusTitle
                  : nothingToPublish
                    ? 'Añade al menos una sesión para poder publicar'
                    : undefined
              }
              onPointerEnter={() => void currentPlans().catch(() => undefined)}
              onClick={async () => {
                if (publishing) return;
                if (withdrawing) return withdrawWeek();
                // A day opened by mistake and never written in is a rest day, not a problem.
                const days = program.days.filter((d) => !untouched(d));
                const toPublish = days.length ? { ...program, days } : program;
                const problems = publishProblems(toPublish);
                if (problems.length) {
                  setError(problems[0]);
                  const empty = toPublish.days.find((d) => !d.exercises.length);
                  if (empty) openDay(empty.dayIndex);
                  return;
                }
                if (toPublish.days.length !== program.days.length) {
                  setAdding(false);
                  editProgram(toPublish);
                }
                setPublishing('asking');
                const sessions = toPublish.days.length;
                const again = given || saved.publishedVersion != null;
                const changes = again ? await changesFrom(toPublish) : '';
                const start =
                  saved.weekStart > format(new Date(), 'yyyy-MM-dd')
                    ? saved.weekStart
                    : format(new Date(), 'yyyy-MM-dd');
                if (
                  !(await confirmAction({
                    title: again ? 'Publicar cambios' : 'Publicar semana',
                    description:
                      (changes ||
                        `El ${who.one} verá ${sessions} ${sessions === 1 ? 'sesión' : 'sesiones'} (${sets} series)${program.notes?.trim() ? ' y tu comentario' : ''} desde el ${formatCoachDate(start)}.`) +
                      (programGoesOn
                        ? `${changes ? '\n\n' : ' '}Solo esta semana: «${programGoesOn}» sigue el lunes siguiente.`
                        : again && !changes
                          ? ' Sustituye lo que tenía pautado esa semana.'
                          : ''),
                    confirmLabel: again ? 'Publicar cambios' : 'Publicar semana',
                    enterAccepts: true,
                  }))
                )
                  return setPublishing(null);
                setPublishing('sending');
                try {
                  const stored = await persist();
                  await publish.mutateAsync(stored.version);
                  toast.success('Semana publicada');
                } catch (cause) {
                  fail(cause, 'publicar');
                } finally {
                  setPublishing(null);
                }
              }}
            >
              {publishing === 'sending' || publish.isPending ? (
                withdrawing ? (
                  'Retirando…'
                ) : (
                  'Publicando…'
                )
              ) : upToDate ? (
                <>
                  <Check size={16} aria-hidden /> Publicada
                </>
              ) : fromBlock ? (
                <>
                  <Check size={16} aria-hidden /> Publicada
                </>
              ) : withdrawing ? (
                'Retirar semana'
              ) : given || saved.publishedVersion != null ? (
                'Publicar cambios'
              ) : (
                'Publicar semana'
              )}
            </button>
          </span>
        )}
        {panelTabs}
        <div className="week-icons">{tools}</div>
      </header>
      {error && (
        <p role="alert" className="week-alert">
          {error}
        </p>
      )}
      {saved.linkedFrom ? (
        <p className="week-linked">
          {draft.dirty
            ? `Si estos cambios tocan las sesiones, al guardarlos esta semana dejará de seguir a la del ${formatCoachDate(saved.linkedFrom)}. El tipo de semana y las notas no cuentan.`
            : `Esta semana repite la del ${formatCoachDate(saved.linkedFrom)} y cambia con ella. Si editas sus sesiones aquí, deja de seguirla.`}
        </p>
      ) : (
        followed.from && (
          <p className="week-linked" role="status">
            Esta semana ya no sigue a la del {formatCoachDate(followed.from)}: ahora tiene sus
            propias sesiones. Para enlazarla otra vez, repite aquella semana desde Bloque.
          </p>
        )
      )}
      {(upToDate || fromBlock) && (
        <OutdatedLoadsNotice linkId={saved.linkId} weeks={[saved.weekStart]} canEdit={canEdit} />
      )}
      {previous.isError && (
        <p role="alert">
          No se pudo cargar la semana anterior.{' '}
          <button type="button" onClick={previous.refetch}>
            Reintentar
          </button>
        </p>
      )}
      {conflict && !behind && draft.dirty && (
        <p role="alert" className="week-alert">
          No se ha podido cargar la otra versión.{' '}
          <button type="button" onClick={() => void reload()}>
            Reintentar
          </button>
        </p>
      )}
      {stale && (
        <div className="week-conflict" role="alert">
          <div className="week-conflict-main">
            <p>Esta semana cambió en otra sesión. Lo tuyo sigue aquí: elige con cuál te quedas.</p>
            <button
              type="button"
              className="btn btn-secondary"
              // Until the other version is in there is nothing to weigh it against.
              disabled={!behind}
              onClick={async () => {
                if (
                  await confirmAction({
                    title: 'Quedarme con lo mío',
                    description: `Tu versión sustituye a la guardada.${conflictChanges.length ? ` Cambia:\n\n${firstLines(conflictChanges)}\n\n` : ' '}No se publica nada.`,
                    confirmLabel: 'Quedarme con lo mío',
                    destructive: true,
                  })
                ) {
                  // On top of the version just compared: if it changed again, the server says so.
                  draft.setValue({ ...latest.current.value, version: saved.version });
                  setConflict(false);
                  setFailed(false);
                  setError(null);
                }
              }}
            >
              Quedarme con lo mío
            </button>
            <button
              type="button"
              className="btn btn-primary"
              onClick={async () => {
                if (
                  await confirmAction({
                    title: 'Cargar versión guardada',
                    description:
                      'Se descartarán los cambios locales de esta semana, incluidas las notas privadas. Conserva antes cualquier información que necesites.',
                    confirmLabel: 'Cargar versión',
                    destructive: true,
                  })
                ) {
                  draft.clear();
                  setConflict(false);
                  setFailed(false);
                  setError(null);
                }
              }}
            >
              Cargar versión guardada
            </button>
          </div>
          <details>
            <summary>Comparar</summary>
            <div className="week-conflict-more">
              <p className="whitespace-pre-line">
                {conflictChanges.length
                  ? `De la guardada a la tuya:\n${conflictChanges.join('\n')}`
                  : 'Las dos versiones son iguales.'}
              </p>
              <p>Esta es la guardada:</p>
              <ProgramPreview program={saved.content.program} />
              <p>Notas privadas: {saved.content.privateNotes || 'Sin notas'}</p>
              <p>Decisión: {saved.content.decision || 'Sin decisión'}</p>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={() => downloadWeekBackup(value, saved)}
                >
                  Descargar ambas versiones completas (JSON)
                </button>
                <button
                  type="button"
                  className="btn btn-secondary"
                  disabled={library.isPending}
                  onClick={() =>
                    library.mutate(
                      {
                        ...dropKilos(program),
                        id: null,
                        updatedAt: null,
                        name: `${program.name.slice(0, 100)} (recuperado)`,
                        status: 'DRAFT',
                      },
                      {
                        onSuccess: () =>
                          toast.success('Tu programación se ha guardado como otra plantilla'),
                        onError: (cause) => fail(cause),
                      },
                    )
                  }
                >
                  Conservar mi programación como plantilla
                </button>
              </div>
              <p className="text-sm">
                La copia incluye las pautas, las notas privadas y la decisión de ambas versiones.
              </p>
            </div>
          </details>
        </div>
      )}
      {canEdit &&
        !preview &&
        program.days.length === 0 &&
        !!priorWeek?.days.length &&
        panel !== 'previous' && (
          <div className="week-blank" role="note">
            <p>
              <strong>Esta semana está sin preparar.</strong> Parte de la anterior y cambia solo lo
              que toque.
            </p>
            <button
              type="button"
              className="btn btn-primary"
              disabled={locked}
              onClick={() => {
                editProgram({ ...structuredClone(priorWeek), name: program.name });
              }}
            >
              <Copy size={15} aria-hidden /> Copiar la semana pasada
            </button>
          </div>
        )}
      {!gridOpen && context}
      {!gridOpen && !preview && calendar.unavailable && <QueryErrorNotice {...calendar.retry} />}
      {preview && <ProgramPreview program={program} />}
      <div
        className="cal-body"
        data-panel={view ? (focused ? 'wide' : '') : undefined}
        hidden={preview}
      >
        {focused && openWeek && day ? (
          <WeekGrid
            week={openWeek}
            sessionOf={(d) => findDay(program, 1, d)}
            selected={day}
            openExercise={touched ?? (typeof openEx === 'number' ? openEx : null)}
            onOpenDay={(next) => openDay(next)}
            onOpenExercise={(next, index) => openDay(next, index)}
            onAddExercise={(next) => {
              openDay(next, openEx === 'all' ? 'all' : null);
              search();
            }}
            onAddSession={(next) => {
              editProgram(addDay(program, 1, next));
              openDay(next, null);
              search();
            }}
            onMoveExercise={(from, index, to, at) => {
              const place = at ?? findDay(program, 1, to)?.exercises.length ?? 0;
              // Keep the dragged exercise open below, wherever it landed.
              const before = program;
              const moved = findDay(program, 1, from)?.exercises[index];
              const next = sendExercise(program, from, index, to, true, at);
              if (!apply(next, to) || !next) return;
              openDay(to, openEx === 'all' ? 'all' : place);
              if (from !== to && moved)
                undoToast(
                  `${moved.exerciseName ?? moved.exerciseId}: al ${dayName(to)}`,
                  takeBack(before, next, [from, to]),
                );
            }}
            drop={dropTarget}
            dragType={DRAG_TYPE}
            editable={!locked}
            footer={context}
          />
        ) : (
          <AthleteCalendar
            weeks={calendar.weeks}
            focus={saved.weekStart}
            selected={panel ? null : day}
            loading={calendar.isLoading}
            onSelect={(week, next) => {
              setPanel(null);
              onSelect(week, next);
              // Stacked under the calendar, a picked day would open out of sight.
              if (next && !window.matchMedia?.('(min-width: 1100px)').matches)
                requestAnimationFrame(() =>
                  drawer.current?.scrollIntoView?.({ block: 'start', behavior: 'smooth' }),
                );
            }}
            drop={dropTarget}
            dragType={DRAG_TYPE}
            editable={!locked}
          />
        )}
        <aside
          ref={drawer}
          className="cal-panel"
          hidden={!view}
          aria-label={title}
          onKeyDown={(e) => {
            if (e.key !== 'Escape' || e.defaultPrevented) return;
            // Under the week grid the day is the screen itself: only a panel over it is closed.
            if (focused && view === 'day') return;
            e.stopPropagation();
            closePanel();
          }}
        >
          <div className="card week-panel" data-support={panel ?? undefined}>
            <header className="week-panel-head">
              <h3>{title}</h3>
              {view === 'day' && day && (
                <>
                  <button
                    type="button"
                    className="set-icon"
                    aria-label="Día anterior"
                    onClick={() =>
                      day > 1 ? openDay(day - 1) : onSelect(shiftWeek(saved.weekStart, -1), 7)
                    }
                  >
                    <ChevronLeft size={18} aria-hidden />
                  </button>
                  <button
                    type="button"
                    className="set-icon"
                    aria-label="Día siguiente"
                    onClick={() =>
                      day < 7 ? openDay(day + 1) : onSelect(shiftWeek(saved.weekStart, 1), 1)
                    }
                  >
                    <ChevronRight size={18} aria-hidden />
                  </button>
                </>
              )}
              {view === 'day' && !focused && (
                <button
                  type="button"
                  className="set-icon week-panel-wide"
                  aria-label="Ampliar"
                  title="Ampliar: pliega el calendario y abre la sesión a lo ancho"
                  onClick={() => onWide(true)}
                >
                  <Maximize2 size={16} aria-hidden />
                </button>
              )}
              <button
                type="button"
                className="set-icon"
                aria-label="Cerrar panel"
                onClick={closePanel}
              >
                <X size={18} aria-hidden />
              </button>
            </header>
            {view === 'day' && day && (
              <EditedProgram.Provider value={{ program, change: changeProgram, undoToast }}>
                <AthleteHistory.Provider value={history}>
                  <div
                    className="week-panel-body cal-day-body"
                    data-adding={focused && adding ? '' : undefined}
                  >
                    <div
                      className="cal-day-main"
                      {...(focused ? dropTarget(day) : {})}
                      onFocusCapture={(e) => {
                        const card = e.target.closest('.set-card');
                        if (!card) return;
                        const cards = e.currentTarget.querySelectorAll('.set-card');
                        setTouched([...cards].indexOf(card));
                      }}
                    >
                      <fieldset disabled={locked} className="cal-fieldset">
                        <DaySession
                          key={day}
                          wide={focused}
                          only={openEx}
                          onSwapped={(i) => openEx !== 'all' && setOpenExercise(i)}
                          onShowAll={focused ? (all) => setOpenEx(all ? 'all' : null) : undefined}
                          onSearch={search}
                          label={`${WEEKDAY_LABELS[day - 1]} ${dateOf(day, 'dd/MM')}`}
                          date={title}
                          weekday={dayName(day)}
                          day={session}
                          lastDay={priorWeek?.days.find((d) => d.dayIndex === day)}
                          others={WEEKDAY_LABELS.flatMap((other, j) =>
                            j === day - 1
                              ? []
                              : [
                                  {
                                    value: j + 1,
                                    label: other,
                                    busy: !!findDay(program, 1, j + 1),
                                  },
                                ],
                          )}
                          readOnly={!canEdit}
                          onChange={(change) => editProgram(updateDay(program, 1, day, change))}
                          onAdd={() => editProgram(addDay(program, 1, day))}
                          onRepeat={() => copyLastDay(day, day)}
                          onRemove={async () => {
                            if (
                              !session?.exercises.length ||
                              (await confirmAction({
                                title: 'Quitar sesión',
                                description: `¿Quitar «${session.name}» del borrador?`,
                                confirmLabel: 'Quitar sesión',
                                destructive: true,
                              }))
                            ) {
                              setAdding(false);
                              editProgram(removeDay(program, 1, day));
                            }
                          }}
                          onSendDay={(to, move, clash) => void sendSession(day, to, move, clash)}
                          onSendExercise={(index, to, move) => {
                            const name = session?.exercises[index]?.exerciseName ?? 'Ejercicio';
                            if (apply(sendExercise(program, day, index, to, move), to))
                              toast.success(
                                `${name}: ${move ? 'movido' : 'copiado'} al ${dayName(to)}`,
                              );
                          }}
                          onRemoveExercise={(index) => removeExercise(day, index)}
                          onReorder={(from, to) =>
                            apply(sendExercise(program, day, from, day, true, to), day)
                          }
                        />
                      </fieldset>
                      {facts && <DayFacts day={facts} link={link} only="training" />}
                    </div>
                    {focused && adding && (
                      <div className="week-support">
                        <div className="week-support-head">
                          <strong>Añadir ejercicio</strong>
                          <button
                            type="button"
                            className="week-support-back"
                            onClick={() => {
                              setAdding(false);
                              dropUntouched(null);
                            }}
                          >
                            Listo
                          </button>
                        </div>
                        <div>
                          <ExercisePanel
                            linkId={link.linkId}
                            athlete={personName(link.client).split(' ')[0]}
                            workouts={workouts}
                            current={
                              session?.exercises.map((exercise) => exercise.exerciseId) ?? []
                            }
                            disabled={locked}
                            dragType={DRAG_TYPE}
                            wide
                            onAdd={(exercise) => {
                              addExercises(day, [newExercise(exercise.id, exercise.name)]);
                            }}
                          />
                        </div>
                      </div>
                    )}
                  </div>
                </AthleteHistory.Provider>
              </EditedProgram.Provider>
            )}
            {panelBodies}
          </div>
        </aside>
      </div>
    </section>
  );
}
