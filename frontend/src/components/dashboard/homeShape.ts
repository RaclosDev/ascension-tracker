const SHAPE_KEY = 'ascension_home_shape';

/** Qué Inicio tuvo esta persona la última vez, para que la espera ya tenga su forma. */
export function rememberHomeShape(shape: 'focus' | 'weight') {
  try {
    localStorage.setItem(SHAPE_KEY, shape);
  } catch {
    // Sin almacenamiento, la espera enseña el Inicio de siempre.
  }
}

export function wasFocusHome(): boolean {
  try {
    return localStorage.getItem(SHAPE_KEY) === 'focus';
  } catch {
    return false;
  }
}
