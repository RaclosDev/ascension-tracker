import {
  useMutation,
  useQueries,
  useQuery,
  useQueryClient,
  type QueryClient,
} from '@tanstack/react-query';
import { useMemo } from 'react';
import { addDays, differenceInCalendarWeeks, format, parseISO, startOfWeek } from 'date-fns';
import api from '@/api/client';
import {
  assignedProgramQuery,
  isProgramDraft,
  useClientAssignments,
  type Program,
  type ProgramAssignment,
  type ProgramDay,
} from './coachPrograms';

export const weekDate = (date = new Date()) =>
  format(startOfWeek(date, { weekStartsOn: 1 }), 'yyyy-MM-dd');
export const shiftWeek = (week: string, n: number) =>
  format(addDays(parseISO(week), 7 * n), 'yyyy-MM-dd');
export const INTENTS = {
  BUILD: 'Progresión',
  MAINTAIN: 'Mantenimiento',
  DELOAD: 'Descarga',
  TEST: 'Test',
  COMPETE: 'Competición',
};
export interface WeekContent {
  program: Program;
  privateNotes: string;
  intent: keyof typeof INTENTS;
  decision: string;
}
export interface SavedWeek {
  linkId: string;
  weekStart: string;
  content: WeekContent;
  version: number;
  assignmentId: string | null;
  publishedVersion: number | null;
  updatedAt: string | null;
  /** The week whose sessions this one repeats, until its own are edited by hand. */
  linkedFrom?: string | null;
}
/** Put in by the server: the kilos of a percentage are worked out when it is published. */
const NOT_WRITTEN = new Set(['id', 'updatedAt', 'referenceKg', 'resolvedKg', 'referenceDate']);
/** Null, an empty text and a missing field say the same, and the server trims: none of it is a change. */
const bare = (value: unknown): unknown => {
  if (typeof value === 'string') return value.trim() || undefined;
  if (Array.isArray(value)) return value.map(bare);
  if (!value || typeof value !== 'object') return value ?? undefined;
  return Object.fromEntries(
    Object.entries(value)
      .filter(([key]) => !NOT_WRITTEN.has(key))
      .map(([key, inner]) => [key, bare(inner)] as const)
      .filter(([, inner]) => inner !== undefined)
      .sort(([a], [b]) => a.localeCompare(b)),
  );
};
export const sameContent = (a: WeekContent, b: WeekContent) =>
  JSON.stringify(bare(a)) === JSON.stringify(bare(b));
/** The same for the athlete: what only the coach reads may differ. */
export const sameForAthlete = (a: WeekContent, b: WeekContent) =>
  sameContent({ ...a, privateNotes: '', decision: '' }, { ...b, privateNotes: '', decision: '' });
/** The days a publication still changes: one already gone reached the athlete as it was. */
export const daysAhead = (week: string, days: ProgramDay[]) =>
  days.filter(
    (day) =>
      format(addDays(parseISO(week), day.dayIndex - 1), 'yyyy-MM-dd') >=
      format(new Date(), 'yyyy-MM-dd'),
  );
export function isSavedWeek(value: unknown): value is SavedWeek {
  if (!value || typeof value !== 'object') return false;
  const v = value as Record<string, unknown>;
  if (!v.content || typeof v.content !== 'object') return false;
  const c = v.content as Record<string, unknown>;
  return (
    typeof v.linkId === 'string' &&
    typeof v.weekStart === 'string' &&
    Number.isInteger(v.version) &&
    isProgramDraft(c.program) &&
    typeof c.privateNotes === 'string' &&
    typeof c.decision === 'string' &&
    typeof c.intent === 'string' &&
    c.intent in INTENTS
  );
}
export function weekFrom(program: Program, assignment: ProgramAssignment, week: string): Program {
  const relative =
    differenceInCalendarWeeks(parseISO(week), parseISO(assignment.startDate), { weekStartsOn: 1 }) +
    1;
  return {
    ...program,
    id: null,
    updatedAt: null,
    name: `Semana del ${week}`,
    weeks: 1,
    status: 'DRAFT',
    days: structuredClone(
      program.days.filter((d) => {
        const date = format(addDays(parseISO(week), d.dayIndex - 1), 'yyyy-MM-dd');
        return (
          d.week === relative &&
          date >= assignment.startDate &&
          (!assignment.effectiveUntil || date < assignment.effectiveUntil) &&
          (!assignment.endedAt || date < assignment.endedAt.slice(0, 10))
        );
      }),
    ).map((d) => ({ ...d, week: 1 })),
  };
}
export function overlapsWeek(a: ProgramAssignment, week: string) {
  // Cut by what comes next or over by itself, whichever is first: a program does not start again.
  const last = programEnd(a);
  const end = a.effectiveUntil && a.effectiveUntil < last ? a.effectiveUntil : last;
  return (
    a.startDate < shiftWeek(week, 1) && end > week && (!a.endedAt || a.endedAt.slice(0, 10) >= week)
  );
}
/**
 * A template from the library, of any length. Weeks published by hand from Planificación reach the
 * athlete as one-week plans without a library origin, like a one-week template deleted since: of the
 * ones in force, the server knows which is which.
 */
export const isLibraryPlan = (a: ProgramAssignment) =>
  a.sourceProgramId !== null || a.weeks > 1 || (a.status !== 'ENDED' && a.ownWeek === false);
const programEnd = (a: ProgramAssignment) => shiftWeek(weekDate(parseISO(a.startDate)), a.weeks);
/**
 * Week number and length counted from where the program first started. Publishing a week by hand
 * splits a program: the rest goes on as a renumbered copy that ends on the same day.
 */
export function programPosition(all: ProgramAssignment[], a: ProgramAssignment, week: string) {
  const origin = all
    .filter(
      (o) =>
        a.sourceProgramId !== null &&
        o.sourceProgramId === a.sourceProgramId &&
        o.weeks > 1 &&
        o.startDate < a.startDate &&
        programEnd(o) === programEnd(a),
    )
    .reduce((first, o) => (o.startDate < first.startDate ? o : first), a);
  return {
    week:
      differenceInCalendarWeeks(parseISO(week), parseISO(origin.startDate), { weekStartsOn: 1 }) +
      1,
    weeks: origin.weeks,
  };
}
export interface ProgramWeek {
  assignment: ProgramAssignment;
  /** That week's sessions, as a one-week plan ready to edit. */
  program: Program;
  /** 1-based week of the program. */
  week: number;
}
const plansOf = (results: { data?: Program }[]) => results.map((r) => r.data);
/** The library program each week falls in, with its sessions, for weeks never prepared by hand. */
export function useProgramWeeks(linkId: string, enabled = true) {
  const assignments = useClientAssignments(linkId, enabled);
  const running = useMemo(
    () => (assignments.data ?? []).filter((a) => a.status !== 'ENDED' && isLibraryPlan(a)),
    [assignments.data],
  );
  const plans = useQueries({
    queries: running.map((a) => assignedProgramQuery(linkId, a.id)),
    combine: plansOf,
  });
  const find = useMemo(
    () =>
      (week: string): ProgramWeek | null => {
        const i = running.findIndex((a) => overlapsWeek(a, week));
        const plan = plans[i];
        if (i < 0 || !plan) return null;
        const assignment = running[i];
        const program = weekFrom(plan, assignment, week);
        // One that gives way to another in the middle of the week still has its first days.
        const others = running.flatMap((a, n) => {
          const other = plans[n];
          return n !== i && other && overlapsWeek(a, week) ? weekFrom(other, a, week).days : [];
        });
        return {
          assignment,
          program: {
            ...program,
            days: [...program.days, ...others].sort((a, b) => a.dayIndex - b.dayIndex),
          },
          week: programPosition(assignments.data ?? [], assignment, week).week,
        };
      },
    [running, plans, assignments.data],
  );
  const loading = assignments.isLoading || running.some((_, i) => plans[i] === undefined);
  return { find, loading };
}
/**
 * Whether what the athlete has that week comes from the program: nothing of the week itself has been
 * published and nothing is written in it. True of one never touched and of one taken back.
 */
export const followsProgram = (week: SavedWeek) =>
  week.version === 0 || (week.publishedVersion == null && !week.content.program.days.length);
/** The week as the athlete has it: with the sessions of the program, when it is the one that rules. */
export const withProgram = (week: SavedWeek, program: Program | undefined): SavedWeek =>
  program?.days.length && followsProgram(week)
    ? {
        ...week,
        content: {
          ...week.content,
          // A comment already written for that week is not lost by showing the program's.
          program: { ...program, notes: week.content.program.notes ?? program.notes },
        },
      }
    : week;
const path = (id: string, week: string) => `/coach/clients/${encodeURIComponent(id)}/weeks/${week}`;
const key = (id: string, week: string) => ['coach', 'clients', id, 'weeks', week];
export const useCoachWeek = (id: string, week: string) =>
  useQuery({
    queryKey: key(id, week),
    queryFn: async () => (await api.get<SavedWeek>(path(id, week))).data,
  });
/** The week as the server has it now, asked apart: failing must not take away the one on screen. */
export const readWeek = async (id: string, week: string) =>
  (await api.get<SavedWeek>(path(id, week))).data;
export const keepWeek = (cache: QueryClient, id: string, saved: SavedWeek) =>
  cache.setQueryData(key(id, saved.weekStart), saved);
export function useSaveWeek(id: string, week: string) {
  const cache = useQueryClient();
  return useMutation({
    // The week keeps what is not saved and tries again on its own.
    meta: { ownNotice: true },
    mutationFn: async (value: SavedWeek) =>
      (
        await api.put<SavedWeek>(path(id, week), {
          content: value.content,
          expectedVersion: value.version,
        })
      ).data,
    onSuccess: (saved) => {
      cache.setQueryData(key(id, week), saved);
      // The block and the month hold this week too, and the weeks that repeat it changed with it.
      void cache.invalidateQueries({ queryKey: ['coach', 'clients', id, 'block'] });
      void cache.invalidateQueries({
        queryKey: ['coach', 'clients', id, 'weeks'],
        predicate: (query) => query.queryKey[4] !== week,
      });
      void cache.invalidateQueries({ queryKey: ['coach', 'clients', id, 'programs', 'outdated'] });
    },
  });
}
export function usePublishWeek(id: string, week: string) {
  const cache = useQueryClient();
  return useMutation({
    mutationFn: async (version: number) =>
      (await api.post<SavedWeek>(`${path(id, week)}/publish`, { expectedVersion: version })).data,
    onSuccess: async (saved) => {
      cache.setQueryData(key(id, week), saved);
      await cache.invalidateQueries({ queryKey: ['coach', 'clients'] });
    },
  });
}
