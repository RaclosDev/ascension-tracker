import { useCallback } from 'react';

const STEPS = 4;

/**
 * A row that must stay in one line whatever it has to say: it is measured, and while it does not fit it
 * gets one more mark in `data-tight` («1», «1 2»…), with which the CSS gives up the least needed first.
 */
export function useFittedRow<T extends HTMLElement>() {
  return useCallback((row: T | null) => {
    if (!row || typeof ResizeObserver !== 'function') return;
    const fits = () => {
      const end =
        row.getBoundingClientRect().right - parseFloat(getComputedStyle(row).paddingRight);
      return [...row.children].every((child) => child.getBoundingClientRect().right <= end + 1);
    };
    const fit = () => {
      const marks: number[] = [];
      row.dataset.fitting = '';
      delete row.dataset.tight;
      while (marks.length < STEPS && !fits()) {
        marks.push(marks.length + 1);
        row.dataset.tight = marks.join(' ');
      }
      // With the last one in place: otherwise it would animate towards it.
      row.getBoundingClientRect();
      delete row.dataset.fitting;
    };
    let width = -1;
    const resized = new ResizeObserver(() => {
      if (row.clientWidth === width) return;
      width = row.clientWidth;
      fit();
    });
    const changed = new MutationObserver(fit);
    resized.observe(row);
    changed.observe(row, { childList: true, characterData: true, subtree: true });
    // The letters of the system are not as wide as ours.
    void document.fonts?.ready.then(() => row.isConnected && fit());
    return () => {
      resized.disconnect();
      changed.disconnect();
    };
  }, []);
}
