/** What a session gets when nobody names it. */
const UNNAMED = 'Entrenamiento';

/** Three rows called «Entrenamiento» cannot be told apart: without a name of its own, what was done in it. */
export function sessionName(
  session: { name?: string; exercises?: { exerciseId: string }[] },
  exerciseName: (id: string) => string | undefined,
): string {
  const name = session.name?.trim() || UNNAMED;
  const [first, ...rest] = session.exercises ?? [];
  const lead = name === UNNAMED && first && exerciseName(first.exerciseId);
  if (!lead) return name;
  return rest.length ? `${lead} y ${rest.length} más` : lead;
}
