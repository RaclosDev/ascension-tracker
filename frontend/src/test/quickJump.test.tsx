import { fireEvent, render, screen } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router-dom';
import { expect, it, vi } from 'vitest';
import api from '../api/client';
import QuickJump from '../components/coach/QuickJump';

vi.mock('../api/client', () => ({ default: { get: vi.fn() } }));

const client = (linkId: string, name: string) => ({
  linkId,
  client: { name, email: `${linkId}@test`, picture: null },
  permissions: { training: linkId !== 'b', nutrition: true, body: true },
});

function open(path: string) {
  vi.mocked(api.get).mockClear();
  vi.mocked(api.get).mockImplementation(async (url) => ({
    data:
      url === '/coach/clients'
        ? [client('a', 'Mariana Ruiz'), client('b', 'Ana Gil'), client('c', 'Óscar Luna')]
        : null,
  }));
  const go = vi.fn();
  render(
    <QueryClientProvider
      client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
    >
      <MemoryRouter initialEntries={[path]}>
        <QuickJump
          screens={[{ to: '/entrenador/ajustes', name: 'Ajustes', icon: null }]}
          onGo={go}
          onClose={() => {}}
        />
      </MemoryRouter>
    </QueryClientProvider>,
  );
  return go;
}
const names = () => screen.queryAllByRole('option').map((o) => o.textContent?.slice(-12));

it('opens an athlete with a few letters, on the section open now, without reading anything of theirs', async () => {
  const go = open('/entrenador/atletas/c?seccion=metricas');
  await screen.findByText('Ana Gil');
  // The one on screen is not somewhere to go.
  expect(screen.queryByText('Óscar Luna')).toBeNull();
  const box = screen.getByRole('combobox');
  fireEvent.change(box, { target: { value: 'ána' } });
  expect(names()).toEqual([
    expect.stringContaining('Ana Gil'),
    expect.stringContaining('ana Ruiz'),
  ]);
  fireEvent.keyDown(box, { key: 'Enter' });
  expect(go).toHaveBeenCalledWith('/entrenador/atletas/b?seccion=metricas');
  expect(vi.mocked(api.get).mock.calls.some(([url]) => url.startsWith('/coach/clients/'))).toBe(
    false,
  );
});

it('goes to a screen with the arrows, and Enter does nothing without results', async () => {
  const go = open('/entrenador');
  await screen.findByText('Ana Gil');
  const box = screen.getByRole('combobox');
  fireEvent.keyDown(box, { key: 'ArrowUp' });
  fireEvent.keyDown(box, { key: 'Enter' });
  expect(go).toHaveBeenCalledWith('/entrenador/ajustes');
  fireEvent.change(box, { target: { value: 'zzz' } });
  fireEvent.keyDown(box, { key: 'Enter' });
  expect(go).toHaveBeenCalledTimes(1);
});

it('finds the shelves of the library by what they hold, only once something is typed', async () => {
  const go = open('/entrenador');
  await screen.findByText('Ana Gil');
  expect(screen.queryByText('Recetas')).toBeNull();
  const box = screen.getByRole('combobox');
  for (const [text, tab] of [
    ['receta', 'recetas'],
    ['pautas', 'nutricion'],
    ['bloques', 'programas'],
  ]) {
    fireEvent.change(box, { target: { value: text } });
    fireEvent.keyDown(box, { key: 'Enter' });
    expect(go).toHaveBeenLastCalledWith(`/entrenador/planificacion?pestana=${tab}`);
  }
});

it('opens a part of an athlete by its name after theirs, and only what they have', async () => {
  const go = open('/entrenador/atletas/c?seccion=metricas');
  await screen.findByText('Ana Gil');
  const box = screen.getByRole('combobox');
  const found = (text: string) => {
    fireEvent.change(box, { target: { value: text } });
    return names();
  };
  expect(found('mariana pauta')).toHaveLength(1);
  fireEvent.keyDown(box, { key: 'Enter' });
  expect(go).toHaveBeenLastCalledWith('/entrenador/atletas/a?seccion=pauta');
  // The one on screen too: it is somewhere else in the same file.
  expect(found('oscar semana')).toHaveLength(1);
  // Nothing of training is shared with Ana's coach, and two letters are not a part yet.
  expect(found('ana gil semana')).toEqual([]);
  expect(found('mariana pa')).toEqual([]);
});

it('finds what is in the library by its name, after the athletes, and reads it only once typing', async () => {
  const go = open('/entrenador');
  const reads = vi.mocked(api.get).getMockImplementation()!;
  vi.mocked(api.get).mockImplementation(async (url, ...rest) =>
    url === '/coach/recipes'
      ? { data: [{ id: 'r1', name: 'Marinado de pollo' }] }
      : url === '/coach/programs' || url === '/coach/nutrition-templates'
        ? { data: [] }
        : reads(url, ...rest),
  );
  await screen.findByText('Ana Gil');
  expect(vi.mocked(api.get).mock.calls.some(([url]) => url === '/coach/recipes')).toBe(false);
  fireEvent.change(screen.getByRole('combobox'), { target: { value: 'mari' } });
  await screen.findByText('Marinado de pollo');
  expect(screen.getAllByRole('option')[0]?.textContent).toContain('Mariana Ruiz');
  fireEvent.click(screen.getByText('Marinado de pollo'));
  expect(go).toHaveBeenCalledWith('/entrenador/recetas?editar=r1');
});
