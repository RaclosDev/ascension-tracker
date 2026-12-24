import { useEffect, useRef, useState } from 'react';

const KEY = 'onboardingStep';

const stepInHistory = (state: unknown): number | null => {
  const step = (state as Record<string, unknown> | null)?.[KEY];
  return typeof step === 'number' ? step : null;
};
// The router keeps its own things in the entry.
const entry = (step: number) => ({ ...(window.history.state as object | null), [KEY]: step });

/**
 * The steps of the welcome, each with its entry in the history: «Atrás» on the phone goes to the
 * previous one instead of leaving the screen.
 */
export function useOnboardingSteps(initial: number) {
  const [step, setStep] = useState(initial);
  const leaving = useRef(false);

  useEffect(() => {
    // After a reload the entries are still there; coming back after signing in again, they are not.
    if (stepInHistory(window.history.state) !== initial) {
      window.history.replaceState(entry(0), '');
      for (let n = 1; n <= initial; n++) window.history.pushState(entry(n), '');
    }
    const onPop = (event: PopStateEvent) => {
      if (!leaving.current) setStep(stepInHistory(event.state) ?? 0);
    };
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, [initial]);

  const goTo = (next: number) => {
    window.history.pushState(entry(next), '');
    setStep(next);
  };
  const goBackTo = (previous: number) => window.history.go(previous - step);
  /** Once finished: without it «Atrás» in the app would go through the steps, with nothing to show. */
  const leave = async () => {
    if (step === 0) return;
    leaving.current = true;
    await new Promise<void>((resolve) => {
      window.addEventListener('popstate', () => resolve(), { once: true });
      window.setTimeout(resolve, 500);
      window.history.go(-step);
    });
  };

  return { step, goTo, goBackTo, leave };
}
