-- The daily steps the user's own weight plan counts on; empty when it counts on none.
ALTER TABLE user_settings
    ADD COLUMN step_goal integer,
    ADD CONSTRAINT ck_user_settings_step_goal CHECK (step_goal IS NULL OR step_goal BETWEEN 1000 AND 50000);
