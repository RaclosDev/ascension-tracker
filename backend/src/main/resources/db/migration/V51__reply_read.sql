-- The coach's reply the client has read last, by when it was written: read once, it is read on every device.
ALTER TABLE coach_clients ADD COLUMN reply_read_at timestamp with time zone;
