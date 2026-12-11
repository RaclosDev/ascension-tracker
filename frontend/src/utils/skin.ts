import { useSyncExternalStore } from 'react';

/** How the app is dressed: the desktop-app look, or the paper one it had before. */
export type Skin = 'mac' | 'classic';

const SKIN_KEY = 'ascension_skin';
export const SKIN_LABELS: Record<Skin, string> = { mac: 'Nueva', classic: 'Clásica' };

const DEFAULT_SKIN: Skin = 'mac';
const CHANGE_EVENT = 'ascension:skin';

function isSkin(value: string | null): value is Skin {
  return value === 'mac' || value === 'classic';
}

export function readSkin(): Skin {
  try {
    const stored = localStorage.getItem(SKIN_KEY);
    return isSkin(stored) ? stored : DEFAULT_SKIN;
  } catch {
    return DEFAULT_SKIN;
  }
}

let macStyles: Promise<void> | null = null;

/**
 * The mac look's sheets live outside the main bundle, so the classic look does not download them.
 * Never rejects: without them the page still works, dressed in the base styles.
 */
export function loadSkinStyles(skin: Skin): Promise<void> {
  if (skin !== 'mac') return Promise.resolve();
  macStyles ??= Promise.all([import('../mac.css'), import('../mac-athlete.css')]).then(
    () => undefined,
    () => {
      macStyles = null;
    },
  );
  return macStyles;
}

export function applySkin(skin: Skin): void {
  void loadSkinStyles(skin);
  document.documentElement.setAttribute('data-skin', skin);
  window.dispatchEvent(new Event(CHANGE_EVENT));
}

function subscribe(onChange: () => void) {
  window.addEventListener(CHANGE_EVENT, onChange);
  return () => window.removeEventListener(CHANGE_EVENT, onChange);
}

export function useSkin(): Skin {
  // What the page wears, not what was stored: the two differ when the choice could not be kept.
  return useSyncExternalStore(subscribe, () => {
    const worn = document.documentElement.getAttribute('data-skin');
    return isSkin(worn) ? worn : readSkin();
  });
}

export function saveSkin(skin: Skin): void {
  try {
    localStorage.setItem(SKIN_KEY, skin);
  } catch {
    /* The look still changes in this tab when it cannot be kept. */
  }
  applySkin(skin);
}
