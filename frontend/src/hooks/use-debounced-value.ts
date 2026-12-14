import { useEffect, useState } from 'react';

/** {@code value} once it has stopped changing for {@code delay} ms: a search waits for the typing to pause. */
export function useDebouncedValue<T>(value: T, delay = 300): T {
  const [settled, setSettled] = useState(value);
  useEffect(() => {
    const timer = window.setTimeout(() => setSettled(value), delay);
    return () => window.clearTimeout(timer);
  }, [value, delay]);
  return settled;
}
