export function getSmartFallbackQueries(originalQuery: string): string[] {
  const queries: string[] = [];
  const q = originalQuery.trim().toLowerCase();

  // Base query first
  queries.push(q);

  const fillers = ['high', 'protein', 'sabor', 'flavor', 'flavour', 'zero', 'sin', 'con'];
  const words = q.split(/\s+/).filter((w) => !fillers.includes(w));

  if (words.length > 0 && words.join(' ') !== q) {
    queries.push(words.join(' '));
  }

  // Try Spanish/English synonyms for common problematic searches
  const synonyms: Record<string, string> = {
    natillas: 'pudding',
    pudding: 'natillas',
  };

  const synonymWords = words.map((w) => synonyms[w] || w);
  if (synonymWords.join(' ') !== words.join(' ')) {
    queries.push(synonymWords.join(' '));
  }

  return [...new Set(queries)];
}

export function normalizeText(text: string | null | undefined): string {
  if (!text) return '';
  return text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

const wordsOf = (text: string) => text.split(/[^\p{L}\p{N}]+/u).filter(Boolean);

/**
 * How well a text answers what is typed: 0 when it starts with it, 1 when its words do, in any order
 * and without accents, 2 when it only has it inside, -1 when it does not.
 */
export function matchRank(text: string, typed: string) {
  const inside = normalizeText(text);
  const asked = normalizeText(typed);
  if (inside.startsWith(asked)) return 0;
  const words = wordsOf(inside);
  // «maria angeles» is «María de los Ángeles», and «#sbd» the tag «sbd».
  const parts = wordsOf(asked);
  if (parts.length && parts.every((part) => words.some((word) => word.startsWith(part)))) return 1;
  return inside.includes(asked) ? 2 : -1;
}

export const matchesText = (text: string, typed: string) => matchRank(text, typed) >= 0;

/** El nombre de un producto de Open Food Facts, en español si lo tiene. */
export const offName = (product: Record<string, unknown>) =>
  String(product.product_name_es || product.product_name || '').trim();

/** «CARREFOUR FRANCE, Carrefour» es «Carrefour»: la más corta, sin mayúsculas corridas. */
export function offBrand(product: Record<string, unknown>): string {
  const brands = String(product.brands ?? '')
    .split(',')
    .map((brand) => brand.trim())
    .filter(Boolean);
  const brand = brands.sort((a, b) => a.length - b.length)[0] ?? '';
  if (brand.length < 5 || brand !== brand.toLocaleUpperCase('es')) return brand;
  return brand
    .toLocaleLowerCase('es')
    .replace(/(^|[\s-])\p{L}/gu, (l) => l.toLocaleUpperCase('es'));
}
