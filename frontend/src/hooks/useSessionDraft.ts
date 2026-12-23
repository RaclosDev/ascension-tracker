import { useEffect, useState } from 'react';
import { useAuth } from '../context/AuthContext';
import { readDraft, removeDraft, writeDraft } from '../lib/sessionDrafts';
import { getWorkoutAccount } from '../lib/workout/accountIdentity';
import { isCoachTourFrame } from '../components/coach/tour/frame';

export function useSessionDraft<T>(
  scope: string,
  initial: T,
  validate: (value: unknown) => value is T,
) {
  const { user } = useAuth();
  const tour = isCoachTourFrame();
  const key = `${user?.email ?? 'anonymous'}:${scope}`;
  const restore = () => {
    const restored = user && !tour ? readDraft(key, validate) : null;
    return {
      key,
      value: restored?.value ?? initial,
      dirty: restored !== null,
      persisted: restored?.persisted ?? true,
    };
  };
  const [state, setState] = useState(restore);
  // Reset before rendering a different account or record, even if its form stays mounted.
  if (state.key !== key) setState(restore());
  useEffect(() => {
    if (!state.dirty || tour) return;
    const warn = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = '';
    };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [state.dirty, tour]);

  const setValue = (value: T) => {
    const persisted = user && !tour ? writeDraft(key, value) : false;
    setState({ key, value, dirty: true, persisted });
  };
  const clear = () => {
    if (!tour) removeDraft(key);
    setState({ key, value: initial, dirty: false, persisted: true });
  };
  return {
    value: state.dirty ? state.value : initial,
    setValue,
    clear,
    dirty: state.dirty,
    notice: state.dirty
      ? state.persisted
        ? 'Borrador sin enviar'
        : 'Borrador sin guardar: no cierres la app'
      : null,
  };
}

export const isText = (value: unknown): value is string => typeof value === 'string';

/** Where a box that opens and closes leaves what was being written in it; `keep(null)` forgets it. */
export function useKept<T>(scope: string, validate: (value: unknown) => value is T) {
  const account = getWorkoutAccount();
  const key = `${account ?? 'anonymous'}:${scope}`;
  const active = !!account && !isCoachTourFrame();
  return {
    read: () => (active ? (readDraft(key, validate)?.value ?? null) : null),
    keep: (value: T | null) => {
      if (value === null) removeDraft(key);
      else if (active) writeDraft(key, value);
    },
  };
}
