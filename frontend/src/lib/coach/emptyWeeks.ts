import type { Program } from './coachPrograms';

/** The weeks of a block with nothing to train, as a coach says them: «Semanas 2–4 y 6 vacías». */
export function emptyWeeks(program: Pick<Program, 'weeks' | 'days'>): string | null {
  const full = new Set(program.days.filter((day) => day.exercises.length).map((day) => day.week));
  const runs: [number, number][] = [];
  for (let week = 1; week <= program.weeks; week++) {
    if (full.has(week)) continue;
    const last = runs.at(-1);
    if (last && last[1] === week - 1) last[1] = week;
    else runs.push([week, week]);
  }
  if (!runs.length) return null;
  const parts = runs.map(([from, to]) => (from === to ? `${from}` : `${from}–${to}`));
  const list = parts.length > 1 ? `${parts.slice(0, -1).join(', ')} y ${parts.at(-1)}` : parts[0];
  const one = runs.length === 1 && runs[0][0] === runs[0][1];
  return one ? `Semana ${list} vacía` : `Semanas ${list} vacías`;
}
