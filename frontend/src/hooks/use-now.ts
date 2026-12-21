import { useLayoutEffect, useState } from 'react';

export function useNow(enabled = true, interval = 250) {
  const [now, setNow] = useState(() => Date.now());

  // Before painting: while it was off the clock stood still, and the first frame would show that old time.
  useLayoutEffect(() => {
    if (!enabled) return;
    setNow(Date.now());
    const id = window.setInterval(() => setNow(Date.now()), interval);
    return () => window.clearInterval(id);
  }, [enabled, interval]);

  return now;
}
