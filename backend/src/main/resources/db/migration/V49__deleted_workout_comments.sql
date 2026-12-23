-- What the coaches said about a workout just deleted, for as long as deleting it can be undone.
CREATE TABLE deleted_workout_comments (
    id uuid PRIMARY KEY,
    workout_id varchar(255) NOT NULL,
    user_email varchar(255) NOT NULL REFERENCES users(email) ON DELETE CASCADE ON UPDATE CASCADE,
    coach_user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE ON UPDATE CASCADE,
    body varchar(1000) NOT NULL,
    created_at timestamptz NOT NULL,
    updated_at timestamptz NOT NULL,
    deleted_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX idx_deleted_workout_comments_workout ON deleted_workout_comments (user_email, workout_id);
CREATE INDEX idx_deleted_workout_comments_coach ON deleted_workout_comments (coach_user_id);
ALTER TABLE deleted_workout_comments ENABLE ROW LEVEL SECURITY;
