-- Nuts, oil or peanut butter are planned in a few grams: a loose food goes down to 1 g (0.01 of its
-- 100 g serving); a recipe keeps its quarter of a serving as the least.
ALTER TABLE nutrition_plan_meals
    DROP CONSTRAINT ck_nutrition_plan_meals_servings,
    ADD CONSTRAINT ck_nutrition_plan_meals_servings CHECK (
        servings <= 10 AND (servings >= 0.25 OR (unit = 'GRAMS' AND servings >= 0.01)));
