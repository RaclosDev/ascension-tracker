import {
  act,
  cleanup,
  fireEvent,
  render,
  renderHook,
  screen,
  waitFor,
} from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import api from '../api/client';
import FoodSearchModal from '../components/FoodSearchModal';
import { useFoodForms } from '../hooks/my-foods/useFoodForms';
import { settleConfirmation, subscribeConfirmation } from '../lib/confirmation';
import { setWorkoutAccountIdentity } from '../lib/workout/accountIdentity';

vi.mock('../api/client', () => ({ default: { get: vi.fn(), post: vi.fn(), put: vi.fn() } }));
vi.mock('../lib/progressPhotos', () => ({ compressPhoto: async (file: File) => file }));
vi.mock('../hooks/food/useFoodSearchLists', () => ({
  useFoodSearchLists: () => ({
    recentLogs: [],
    savedFoods: [],
    isError: false,
    isFetching: false,
    refetch: vi.fn(),
  }),
}));

type Heard = { results: { 0: { transcript: string } }[] };
class Recognition {
  static last: Recognition;
  onstart?: () => void;
  onend?: () => void;
  onresult?: ((event: Heard) => void) | null;
  stopped = false;
  constructor() {
    Recognition.last = this;
  }
  start() {
    this.onstart?.();
  }
  stop() {
    this.stopped = true;
  }
  abort() {
    this.stopped = true;
  }
}
const say = (...said: string[]) =>
  act(() =>
    Recognition.last.onresult?.({ results: said.map((transcript) => ({ 0: { transcript } })) }),
  );

const open = () =>
  render(
    <FoodSearchModal isOpen date="2026-12-24" mealIndex={0} meals={[{ id: 1, name: 'Cena' }]} />,
  );
const back = () => fireEvent.click(screen.getByRole('button', { name: 'Volver' }));
const photo = () => {
  const input = document.querySelector<HTMLInputElement>('input[capture]')!;
  fireEvent.change(input, { target: { files: [new File(['x'], 'a.png', { type: 'image/png' })] } });
};
const field = (id: string) => document.querySelector<HTMLInputElement>('#food-' + id)?.value;

beforeEach(() => {
  vi.clearAllMocks();
  sessionStorage.clear();
  vi.stubGlobal('SpeechRecognition', Recognition);
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

it('a second label starts clean, and its zeros are figures', async () => {
  vi.mocked(api.post)
    .mockResolvedValueOnce({
      data: {
        name: 'Galletas',
        brand: 'A',
        kcalPer100g: 480,
        proteinPer100g: 6,
        carbsPer100g: 60,
        fatPer100g: 22,
      },
    })
    .mockResolvedValueOnce({
      data: {
        name: 'Refresco',
        brand: '',
        kcalPer100g: 20,
        proteinPer100g: 0,
        carbsPer100g: 5,
        fatPer100g: 0,
      },
    });
  open();
  photo();
  await waitFor(() => expect(field('name')).toBe('Galletas'));
  const unsubscribe = subscribeConfirmation(() => {});
  back();
  await act(async () => settleConfirmation(true));
  unsubscribe();
  photo();
  await waitFor(() => expect(field('name')).toBe('Refresco'));
  expect(['kcal', 'protein', 'carbs', 'fat'].map(field)).toEqual(['20', '0', '5', '0']);
});

it('a label left behind does not fill in what is written next', async () => {
  let answer: (value: unknown) => void = () => {};
  vi.mocked(api.post).mockReturnValueOnce(new Promise((resolve) => (answer = resolve)));
  open();
  photo();
  await waitFor(() => expect(api.post).toHaveBeenCalled());
  back();
  fireEvent.click(screen.getByRole('button', { name: 'Crear alimento' }));
  await act(async () => answer({ data: { name: 'Galletas', kcalPer100g: 480 } }));
  expect(field('name')).toBe('');
  expect(field('kcal')).toBe('');
});

it('keeps what is corrected by hand while dictating, and going back stops listening', () => {
  open();
  fireEvent.click(screen.getByRole('button', { name: 'Describir o dictar' }));
  fireEvent.click(screen.getByRole('button', { name: 'Dictar' }));
  say('dos huevos');
  const box = screen.getByRole<HTMLTextAreaElement>('textbox');
  fireEvent.change(box, { target: { value: 'tres huevos fritos' } });
  say('dos huevos');
  expect(box.value).toBe('tres huevos fritos');
  say('dos huevos y pan', ' con aceite');
  expect(box.value).toBe('tres huevos fritos y pan con aceite');

  back();
  expect(Recognition.last.stopped).toBe(true);
  say('otra conversación');
  expect(screen.getByRole<HTMLInputElement>('searchbox').value).toBe(
    'tres huevos fritos y pan con aceite',
  );
});

it('a recipe half written is found again, until it is left behind', () => {
  setWorkoutAccountIdentity('recipes@test');
  const first = renderHook(() => useFoodForms(vi.fn()));
  act(() => first.result.current.openNewRecipeForm());
  act(() => first.result.current.updateRecipeForm('name', 'Lentejas'));
  first.unmount();

  const second = renderHook(() => useFoodForms(vi.fn()));
  expect(second.result.current.isRecipeFormOpen).toBe(true);
  expect(second.result.current.recipeForm.name).toBe('Lentejas');
  act(() => second.result.current.closeRecipeForm());
  second.unmount();

  const third = renderHook(() => useFoodForms(vi.fn()));
  expect(third.result.current.isRecipeFormOpen).toBe(false);
});
