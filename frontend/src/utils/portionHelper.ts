function nonNegativeFinite(value: unknown): number {
  if (typeof value !== 'number' && typeof value !== 'string') return 0;
  const number = Number(value);
  return Number.isFinite(number) && number >= 0 ? number : 0;
}

export function getSanitizedKcal(nutriments: Record<string, unknown> | undefined) {
  if (!nutriments) return 0;

  const kcal = nonNegativeFinite(nutriments['energy-kcal_100g'] ?? nutriments['energy-kcal'] ?? 0);
  const protein = nonNegativeFinite(nutriments['proteins_100g'] ?? nutriments['proteins'] ?? 0);
  const carbs = nonNegativeFinite(
    nutriments['carbohydrates_100g'] ?? nutriments['carbohydrates'] ?? 0,
  );
  const fat = nonNegativeFinite(nutriments['fat_100g'] ?? nutriments['fat'] ?? 0);

  // Calculate theoretical calories from macros (Atwater system)
  const theoreticalKcal = protein * 4 + carbs * 4 + fat * 9;

  // Reported kcal more than 30% off the Atwater estimate is usually kJ entered as kcal
  // (about 4.18x) or bad data, so the estimate wins.
  if (Number.isFinite(theoreticalKcal) && theoreticalKcal > 0) {
    const errorMargin = Math.abs(kcal - theoreticalKcal) / theoreticalKcal;
    if (errorMargin > 0.3) {
      return Math.round(theoreticalKcal);
    }
  }

  return Math.round(kcal);
}

/** El paquete entero: se ofrece como cantidad, no como la ración de partida. */
const WHOLE_PACK = 'Envase';

/** Lo que pesa una unidad de un producto en varias («4 x 125 g»), si se sabe. */
export const unitPortion = <T extends { label: string }>(portions: T[]) =>
  portions.find((portion) => portion.label.startsWith('1 '));

export function extractPortions(product: Record<string, unknown>) {
  const portions: { label: string; amount: number }[] = [];

  // Try to parse 'quantity' e.g. "4 x 62,5 g" or "125g": only a multipack says what one unit weighs;
  // a single figure is the whole pack.
  if (product.quantity && typeof product.quantity === 'string') {
    const unit = product.quantity.match(/\d+\s*x\s*(\d+(?:[.,]\d+)?)\s*g/i);
    const match = unit ?? product.quantity.match(/(\d+(?:[.,]\d+)?)\s*g/i);
    const amount = Number(match?.[1].replace(',', '.'));
    if (Number.isFinite(amount) && amount > 0) {
      portions.push({ label: unit ? '1 ud' : WHOLE_PACK, amount });
    }
  }

  // OFF normalizes mass to g and volume to ml; volume cannot become grams.
  if (product.product_quantity && product.product_quantity_unit === 'g') {
    const amount = Number(product.product_quantity);
    if (
      Number.isFinite(amount) &&
      amount > 0 &&
      !portions.some((p: { amount: number }) => p.amount === amount)
    ) {
      portions.push({ label: WHOLE_PACK, amount });
    }
  }

  return portions;
}
