-- When each figure was written down, not when it arrived: one sent late does not replace a newer one.
ALTER TABLE weight_entries ADD COLUMN written_at timestamp with time zone;
ALTER TABLE steps_entries ADD COLUMN written_at timestamp with time zone;
ALTER TABLE food_logs ADD COLUMN written_at timestamp with time zone;
