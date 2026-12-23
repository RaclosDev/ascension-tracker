import { render, waitFor } from '@testing-library/react';
import { MemoryRouter, useLocation } from 'react-router-dom';
import { expect, it, vi } from 'vitest';
import { useShortcut } from '../hooks/use-shortcut';

function Page({ ready, open }: { ready: boolean; open: () => void }) {
  useShortcut(ready, open);
  return <p>{useLocation().search}</p>;
}
const at = (path: string, ready: boolean, open: () => void) => (
  <MemoryRouter initialEntries={[path]}>
    <Page ready={ready} open={open} />
  </MemoryRouter>
);

it('opens the action once the page is ready, and only once', async () => {
  const open = vi.fn();
  const view = render(at('/nutrition?abrir=1&x=2', false, open));
  expect(open).not.toHaveBeenCalled();
  view.rerender(at('/nutrition?abrir=1&x=2', true, open));
  await waitFor(() => expect(view.container.textContent).toBe('?x=2'));
  view.rerender(at('/nutrition?abrir=1&x=2', true, open));
  expect(open).toHaveBeenCalledTimes(1);
});

it('does nothing on a plain visit', () => {
  const open = vi.fn();
  render(at('/nutrition', true, open));
  expect(open).not.toHaveBeenCalled();
});
