const SHAPE_KEY = 'ascension_home_shape';

/** Qué Inicio tuvo esta persona la última vez, para que la espera ya tenga su forma. */
export function rememberHomeShape(shape: 'focus' | 'weight') {
  try {
    localStorage.setItem(SHAPE_KEY, shape);
  } catch {
    // Sin almacenamiento, la espera enseña el Inicio de siempre.
  }
}

/** Nada si en este dispositivo aún no se ha visto. */
export function lastHomeShape(): 'focus' | 'weight' | null {
  try {
    const shape = localStorage.getItem(SHAPE_KEY);
    return shape === 'focus' || shape === 'weight' ? shape : null;
  } catch {
    return null;
  }
}

const HEIGHTS_KEY = 'ascension_home_heights';

export interface FocusHeights {
  /** The screen width they were measured at: another one lays the page out differently. */
  width: number;
  today: number;
  main: number;
}

/** How tall each part of this person's home was, so the wait leaves exactly that room. */
export function rememberFocusHeights(home: HTMLElement | null) {
  const today = home?.querySelector<HTMLElement>('.today-card');
  const main = home?.querySelector<HTMLElement>('.dashboard-focus-main');
  if (!home || !today || !main) return;
  const heights: FocusHeights = {
    width: window.innerWidth,
    today: Math.round(today.getBoundingClientRect().height),
    main: Math.round(main.getBoundingClientRect().height),
  };
  try {
    localStorage.setItem(HEIGHTS_KEY, JSON.stringify(heights));
  } catch {
    // Sin almacenamiento, la espera usa las medidas de siempre.
  }
}

export function focusHeights(): FocusHeights | null {
  try {
    const saved = JSON.parse(localStorage.getItem(HEIGHTS_KEY) ?? 'null') as FocusHeights | null;
    return saved && saved.width === window.innerWidth ? saved : null;
  } catch {
    return null;
  }
}
