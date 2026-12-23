import {
  act,
  fireEvent,
  render,
  renderHook,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { AxiosError } from 'axios';
import type { ComponentProps, FormEvent, ReactNode } from 'react';
import toast from 'react-hot-toast';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import api from '../api/client';
import { FoodSearchResultsList } from '../components/food/FoodSearchResultsList';
import RecipeCard from '../components/my-foods/RecipeCard';
import RecipeFormModal, { type RecipeForm } from '../components/my-foods/RecipeFormModal';
import { LogEditSheet } from '../components/nutrition/LogEditSheet';
import { useFoodAiEntry } from '../hooks/food/useFoodAiEntry';
import { recipeAsFood } from '../hooks/food/useFoodSearchLists';
import { useAiAssistant } from '../hooks/my-foods/useAiAssistant';
import { useMealSelection } from '../hooks/my-foods/useMealSelection';
import { useMyFoodsData } from '../hooks/my-foods/useMyFoodsData';
import { useScannerAndOCR } from '../hooks/my-foods/useScannerAndOCR';
import { useNutritionDiary } from '../hooks/nutrition/useNutritionDiary';
import { confirmAction } from '../lib/confirmation';
import { diaryEntry, pickedSaved } from '../lib/nutrition/pickFood';
import MyFoodsPage from '../pages/MyFoodsPage';
import type { FoodLog, Recipe, SavedFood } from '../types/api';

vi.mock('../api/client', () => ({
  default: { get: vi.fn(), post: vi.fn(), put: vi.fn(), delete: vi.fn() },
}));
vi.mock('react-hot-toast', () => ({
  default: Object.assign(vi.fn(), {
    success: vi.fn(),
    error: vi.fn(),
    loading: vi.fn(),
    dismiss: vi.fn(),
  }),
}));
vi.mock('../lib/confirmation', () => ({ confirmAction: vi.fn() }));
const mockedApi = vi.mocked(api, true);

const wrapper = ({ children }: { children: ReactNode }) => (
  <QueryClientProvider
    client={new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: Infinity } } })}
  >
    {children}
  </QueryClientProvider>
);
const later = () => {
  let release: (value: unknown) => void = () => {};
  const answer = new Promise((resolve) => (release = resolve));
  return { answer, release: (value: unknown = { data: {} }) => release(value) };
};
const oats = {
  id: 1,
  name: 'Avena',
  kcalPer100g: 750,
  proteinPer100g: 10,
  carbsPer100g: 60,
  fatPer100g: 7,
} as SavedFood;
const lentils = (totalKcal: number) =>
  ({
    id: 5,
    name: 'Lentejas',
    description: '',
    totalKcal,
    totalProtein: 20,
    totalCarbs: 50,
    totalFat: 8,
    servings: 1,
  }) as Recipe;
const logOf = (entry: Partial<FoodLog>) =>
  ({ id: 9, date: '2026-12-23', mealIndex: 0, protein: 0, carbs: 0, fat: 0, ...entry }) as FoodLog;

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(confirmAction).mockResolvedValue(true);
});

describe('the last foods of the search', () => {
  const list = (props: Partial<ComponentProps<typeof FoodSearchResultsList>>) =>
    render(
      <FoodSearchResultsList
        query=""
        savedFoods={[]}
        recentLogs={[]}
        offResults={[]}
        onSelectRecent={vi.fn()}
        onSelectSaved={vi.fn()}
        onSelectOff={vi.fn()}
        onOpenManual={vi.fn()}
        {...props}
      />,
    );

  it('give a recipe corrected since with the figures it has today, and once', () => {
    const before = diaryEntry(pickedSaved(recipeAsFood(lentils(400))));
    const onQuickAdd = vi.fn();
    list({
      query: 'lentejas',
      recentLogs: [logOf(before)],
      savedFoods: [recipeAsFood(lentils(600))],
      onQuickAdd,
    });
    const add = screen.getByRole('button', { name: 'Añadir 1 ración de Lentejas' });
    fireEvent.click(add);
    expect(diaryEntry(onQuickAdd.mock.calls[0][0]).kcal).toBe(600);
  });

  it('do not take kcal written down alone for the food of the same name, which stays in the list', () => {
    list({
      recentLogs: [logOf({ product: 'Avena · 1 ración', quantity: 100, kcal: 200 })],
      savedFoods: [oats as never],
      onQuickAdd: vi.fn(),
    });
    expect(screen.getByRole('button', { name: 'Añadir 1 ración de Avena' })).toBeVisible();
    expect(screen.getByRole('button', { name: 'Añadir 100 g de Avena' })).toBeVisible();
    expect(screen.getByText(/^200 kcal/)).toBeVisible();
  });
});

describe('My foods', () => {
  const page = () => {
    mockedApi.get.mockImplementation(async (url: string) => ({
      data: url.startsWith('/nutrition/logs/recent')
        ? [
            logOf({ id: 1, product: 'Avena', quantity: 100, kcal: 200 }),
            logOf({ id: 2, product: 'Pan', quantity: 100, kcal: 250 }),
          ]
        : url === '/nutrition/my-foods'
          ? [oats]
          : [],
    }));
    return render(<MyFoodsPage />, { wrapper });
  };

  it('shows what a recent food carries today, and keeps one tapped twice only once', async () => {
    page();
    const recent = (await screen.findByRole('heading', { name: /Recientes/ })).closest('section')!;
    expect(within(recent).getByText('100 g · 750 kcal')).toBeVisible();

    const { answer, release } = later();
    mockedApi.post.mockReturnValue(answer as never);
    const keep = within(recent).getByRole('button', { name: 'Guardar Pan en mis alimentos' });
    fireEvent.click(keep);
    fireEvent.click(keep);
    expect(mockedApi.post).toHaveBeenCalledTimes(1);
    await act(async () => release());
  });

  it('keeps a scanned product once however fast it is tapped', async () => {
    const { answer, release } = later();
    mockedApi.post.mockReturnValue(answer as never);
    const { result } = renderHook(() =>
      useScannerAndOCR(vi.fn(), vi.fn(), vi.fn(), vi.fn(), vi.fn()),
    );
    await act(() => result.current.handleScanBarcode('{"name":"Pan","kcal":250}'));
    act(() => {
      void result.current.handleSaveScannedProduct();
      void result.current.handleSaveScannedProduct();
    });
    expect(mockedApi.post).toHaveBeenCalledTimes(1);
    expect(result.current.savingScan).toBe(true);
    await act(async () => release());
    expect(result.current.savingScan).toBe(false);
  });

  it('a label read late does not replace the food being written', async () => {
    const { answer, release } = later();
    mockedApi.post.mockReturnValue(answer as never);
    const setForm = vi.fn();
    const { result, rerender } = renderHook(
      ({ open }) => useScannerAndOCR(vi.fn(), vi.fn(), vi.fn(), setForm, vi.fn(), open),
      { initialProps: { open: false } },
    );
    act(() => {
      const files = [new File(['x'], 'a.png', { type: 'image/png' })];
      void result.current.handleOcrUpload({ target: { files, value: '' } } as never);
    });
    await waitFor(() => expect(mockedApi.post).toHaveBeenCalled());
    rerender({ open: true });
    await act(async () => release({ data: { name: 'Pan' } }));
    expect(setForm).not.toHaveBeenCalled();
    expect(toast.success).toHaveBeenCalledTimes(1);
  });

  it('reads the foods again when only some of the chosen ones could be deleted', async () => {
    mockedApi.get.mockResolvedValue({ data: [] });
    mockedApi.delete.mockResolvedValueOnce({}).mockRejectedValueOnce(new Error('500'));
    const { result } = renderHook(() => useMyFoodsData(), { wrapper });
    await waitFor(() => expect(result.current.isLoading).toBe(false));
    mockedApi.get.mockClear();
    await act(async () =>
      expect(await result.current.deleteFoodsBulk(new Set([1, 2]))).toBe(false),
    );
    expect(mockedApi.get).toHaveBeenCalledWith('/nutrition/my-foods', expect.anything());
    expect(toast.error).toHaveBeenCalledWith('No se han podido borrar 1 de 2 alimentos');
  });

  it('a food deleted on its own no longer counts as chosen', () => {
    const { result, rerender } = renderHook(({ foods }) => useMealSelection(foods), {
      wrapper,
      initialProps: { foods: [oats, { ...oats, id: 2 }] },
    });
    act(() => result.current.toggleFoodSelection(1));
    expect(result.current.selectedFoods.size).toBe(1);
    rerender({ foods: [{ ...oats, id: 2 }] });
    expect(result.current.selectedFoods.size).toBe(0);
  });
});

describe('the answer of the AI', () => {
  const ask = (onScreen = true) => {
    const spies = { setQuery: vi.fn(), onLogAdded: vi.fn(), onClose: vi.fn() };
    const hook = renderHook(
      (props) =>
        useFoodAiEntry({
          query: 'dos huevos',
          selectedMealIndex: 0,
          stopListening: vi.fn(),
          ...spies,
          ...props,
        }),
      { initialProps: { onScreen } },
    );
    return { ...hook, ...spies };
  };

  it('closes what asked for it, but not what was opened meanwhile', async () => {
    for (const leaves of [false, true]) {
      const { answer, release } = later();
      mockedApi.post.mockReturnValue(answer as never);
      const { result, rerender, onClose, onLogAdded } = ask();
      act(() => void result.current.submitAiPrompt());
      if (leaves) rerender({ onScreen: false });
      await act(async () => release({ data: [{}, {}] }));
      expect(onLogAdded).toHaveBeenCalledTimes(1);
      expect(onClose).toHaveBeenCalledTimes(leaves ? 0 : 1);
      expect(toast.success).toHaveBeenLastCalledWith('2 alimentos añadidos');
    }
  });

  it('with no food in it says so and keeps what was written', async () => {
    mockedApi.post.mockResolvedValue({ data: [] });
    const { result, setQuery, onClose } = ask();
    await act(() => result.current.submitAiPrompt() as Promise<void>);
    expect(toast.error).toHaveBeenCalledWith('La IA no ha reconocido ningún alimento');
    expect(toast.success).not.toHaveBeenCalled();
    expect(setQuery).not.toHaveBeenCalled();
    expect(onClose).not.toHaveBeenCalled();
  });

  it('says there is no network when there is none', async () => {
    mockedApi.post.mockRejectedValue(new AxiosError('Network Error', 'ERR_NETWORK'));
    const { result } = renderHook(() => useAiAssistant(vi.fn()));
    act(() => result.current.setAiQuery('natillas'));
    await act(() =>
      result.current.handleAiSubmit({ preventDefault: vi.fn() } as never as FormEvent),
    );
    expect(toast.error).toHaveBeenCalledWith('Sin conexión. Inténtalo cuando vuelva la red.');
  });
});

describe('recipes', () => {
  const card = (list: unknown[]) =>
    render(
      <RecipeCard
        recipe={{ ...lentils(400), description: JSON.stringify(list) }}
        onEdit={vi.fn()}
        onLog={vi.fn()}
      />,
    );
  const inside = {
    product: 'Lentejas (Receta)',
    quantity: 100,
    kcal: 400,
    protein: 20,
    carbs: 50,
    fat: 8,
  };

  it('without ingredients shows none', () => {
    card([]);
    expect(screen.queryByText('[]')).toBeNull();
  });

  it('count another recipe in servings, also in the ones already saved', () => {
    card([inside, { product: 'Pan', quantity: 40, kcal: 100 }]);
    expect(screen.getByText('1 ración Lentejas (Receta), 40 g Pan')).toBeVisible();
  });

  const form = (update: ComponentProps<typeof RecipeFormModal>['updateRecipeForm']) => {
    const recipeForm: RecipeForm = {
      name: 'Menú',
      description: JSON.stringify([inside]),
      kcal: '200',
      protein: '0',
      carbs: '0',
      fat: '0',
      servings: 2,
    };
    render(
      <RecipeFormModal
        isOpen
        editingRecipeId={1}
        recipeForm={recipeForm}
        updateRecipeForm={update}
        onClose={vi.fn()}
        handleAddRecipe={vi.fn()}
        handleDeleteRecipe={vi.fn()}
      />,
      { wrapper },
    );
  };

  it('scale a recipe inside by its servings, kept as the same amount as always', () => {
    const update = vi.fn();
    form(update);
    fireEvent.change(screen.getByLabelText('Raciones de Lentejas (Receta)'), {
      target: { value: '1,5' },
    });
    const { description, kcal } = update.mock.lastCall![0];
    expect(JSON.parse(description)).toEqual([
      { ...inside, quantity: 150, kcal: 600, protein: 30, carbs: 75, fat: 12 },
    ]);
    expect(kcal).toBe('300');
  });

  it('do not share themselves out among «1,5»', () => {
    const update = vi.fn();
    form(update);
    fireEvent.change(screen.getByLabelText('Raciones'), { target: { value: '1,5' } });
    expect(update.mock.lastCall![0]).toMatchObject({ servings: 1.5, kcal: '200' });
  });
});

describe('a log by servings', () => {
  const sheet = (kcal: number) =>
    render(
      <LogEditSheet
        log={{ ...logOf({ product: 'Cena · 1 ración', quantity: 100 }), kcal } as never}
        mealName="Cena"
        meals={[]}
        mode="portions"
        onMealChange={vi.fn()}
        onModeChange={vi.fn()}
        onQuantityChange={vi.fn()}
        onKcalChange={vi.fn()}
        onSave={vi.fn()}
        onDelete={vi.fn()}
        onClose={vi.fn()}
      />,
    );

  it.each([
    [0, 'Indica las kcal'],
    [20_000, 'Como mucho, 10.000 kcal'],
  ])('with %i kcal says why it cannot be saved', (kcal, why) => {
    sheet(kcal);
    expect(screen.getByRole('alert')).toHaveTextContent(why);
    expect(screen.getByRole('button', { name: 'Guardar' })).toBeDisabled();
  });

  it('brings back the kcal that were emptied when another serving is added', () => {
    mockedApi.get.mockResolvedValue({ data: [] });
    const { result } = renderHook(() => useNutritionDiary(), { wrapper });
    act(() =>
      result.current.handleEditLog(logOf({ product: 'Cena · 1 ración', quantity: 100, kcal: 500 })),
    );
    act(() => result.current.handleEditKcal(0));
    act(() => result.current.handleEditQuantityChange(200));
    expect(result.current.editingLog?.kcal).toBe(1000);
  });
});

it('paints a long list of foods little by little, and finds any of them', () => {
  vi.stubGlobal(
    'IntersectionObserver',
    class {
      observe() {}
      disconnect() {}
    },
  );
  const many = Array.from({ length: 500 }, (_, i) => ({ ...oats, id: i + 1, name: `Pan ${i}` }));
  const props = {
    savedFoods: many as never,
    recentLogs: [],
    offResults: [],
    onSelectRecent: vi.fn(),
    onSelectSaved: vi.fn(),
    onSelectOff: vi.fn(),
    onOpenManual: vi.fn(),
  };
  const { rerender } = render(<FoodSearchResultsList query="" {...props} />);
  expect(screen.getAllByText(/^Pan \d/).length).toBeLessThan(100);
  rerender(<FoodSearchResultsList query="pan 499" {...props} />);
  expect(screen.getByText('Pan 499')).toBeVisible();
  vi.unstubAllGlobals();
});
