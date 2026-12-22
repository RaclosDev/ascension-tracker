package com.ascension.exception;

/** Same answer as ConsentInterceptor gives for the paths that only carry health data. */
public class HealthConsentRequiredException extends RuntimeException {

    public HealthConsentRequiredException() {
        super("Para guardar datos de salud, da tu consentimiento en Ajustes > Datos y cuenta.");
    }
}
