import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { clearSessionDrafts } from '../lib/sessionDrafts';
import { confirmAction } from '../lib/confirmation';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter, Route, Routes } from 'react-router-dom';

vi.mock('../lib/confirmation', () => ({ confirmAction: vi.fn() }));
vi.mock('../context/AuthContext', () => ({
  useAuth: () => ({ user: { email: 'coach@example.test' } }),
}));
vi.mock('../api/client', () => ({
  default: { get: vi.fn(), post: vi.fn(), put: vi.fn(), patch: vi.fn(), delete: vi.fn() },
}));
vi.mock('react-hot-toast', () => ({ default: { success: vi.fn(), error: vi.fn() } }));

import api from '../api/client';
import CoachRecipesPage from '../pages/CoachRecipesPage';
import type { CoachRecipe } from '../lib/coach/coachRecipes';

const mockedApi = vi.mocked(api);

const bowl: CoachRecipe = {
  id: 'r1',
  name: 'Bowl de pollo',
  description: 'Arroz y pollo',
  kcal: 533,
  protein: 45,
  carbs: 60,
  fat: 12.5,
  updatedAt: '2026-11-05T10:00:00Z',
};

function renderPage(path: string) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={[path]}>
        <Routes>
          <Route path="/entrenador/recetas" element={<CoachRecipesPage />} />
          <Route path="/entrenador/planificacion" element={<p>Biblioteca</p>} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

const fill = (label: string, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } });

describe('Editor de recetas del entrenador', () => {
  beforeEach(() => {
    mockedApi.get.mockReset();
    mockedApi.post.mockReset();
    mockedApi.put.mockReset();
  });
  afterEach(() => {
    cleanup();
    sessionStorage.clear();
    clearSessionDrafts();
  });

  it('keeps a recipe left halfway, and lets it go', async () => {
    mockedApi.get.mockResolvedValue({ data: [] });
    vi.mocked(confirmAction).mockResolvedValue(true);
    renderPage('/entrenador/recetas?nueva');
    fireEvent.change(await screen.findByLabelText('Nombre'), { target: { value: 'Lentejas' } });
    cleanup();
    renderPage('/entrenador/recetas?nueva');
    expect(await screen.findByLabelText('Nombre')).toHaveValue('Lentejas');
    fireEvent.click(screen.getByRole('button', { name: 'Descartar cambios locales' }));
    await waitFor(() => expect(screen.getByLabelText('Nombre')).toHaveValue(''));
  });

  it('says there is a draft, and what is missing, in the bar and never above the boxes', async () => {
    mockedApi.get.mockResolvedValue({ data: [] });
    renderPage('/entrenador/recetas?nueva');
    const name = await screen.findByLabelText('Nombre');
    const bar = screen.getByRole('banner');
    const before = name.closest('form')!.children.length;
    fireEvent.change(name, { target: { value: 'Lentejas' } });
    expect(within(bar).getByText('Borrador sin guardar')).toBeTruthy();
    expect(within(bar).getByText('Faltan macros: pon 0 si no lleva.')).toBeTruthy();
    expect(name.closest('form')!.children.length).toBe(before);
  });

  it('sends the coach back to the library when no recipe is named', async () => {
    mockedApi.get.mockResolvedValue({ data: [] });
    renderPage('/entrenador/recetas');
    expect(await screen.findByText('Biblioteca')).toBeTruthy();
  });

  it('creates a recipe with live kcal per serving', async () => {
    mockedApi.get.mockResolvedValue({ data: [] });
    mockedApi.post.mockResolvedValue({ data: bowl });
    renderPage('/entrenador/recetas?nueva=1');

    const save = screen.getByRole('button', { name: 'Guardar' }) as HTMLButtonElement;
    expect(save.disabled).toBe(true);

    fill('Nombre', '  Bowl de pollo ');
    fill('Preparación', ' ');
    fill('Proteína por ración', '45');
    fill('Hidratos por ración', '60');
    fill('Grasa por ración', '12,5');
    expect(screen.getByText('533 kcal por ración')).toBeTruthy();
    fireEvent.click(save);

    await vi.waitFor(() =>
      expect(mockedApi.post).toHaveBeenCalledWith('/coach/recipes', {
        name: 'Bowl de pollo',
        description: null,
        protein: 45,
        carbs: 60,
        fat: 12.5,
        ingredients: [],
      }),
    );
    expect(await screen.findByText('Biblioteca')).toBeTruthy();
  });

  it('edits an existing recipe', async () => {
    mockedApi.get.mockResolvedValue({ data: [bowl] });
    mockedApi.put.mockResolvedValue({ data: bowl });
    renderPage('/entrenador/recetas?editar=r1');

    expect(((await screen.findByLabelText('Grasa por ración')) as HTMLInputElement).value).toBe(
      '12,5',
    );
    fill('Grasa por ración', '10');
    fireEvent.click(screen.getByRole('button', { name: 'Guardar' }));
    await vi.waitFor(() =>
      expect(mockedApi.put).toHaveBeenCalledWith('/coach/recipes/r1', {
        name: 'Bowl de pollo',
        description: 'Arroz y pollo',
        protein: 45,
        carbs: 60,
        fat: 10,
        ingredients: [],
        updatedAt: '2026-11-05T10:00:00Z',
      }),
    );
  });

  it('keeps the grams of each ingredient and follows them with the macros', async () => {
    const recipe: CoachRecipe = {
      ...bowl,
      description: '150 g · Pollo\n100 g · Arroz\n\nTodo junto',
      protein: 47,
      carbs: 80,
      fat: 6,
      ingredients: [
        { name: 'Pollo', grams: 150, protein: 26, carbs: 0, fat: 4 },
        { name: 'Arroz', grams: 100, protein: 8, carbs: 80, fat: 0 },
      ],
    };
    mockedApi.get.mockResolvedValue({ data: [recipe] });
    mockedApi.put.mockResolvedValue({ data: recipe });
    renderPage('/entrenador/recetas?editar=r1');
    expect(await screen.findByLabelText('Preparación')).toHaveValue('Todo junto');
    // Half-typed grams do not save a recipe without its ingredient.
    fill('Gramos de Pollo por ración', '');
    expect(screen.getByRole('button', { name: 'Guardar' })).toBeDisabled();
    expect(screen.getByText('Faltan los gramos de Pollo.')).toBeTruthy();
    fill('Gramos de Pollo por ración', '200');
    fireEvent.click(screen.getByRole('button', { name: 'Quitar Arroz' }));
    fireEvent.click(screen.getByRole('button', { name: 'Guardar' }));
    await vi.waitFor(() =>
      expect(mockedApi.put).toHaveBeenCalledWith(
        '/coach/recipes/r1',
        expect.objectContaining({
          description: '200 g · Pollo\n\nTodo junto',
          protein: 52,
          carbs: 0,
          fat: 8,
          ingredients: [expect.objectContaining({ name: 'Pollo', grams: 200 })],
        }),
      ),
    );
  });
});
