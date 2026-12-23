/** Takes the person to the first field marked as wrong, once it has been painted so. */
export function focusInvalid(within: string): void {
  requestAnimationFrame(() => {
    const field = document.querySelector<HTMLInputElement>(`${within} [aria-invalid="true"]`);
    field?.scrollIntoView?.({ block: 'center' });
    field?.focus({ preventScroll: true });
  });
}
