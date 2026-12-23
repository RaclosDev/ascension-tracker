import { useCallback, useSyncExternalStore } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { isNetworkError } from '../queryClient';
import {
  keepWeek,
  readWeek,
  sameContent,
  useSaveWeek,
  type SavedWeek,
  type WeekContent,
} from './weeks';

const KEPT = 5;
const NONE: readonly WeekContent[] = [];
/** What was sent without hearing back, by week: any of it may have been saved. Lives past the editor. */
const lost = new Map<string, readonly WeekContent[]>();
const watching = new Set<() => void>();
const setLost = (key: string, contents: readonly WeekContent[]) => {
  if (contents.length) lost.set(key, contents);
  else lost.delete(key);
  for (const tell of watching) tell();
};
const watch = (tell: () => void) => {
  watching.add(tell);
  return () => void watching.delete(tell);
};

/**
 * Saves a week. When an earlier try was left without an answer, it looks at what the server has first:
 * if it is one of ours, this goes on top of it instead of passing for a change made elsewhere.
 */
export function useSendWeek(linkId: string, week: string) {
  const key = `${linkId}:${week}`;
  const cache = useQueryClient();
  const { mutateAsync } = useSaveWeek(linkId, week);
  const unheard = useSyncExternalStore(watch, () => lost.get(key) ?? NONE);
  const send = useCallback(
    async (value: SavedWeek): Promise<SavedWeek> => {
      let version = value.version;
      const sent = lost.get(key) ?? NONE;
      if (sent.length) {
        const now = await readWeek(linkId, week);
        if (now.version !== version && sent.some((ours) => sameContent(ours, now.content))) {
          if (sameContent(now.content, value.content)) {
            setLost(key, NONE);
            keepWeek(cache, linkId, now);
            return now;
          }
          version = now.version;
        }
      }
      try {
        const saved = await mutateAsync({ ...value, version });
        setLost(key, NONE);
        return saved;
      } catch (cause) {
        if (isNetworkError(cause))
          setLost(key, [...(lost.get(key) ?? NONE), value.content].slice(-KEPT));
        throw cause;
      }
    },
    [cache, key, linkId, mutateAsync, week],
  );
  /** Whether what the server has is something sent from here. */
  const isOurs = useCallback(
    (content: WeekContent) => unheard.some((ours) => sameContent(ours, content)),
    [unheard],
  );
  return { send, isOurs };
}
