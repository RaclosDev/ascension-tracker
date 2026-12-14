// The landing's prerendered HTML (scripts/prerender-landing.mjs), read before React takes #root
// over, so the app can keep showing it while the landing's chunk arrives instead of a blank page.
export const PRERENDERED: string | null =
  document.querySelector('#root > [data-prerender]')?.outerHTML ?? null;
