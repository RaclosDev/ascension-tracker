import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { chooseOption } from './selectMenu';
import type { CoachClient } from '@/lib/coach/api';
import type { LibraryItem } from '@/lib/coach/library';

const save = vi.hoisted(() => vi.fn());
vi.mock('@/lib/coach/coachSchedule', async (original) => ({
  ...(await original<typeof import('@/lib/coach/coachSchedule')>()),
  useSaveSchedule: () => ({ mutate: save, isPending: false }),
}));
vi.mock('@/lib/coach/setup', () => ({ useSaveCoachSetup: () => ({ isPending: false }) }));
vi.mock('@/lib/coach/library', async (original) => ({
  ...(await original<typeof import('@/lib/coach/library')>()),
  useSaveLibraryItem: () => ({ mutate: save, isPending: false }),
}));

import { ClientSchedule } from '@/components/coach/ClientSchedule';
import { LibraryItemFields } from '@/components/coach/LibraryItemFields';

const athlete = (paused: boolean) =>
  ({
    linkId: 'l1',
    setup: { reviewed: true },
    followup: { schedule: { day: 1, time: '09:00', timeZone: 'Europe/Madrid', paused } },
  }) as unknown as CoachClient;

describe('formularios que siguen a medias mientras el dato cambia por otro lado', () => {
  it('pausar desde otro sitio conserva la hora a medio elegir y se guarda con la pausa', () => {
    const { rerender } = render(<ClientSchedule link={athlete(false)} />);
    chooseOption(screen.getByLabelText('Hora del seguimiento'), '18:00');
    rerender(<ClientSchedule link={athlete(true)} />);
    expect(screen.getByLabelText('Hora del seguimiento')).toHaveTextContent('18:00');
    fireEvent.click(screen.getByRole('button', { name: 'Guardar agenda' }));
    expect(save.mock.calls[0][0]).toMatchObject({ day: 1, time: '18:00', paused: true });
  });

  it('marcar como favorito conserva las etiquetas escritas y no se deshace al guardar', () => {
    save.mockClear();
    const item = {
      id: 'p1',
      category: 'PROGRAM',
      tags: [],
      equipment: '',
      minutes: null,
      favorite: false,
    } as unknown as LibraryItem;
    const { rerender } = render(<LibraryItemFields item={item} onDone={() => undefined} />);
    fireEvent.change(screen.getByLabelText(/Etiquetas/), { target: { value: 'fuerza' } });
    rerender(<LibraryItemFields item={{ ...item, favorite: true }} onDone={() => undefined} />);
    fireEvent.click(screen.getByRole('button', { name: 'Guardar' }));
    expect(save.mock.calls[0][0]).toMatchObject({ tags: ['fuerza'], favorite: true });
  });
});
