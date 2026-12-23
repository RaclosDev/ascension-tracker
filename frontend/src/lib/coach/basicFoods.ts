import type { PlannedFood } from './nutritionPlan';
import { TABLE_FOODS } from '../nutrition/everyday-foods';
import { normalizeText } from '../../utils/searchHelper';

/**
 * The generic foods a plan is mostly made of, per 100 g (approximate values from food composition
 * tables). They answer at once and without the external food search, which only adds brands.
 */
const BASIC_FOODS: PlannedFood[] = [
  { name: 'Pechuga de pollo (cruda)', protein: 23, carbs: 0, fat: 1.5 },
  { name: 'Muslo de pollo sin piel (crudo)', protein: 19.5, carbs: 0, fat: 5 },
  { name: 'Pechuga de pavo (cruda)', protein: 24, carbs: 0, fat: 1 },
  { name: 'Ternera magra (cruda)', protein: 21, carbs: 0, fat: 5 },
  { name: 'Lomo de cerdo (crudo)', protein: 22, carbs: 0, fat: 6 },
  { name: 'Salmón (crudo)', protein: 20, carbs: 0, fat: 13 },
  { name: 'Merluza (cruda)', protein: 17, carbs: 0, fat: 1.5 },
  { name: 'Atún al natural (lata, escurrido)', protein: 25, carbs: 0, fat: 1 },
  { name: 'Huevo', protein: 12.5, carbs: 0.7, fat: 10 },
  { name: 'Clara de huevo', protein: 11, carbs: 0.7, fat: 0.2 },
  { name: 'Arroz blanco (crudo)', protein: 7, carbs: 78, fat: 0.6 },
  { name: 'Arroz blanco (cocido)', protein: 2.7, carbs: 28, fat: 0.3 },
  { name: 'Arroz integral (crudo)', protein: 7.5, carbs: 74, fat: 2.7 },
  { name: 'Pasta (cruda)', protein: 12, carbs: 72, fat: 1.5 },
  { name: 'Pasta (cocida)', protein: 5, carbs: 30, fat: 0.9 },
  { name: 'Pan blanco', protein: 9, carbs: 55, fat: 1.5 },
  { name: 'Pan integral', protein: 9, carbs: 45, fat: 3.5 },
  { name: 'Copos de avena', protein: 13.5, carbs: 59, fat: 7 },
  { name: 'Patata (cruda)', protein: 2, carbs: 17, fat: 0.1 },
  { name: 'Boniato (crudo)', protein: 1.6, carbs: 20, fat: 0.1 },
  { name: 'Quinoa (cruda)', protein: 14, carbs: 58, fat: 6 },
  { name: 'Lentejas (crudas)', protein: 24, carbs: 48, fat: 1.5 },
  { name: 'Lentejas (cocidas)', protein: 9, carbs: 16, fat: 0.4 },
  { name: 'Garbanzos (cocidos)', protein: 8.5, carbs: 18, fat: 2.5 },
  { name: 'Alubias (cocidas)', protein: 8, carbs: 15, fat: 0.6 },
  { name: 'Leche semidesnatada', protein: 3.2, carbs: 4.7, fat: 1.6 },
  { name: 'Leche desnatada', protein: 3.4, carbs: 4.8, fat: 0.1 },
  { name: 'Yogur natural', protein: 3.5, carbs: 4.7, fat: 3.3 },
  { name: 'Yogur natural desnatado', protein: 4.3, carbs: 5.5, fat: 0.2 },
  { name: 'Yogur griego natural', protein: 3.6, carbs: 4, fat: 10 },
  { name: 'Queso fresco batido 0 %', protein: 8, carbs: 3.5, fat: 0.2 },
  { name: 'Queso fresco tipo Burgos', protein: 12, carbs: 3, fat: 14 },
  { name: 'Requesón', protein: 11, carbs: 3.5, fat: 4 },
  { name: 'Proteína de suero (whey)', protein: 78, carbs: 8, fat: 6 },
  { name: 'Aceite de oliva', protein: 0, carbs: 0, fat: 100 },
  { name: 'Aguacate', protein: 2, carbs: 2, fat: 15 },
  { name: 'Nueces', protein: 15, carbs: 7, fat: 65 },
  { name: 'Almendras', protein: 21, carbs: 7, fat: 50 },
  { name: 'Crema de cacahuete', protein: 25, carbs: 13, fat: 50 },
  { name: 'Hummus', protein: 8, carbs: 14, fat: 10 },
  { name: 'Plátano', protein: 1.2, carbs: 20, fat: 0.3 },
  { name: 'Manzana', protein: 0.3, carbs: 12, fat: 0.2 },
  { name: 'Naranja', protein: 0.9, carbs: 9, fat: 0.2 },
  { name: 'Fresas', protein: 0.7, carbs: 6, fat: 0.3 },
  { name: 'Brócoli', protein: 3, carbs: 3, fat: 0.4 },
  { name: 'Espinacas', protein: 2.9, carbs: 1.4, fat: 0.4 },
  { name: 'Judías verdes', protein: 1.8, carbs: 4, fat: 0.2 },
  { name: 'Calabacín', protein: 1.2, carbs: 2.2, fat: 0.3 },
  { name: 'Tomate', protein: 0.9, carbs: 3.5, fat: 0.2 },
  { name: 'Lechuga', protein: 1.4, carbs: 1.5, fat: 0.2 },
  { name: 'Chocolate negro 85 %', protein: 10, carbs: 19, fat: 46 },
];

const bare = (name: string) => normalizeText(name).replace(/ \(crud[oa]s?\)$/, '');
const listed = new Set(BASIC_FOODS.map((food) => bare(food.name)));
/**
 * The rest of the table. A plan works out its kcal from the macros, and the table counts the fibre as
 * carbs: here they are the ones that give the kcal it says.
 */
const TABLE: PlannedFood[] = TABLE_FOODS.filter(([, name]) => !listed.has(bare(name))).map(
  ([, name, kcal, protein, carbs, fat]) => ({
    name,
    protein,
    carbs: Math.max(0, Math.min(carbs, Math.round((kcal - 4 * protein - 9 * fat) * 2.5) / 10)),
    fat,
  }),
);
const ALL = [...BASIC_FOODS, ...TABLE];

/** The basic foods whose name has every word typed, in any order: «pollo pechuga» finds it. */
export function basicFoods(query: string): PlannedFood[] {
  const words = normalizeText(query.trim()).split(/\s+/).filter(Boolean);
  if (words.length === 0) return [];
  return ALL.filter((food) => {
    const name = normalizeText(food.name);
    return words.every((word) => name.includes(word));
  });
}
