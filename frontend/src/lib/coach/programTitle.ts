/**
 * A week saved from the planner is named after its ISO Monday («Semana del 2026-12-07»):
 * wherever that name is shown, it reads as a date.
 */
export const programTitle = (name: string | null | undefined) =>
  name?.replace(
    /^Semana del (\d{4})-(\d{2})-(\d{2})$/,
    (_, y: string, m: string, d: string) =>
      `Semana del ${new Date(+y, +m - 1, +d).toLocaleDateString('es-ES', { day: 'numeric', month: 'long' })}`,
  ) ?? '';
