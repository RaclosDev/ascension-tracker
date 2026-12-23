-- When the athlete read the coach's comment, on whichever device; changed later, it is news again.
ALTER TABLE workout_comments ADD COLUMN read_at timestamp with time zone;
ALTER TABLE coach_day_comments ADD COLUMN read_at timestamp with time zone;
-- Deleting the workout can be undone, and what was read stays read.
ALTER TABLE deleted_workout_comments ADD COLUMN read_at timestamp with time zone;
