/** The zones a Spanish-speaking coach is likely to need, named the way people say them. */
export const TIME_ZONES: { value: string; label: string }[] = [
  { value: 'Europe/Madrid', label: 'España (península y Baleares)' },
  { value: 'Atlantic/Canary', label: 'España (Canarias)' },
  { value: 'Europe/Lisbon', label: 'Portugal' },
  { value: 'Europe/London', label: 'Reino Unido e Irlanda' },
  { value: 'America/Mexico_City', label: 'México (centro)' },
  { value: 'America/Bogota', label: 'Colombia, Perú y Ecuador' },
  { value: 'America/Santiago', label: 'Chile' },
  { value: 'America/Argentina/Buenos_Aires', label: 'Argentina y Uruguay' },
  { value: 'America/New_York', label: 'EE. UU. (este)' },
  { value: 'UTC', label: 'UTC' },
];

/** "España (península y Baleares)" for Europe/Madrid; an unlisted zone keeps its own name. */
export const timeZoneLabel = (zone: string) =>
  TIME_ZONES.find((option) => option.value === zone)?.label ?? zone.replace(/_/g, ' ');

/** Every half hour of the day, in 24-hour time: the browser's own control shows AM/PM on some systems. */
export const DAY_TIMES = Array.from({ length: 48 }, (_, i) => {
  const hour = String(Math.floor(i / 2)).padStart(2, '0');
  return `${hour}:${i % 2 ? '30' : '00'}`;
});
