import { normalizeString } from './workout/format';
import { tolerance, withinDistance } from './typos';

const FILLER = /^(de|del|con|en|a|al|la|el|los|las|y)$/;
const words = (text: string) => text.split(/[^a-z0-9ñ%]+/).filter(Boolean);

const plain = new Map<string, string>();
/** The same few hundred names are read again at every key: once without accents is enough. */
function normalized(name: string) {
  let text = plain.get(name);
  if (text === undefined) {
    if (plain.size > 5000) plain.clear();
    plain.set(name, (text = normalizeString(name)));
  }
  return text;
}

export interface FoodQuery {
  /** Every word typed is in the name, in any order. Higher is a better match; 0 is none. */
  score: (name: string) => number;
  /** The same, forgiving a slip per word: for when nothing matches as it was typed. */
  close: (name: string) => boolean;
}

export function foodQuery(query: string): FoodQuery {
  const q = normalizeString(query.trim());
  const typed = words(q);
  const meaning = typed.filter((word) => !FILLER.test(word));
  const wanted = meaning.length ? meaning : typed;
  return {
    score: (name) => {
      const text = normalized(name);
      if (text.startsWith(q)) return 3;
      if (text.includes(q)) return 2;
      return wanted.length > 0 && wanted.every((word) => text.includes(word)) ? 1 : 0;
    },
    close: (name) => {
      const text = normalized(name);
      const own = words(text);
      return (
        wanted.length > 0 &&
        wanted.every(
          (word) =>
            text.includes(word) ||
            (tolerance(word) > 0 &&
              own.some((token) => withinDistance(word, token, tolerance(word)))),
        )
      );
    },
  };
}

/** As it was typed; only when none of `names` matches, forgiving a slip. The same in every food search. */
export function foodMatcher(query: string, names: string[]) {
  const asked = foodQuery(query);
  const direct = names.some((name) => asked.score(name) > 0);
  return <T>(list: T[], nameOf: (item: T) => string): T[] =>
    direct ? matchFoods(list, nameOf, asked) : list.filter((item) => asked.close(nameOf(item)));
}

/** What matches, best first; equals stay in the order they came. */
export function matchFoods<T>(list: T[], nameOf: (item: T) => string, query: FoodQuery): T[] {
  return list
    .map((item) => ({ item, score: query.score(nameOf(item)) }))
    .filter(({ score }) => score > 0)
    .sort((a, b) => b.score - a.score)
    .map(({ item }) => item);
}
