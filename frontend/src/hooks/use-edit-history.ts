import { useEffect, useRef } from 'react';

const STEPS = 30;
/** Typing on in the same field is one step until it pauses this long. */
const PAUSE_MS = 1_500;

const isField = (el: Element | null): el is HTMLInputElement | HTMLTextAreaElement =>
  el instanceof HTMLTextAreaElement ||
  (el instanceof HTMLInputElement && !/^(checkbox|radio|range|button|file)$/.test(el.type));

/**
 * Ctrl+Z and Ctrl+Y over everything edited on a screen. It keeps the contents themselves, never copies,
 * and only while the screen is open. Inside a field being written in, the keys stay the field's own.
 *
 * `version` changes when what is on screen comes from the server: the same content is a save, another
 * one is somebody else's, and there is nothing of ours to undo over it.
 */
export function useEditHistory<T>({
  content,
  version,
  same,
  enabled,
  apply,
}: {
  content: T;
  version: number;
  same: (a: T, b: T) => boolean;
  enabled: boolean;
  apply: (content: T) => void;
}) {
  const undo = useRef<T[]>([]);
  const redo = useRef<T[]>([]);
  const shown = useRef({ content, version });
  /** Set when the next change is ours, not an edit. */
  const travelling = useRef(false);
  /** The field being written in, as it was when it was entered. */
  const field = useRef<{ el: Element; was: string } | null>(null);
  /** The browser undoing inside the field: it goes back over our steps, it is not a new one. */
  const native = useRef(false);
  const last = useRef<{ el: Element | null; at: number }>({ el: null, at: 0 });

  useEffect(() => {
    const before = shown.current;
    if (before.content === content && before.version === version) return;
    shown.current = { content, version };
    const undone = native.current;
    native.current = false;
    if (before.content === content) return;
    if (travelling.current) {
      travelling.current = false;
      const el = document.activeElement;
      if (isField(el)) field.current = { el, was: el.value };
      return;
    }
    if (same(before.content, content)) return;
    if (before.version !== version) {
      undo.current = [];
      redo.current = [];
      return;
    }
    if (undone) {
      const top = undo.current.at(-1);
      if (top !== undefined && same(top, content)) undo.current.pop();
      return;
    }
    const el = isField(document.activeElement) ? document.activeElement : null;
    const now = performance.now();
    const goesOn = !!el && last.current.el === el && now - last.current.at < PAUSE_MS;
    last.current = { el, at: now };
    redo.current = [];
    if (goesOn && undo.current.length) return;
    undo.current = [...undo.current, before.content].slice(-STEPS);
  }, [content, version, same]);

  const step = useRef<(back: boolean) => boolean>(() => false);
  useEffect(() => {
    step.current = (back) => {
      if (!enabled) return false;
      const [from, to] = back ? [undo.current, redo.current] : [redo.current, undo.current];
      const next = from.pop();
      if (next === undefined) return false;
      to.push(shown.current.content);
      travelling.current = true;
      last.current = { el: null, at: 0 };
      apply(next);
      return true;
    };
  });

  useEffect(() => {
    const enter = (e: FocusEvent) => {
      const el = e.target as Element | null;
      field.current = isField(el) ? { el, was: el.value } : null;
    };
    const key = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey) || e.altKey || e.defaultPrevented) return;
      const letter = e.key.toLowerCase();
      const back = letter === 'z' && !e.shiftKey;
      if (!back && letter !== 'y' && !(letter === 'z' && e.shiftKey)) return;
      const el = document.activeElement;
      if (el?.closest('[role="dialog"], [role="alertdialog"], dialog')) return;
      if (isField(el) && (field.current?.el !== el || field.current.was !== el.value)) return;
      if (step.current(back)) e.preventDefault();
    };
    const input = (e: Event) => {
      native.current = !!(e as InputEvent).inputType?.startsWith('history');
    };
    document.addEventListener('input', input, true);
    document.addEventListener('focusin', enter);
    document.addEventListener('keydown', key);
    return () => {
      document.removeEventListener('input', input, true);
      document.removeEventListener('focusin', enter);
      document.removeEventListener('keydown', key);
    };
  }, []);
}
