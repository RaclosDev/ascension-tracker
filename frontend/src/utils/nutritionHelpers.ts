import { BasePortion, Portion } from '../types/nutrition';
import { normalizeString } from '../lib/workout/format';
import { formatNumber } from './formatNumber';

/** «1 ud», «1 cazo» o el antiguo «1 ud (125g)»: solo el nombre de la ración, sin cifras repetidas. */
export const portionName = (label: string) =>
  label.replace(/^1\s+/, '').replace(/\s*\([\d.,]+\s*g\)$/i, '');

/** «50 g» o «200 ml» son cantidades, no raciones con nombre: esas se cuentan en gramos. */
export const isPlainAmount = (label: string) => /^[\d.,]+\s*(g|ml)$/i.test(label.trim());

/** Pasarse de verdad: hasta un 5 % por encima es dar en el objetivo. Inicio y Nutrición avisan igual. */
export const isOverTarget = (eaten: number, target: number) => target > 0 && eaten > target * 1.05;

/** El reparto en porcentajes enteros que suman 100: el resto va a los decimales más altos. */
export function wholeShares(parts: number[]): number[] {
  const total = parts.reduce((sum, part) => sum + part, 0);
  if (total <= 0) return parts.map(() => 0);
  const exact = parts.map((part) => (part / total) * 100);
  const shares = exact.map(Math.floor);
  const left = 100 - shares.reduce((sum, share) => sum + share, 0);
  exact
    .map((value, i) => ({ i, rest: value - shares[i] }))
    .sort((a, b) => b.rest - a.rest)
    .slice(0, left)
    .forEach(({ i }) => shares[i]++);
  return shares;
}

export const roundAmount = (value: number) => Math.round(value * 100) / 100;

/** 100 «g» por ración: así se apunta una receta, y al cambiar la cantidad cambian sus macros. */
export const GRAMS_PER_SERVING = 100;

/** Kcal written down alone, when nobody says what they were. */
export const UNNAMED_FOOD = 'Comida fuera';

/**
 * A logged line as the food it was: a planned meal is logged as «Merienda: Nueces» or
 * «Comida: Lentejas · 1 ración», and the app shows «Nueces» and the kcal of one serving.
 */
export function recentFood(product: string): { name: string; servings: number | null } {
  const portion = product.match(/\s·\s([\d.,]+)\s(?:ración|raciones)$/);
  const name = product
    .replace(/^[^:·]{1,30}:\s+/, '')
    .replace(/\s·\s[\d.,]+\s(?:ración|raciones)$/, '');
  const servings = portion ? Number(portion[1].replace(',', '.')) : null;
  return { name, servings: servings && servings > 0 ? servings : null };
}

/** El nombre de un registro dentro de su comida: «Desayuno: Avena» en Desayuno es «Avena». */
export function logName(product: string, mealName: string): string {
  const { name, servings } = recentFood(product);
  const prefix = /^([^:·]{1,30}):\s+/.exec(product)?.[1];
  if (prefix && normalizeString(prefix).trim() === normalizeString(mealName).trim()) return name;
  return servings ? product.replace(/\s·\s[^·]+$/, '') : product;
}

/** La ración con la que se cuenta un registro, si tiene: la del alimento o la de la receta pautada. */
export function logPortion(log: {
  product: string;
  portionsJson?: string | null;
}): BasePortion | null {
  return (
    getBasePortion(log.portionsJson ?? null) ??
    (recentFood(log.product).servings ? { label: 'ración', amount: GRAMS_PER_SERVING } : null)
  );
}

/** «2 envases», «3 rebanadas de pan»: only the first word changes. */
export function portionPlural(label: string, count: number): string {
  if (count <= 1 || roundAmount(count) === 1) return label;
  return label.replace(/^(\p{L}+)(?=\s|$)/u, (word) => {
    if (/^(ud|g|ml|cl|kg|l|cm|oz)$/i.test(word) || /[sx]$/i.test(word)) return word;
    if (/z$/i.test(word)) return word.replace(/z$/i, 'ces');
    if (/[aeiouáéó]$/i.test(word)) return `${word}s`;
    return `${word.replace(/ó(?=n$)/, 'o')}es`;
  });
}

/** Una receta se guarda como 100 g por ración: esos gramos no son de verdad y no se enseñan. */
export const isServing = (portion: BasePortion | null | undefined) =>
  portion?.amount === GRAMS_PER_SERVING &&
  normalizeString(portion.label).replace(/^1\s+/, '') === 'racion';

/** «1,5 raciones», «2 ud (125 g)» o «150 g». */
export function amountText(quantity: number, portion: BasePortion | null): string {
  const grams = `${formatNumber(quantity, 1)} g`;
  if (!portion) return grams;
  const count = quantity / portion.amount;
  const times = formatNumber(count, 2);
  if (isServing(portion)) return `${times} ${roundAmount(count) === 1 ? 'ración' : 'raciones'}`;
  return `${times} ${portionPlural(portion.label, count)} (${grams})`;
}

export const getBasePortion = (portionsJson: string | null): BasePortion | null => {
  if (!portionsJson) return null;
  try {
    const parsed: unknown = JSON.parse(portionsJson);
    if (!Array.isArray(parsed)) return null;
    const portions = parsed.filter(
      (value: unknown): value is Portion =>
        value !== null &&
        typeof value === 'object' &&
        'label' in value &&
        'amount' in value &&
        typeof value.label === 'string' &&
        value.label.trim().length > 0 &&
        !isPlainAmount(value.label) &&
        !value.label.startsWith('Envase') &&
        typeof value.amount === 'number' &&
        Number.isFinite(value.amount) &&
        value.amount > 0,
    );
    const base = portions.find((portion) => portion.label.startsWith('1 '));
    if (base) return { label: portionName(base.label), amount: base.amount };
    const first = portions[0];
    if (first) return { label: portionName(first.label), amount: first.amount };
    return null;
  } catch {
    return null;
  }
};

/**
 * Determina si un producto de la lista de recientes (o cualquier nombre de producto)
 * ya se encuentra registrado en los alimentos guardados (savedFoods) o recetas (recipes).
 */
export function isFoodRegistered(
  productName: string | null | undefined,
  savedFoods: Array<{ name?: string | null; brand?: string | null }> = [],
  recipes: Array<{ name?: string | null }> = [],
): boolean {
  if (!productName) return false;
  const normProduct = normalizeString(productName).trim().replace(/\s+/g, ' ');
  if (!normProduct) return false;
  // The diary writes a recipe down as «Pasta (Receta)».
  const recipeName = normProduct.replace(/ \(receta\)$/, '');

  const match = normProduct.match(/^(.+?)\s*\((.+?)\)$/);
  const parsedName = match ? match[1].trim() : '';
  const parsedBrand = match ? match[2].trim() : '';

  const inSaved = savedFoods.some((sf) => {
    if (!sf || !sf.name) return false;
    const normName = normalizeString(sf.name).trim().replace(/\s+/g, ' ');
    if (!normName) return false;

    // Coincidencia directa con sf.name (ej. "filete ternera" o "Pan (Dia)")
    if (normName === normProduct) return true;

    const brandRaw = sf.brand ? sf.brand.trim() : '';
    const isGeneric =
      brandRaw.toLowerCase() === 'genérico' || brandRaw.toLowerCase() === 'generico';
    const normBrand =
      !isGeneric && brandRaw ? normalizeString(brandRaw).trim().replace(/\s+/g, ' ') : '';

    // Si sf tiene marca, comparar con "Nombre (Marca)"
    if (normBrand) {
      const combined = `${normName} (${normBrand})`;
      if (combined === normProduct) return true;
    }

    // Si el producto a buscar venía con formato "Nombre (Marca)", comparar por partes
    if (parsedName && parsedBrand) {
      if (normName === parsedName && normBrand === parsedBrand) {
        return true;
      }
    }

    return false;
  });

  if (inSaved) return true;

  const inRecipes = recipes.some((r) => {
    if (!r || !r.name) return false;
    const normName = normalizeString(r.name).trim().replace(/\s+/g, ' ');
    return normName === normProduct || normName === recipeName;
  });

  return inRecipes;
}

/** Nobody eats more than this of one food in a sitting: beyond it, it is a slip of the finger. */
export const MAX_AMOUNT = 10_000;
export const validAmount = (quantity: number) => quantity > 0 && quantity <= MAX_AMOUNT;
