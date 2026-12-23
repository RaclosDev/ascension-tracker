import { isAxiosError } from 'axios';
import { apiErrorMessage } from '../lib/coach/api';

/** Why the AI did not answer, in words that say what to do next. */
export function aiErrorMessage(error: unknown, fallback: string): string {
  if (isAxiosError(error) && !error.response) {
    return error.code === 'ECONNABORTED' || error.code === 'ETIMEDOUT'
      ? 'La IA ha tardado demasiado. Prueba otra vez o describe menos alimentos.'
      : 'Sin conexión. Inténtalo cuando vuelva la red.';
  }
  return apiErrorMessage(error, fallback);
}
