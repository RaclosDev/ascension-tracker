import { uid } from '@/lib/utils';

/** Exercises with the same id, one after another, are done in turns. */
interface Joined {
  /** The server answers null for none. */
  supersetId?: string | null;
}

const alone = <T extends Joined>(row: T): T => {
  const rest = { ...row };
  delete rest.supersetId;
  return rest;
};
const inTurns = (a: Joined | undefined, b: Joined | undefined) =>
  !!a?.supersetId && a.supersetId === b?.supersetId;

const together = <T extends Joined>(rows: T[], id: string) => {
  const at = rows.flatMap((row, i) => (row.supersetId === id ? [i] : []));
  return at.length > 1 && at[at.length - 1] - at[0] === at.length - 1;
};

/**
 * After taking one away or moving it, nobody stays paired with someone who is no longer beside them.
 * A coach may pair two that are apart: that pair is left as it was.
 */
function tidy<T extends Joined>(before: T[], after: T[]): T[] {
  return after.map((row, i) => {
    const id = row.supersetId;
    if (!id) return row;
    if (after.filter((other) => other.supersetId === id).length < 2) return alone(row);
    if (!together(before, id) || together(after, id)) return row;
    return inTurns(after[i - 1], row) || inTurns(row, after[i + 1]) ? row : alone(row);
  });
}

// The same lists each time: what is read from the store must not look new.
const JOIN = ['join'] as const;
const SPLIT = ['split'] as const;
const BOTH = ['split', 'join'] as const;
const NOTHING = [] as const;

export const isJoined = (rows: Joined[], index: number) => inTurns(rows[index], rows[index + 1]);

/** What the menu offers for a row: turns with the next one, or undoing the ones it has. */
export const supersetActions = (rows: Joined[], index: number): readonly ('join' | 'split')[] => {
  if (isJoined(rows, index)) return SPLIT;
  const last = index + 1 >= rows.length;
  if (rows[index]?.supersetId) return last ? SPLIT : BOTH;
  return last ? NOTHING : JOIN;
};

/** Does the row in turns with the one after it; two groups that touch become one. */
export function joinNext<T extends Joined>(rows: T[], index: number): T[] {
  const next = rows[index + 1];
  if (!rows[index] || !next) return rows;
  const mine = rows[index].supersetId;
  const id = mine || next.supersetId || `superset_${uid()}`;
  const theirs = next.supersetId;
  return rows.map((row, i) =>
    i === index || i === index + 1 || (!!theirs && row.supersetId === theirs)
      ? { ...row, supersetId: id }
      : row,
  );
}

/** Cuts the turns after the row, or before it when it is the last of them. */
export function split<T extends Joined>(rows: T[], index: number): T[] {
  const id = rows[index]?.supersetId;
  if (!id) return rows;
  const cut = isJoined(rows, index) ? index + 1 : index;
  const second = `superset_${uid()}`;
  const parted = rows.map((row, i) =>
    row.supersetId === id && i >= cut ? { ...row, supersetId: second } : row,
  );
  return tidy(parted, parted);
}

/** One place up or down; past a group as a whole, so nothing lands in the middle of its turns. */
export function moveRow<T extends Joined>(rows: T[], index: number, dir: -1 | 1): T[] {
  let to = index + dir;
  if (!rows[index] || to < 0 || to >= rows.length) return rows;
  if (!inTurns(rows[index], rows[to])) while (inTurns(rows[to], rows[to + dir])) to += dir;
  const next = [...rows];
  const [row] = next.splice(index, 1);
  next.splice(to, 0, row);
  return tidy(rows, next);
}

export const removeRow = <T extends Joined>(rows: T[], index: number): T[] =>
  tidy(
    rows,
    rows.filter((_, i) => i !== index),
  );

/** The same turns under ids of their own: each session has its own. */
export function freshGroups() {
  const ids = new Map<string | number, string>();
  return (group: string | number | null | undefined): { supersetId?: string } => {
    if (group == null || group === '') return {};
    if (!ids.has(group)) ids.set(group, `superset_${uid()}`);
    return { supersetId: ids.get(group) };
  };
}

/** The groups numbered from one, as a template keeps them. */
export function groupNumbers(rows: Joined[]): (number | null)[] {
  const numbers = new Map<string, number>();
  return rows.map(({ supersetId }) => {
    if (!supersetId) return null;
    if (!numbers.has(supersetId)) numbers.set(supersetId, numbers.size + 1);
    return numbers.get(supersetId)!;
  });
}
