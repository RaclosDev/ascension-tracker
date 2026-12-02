-- Coach mode is invite-only: only the emails listed here (or an admin) may turn it on.
CREATE TABLE coach_access (
    email character varying(320) PRIMARY KEY,
    granted_at timestamp with time zone NOT NULL DEFAULT now()
);
ALTER TABLE coach_access ENABLE ROW LEVEL SECURITY;

-- Whoever is already a coach keeps the access they have.
INSERT INTO coach_access (email)
SELECT u.email FROM coach_profiles cp JOIN users u ON u.id = cp.user_id
ON CONFLICT (email) DO NOTHING;

-- Asking for that access goes through the same contact requests the admin already reads.
ALTER TABLE contact_requests DROP CONSTRAINT contact_requests_topic_check;
ALTER TABLE contact_requests ADD CONSTRAINT contact_requests_topic_check
    CHECK (topic IN ('PLAN', 'CUSTOM', 'OTHER', 'COACH_ACCESS'));
