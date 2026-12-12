/**
 * Cifras con decimales en campos de texto: se enseñan con coma, como en el resto de la app («52,5»,
 * no «52.5»), y se guardan con punto, que es como las leen las cuentas y la API. Un campo numérico
 * del navegador no sirve: Safari lo enseña con punto y en el teclado español no deja poner coma.
 */
export const showDecimal = (value: string | number | null | undefined): string =>
  value == null ? '' : String(value).replace('.', ',');

/** Lo tecleado, con coma o con punto, guardado con punto; null si aún no es una cifra válida. */
export function readDecimal(text: string): string | null {
  const value = text.trim().replace(',', '.');
  return /^\d*\.?\d*$/.test(value) ? value : null;
}
