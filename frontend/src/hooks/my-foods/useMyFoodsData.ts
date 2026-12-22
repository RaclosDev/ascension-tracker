import { confirmAction } from '../../lib/confirmation';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import api from '../../api/client';
import { Recipe, FoodLog, SavedFood } from '../../types/api';
import toast from 'react-hot-toast';
import { apiErrorMessage } from '../../lib/coach/api';

export function useMyFoodsData() {
  const queryClient = useQueryClient();

  const {
    data = { recentFoods: [], savedFoods: [], recipes: [] },
    isLoading,
    refetch,
    isError,
    isFetching,
  } = useQuery<
    {
      recentFoods: FoodLog[];
      savedFoods: SavedFood[];
      recipes: Recipe[];
    },
    Error
  >({
    queryKey: ['myFoodsData'],
    queryFn: async ({ signal }) => {
      const [recentRes, savedRes, recipesRes] = await Promise.all([
        api.get<FoodLog[]>('/nutrition/logs/recent', { signal }),
        api.get<SavedFood[]>('/nutrition/my-foods', { signal }),
        api.get<Recipe[]>('/nutrition/recipes', { signal }),
      ]);
      return { recentFoods: recentRes.data, savedFoods: savedRes.data, recipes: recipesRes.data };
    },
  });

  const fetchData = () => {
    refetch();
    queryClient.invalidateQueries({ queryKey: ['foodLists'] });
  };

  const deleteSavedFood = async (id: number | string): Promise<boolean> => {
    if (
      !(await confirmAction({
        title: 'Borrar alimento',
        description: '¿Borrar este alimento?',
        confirmLabel: 'Borrar alimento',
        destructive: true,
      }))
    )
      return false;
    try {
      await api.delete(`/nutrition/my-foods/${id}`);
      toast.success('Eliminado');
      fetchData();
      return true;
    } catch (error) {
      toast.error(apiErrorMessage(error, 'No se ha podido borrar el alimento'));
      return false;
    }
  };

  const deleteRecipe = async (id: number | string) => {
    if (
      !(await confirmAction({
        title: 'Borrar receta',
        description: '¿Seguro que quieres eliminar esta receta?',
        confirmLabel: 'Borrar receta',
        destructive: true,
      }))
    )
      return false;
    try {
      await api.delete(`/nutrition/recipes/${id}`);
      toast.success('Eliminada');
      fetchData();
      return true;
    } catch (err) {
      toast.error(apiErrorMessage(err, 'No se ha podido borrar la receta'));
      console.error('Error al eliminar receta:', err instanceof Error ? err.message : String(err));
      return false;
    }
  };

  const deleteFoodsBulk = async (selectedIds: Set<number>) => {
    if (
      !(await confirmAction({
        title: 'Borrar alimentos seleccionados',
        description: `¿Borrar los ${selectedIds.size} alimentos seleccionados?`,
        confirmLabel: 'Borrar alimentos',
        destructive: true,
      }))
    )
      return false;
    try {
      await Promise.all(
        Array.from(selectedIds).map((id) => api.delete(`/nutrition/my-foods/${id}`)),
      );
      toast.success(`${selectedIds.size} alimentos eliminados`);
      fetchData();
      return true;
    } catch (error) {
      toast.error(apiErrorMessage(error, 'No se han podido borrar todos los alimentos'));
      return false;
    }
  };

  const { recentFoods, savedFoods, recipes } = data;

  return {
    isError,
    isFetching,
    recentFoods,
    savedFoods,
    recipes,
    isLoading,
    fetchData,
    deleteSavedFood,
    deleteRecipe,
    deleteFoodsBulk,
  };
}
