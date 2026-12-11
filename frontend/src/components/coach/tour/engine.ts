import type { CoachTourStep } from './steps';

export interface TourRect {
  top: number;
  left: number;
  width: number;
  height: number;
}

const right = (rect: TourRect) => rect.left + rect.width;
const bottom = (rect: TourRect) => rect.top + rect.height;

export function visibleTarget(doc: Document, selector: string) {
  return [...doc.querySelectorAll<HTMLElement>(selector)].find((element) => {
    const rect = element.getBoundingClientRect();
    return (
      rect.width > 0 &&
      rect.height > 0 &&
      // A drawer parked off one side has a size but is not on screen.
      rect.right > 0 &&
      rect.left < (doc.defaultView?.innerWidth ?? Infinity) &&
      doc.defaultView?.getComputedStyle(element).visibility !== 'hidden'
    );
  });
}

/** The smallest box around every given one. */
export function unionRect(rects: TourRect[]): TourRect | null {
  if (!rects.length) return null;
  const left = Math.min(...rects.map((rect) => rect.left));
  const top = Math.min(...rects.map((rect) => rect.top));
  return {
    left,
    top,
    width: Math.max(...rects.map(right)) - left,
    height: Math.max(...rects.map(bottom)) - top,
  };
}

function overlap(a: TourRect, b: TourRect) {
  const width = Math.min(right(a), right(b)) - Math.max(a.left, b.left);
  const height = Math.min(bottom(a), bottom(b)) - Math.max(a.top, b.top);
  return width > 0 && height > 0 ? width * height : 0;
}

/**
 * Where the guide's card goes: beside what it points at, never on top of it, off whatever else
 * the step needs in sight and, of what is left, over the emptiest part of the screen. `busy`
 * says how much of a box is taken by things to read or press, from 0 to 1.
 */
export function placeCard(
  hole: TourRect | null,
  card: { width: number; height: number },
  viewport: { width: number; height: number },
  keep: TourRect[] = [],
  busy: (box: TourRect) => number = () => 0,
) {
  const margin = 12;
  const gap = 14;
  const clamp = (left: number, top: number) => ({
    left: Math.max(margin, Math.min(left, viewport.width - card.width - margin)),
    top: Math.max(margin, Math.min(top, viewport.height - card.height - margin)),
  });
  if (!hole) return clamp((viewport.width - card.width) / 2, (viewport.height - card.height) / 2);
  // On a phone the card is a sheet at whichever edge is further from what it points at.
  if (viewport.width < 640) {
    const below = viewport.height - bottom(hole);
    return clamp(margin, below >= hole.top ? viewport.height : 0);
  }
  const endX = viewport.width - card.width - margin;
  const endY = viewport.height - card.height - margin;
  const candidates = [
    [right(hole) + gap, hole.top],
    [right(hole) + gap, bottom(hole) - card.height],
    [hole.left - gap - card.width, hole.top],
    [hole.left - gap - card.width, bottom(hole) - card.height],
    [hole.left, bottom(hole) + gap],
    [right(hole) - card.width, bottom(hole) + gap],
    [hole.left, hole.top - gap - card.height],
    [right(hole) - card.width, hole.top - gap - card.height],
    [endX, endY],
    [margin, endY],
    [endX, margin],
    [margin, margin],
    // And a coarse sweep of the whole screen, for when everything near the target is taken.
    ...[0, 1, 2, 3].flatMap((column) =>
      [0, 1, 2].map((row) => [
        margin + ((endX - margin) * column) / 3,
        margin + ((endY - margin) * row) / 2,
      ]),
    ),
  ].map(([left, top]) => clamp(left, top));
  const centreX = hole.left + hole.width / 2;
  const centreY = hole.top + hole.height / 2;
  let best = candidates[0];
  let bestCost = Infinity;
  for (const position of candidates) {
    const box = { ...position, ...card };
    const distance = Math.hypot(
      position.left + card.width / 2 - centreX,
      position.top + card.height / 2 - centreY,
    );
    const covered = overlap(box, hole);
    const cost =
      // Sitting on what the step points at is the one thing the card never does by choice.
      (covered > 0 ? 1e8 : 0) +
      covered * 0.5 +
      keep.reduce((sum, rect) => sum + overlap(box, rect), 0) * 3 +
      busy(box) * card.width * card.height * 1.5 +
      distance * 60;
    if (cost < bestCost) {
      best = position;
      bestCost = cost;
    }
  }
  return best;
}

/** What the coach has to do, or just read, before this step lets them go on. */
export const stepIsTask = (step: CoachTourStep) => !!(step.until || step.untilPath || step.watch);

export function stepOnPath(step: CoachTourStep, path: string) {
  return step.path === undefined || step.path === path || !!step.at?.(path);
}

/** Whether the task of a step is done; `before` is what {@link CoachTourStep.watch} read at its start. */
export function stepDone(step: CoachTourStep, doc: Document, path: string, before: string | null) {
  if (step.untilPath && !step.untilPath.test(path)) return false;
  if (step.until && !visibleTarget(doc, step.until)) return false;
  if (step.watch && (before === null || step.watch(doc) === before)) return false;
  return stepIsTask(step);
}

/** Types into a field the way a person would, so React sees the change. */
export function typeInto(element: HTMLElement, text: string) {
  const view = element.ownerDocument.defaultView;
  if (!view) return;
  // Focus in and out, as typing does: some fields only keep what was typed when they lose it.
  element.focus({ preventScroll: true });
  const proto =
    element.tagName === 'TEXTAREA'
      ? view.HTMLTextAreaElement.prototype
      : view.HTMLInputElement.prototype;
  Object.getOwnPropertyDescriptor(proto, 'value')?.set?.call(element, text);
  element.dispatchEvent(new view.Event('input', { bubbles: true }));
  element.blur();
}
