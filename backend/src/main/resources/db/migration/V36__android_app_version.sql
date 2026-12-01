-- Versión de la app de Android de Google Play (versionCode) con la que se usa cada cuenta.
ALTER TABLE users ADD COLUMN android_app_version INTEGER;
ALTER TABLE users ADD COLUMN android_app_seen_at TIMESTAMPTZ;
