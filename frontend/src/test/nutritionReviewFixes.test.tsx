import { act, fireEvent, render, renderHook, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { useState, type ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import api from '../api/client';
import PlannedDishes from '../components/coach/PlannedDishes';
import ManualFoodForm from '../components/food/ManualFoodForm';
import { FoodPortionEditor } from '../components/food/FoodPortionEditor';
import { useFoodSelection } from '../hooks/food/useFoodSelection';
import { useNutritionDiary } from '../hooks/nutrition/useNutritionDiary';
import { mealIndexAt } from '../lib/nutrition/mealMoments';
import MyFoodsPage from '../pages/MyFoodsPage';
import type { FoodLog, Meal } from '../types/api';
import { updateManualFoodForm } from '../utils/manualFoodForm';
import { amountText, logName, logPortion } from '../utils/nutritionHelpers';
import { extractPortions } from '../utils/portionHelper';

vi.mock('../api/client', () => ({
  default: { get: vi.fn(), post: vi.fn(), put: vi.fn(), delete: vi.fn() },
}));
vi.mock('react-hot-toast', () => ({
  default: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn() }),
}));
vi.mock('../components/BarcodeScanner', () => ({ default: () => <p>Cámara</p> }));
const mockedApi = vi.mocked(api, true);

function Providers({ children }: { children: ReactNode }) {
  const [client] = useState(
    () => new QueryClient({ defaultOptions: { queries: { retry: false } } }),
  );
  return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
}

beforeEach(() => {
  vi.resetAllMocks();
  Element.prototype.scrollIntoView = vi.fn();
});
afterEach(() => vi.useRealTimers());

describe('la comida que toca a cada hora', () => {
  const at = (hour: number) => new Date(2026, 11, 21, hour, 30);
  const byDefault: Meal[] = [
    { name: 'Desayuno', startTime: '06:00', endTime: '11:00' },
    { name: 'Comida', startTime: '13:00', endTime: '17:00' },
    { name: 'Cena', startTime: '20:00', endTime: '05:59' },
    { name: 'Snacks', startTime: '11:00', endTime: '13:00' },
  ];

  it('propone la cena por la noche y los snacks por la tarde con las comidas de serie', () => {
    expect(mealIndexAt(byDefault, at(8))).toBe(0);
    expect(mealIndexAt(byDefault, at(14))).toBe(1);
    expect(mealIndexAt(byDefault, at(18))).toBe(3);
    expect(mealIndexAt(byDefault, at(21))).toBe(2);
    expect(mealIndexAt(byDefault, at(2))).toBe(2);
  });

  it('sin horario se guía por el nombre, y si no dice nada, por la posición', () => {
    const named: Meal[] = [{ name: 'Cena' }, { name: 'Merienda' }, { name: 'Desayuno' }];
    expect(mealIndexAt(named, at(21))).toBe(0);
    expect(mealIndexAt(named, at(18))).toBe(1);
    const plain: Meal[] = [{ name: 'Toma 1' }, { name: 'Toma 2' }];
    expect(mealIndexAt(plain, at(8))).toBe(0);
    expect(mealIndexAt(plain, at(21))).toBe(1);
    expect(mealIndexAt([], at(21))).toBe(0);
  });
});

describe('el diario al cambiar el día con la app abierta', () => {
  const wake = () => act(() => void window.dispatchEvent(new Event('focus')));

  it('sigue en hoy, pero respeta un día elegido', () => {
    mockedApi.get.mockResolvedValue({ data: [] });
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(2026, 11, 20, 23, 0));
    const { result } = renderHook(() => useNutritionDiary(), { wrapper: Providers });
    expect(result.current.selectedDate).toBe('2026-12-20');

    vi.setSystemTime(new Date(2026, 11, 21, 8, 0));
    wake();
    expect(result.current.selectedDate).toBe('2026-12-21');

    act(() => result.current.setSelectedDate('2026-12-15'));
    vi.setSystemTime(new Date(2026, 11, 22, 8, 0));
    wake();
    expect(result.current.selectedDate).toBe('2026-12-15');
  });
});

describe('crear un alimento a mano', () => {
  function Form() {
    const [form, setForm] = useState({
      name: 'Queso',
      brand: '',
      kcal: '',
      protein: '',
      carbs: '',
      fat: '',
    });
    const [quantity, setQuantity] = useState(100);
    return (
      <ManualFoodForm
        mealLabel="Cena"
        manualForm={form}
        updateManualForm={(field, value) => setForm((f) => updateManualFoodForm(f, field, value))}
        quantity={quantity}
        setQuantity={setQuantity}
        ocrLoading={false}
        selectedMealIndex={0}
        date="2026-12-21"
        onClose={vi.fn()}
      />
    );
  }

  it('acepta decimales con coma y no lo frena la validación del navegador', async () => {
    mockedApi.post.mockResolvedValue({ data: {} });
    render(<Form />);
    fireEvent.change(screen.getByLabelText(/Proteína/), { target: { value: '3,3' } });
    fireEvent.change(screen.getByLabelText(/Hidratos/), { target: { value: '2,5' } });
    fireEvent.change(screen.getByLabelText('Cantidad (g)'), { target: { value: '62,5' } });
    const kcal = screen.getByLabelText('Kcal');
    expect(kcal).toHaveValue('23,2');
    expect(kcal.closest('form')!.checkValidity()).toBe(true);
    // Un clic en el botón, no `submit`: así pasa por la validación nativa.
    fireEvent.click(screen.getByRole('button', { name: 'Guardar alimento' }));
    await waitFor(() =>
      expect(mockedApi.post).toHaveBeenCalledWith(
        '/nutrition/logs',
        expect.objectContaining({ quantity: 62.5, kcal: 14.5 }),
        expect.anything(),
      ),
    );
  });
});

describe('un plato de la pauta', () => {
  const date = '2026-12-21';
  const meals: Meal[] = [
    { name: 'Merienda', mealKey: 'snack' },
    { name: 'Cena', mealKey: 'dinner' },
  ];
  const nuts = {
    dayType: 'TRAINING',
    slotName: 'Merienda',
    recipeId: null,
    name: 'Nueces',
    description: null,
    servings: 1,
    grams: 30,
    kcal: 200,
    protein: 5,
    carbs: 4,
    fat: 19,
  };
  const eaten = (over: Partial<FoodLog>): FoodLog => ({
    id: 1,
    date,
    mealIndex: 0,
    mealKey: 'snack',
    product: 'Merienda: Nueces',
    quantity: 30,
    kcal: 200,
    protein: 5,
    carbs: 4,
    fat: 19,
    ...over,
  });
  const card = (logs: FoodLog[]) => (
    <PlannedDishes date={date} dayType="TRAINING" meals={meals} mealIndex={0} logs={logs} />
  );
  beforeEach(() => {
    mockedApi.get.mockResolvedValue({ data: { meals: [nuts], notes: null } });
    mockedApi.post.mockResolvedValue({ data: {} });
  });

  it('se puede volver a registrar después de borrarlo del diario', async () => {
    const { rerender } = render(card([]), { wrapper: Providers });
    fireEvent.click(await screen.findByRole('button', { name: 'Registrar Nueces' }));
    await waitFor(() => expect(screen.queryByText('Nueces')).toBeNull());
    rerender(card([eaten({})]));
    expect(screen.queryByText('Nueces')).toBeNull();
    rerender(card([]));
    expect(screen.getByRole('button', { name: 'Registrar Nueces' })).toBeEnabled();
  });

  it('no se da por hecho con el mismo alimento en otra comida', async () => {
    render(card([eaten({ product: 'Nueces', mealIndex: 1, mealKey: 'dinner' })]), {
      wrapper: Providers,
    });
    expect(await screen.findByRole('button', { name: 'Registrar Nueces' })).toBeEnabled();
  });
});

describe('recetas en Mis alimentos', () => {
  const recipe = {
    id: 5,
    name: 'Tortilla',
    description: '[]',
    totalKcal: 300,
    totalProtein: 20,
    totalCarbs: 5,
    totalFat: 22,
  };
  beforeEach(() => {
    mockedApi.get.mockImplementation(async (url: string) => ({
      data: url === '/nutrition/recipes' ? [recipe] : url.startsWith('/food-ext') ? {} : [],
    }));
    mockedApi.post.mockResolvedValue({ data: {} });
  });

  const newRecipe = async () => {
    fireEvent.click(await screen.findByRole('button', { name: /^Recetas/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Crear receta' }));
  };

  it('buscar o crear un ingrediente no envía la receta', async () => {
    render(<MyFoodsPage />, { wrapper: Providers });
    await newRecipe();
    fireEvent.change(screen.getByLabelText('Nombre de la receta'), {
      target: { value: 'Ensalada' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Añadir ingrediente' }));
    // La IA apunta en el diario: aquí no se ofrece.
    expect(screen.queryByRole('button', { name: 'Foto del plato' })).toBeNull();

    fireEvent.change(screen.getByPlaceholderText('Busca comida, marca…'), {
      target: { value: 'tomate' },
    });
    fireEvent.click(screen.getByRole('button', { name: /Buscar «tomate»/ }));
    await waitFor(() =>
      expect(mockedApi.get).toHaveBeenCalledWith(
        '/food-external/search?q=tomate',
        expect.anything(),
      ),
    );
    fireEvent.click(screen.getByRole('button', { name: 'Crear «tomate»' }));
    // Sin ningún valor no se puede contar.
    expect(screen.getByRole('button', { name: 'Guardar alimento' })).toBeDisabled();
    fireEvent.change(screen.getAllByLabelText('Kcal').at(-1)!, { target: { value: '18' } });
    fireEvent.click(screen.getByRole('button', { name: 'Guardar alimento' }));
    expect(await screen.findByText('tomate')).toBeInTheDocument();
    expect(screen.getByLabelText('Nombre de la receta')).toHaveValue('Ensalada');
    expect(mockedApi.post).not.toHaveBeenCalled();
  });

  it('tras cancelar una edición, la siguiente receta es nueva', async () => {
    render(<MyFoodsPage />, { wrapper: Providers });
    fireEvent.click(await screen.findByRole('button', { name: 'Editar Tortilla' }));
    expect(screen.getByRole('dialog', { name: 'Editar receta' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Cerrar' }));
    await newRecipe();
    const name = screen.getByLabelText('Nombre de la receta');
    expect(name).toHaveValue('');
    fireEvent.change(name, { target: { value: 'Ensalada' } });
    fireEvent.change(screen.getByLabelText('Kcal'), { target: { value: '120' } });
    fireEvent.click(screen.getByRole('button', { name: 'Guardar receta' }));
    await waitFor(() =>
      expect(mockedApi.post).toHaveBeenCalledWith(
        '/nutrition/recipes',
        expect.objectContaining({ name: 'Ensalada' }),
      ),
    );
    expect(mockedApi.put).not.toHaveBeenCalled();
  });
});

describe('raciones', () => {
  it('lee la coma decimal del envase y parte de 100 g si solo se sabe el total', () => {
    expect(extractPortions({ quantity: '4 x 62,5 g' })).toEqual([{ label: '1 ud', amount: 62.5 }]);
    const { result } = renderHook(() => useFoodSelection());
    act(() => result.current.handleSelectOff({ product_name: 'Arroz', quantity: '500 g' }));
    expect(result.current.quantity).toBe(100);
    expect(result.current.inputMode).toBe('grams');
    expect(result.current.selectedProduct?.portions).toEqual([{ label: 'Envase', amount: 500 }]);
  });

  it('deja teclear «0,5» y «1,5» sin reescribir el campo', () => {
    function Editor() {
      const [quantity, setQuantity] = useState(60);
      return (
        <FoodPortionEditor
          confirmLabel="Añadir a Cena"
          selectedProduct={{
            name: 'Huevo',
            category: '',
            kcal: 150,
            protein: 13,
            carbs: 1,
            fat: 11,
            portions: [{ label: '1 ud', amount: 60 }],
          }}
          quantity={quantity}
          setQuantity={setQuantity}
          inputMode="portions"
          setInputMode={vi.fn()}
          onConfirmAdd={vi.fn()}
        />
      );
    }
    render(<Editor />);
    const field = screen.getByLabelText('Número de porciones');
    for (const text of ['0', '0,', '0,5', '1,5']) {
      fireEvent.change(field, { target: { value: text } });
      expect(field).toHaveValue(text);
    }
    fireEvent.click(screen.getByRole('button', { name: 'Sumar una porción' }));
    expect(field).toHaveValue('2,5');
  });

  it('nombra un registro de la pauta sin repetir su comida ni enseñar gramos de receta', () => {
    const product = 'Desayuno: Avena · 1,5 raciones';
    expect(logName(product, 'Desayuno')).toBe('Avena');
    expect(logName(product, 'Snacks')).toBe('Desayuno: Avena');
    expect(amountText(150, logPortion({ product }))).toBe('1,5 raciones');
    expect(amountText(62.5, null)).toBe('62,5 g');
  });
});
