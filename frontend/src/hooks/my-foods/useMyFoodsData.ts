import { confirmAction } from '../../lib/confirmation';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import api from '../../api/client';
import { Recipe, FoodLog, SavedFood } from '../../types/api';
import toast from 'react-hot-toast';
import { apiErrorMessage } from '../../lib/coach/api';
import { isUnavailable } from '../../lib/workout/api';

export function useMyFoodsData() {
  const queryClient = useQueryClient();

  const query = useQuery<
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
  const { data = { recentFoods: [], savedFoods: [], recipes: [] }, isLoading, isFetching } = query;
  // Never read and no network: it is not the same as having none.
  const isError = query.isError || isUnavailable(query);

  const fetchData = () => {
    void queryClient.invalidateQueries({ queryKey: ['foodLists'] });
    return query.refetch();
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
        description:
          selectedIds.size === 1
            ? '¿Borrar el alimento seleccionado?'
            : `¿Borrar los ${selectedIds.size} alimentos seleccionados?`,
        confirmLabel: 'Borrar alimentos',
        destructive: true,
      }))
    )
      return false;
    const answers = await Promise.allSettled(
      Array.from(selectedIds).map((id) => api.delete(`/nutrition/my-foods/${id}`)),
    );
    const refused = answers.filter((answer) => answer.status === 'rejected');
    // One refused does not bring back the others.
    if (refused.length < answers.length) fetchData();
    if (!refused.length) {
      toast.success(answers.length === 1 ? 'Eliminado' : `${answers.length} alimentos eliminados`);
      return true;
    }
    toast.error(
      answers.length === 1
        ? apiErrorMessage(refused[0].reason, 'No se ha podido borrar el alimento')
        : `No se han podido borrar ${refused.length} de ${answers.length} alimentos`,
    );
    return false;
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
