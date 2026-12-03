package com.ascension.service;

import com.ascension.dto.CoachRecipeDtos;
import com.ascension.dto.CoachRecipeDtos.Recipe;
import com.ascension.dto.NutritionPlanDtos.MealRequest;
import com.ascension.dto.NutritionPlanDtos.PlannedMeal;
import com.ascension.exception.InvalidInputException;

import java.time.Instant;
import java.util.List;
import java.util.UUID;

/**
 * What one planned meal is made of: a copy of the coach's recipe in servings, or of a loose food in
 * grams. Macros are per serving, and a food's serving is 100 g, so both are stored and added up alike.
 */
record PlannedMealSource(UUID recipeId, String name, String description, double protein, double carbs, double fat,
                         double servings, Integer grams, Instant updatedAt) {

    static PlannedMealSource of(UUID coachUserId, MealRequest meal, CoachRecipeService recipes) {
        boolean food = meal.food() != null;
        if (food == (meal.recipeId() != null))
            throw new InvalidInputException("Cada comida lleva una receta o un alimento con sus gramos.");
        if (food) {
            if (meal.grams() == null)
                throw new InvalidInputException("Indica los gramos de «" + meal.food().name().strip() + "».");
            return new PlannedMealSource(null, meal.food().name().strip(), null, meal.food().protein(),
                    meal.food().carbs(), meal.food().fat(), meal.grams() / 100.0, meal.grams(), null);
        }
        if (meal.servings() == null) throw new InvalidInputException("Indica las raciones");
        Recipe recipe = recipes.require(coachUserId, meal.recipeId());
        return new PlannedMealSource(recipe.id(), recipe.name(), recipe.description(), recipe.protein(),
                recipe.carbs(), recipe.fat(), Math.round(meal.servings() * 100) / 100.0, null, recipe.updatedAt());
    }

    /** An alternative («o bien») needs a meal before it on the same kind of day. */
    static void requireAlternativesFollowAMeal(List<MealRequest> meals) {
        for (int i = 0; i < meals.size(); i++) {
            MealRequest meal = meals.get(i);
            if (!meal.isAlternative()) continue;
            boolean after = i > 0 && meals.get(i - 1).dayType().equals(meal.dayType());
            if (!after) throw new InvalidInputException("Una alternativa va justo después de la comida a la que sustituye.");
        }
    }

    PlannedMeal planned(MealRequest meal) {
        double p = CoachRecipeDtos.grams(protein * servings);
        double c = CoachRecipeDtos.grams(carbs * servings);
        double f = CoachRecipeDtos.grams(fat * servings);
        return new PlannedMeal(meal.dayType(), meal.slotName().strip(), recipeId, name, description, servings,
                CoachRecipeDtos.kcal(p, c, f), p, c, f, grams, meal.isAlternative());
    }
}
