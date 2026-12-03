-- A coach can repeat every client's week by default; a client's own choice still wins.
ALTER TABLE coach_profiles ADD COLUMN repeat_weeks boolean NOT NULL DEFAULT false;
