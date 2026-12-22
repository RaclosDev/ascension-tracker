import { parseISO } from 'date-fns';
import api from '../../api/client';
import type { Block } from './blocks';
import type { Program, ProgramAssignment } from './coachPrograms';
import type { SavedPowerProfile } from './powerlifting';
import { rowsOf } from './prescription';
import { shiftWeek, weekDate, type SavedWeek } from './weeks';
import type { CoachRecipe } from './coachRecipes';
import { nutritionDraft, nutritionRequest } from './nutritionDraft';
import type { NutritionTemplate } from './nutritionTemplates';

const path = (linkId: string) => `/coach/clients/${encodeURIComponent(linkId)}`;

/**
 * The first Monday from which `weeks` weeks in a row have nothing planned: neither assigned nor written
 * by hand. A gap between two blocks counts, if what is given fits in it.
 */
export function firstFreeMonday(
  assignments: ProgramAssignment[],
  written: SavedWeek[],
  weeks = 1,
  today = new Date(),
) {
  const taken = new Set<string>();
  for (const a of assignments) {
    if (a.status === 'ENDED') continue;
    const first = weekDate(parseISO(a.startDate));
    const last = shiftWeek(first, a.weeks);
    const end = a.effectiveUntil && a.effectiveUntil < last ? a.effectiveUntil : last;
    for (let week = first; week < end; week = shiftWeek(week, 1)) taken.add(week);
  }
  for (const week of written)
    if (week.version > 0 && (week.content.program.days.length || week.content.privateNotes))
      taken.add(week.weekStart);
  let free = shiftWeek(weekDate(today), 1);
  for (let run = 0; run < weeks;) {
    const week = shiftWeek(free, run);
    if (taken.has(week)) {
      free = shiftWeek(week, 1);
      run = 0;
    } else run++;
  }
  return free;
}

const liftsOf = (program: Program) => [
  ...new Set(
    program.days.flatMap((day) =>
      day.exercises.flatMap((exercise) =>
        rowsOf(exercise).flatMap((row) =>
          row.load && row.load.mode !== 'KG' && row.load.lift ? [row.load.lift] : [],
        ),
      ),
    ),
  ),
];

/**
 * The Mondays a template could start for one athlete touching nothing already planned, or null
 * when a percentage has no training max to count from.
 */
export async function startsFor(linkId: string, program: Program) {
  const lifts = liftsOf(program);
  if (lifts.length) {
    const { data } = await api.get<SavedPowerProfile>(`${path(linkId)}/powerlifting`);
    const maxes = data.profile?.trainingMax as Record<string, number | null> | undefined;
    if (lifts.some((lift) => !(maxes?.[lift] && maxes[lift]! > 0))) return null;
  }
  const assignments = await api.get<ProgramAssignment[]>(`${path(linkId)}/programs`);
  // Weeks are read a dozen at a time, only as far as needed: a draft months ahead is not a free week.
  const written: SavedWeek[] = [];
  let read = shiftWeek(weekDate(), 1);
  const readUntil = async (end: string) => {
    while (read < end) {
      const { data } = await api.get<Block>(`${path(linkId)}/block`, {
        params: { from: read, weeks: 12 },
      });
      written.push(...data.weeks);
      read = shiftWeek(read, 12);
    }
  };
  // The next free Mondays, so the coach can also leave it for later.
  const starts: string[] = [];
  let today = new Date();
  while (starts.length < 16) {
    let start = '';
    do {
      start = firstFreeMonday(assignments.data, written, program.weeks, today);
      await readUntil(shiftWeek(start, program.weeks));
    } while (start !== firstFreeMonday(assignments.data, written, program.weeks, today));
    starts.push(start);
    today = parseISO(start);
  }
  return starts;
}

export const assignTo = (linkId: string, program: Program, startDate: string) =>
  api.post(`${path(linkId)}/programs`, {
    programId: program.id,
    startDate,
    programUpdatedAt: program.updatedAt,
  });

/** Publishes a library plan to one athlete, in place of the one they have (`currentId`). */
export async function publishNutrition(
  linkId: string,
  content: NutritionTemplate['content'],
  recipes: CoachRecipe[],
  currentId: string | null,
) {
  const plan = nutritionRequest(nutritionDraft(content));
  if (!plan) throw new Error('La pauta está incompleta: ábrela en la biblioteca y termínala.');
  await api.post(`${path(linkId)}/nutrition-plan/publish`, {
    plan: {
      ...plan,
      meals: plan.meals.map((meal) => ({
        ...meal,
        expectedRecipeUpdatedAt: recipes.find((recipe) => recipe.id === meal.recipeId)?.updatedAt,
      })),
    },
    expectedPlanId: currentId,
  });
}
