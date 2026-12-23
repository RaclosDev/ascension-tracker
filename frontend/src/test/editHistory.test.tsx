import { act, fireEvent, render, screen } from '@testing-library/react';
import { useState } from 'react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { useEditHistory } from '../hooks/use-edit-history';

type Content = { text: string };
const same = (a: Content, b: Content) => a.text === b.text;
let set: (state: { content: Content; version: number; enabled?: boolean }) => void;

function Screen() {
  const [state, setState] = useState<{ content: Content; version: number; enabled?: boolean }>({
    content: { text: 'a' },
    version: 1,
  });
  set = setState;
  useEditHistory({
    content: state.content,
    version: state.version,
    same,
    enabled: state.enabled ?? true,
    apply: (content) => setState((s) => ({ ...s, content })),
  });
  return (
    <>
      <output>{state.content.text}</output>
      <input
        aria-label="campo"
        value={state.content.text}
        onChange={(e) => setState((s) => ({ ...s, content: { text: e.target.value } }))}
      />
    </>
  );
}
const shown = () => screen.getByRole('status').textContent;
const edit = (text: string, version = 1) => act(() => set({ content: { text }, version }));
const back = () => fireEvent.keyDown(document.body, { key: 'z', ctrlKey: true });
const forward = () => fireEvent.keyDown(document.body, { key: 'y', ctrlKey: true });

beforeEach(() => {
  vi.useFakeTimers();
  render(<Screen />);
});
afterEach(() => vi.useRealTimers());

it('goes back and forward through the edits, and a new one ends the way forward', () => {
  edit('b');
  edit('c');
  back();
  expect(shown()).toBe('b');
  back();
  expect(shown()).toBe('a');
  back();
  expect(shown()).toBe('a');
  forward();
  expect(shown()).toBe('b');
  edit('d');
  forward();
  expect(shown()).toBe('d');
  back();
  expect(shown()).toBe('b');
});

it('goes on after a save and forgets when the week changed elsewhere', () => {
  edit('b');
  edit('b', 2);
  back();
  expect(shown()).toBe('a');
  edit('otro', 3);
  back();
  expect(shown()).toBe('otro');
});

it('takes what is typed in a field as one step, and leaves the field its own undo', () => {
  const field = screen.getByLabelText('campo');
  act(() => field.focus());
  for (const text of ['ab', 'abc', 'abcd']) fireEvent.change(field, { target: { value: text } });
  // Half written: the browser undoes inside the field.
  expect(fireEvent.keyDown(field, { key: 'z', ctrlKey: true })).toBe(true);
  expect(shown()).toBe('abcd');
  act(() => field.blur());
  back();
  expect(shown()).toBe('a');
});

it('does not take the field’s own undo for an edit', () => {
  edit('b');
  const field = screen.getByLabelText('campo');
  act(() => field.focus());
  vi.advanceTimersByTime(2_000);
  fireEvent.change(field, { target: { value: 'bc' } });
  vi.advanceTimersByTime(2_000);
  fireEvent.input(field, { target: { value: 'b' }, inputType: 'historyUndo' });
  expect(shown()).toBe('b');
  back();
  expect(shown()).toBe('a');
});

it('does nothing while the week cannot be edited', () => {
  edit('b');
  act(() => set({ content: { text: 'c' }, version: 1, enabled: false }));
  expect(fireEvent.keyDown(document.body, { key: 'z', ctrlKey: true })).toBe(true);
  expect(shown()).toBe('c');
});
