/** Marks the empty field in red and puts the cursor in it; typing clears the mark. */
export function askField(field: HTMLElement | null) {
  if (!field) return;
  field.setAttribute('aria-invalid', 'true');
  field.addEventListener('input', () => field.removeAttribute('aria-invalid'), { once: true });
  field.focus();
}
