import { useState } from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { expect, it } from 'vitest';
import { Dialog, DialogContentFullScreen, DialogTitle } from '../components/ui/dialog';

function Screen({ autoFocus }: { autoFocus: boolean }) {
  const [open, setOpen] = useState(false);
  const [text, setText] = useState('');
  return (
    <>
      <button onClick={() => setOpen(true)}>Abrir</button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContentFullScreen aria-describedby={undefined}>
          <DialogTitle>Hoja</DialogTitle>
          <input
            aria-label="Nombre"
            autoFocus={autoFocus}
            value={text}
            onChange={(e) => setText(e.target.value)}
          />
        </DialogContentFullScreen>
      </Dialog>
    </>
  );
}

it.each([true, false])('gives the focus back on Escape (autoFocus: %s)', async (autoFocus) => {
  render(<Screen autoFocus={autoFocus} />);
  const opener = screen.getByText('Abrir');
  for (const text of ['remo', 'press']) {
    opener.focus();
    fireEvent.click(opener);
    const box = await screen.findByLabelText('Nombre');
    box.focus();
    fireEvent.change(box, { target: { value: text } });
    fireEvent.keyDown(box, { key: 'Escape' });
    await waitFor(() => expect(opener).toHaveFocus());
  }
});
