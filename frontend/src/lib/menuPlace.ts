export interface MenuPlace {
  up: boolean;
  /** Only when neither side has room for all of it: the menu scrolls inside. */
  maxHeight?: number;
}

/** Between the button and its menu. */
export const MENU_GAP = 6;
/** The bar at the top of a phone, and the notch over it. */
const HEAD_ROOM = 64;

/** Down when it fits, else up, else on the side with more room. `foot` is what covers the bottom. */
export function menuPlace(
  button: { top: number; bottom: number },
  height: number,
  foot: number,
): MenuPlace {
  const under = window.innerHeight - foot - button.bottom - MENU_GAP;
  const over = button.top - MENU_GAP - HEAD_ROOM;
  if (height <= under) return { up: false };
  if (height <= over) return { up: true };
  return { up: over > under, maxHeight: Math.max(under, over) };
}
