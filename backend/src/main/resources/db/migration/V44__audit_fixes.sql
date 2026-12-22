-- One workout per session on the phone: a resend after a lost answer updates it instead of adding another.
ALTER TABLE workouts ADD COLUMN client_session_id VARCHAR(64);
CREATE UNIQUE INDEX uq_workouts_client_session ON workouts (user_email, client_session_id)
    WHERE client_session_id IS NOT NULL;

-- Optimistic locking: editing the same workout on two devices no longer drops one of the edits silently.
ALTER TABLE workouts ADD COLUMN version BIGINT NOT NULL DEFAULT 0;

-- When the person really signed in (not when the session was last renewed). NULL for sessions opened
-- before this column: they count as old and are asked to confirm before sensitive actions.
ALTER TABLE refresh_tokens ADD COLUMN authenticated_at TIMESTAMPTZ;

-- The coach's weekly review looks up each client's plan day by day.
CREATE INDEX idx_nutrition_plans_client_created ON nutrition_plans (client_user_id, created_at DESC);
