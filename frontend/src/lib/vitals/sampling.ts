/**
 * Qué visitas se miden con Web Vitals. Va aparte de `vitals.ts` para decidirlo antes de descargar la
 * librería: una visita fuera de la muestra no baja nada.
 */

/** Proporción de visitas medidas. La app tiene pocos usuarios: la mitad da datos sin mandar de más. */
export const DEFAULT_SAMPLE_RATE = 0.5;

/** `VITE_VITALS_SAMPLE_RATE` entre 0 y 1; vacío o inválido, el valor por defecto. */
export function sampleRate(raw: string | undefined): number {
  const parsed = raw === undefined || raw === '' ? NaN : Number(raw);
  return Number.isFinite(parsed) ? Math.min(1, Math.max(0, parsed)) : DEFAULT_SAMPLE_RATE;
}

export function shouldSample(rate: number, random: () => number = Math.random): boolean {
  if (!Number.isFinite(rate) || rate <= 0) return false;
  return rate >= 1 || random() < rate;
}
