-- What the coach does and how they call the people they train: it hides what they do not use and sets the words.
ALTER TABLE coach_profiles ADD COLUMN specialty character varying(16)
    CHECK (specialty IN ('STRENGTH', 'NUTRITION', 'WEIGHT_LOSS', 'GENERAL'));
ALTER TABLE coach_profiles ADD COLUMN client_term character varying(10)
    CHECK (client_term IN ('ATLETA', 'CLIENTE', 'PACIENTE'));
-- How far from the kcal target a day still counts as on target, in percent.
ALTER TABLE coach_profiles ADD COLUMN kcal_margin smallint CHECK (kcal_margin BETWEEN 5 AND 20);
