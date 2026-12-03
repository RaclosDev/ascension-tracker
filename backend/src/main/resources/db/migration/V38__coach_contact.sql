-- The coach writes to a client from the weekly review: the phone they keep for WhatsApp and when they last did.
ALTER TABLE coach_clients ADD COLUMN contact_phone character varying(16);
ALTER TABLE coach_clients ADD COLUMN contacted_at timestamp with time zone;
