import type { MouseEvent } from 'react';

/**
 * For a save button at the foot of a form: pressing it with a field focused would bring the bottom
 * bar back (it hides while typing) right under the finger, and the bar would take the click.
 */
export const keepFocus = (event: MouseEvent) => event.preventDefault();
