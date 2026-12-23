-- What the athlete was last given, so undoing an edit is told apart from a pending one.
ALTER TABLE coach_week_plans ADD COLUMN published_content jsonb;
UPDATE coach_week_plans SET published_content = content WHERE published_version = version;
