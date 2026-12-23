import { useState } from 'react';
import type { useLastWrite } from '../lib/lastWrite';
import { isText, useKept } from './useSessionDraft';

/**
 * A text that is written in a box and shown as sent at once. Half written it is kept for the way back;
 * refused, it returns to the box as it was typed.
 */
export function useWrittenBox(
  scope: string,
  stored: string,
  last: ReturnType<typeof useLastWrite<string | null>>,
  save: (text: string | null) => void,
) {
  const kept = useKept(scope, isText);
  const [typed, setTyped] = useState(kept.read);
  const [opened, setOpened] = useState(false);
  /** Since when what was typed is no longer a draft: the write takes over once it shows as on its way. */
  const [sentAt, setSentAt] = useState(Infinity);
  /** The refused one they chose not to keep. */
  const [dropped, setDropped] = useState(0);
  const sending = last?.status === 'pending';
  // Refused, it is where it was written, still to be sent.
  const refused =
    last?.status === 'error' && last.at !== dropped ? (last.variables ?? stored) : null;
  return {
    /** What is in the box; null while it is closed. */
    draft: (last && last.at >= sentAt ? null : typed) ?? refused,
    saved: sending ? (last.variables ?? '') : stored,
    sending,
    /** Opened here, and not found half written: then the cursor goes to it. */
    opened,
    setDraft: (text: string | null) => {
      setTyped(text);
      setOpened(true);
      kept.keep(text);
      setSentAt(Infinity);
      if (text === null && last) setDropped(last.at);
    },
    send: (text: string | null) => {
      setSentAt(Date.now());
      kept.keep(null);
      save(text);
    },
  };
}
