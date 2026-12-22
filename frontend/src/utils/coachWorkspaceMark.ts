/**
 * The coach's menu pages, marked from the start or the header jumps when their code arrives, and the
 * block editor, which is a coach's page without the `.coach-workspace` frame.
 */
const COACH_HOME =
  /^\/entrenador(\/(atletas|revisiones|planificacion|ajustes|programas\/[^/]+|atletas\/[^/]+\/programas\/[^/]+\/adaptar))?\/?$/;

/**
 * Marks <body data-workspace="coach"> while a `.coach-workspace` is on the page, for mac-athlete.css.
 *
 * Those 147 rules used to ask `body:not(:has(.coach-workspace))`. A :has() on <body> inside :not()
 * makes Chrome restyle the whole document on every node added or removed anywhere (opening a
 * sheet, a menu, a list row): 50-100 ms per tap on a mid-range phone. An attribute costs nothing.
 * The observer runs as a microtask after each React commit, so the mark is there before the paint.
 */
export function watchCoachWorkspace(doc: Document = document) {
  const body = doc.body;
  if (!body || typeof MutationObserver === 'undefined') return () => {};
  const live = doc.getElementsByClassName('coach-workspace');
  const sync = () => {
    const coach = live.length > 0 || COACH_HOME.test(doc.location.pathname);
    if (coach === (body.dataset.workspace === 'coach')) return;
    if (coach) body.dataset.workspace = 'coach';
    else delete body.dataset.workspace;
  };
  sync();
  const observer = new MutationObserver(sync);
  observer.observe(body, {
    childList: true,
    subtree: true,
    attributes: true,
    attributeFilter: ['class'],
  });
  return () => observer.disconnect();
}
