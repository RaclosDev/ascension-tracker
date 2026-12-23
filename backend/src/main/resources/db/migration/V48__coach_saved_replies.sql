-- Texts a coach keeps to answer the weekly check-ins. They go with the account.
CREATE TABLE coach_saved_replies (
    id uuid PRIMARY KEY,
    coach_user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE ON UPDATE CASCADE,
    body varchar(2000) NOT NULL CHECK (btrim(body) <> ''),
    created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX idx_coach_saved_replies_coach ON coach_saved_replies (coach_user_id, created_at DESC);
ALTER TABLE coach_saved_replies ENABLE ROW LEVEL SECURITY;
