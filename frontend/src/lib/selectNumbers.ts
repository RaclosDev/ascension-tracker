const isNumber = (target: EventTarget | null): target is HTMLInputElement =>
  target instanceof HTMLInputElement &&
  !target.readOnly &&
  (target.type === 'number' || /^(decimal|numeric)$/.test(target.inputMode));

/**
 * Opening a box that already holds a figure selects it, so typing replaces it: with the caret in the
 * middle, 79,45 and «80» became 7980,45. A second tap inside puts the caret where it was tapped.
 */
export function watchNumbers() {
  let opened: HTMLInputElement | null = null;
  const focusIn = (e: FocusEvent) => {
    opened = isNumber(e.target) ? e.target : null;
    opened?.select();
  };
  // The tap that opened it drops the selection when the finger lifts. A stretch picked by dragging stays.
  const click = (e: MouseEvent) => {
    if (opened && e.target === opened && opened.selectionStart === opened.selectionEnd)
      opened.select();
    opened = null;
  };
  const typed = () => {
    opened = null;
  };
  document.addEventListener('focusin', focusIn);
  document.addEventListener('click', click);
  document.addEventListener('keydown', typed, true);
  document.addEventListener('input', typed, true);
  return () => {
    document.removeEventListener('focusin', focusIn);
    document.removeEventListener('click', click);
    document.removeEventListener('keydown', typed, true);
    document.removeEventListener('input', typed, true);
  };
}
