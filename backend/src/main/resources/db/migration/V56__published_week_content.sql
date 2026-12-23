-- What the athlete was last given, so undoing an edit is told apart from a pending one. Empty until the
-- next time each week is published: what it was published with before is not known.
ALTER TABLE coach_week_plans ADD COLUMN published_content jsonb;
