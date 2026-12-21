/**
 * La página se desplaza dentro de `.main-content` (el body no hace scroll), así que
 * `window.scrollTo` no mueve nada. Todo lo que suba, baje o recuerde la posición pasa por aquí.
 */
export function pageScroller(): Element {
  const main = document.querySelector('.main-content');
  if (main && /auto|scroll/.test(getComputedStyle(main).overflowY)) return main;
  return document.scrollingElement ?? document.documentElement;
}

export function scrollPageToTop(): void {
  pageScroller().scrollTop = 0;
}
