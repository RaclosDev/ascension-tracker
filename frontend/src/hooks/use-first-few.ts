import { useDeferredValue } from 'react';

/**
 * How many rows to paint: `few` in the first render, the ones that fit the screen, and all of them in the
 * one right behind it. What opens with a tap shows at once instead of waiting for what is below the fold.
 */
export const useFirstFew = (few: number) => useDeferredValue(Infinity, few);
