-- What a recipe of the coach is made of, each with its grams and its macros per 100 g, so they can be changed later.
ALTER TABLE coach_recipes ADD COLUMN ingredients jsonb;

-- Planks count seconds and cardio minutes in the same columns, which go beyond 100.
ALTER TABLE program_exercises DROP CONSTRAINT ck_program_exercises_reps;
ALTER TABLE program_exercises ADD CONSTRAINT ck_program_exercises_reps CHECK (
    (reps_min IS NULL OR reps_min BETWEEN 1 AND 600)
    AND (reps_max IS NULL OR reps_max BETWEEN 1 AND 600)
    AND (reps_min IS NULL OR reps_max IS NULL OR reps_min <= reps_max));
