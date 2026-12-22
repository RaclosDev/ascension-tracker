package com.ascension.exception;

import org.springframework.http.HttpStatus;

/** A refusal the app acts on: besides the message for the person, a stable code for the client. */
public class CodedException extends RuntimeException {

    private final HttpStatus status;
    private final String code;

    public CodedException(HttpStatus status, String code, String message) {
        super(message);
        this.status = status;
        this.code = code;
    }

    public HttpStatus getStatus() {
        return status;
    }

    public String getCode() {
        return code;
    }
}
