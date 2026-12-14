-- Índices: uno nuevo que piden los planes del entrenador y siete que sobraban.

-- Fin del entreno (o inicio si no lo tiene) por usuario. Lo usan las consultas del entrenador que filtran
-- por fecha o buscan el último entreno (inicio, estado de atletas y semana): comparan este valor con un
-- rango numérico calculado antes, en ms o, en las filas antiguas, en segundos. Antes convertían cada
-- fila con to_timestamp() y recorrían todos los entrenos de cada atleta, o de toda la tabla.
CREATE INDEX idx_workouts_user_email_done ON workouts USING btree (user_email, (COALESCE(finished_at, started_at)));

-- Índices de una sola columna que ya cubre otro índice que empieza por esa misma columna. Todas las
-- consultas de estas tablas filtran por igualdad en user_email (y el ON UPDATE CASCADE de users.email
-- busca igual), así que el índice compuesto les sirve.
DROP INDEX idx_food_logs_user_email;       -- idx_food_logs_email_date (user_email, log_date)
DROP INDEX idx_meals_user_email;           -- uq_meals_user_key (user_email, meal_key) y uq_meals_user_email_name
DROP INDEX idx_saved_foods_user_email;     -- idx_saved_foods_user_name (user_email, name)
DROP INDEX idx_steps_entries_user_email;   -- steps_entries_user_email_date_key (user_email, date)
DROP INDEX idx_weight_entries_user_email;  -- weight_entries_user_email_date_key (user_email, date)
DROP INDEX idx_workouts_user_email;        -- idx_workouts_user_email_started_at (user_email, started_at)

-- Duplicado exacto de idx_idempotent_requests_created_at (created_at).
DROP INDEX idempotent_requests_expiry;
