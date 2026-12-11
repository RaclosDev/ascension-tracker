let sheets: Promise<void> | null = null;

/**
 * The look's own sheets (mac.css, mac-athlete.css) live outside the main bundle to keep it light.
 * Never rejects: without them the page still works, dressed in the base styles.
 */
export function loadAppStyles(): Promise<void> {
  sheets ??= Promise.all([import('../mac.css'), import('../mac-athlete.css')]).then(
    () => undefined,
    () => {
      sheets = null;
    },
  );
  return sheets;
}
