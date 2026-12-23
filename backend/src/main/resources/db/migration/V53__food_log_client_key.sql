-- The key a food was sent under: a device that lost the answer knows by it that the food is already here.
ALTER TABLE food_logs ADD COLUMN client_key varchar(60);
