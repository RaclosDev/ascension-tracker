import { clsx, type ClassValue } from 'clsx';
import { twMerge } from 'tailwind-merge';

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

/** randomUUID solo existe en contexto seguro (https o localhost); getRandomValues, siempre. */
export function uid(): string {
  if (typeof crypto.randomUUID === 'function') return crypto.randomUUID();
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  return `id_${Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('')}`;
}
