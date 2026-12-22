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

const HEIGHTS_KEY = 'ascension_home_heights';

export interface FocusHeights {
  /** The screen width they were measured at: another one lays the page out differently. */
  width: number;
  goal: number;
  today: number;
  main: number;
}

/** How tall each part of this person's home was, so the wait leaves exactly that room. */
export function rememberFocusHeights(home: HTMLElement | null) {
  const focus = home?.querySelector<HTMLElement>('.dashboard-focus');
  const today = home?.querySelector<HTMLElement>('.today-card');
  const main = home?.querySelector<HTMLElement>('.dashboard-focus-main');
  if (!home || !focus || !today || !main) return;
  const goals = [...home.querySelectorAll<HTMLElement>('.home-goal')];
  const top = goals[0]?.getBoundingClientRect().top;
  const heights: FocusHeights = {
    width: window.innerWidth,
    goal: top === undefined ? 0 : Math.round(focus.getBoundingClientRect().top - top),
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
