/** Tras estas palabras siempre va un identificador (rutas de App.tsx). */
const PARAM_PARENTS = new Set([
  'invitacion',
  'checkin',
  'atletas',
  'alumnos',
  'programas',
  'pautas',
  'entrenos',
  'comidas',
]);
const WORD = /^[a-z][a-z-]{0,39}$/;

/**
 * La plantilla de la ruta, sin ids: `/entrenador/atletas/42/comidas/2026-12-14` pasa a
 * `/entrenador/atletas/:id/comidas/:id`. Cualquier tramo que no sea una palabra sencilla (números,
 * mayúsculas, fechas, tokens, correos) también se sustituye.
 */
export function routeTemplate(pathname: string): string {
  const segments = pathname.split('/').filter(Boolean);
  if (segments.length === 0) return '/';
  const template = segments.slice(0, 8).map((segment, index) => {
    const parent = index > 0 ? segments[index - 1] : '';
    return PARAM_PARENTS.has(parent) || !WORD.test(segment) ? ':id' : segment;
  });
  return `/${template.join('/')}`;
}
