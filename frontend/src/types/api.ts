export interface WeightEntry {
  id?: number;
  date: string;
  weight: number;
}

export interface DashboardData {
  currentWeight: number;
  currentWeeklyAverage: number;
  // Current weight minus start weight (WeightService): negative means weight lost.
  totalLost: number;
  remaining: number;
  /** What the progress is measured against: on the coach's side, the goal they agreed. */
  goalWeight?: number | null;
  progress: number;
  estimatedDate: string;
  avgWeeklyChange: number;
  weeksActive: number;
  bestWeekDelta: number;
  bestWeekDate: string;
  streak: number;
  streakDays: {
    date: string;
    hasData: boolean;
  }[];
}

export interface WeekSummary {
  weekStart: string;
  days: (number | null)[];
  average: number | null;
  delta: number | null;
  entries: number;
}

export interface UserSettings {
  startWeight: number;
  goalWeight: number;
  weeklyGoal: number;
  startDate: string;
  kcal: number;
  macroStrategy: string;
  customProteinPct?: number;
  customFatPct?: number;
  customCarbsPct?: number;
  customProteinGrams?: number;
  customFatGrams?: number;
  customCarbsGrams?: number;
  age?: number;
  heightCm?: number;
  sex?: string;
  activityFactor?: number;
  /** The daily steps their own weight plan counts on; 0 takes it away. */
  stepGoal?: number | null;
  /** TRAINING | TRAINING_NUTRITION | TRAINING_BODY | FULL; ausente = FULL. */
  appModules?: string | null;
  /** Whether the server keeps progress photos. */
  photosAvailable?: boolean;
  workoutData?: string;
}

export interface Meal {
  id?: number;
  mealKey?: string;
  name: string;
  icon?: string;
  proteinPct?: number;
  fixedProtein?: number;
  carbsPct?: number;
  fixedCarbs?: number;
  fatPct?: number;
  fixedFat?: number;
  sortOrder?: number;
  startTime?: string;
  endTime?: string;
  isDefault?: boolean;
}

export interface Macros {
  kcal: number;
  protein: number;
  carbs: number;
  fat: number;
  /** Set when a coach's nutrition plan gives these targets. */
  coachName?: string | null;
  dayType?: 'TRAINING' | 'REST' | null;
}

export interface FoodLog {
  /** Written without a network: the id it waits under on this device. */
  pending?: string;
  /** Just written down and still on its way: it needs nothing from anyone. */
  sending?: boolean;
  id?: number;
  /** Only in the recent foods: how many times each meal had it, by the index of the meal. */
  timesByMeal?: Record<number, number>;
  date: string;
  mealIndex: number;
  mealKey?: string | null;
  mealName?: string | null;
  mealIcon?: string | null;
  product: string;
  quantity: number;
  kcal: number;
  protein: number;
  carbs: number;
  fat: number;
  portionsJson?: string;
  /** The key it was sent under. */
  clientKey?: string | null;
}

export interface SavedFood {
  id?: number;
  name: string;
  brand?: string;
  kcalPer100g: number;
  proteinPer100g: number;
  carbsPer100g: number;
  fatPer100g: number;
  servingSize?: number;
  servingLabel?: string;
}

export interface Recipe {
  id?: number;
  name: string;
  description?: string;
  totalKcal: number;
  totalProtein: number;
  totalCarbs: number;
  totalFat: number;
  /** How many servings the ingredients make; the totals are of one. */
  servings?: number;
}

export interface FoodListsData {
  recent: FoodLog[];
  saved: SavedFood[];
  recipes: Recipe[];
}
