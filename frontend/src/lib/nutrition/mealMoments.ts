import type { Meal } from '../../types/api';

const plain = (text: string) =>
  text
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');

const BREAKFAST = /desayun/;
const SNACK = /media manana|almuerzo|tentempie|merienda|snack|picoteo|pre.?entreno|post.?entreno/;
const LUNCH = /comida|mediodia/;
const DINNER = /cena|noche/;

/** What a coach calls each moment of the day, so «Merienda» finds «Snacks» instead of dinner. */
const MOMENTS = [BREAKFAST, SNACK, LUNCH, DINNER];

const mealOfMoment = (moment: RegExp, meals: Meal[]) =>
  meals.findIndex(
    // «Comida» también está dentro de otros nombres: cuenta el primer momento que cuadra.
    (meal) => MOMENTS.find((pattern) => pattern.test(plain(meal.name))) === moment,
  );

/** The diary meal a prescribed slot goes to: same name, else the same moment, else the same position. */
export function targetMeal(slotName: string, slotIndex: number, meals: Meal[]) {
  const slot = plain(slotName);
  let index = meals.findIndex((meal) => plain(meal.name) === slot);
  if (index < 0) {
    const moment = MOMENTS.find((pattern) => pattern.test(slot));
    if (moment) index = mealOfMoment(moment, meals);
  }
  if (index < 0) index = Math.min(slotIndex, meals.length - 1);
  return { index, meal: meals[index] };
}

const minutes = (time: string | undefined) => {
  const match = /^(\d{1,2}):(\d{2})/.exec(time ?? '');
  return match ? Number(match[1]) * 60 + Number(match[2]) : null;
};

/** Si la hora cae en el horario de la comida; una cena de 20:00 a 05:59 pasa por medianoche. */
function isMealTime(meal: Meal, now: number) {
  const start = minutes(meal.startTime);
  const end = minutes(meal.endTime);
  if (start === null || end === null || start === end) return false;
  return start < end ? now >= start && now < end : now >= start || now < end;
}

/**
 * La comida que toca a esta hora: la de su horario; si no hay, la que se llama como ese momento; y
 * si tampoco, la primera por la mañana o la última por la noche. El orden no dice nada: por defecto
 * es Desayuno, Comida, Cena, Snacks.
 */
export function mealIndexAt(meals: Meal[], now = new Date()): number {
  const hour = now.getHours();
  const scheduled = meals.findIndex((meal) => isMealTime(meal, hour * 60 + now.getMinutes()));
  if (scheduled >= 0) return scheduled;
  const night = hour >= 20 || hour < 6;
  const moment = night ? DINNER : hour < 12 ? BREAKFAST : hour < 17 ? LUNCH : SNACK;
  const named = mealOfMoment(moment, meals);
  if (named >= 0) return named;
  const position = night ? meals.length - 1 : hour < 12 ? 0 : hour < 17 ? 1 : 2;
  return Math.max(0, Math.min(position, meals.length - 1));
}
