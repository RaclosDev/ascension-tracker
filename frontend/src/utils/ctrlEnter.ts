import type { KeyboardEvent } from 'react';

/** Ctrl+Enter (⌘+Enter) presses the button that sends the form, when it can be pressed. */
export function ctrlEnter(event: KeyboardEvent<HTMLTextAreaElement>) {
  if (event.key !== 'Enter' || event.repeat || !(event.ctrlKey || event.metaKey)) return;
  event.preventDefault();
  event.currentTarget.form
    ?.querySelector<HTMLButtonElement>('button[type="submit"]:not(:disabled)')
    ?.click();
}
