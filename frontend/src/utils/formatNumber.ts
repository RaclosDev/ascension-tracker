const cache = new Map<number, Intl.NumberFormat>();

/**
 * The one Spanish number format of the app: decimal comma and the thousands dot from four digits
 * (es-ES alone only groups from five, so 2755 kcal sat next to 12.690 kg).
 */
export function esNumber(maxDecimals = 0): Intl.NumberFormat {
  let fmt = cache.get(maxDecimals);
  if (!fmt) {
    fmt = new Intl.NumberFormat('es-ES', {
      maximumFractionDigits: maxDecimals,
      useGrouping: 'always',
    } as unknown as Intl.NumberFormatOptions);
    cache.set(maxDecimals, fmt);
  }
  return fmt;
}

/** A number as text: `formatNumber(2755)` is "2.755", `formatNumber(102.5, 1)` is "102,5". */
export const formatNumber = (value: number, maxDecimals = 0) =>
  esNumber(maxDecimals).format(value);

/** A typed or stored amount ("102.5", 102.5, "87,4") in the app's format; text that is no number stays as it is. */
export function formatAmount(value: string | number, maxDecimals = 2): string {
  const n = typeof value === 'number' ? value : Number(value.trim().replace(',', '.'));
  return typeof value === 'string' && (!value.trim() || !Number.isFinite(n))
    ? value
    : formatNumber(n, maxDecimals);
}
