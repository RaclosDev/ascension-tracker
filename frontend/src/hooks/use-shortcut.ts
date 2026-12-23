import { useEffect, useEffectEvent } from 'react';
import { useSearchParams } from 'react-router-dom';

/**
 * The shortcuts of the app's icon (`shortcuts` in public/manifest.json) open a page with `?abrir=1`: its
 * main action starts by itself, once, as soon as the page can take it.
 */
export function useShortcut(ready: boolean, open: () => void) {
  const [params, setParams] = useSearchParams();
  const asked = params.has('abrir');
  const run = useEffectEvent(() => {
    const next = new URLSearchParams(params);
    next.delete('abrir');
    setParams(next, { replace: true });
    open();
  });
  useEffect(() => {
    if (asked && ready) run();
  }, [asked, ready]);
}
