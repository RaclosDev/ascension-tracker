/** The arithmetic of the weight charts, apart from the drawing. */

export interface XY {
  x: number;
  y: number;
}

const DAY = 86_400_000;

/** Up to `most` dates evenly spread between the first and the last, each at its midnight. */
export function spreadDays(from: number, to: number, most = 5): number[] {
  const days = Math.round((to - from) / DAY);
  const steps = Math.min(most - 1, days);
  return [
    ...new Set(
      Array.from({ length: steps + 1 }, (_, i) =>
        // From midday, so that a change of hour in between does not land on the day before.
        new Date(from + (steps ? Math.round((i * days) / steps) : 0) * DAY + DAY / 2).setHours(
          0,
          0,
          0,
          0,
        ),
      ),
    ),
  ];
}

/** One in every so many, always the last one, so that no two labels touch. */
export function thinOut<T extends { x: number }>(ticks: T[], room: number): T[] {
  for (let every = 1; every < ticks.length; every++) {
    const kept = ticks.filter((_, i) => (ticks.length - 1 - i) % every === 0);
    if (kept.every((tick, i) => !i || tick.x - kept[i - 1].x >= room)) return kept;
  }
  return ticks.slice(-1);
}

const slope = (a: XY, b: XY) => (b.y - a.y) / (b.x - a.x);

/** The tangent in the middle of three points that never overshoots them (Fritsch–Carlson, as d3). */
function tangent(a: XY, b: XY, c: XY) {
  const before = slope(a, b);
  const after = slope(b, c);
  const mean = (before * (c.x - b.x) + after * (b.x - a.x)) / (c.x - a.x);
  return (
    (Math.sign(before) + Math.sign(after)) *
      Math.min(Math.abs(before), Math.abs(after), 0.5 * Math.abs(mean)) || 0
  );
}

const at = (n: number) => Math.round(n * 100) / 100;

/** A smooth line through the points that invents no peaks: between two weights it stays between them. */
export function smoothPath(points: XY[]): string {
  if (points.length < 2) return '';
  const last = points.length - 1;
  const tangents = points.map((p, i) =>
    i && i < last ? tangent(points[i - 1], p, points[i + 1]) : 0,
  );
  const end = (a: XY, b: XY, other: number) => (3 * slope(a, b) - other) / 2;
  if (last === 1) tangents.fill(slope(points[0], points[1]));
  else {
    tangents[0] = end(points[0], points[1], tangents[1]);
    tangents[last] = end(points[last - 1], points[last], tangents[last - 1]);
  }
  return points.reduce((path, p, i) => {
    if (!i) return `M${at(p.x)},${at(p.y)}`;
    const from = points[i - 1];
    const third = (p.x - from.x) / 3;
    return `${path}C${at(from.x + third)},${at(from.y + third * tangents[i - 1])},${at(p.x - third)},${at(p.y - third * tangents[i])},${at(p.x)},${at(p.y)}`;
  }, '');
}

/** The stretches between breaks: a list cut wherever `isBreak` says there is nothing. */
export function stretches<T>(items: T[], isBreak: (item: T) => boolean): T[][] {
  const out: T[][] = [[]];
  for (const item of items) {
    if (isBreak(item)) out.push([]);
    else out.at(-1)!.push(item);
  }
  return out.filter((stretch) => stretch.length);
}

/** The position in an ascending list closest to `value`. */
export function nearest(sorted: number[], value: number): number {
  let best = 0;
  sorted.forEach((v, i) => {
    if (Math.abs(v - value) < Math.abs(sorted[best] - value)) best = i;
  });
  return best;
}
