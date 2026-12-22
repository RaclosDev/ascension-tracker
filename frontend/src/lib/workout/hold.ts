/** Held, not repeated: what is written down of a plank is its seconds. */
export const isHold = (name = '') =>
  /^(plancha|planche|hollow hold|arch hold|l-sit)\b|isom[eé]tric/i.test(name) &&
  !/din[aá]mica|giro|toque|saltos|sierra|p[aá]jaro|limpiaparabrisas/i.test(name);
