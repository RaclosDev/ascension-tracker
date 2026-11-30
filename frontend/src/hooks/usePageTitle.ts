import { useEffect } from 'react';

const APP = 'Ascension';

/** Names the browser tab after the screen ("Atletas · Ascension") so tabs and history can be told apart. */
export function usePageTitle(title?: string | null) {
  useEffect(() => {
    if (!title) return;
    document.title = `${title} · ${APP}`;
    return () => {
      document.title = APP;
    };
  }, [title]);
}
