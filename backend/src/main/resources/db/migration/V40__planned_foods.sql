-- A planned meal can be a loose food in grams (its macros per 100 g, servings = grams / 100) and can be
-- an alternative to the meal before it in the same slot, which does not add to the day's total.
ALTER TABLE nutrition_plan_meals
    ADD COLUMN unit character varying(8) NOT NULL DEFAULT 'SERVING',
    ADD COLUMN alternative boolean NOT NULL DEFAULT false,
    ADD CONSTRAINT ck_nutrition_plan_meals_unit CHECK (unit IN ('SERVING', 'GRAMS'));
