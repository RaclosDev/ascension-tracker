import type { QueryClient } from '@tanstack/react-query';
import api from '../api/client';
import { getWorkoutAccountRevision } from '../lib/workout/accountIdentity';
import {
  exerciseIsNow,
  inWorkoutTurn,
  sendExercisesOf,
  withServerIds,
} from '../lib/workout/outbox';

/** In turn with the workouts being sent: none may arrive with the old exercise once it is gone. */
export const mergeExerciseReferences = (
  queryClient: QueryClient,
  sourceId: string,
  targetId: string,
) => {
  const revision = getWorkoutAccountRevision();
  return inWorkoutTurn(queryClient, async () => {
    const both = [{ exerciseId: sourceId }, { exerciseId: targetId }];
    await sendExercisesOf(queryClient, both);
    if (revision !== getWorkoutAccountRevision()) throw new Error('The account has changed');
    const [source, target] = withServerIds(both).map((ex) => ex.exerciseId);
    const response = await api.post(`/workouts/exercises/${encodeURIComponent(source)}/merge`, {
      targetExerciseId: target,
    });
    if (revision === getWorkoutAccountRevision()) exerciseIsNow(source, target);
    return response;
  });
};
