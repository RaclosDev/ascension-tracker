/** A box to tick or a slider takes the focus without a keyboard. */
const NO_KEYBOARD = /^(checkbox|radio|range|file|button|submit|reset|color|image)$/;
const typesInto = (target: EventTarget | null) =>
  target instanceof HTMLTextAreaElement ||
  (target instanceof HTMLInputElement && !NO_KEYBOARD.test(target.type));

/**
 * Marks the page while something is being typed, which takes the bottom bar away. Leaving a field to
 * press a button brings the bar back only once the press is over: coming up under the finger, it took
 * the press meant for «Guardar».
 */
export function watchKeyboard() {
  let pressed = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const close = () => {
    if (pressed || typesInto(document.activeElement)) return;
    document.body.classList.remove('keyboard-open');
  };
  const later = () => {
    clearTimeout(timer);
    timer = setTimeout(close, 0);
  };
  const focusIn = (e: FocusEvent) => {
    if (typesInto(e.target)) document.body.classList.add('keyboard-open');
  };
  const focusOut = (e: FocusEvent) => {
    if (typesInto(e.target)) later();
  };
  const down = () => {
    pressed = true;
  };
  const up = () => {
    pressed = false;
    later();
  };
  document.addEventListener('focusin', focusIn);
  document.addEventListener('focusout', focusOut);
  document.addEventListener('mousedown', down, true);
  document.addEventListener('mouseup', up, true);
  return () => {
    clearTimeout(timer);
    document.removeEventListener('focusin', focusIn);
    document.removeEventListener('focusout', focusOut);
    document.removeEventListener('mousedown', down, true);
    document.removeEventListener('mouseup', up, true);
  };
}
