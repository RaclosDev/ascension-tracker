-- Exercises of a template done in turns share a number. NULL for the ones done on their own.
ALTER TABLE workout_template_exercises ADD COLUMN superset_group INTEGER CHECK (superset_group BETWEEN 1 AND 50);
