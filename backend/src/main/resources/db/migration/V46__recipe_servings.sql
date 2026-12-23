-- How many servings the ingredients of a recipe make. The stored totals are always those of one serving.
ALTER TABLE recipes ADD COLUMN servings INTEGER NOT NULL DEFAULT 1 CHECK (servings BETWEEN 1 AND 100);
