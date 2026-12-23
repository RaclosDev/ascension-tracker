-- The athlete's one answer to a coach's comment, and when the coach read it; changed, it is news again.
ALTER TABLE workout_comments
    ADD COLUMN reply character varying(500),
    ADD COLUMN replied_at timestamp with time zone,
    ADD COLUMN reply_read_at timestamp with time zone;
ALTER TABLE coach_day_comments
    ADD COLUMN reply character varying(500),
    ADD COLUMN replied_at timestamp with time zone,
    ADD COLUMN reply_read_at timestamp with time zone;
-- Deleting the workout can be undone, and its answers come back with it.
ALTER TABLE deleted_workout_comments
    ADD COLUMN reply character varying(500),
    ADD COLUMN replied_at timestamp with time zone,
    ADD COLUMN reply_read_at timestamp with time zone;
