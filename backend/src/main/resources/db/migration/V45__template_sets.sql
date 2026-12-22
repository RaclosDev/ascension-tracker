-- How many sets each exercise of a template has. NULL for templates saved before: they open with the usual ones.
ALTER TABLE workout_template_exercises ADD COLUMN set_count INTEGER CHECK (set_count BETWEEN 1 AND 50);
