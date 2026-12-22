import { parseISO, format } from 'date-fns';
import api from '../../api/client';
import type { Block } from './blocks';
import type { Program, ProgramAssignment } from './coachPrograms';
import type { SavedPowerProfile } from './powerlifting';
import { rowsOf } from './prescription';
import { shiftWeek, weekDate } from './weeks';
import type { CoachRecipe } from './coachRecipes';
import { nutritionDraft, nutritionRequest } from './nutritionDraft';
import type { NutritionPlan } from './nutritionPlan';
import type { NutritionTemplate } from './nutritionTemplates';

const path = (linkId: string) => `/coach/clients/${encodeURIComponent(linkId)}`;

/** The first Monday with nothing planned: after what is assigned and after every week written by hand. */
export function firstFreeMonday(
  assignments: ProgramAssignment[],
  block: Block,
  today = new Date(),
) {
  let free = shiftWeek(weekDate(today), 1);
  for (const a of assignments) {
    if (a.status === 'ENDED') continue;
    const last = shiftWeek(weekDate(parseISO(a.startDate)), a.weeks);
    const end = a.effectiveUntil && a.effectiveUntil < last ? a.effectiveUntil : last;
    const monday = weekDate(parseISO(end));
    const next = monday === end ? monday : shiftWeek(monday, 1);
    if (next > free) free = next;
  }
  for (const week of block.weeks) {
    const taken =
      week.version > 0 && (week.content.program.days.length || week.content.privateNotes);
    if (taken && week.weekStart >= free) free = shiftWeek(week.weekStart, 1);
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
 * Gives a template to one athlete on their first free Monday, so nothing already planned is touched.
 * Answers the start date, or null when a percentage has no training max to count from.
 */
export async function assignOnFreeMonday(linkId: string, program: Program) {
  const lifts = liftsOf(program);
  if (lifts.length) {
    const { data } = await api.get<SavedPowerProfile>(`${path(linkId)}/powerlifting`);
    const maxes = data.profile?.trainingMax as Record<string, number | null> | undefined;
    if (lifts.some((lift) => !(maxes?.[lift] && maxes[lift]! > 0))) return null;
  }
  const from = format(parseISO(shiftWeek(weekDate(), 1)), 'yyyy-MM-dd');
  const [assignments, block] = await Promise.all([
    api.get<ProgramAssignment[]>(`${path(linkId)}/programs`),
    api.get<Block>(`${path(linkId)}/block`, { params: { from, weeks: 12 } }),
  ]);
  const startDate = firstFreeMonday(assignments.data, block.data);
  await api.post(`${path(linkId)}/programs`, {
    programId: program.id,
    startDate,
    programUpdatedAt: program.updatedAt,
  });
  return startDate;
}

/** Publishes a library plan to one athlete, in place of the one they have. */
export async function publishNutrition(
  linkId: string,
  content: NutritionTemplate['content'],
  recipes: CoachRecipe[],
) {
  const plan = nutritionRequest(nutritionDraft(content));
  if (!plan) throw new Error('La pauta está incompleta: ábrela en la biblioteca y termínala.');
  const current = (await api.get<NutritionPlan | ''>(`${path(linkId)}/nutrition-plan`)).data;
  await api.post(`${path(linkId)}/nutrition-plan/publish`, {
    plan: {
      ...plan,
      meals: plan.meals.map((meal) => ({
        ...meal,
        expectedRecipeUpdatedAt: recipes.find((recipe) => recipe.id === meal.recipeId)?.updatedAt,
      })),
    },
    expectedPlanId: current ? current.id : null,
  });
}
