import { useMutationState, type MutationKey, type MutationStatus } from '@tanstack/react-query';

/** Long enough for what was refused to still be there when they come back to the screen. */
export const KEPT_WRITE_MS = 30 * 60 * 1000;

/**
 * The last thing written under a key, wherever it was sent from: while it is on its way the screen
 * shows it as done, and if it is refused the form opens again with what was typed.
 */
export function useLastWrite<Variables>(
  mutationKey: MutationKey,
  /** Which of them, when several things are written under the key. */
  about: (variables: Variables) => boolean = () => true,
) {
  return useMutationState({
    filters: { mutationKey, exact: true },
    select: ({ state }): { status: MutationStatus; variables: Variables; at: number } => ({
      status: state.status,
      variables: state.variables as Variables,
      at: state.submittedAt,
    }),
  })
    .filter(({ status, variables }) => status !== 'idle' && about(variables))
    .at(-1);
}
